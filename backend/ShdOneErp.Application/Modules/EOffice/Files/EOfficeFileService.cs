using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.EOffice.Files;

/// <summary>
/// Tải tệp theo từng phần và mở tệp đính kèm Văn phòng số (EO-M1).
/// Mọi thao tác gắn với một loại chủ do endpoint của lane truyền vào: endpoint Bảng tin chỉ thấy tệp của Bảng tin.
/// </summary>
public class EOfficeFileService : IEOfficeFileService, IEOfficeAttachmentLinker
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly IDocumentStorageService _storage;
    private readonly IEOfficeUploadChunkStore _chunks;
    private readonly IEOfficeFileReader _reader;
    private readonly IReadOnlyDictionary<string, IEOfficeAttachmentOwner> _owners;
    private readonly IEOfficeMediaTokens _mediaTokens;

    /// <summary>Đủ dài cho một lần xem video; mỗi yêu cầu vẫn kiểm lại quyền.</summary>
    public static readonly TimeSpan MediaTokenLifetime = TimeSpan.FromHours(4);
    public const int MaxMediaTokensPerRequest = 100;

    public EOfficeFileService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        IDocumentStorageService storage, IEOfficeUploadChunkStore chunks, IEOfficeFileReader reader, IEnumerable<IEOfficeAttachmentOwner> owners,
        IEOfficeMediaTokens mediaTokens)
    {
        _mediaTokens = mediaTokens;
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _storage = storage;
        _chunks = chunks;
        _reader = reader;
        _owners = owners.ToDictionary(o => o.OwnerType, StringComparer.Ordinal);
    }

    public EOfficeFilePolicyDto GetPolicy() => new()
    {
        ChunkSizeBytes = EOfficeFilePolicy.ChunkSizeBytes,
        Rules = EOfficeFilePolicy.Rules.Select(r => new EOfficeFileRuleDto { Extension = r.Extension, Kind = r.Kind, MaxBytes = r.MaxBytes }).ToList()
    };

    public async Task<Result<EOfficeUploadSessionDto>> CreateUploadAsync(string ownerType, CreateEOfficeUploadRequest request, CancellationToken ct = default)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue || !_owners.TryGetValue(ownerType, out var owner) || request.LegalEntityId == Guid.Empty
            || !await EOfficePermissions.HasAsync(_permissionResolver, userId, owner.UploadPermissionCode, request.LegalEntityId, ct))
            return Result<EOfficeUploadSessionDto>.Fail("FORBIDDEN", "Bạn không có quyền tải tệp tại pháp nhân này.");

        var fileName = Path.GetFileName((request.FileName ?? string.Empty).Trim());
        if (fileName.Length == 0 || fileName.Length > EOfficeUploadSession.FileNameMaxLength)
            return Result<EOfficeUploadSessionDto>.Fail("INVALID_FILE_NAME", "Tên tệp không hợp lệ.");

        var rule = EOfficeFilePolicy.Find(fileName);
        if (rule == null)
            return Result<EOfficeUploadSessionDto>.Fail("FILE_TYPE_NOT_ALLOWED", $"Không nhận định dạng tệp \"{Path.GetExtension(fileName)}\".");
        if (request.SizeBytes <= 0)
            return Result<EOfficeUploadSessionDto>.Fail("INVALID_FILE", "Tệp rỗng.");
        if (request.SizeBytes > rule.MaxBytes)
            return Result<EOfficeUploadSessionDto>.Fail("FILE_TOO_LARGE", $"Tệp {rule.Extension} tối đa {rule.MaxBytes / (1024 * 1024)} MB.");

        if (!await _context.LegalEntities.AnyAsync(x => x.Id == request.LegalEntityId, ct))
            return Result<EOfficeUploadSessionDto>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        var session = new EOfficeUploadSession(request.LegalEntityId, ownerType, userId.Value, fileName, rule.Extension.ToLowerInvariant(),
            rule.ContentType, rule.Kind, request.SizeBytes, EOfficeFilePolicy.ChunkSizeBytes, DateTime.UtcNow.Add(EOfficeFilePolicy.UploadSessionLifetime));
        _context.EOfficeUploadSessions.Add(session);
        await _context.SaveChangesAsync(ct);
        return Result<EOfficeUploadSessionDto>.Ok(ToDto(session, Array.Empty<int>()));
    }

    public async Task<Result<EOfficeUploadSessionDto>> GetUploadAsync(string ownerType, Guid uploadId, CancellationToken ct = default)
    {
        if (!_currentUser.UserId.HasValue) return NotFound<EOfficeUploadSessionDto>();
        var row = await _reader.GetUploadSessionAsync(uploadId, _currentUser.UserId.Value, ct);
        if (row == null || row.OwnerType != ownerType) return NotFound<EOfficeUploadSessionDto>();

        var received = row.Status == EOfficeUploadStatuses.Open ? await _chunks.ListChunksAsync(uploadId, ct) : Array.Empty<int>();
        return Result<EOfficeUploadSessionDto>.Ok(new EOfficeUploadSessionDto
        {
            UploadId = row.Id, FileName = row.FileName, Kind = row.Kind, TotalBytes = row.TotalBytes, ChunkSizeBytes = row.ChunkSizeBytes,
            TotalChunks = row.TotalChunks, Status = row.Status, ReceivedChunks = received, AttachmentId = row.AttachmentId, ExpiresAtUtc = row.ExpiresAtUtc
        });
    }

    public async Task<Result<EOfficeUploadSessionDto>> UploadChunkAsync(string ownerType, Guid uploadId, int index, Stream content, long? declaredLength,
        CancellationToken ct = default)
    {
        var session = await FindOpenSessionAsync(ownerType, uploadId, ct);
        if (session == null) return NotFound<EOfficeUploadSessionDto>();
        if (index < 0 || index >= session.TotalChunks)
            return Result<EOfficeUploadSessionDto>.Fail("INVALID_CHUNK", "Số thứ tự phần tệp không hợp lệ.");

        var expected = session.ExpectedChunkLength(index);
        if (declaredLength.HasValue && declaredLength.Value != expected)
            return Result<EOfficeUploadSessionDto>.Fail("INVALID_CHUNK", $"Phần {index} phải dài {expected} byte.");

        if (!await _chunks.WriteChunkAsync(uploadId, index, content, expected, ct))
            return Result<EOfficeUploadSessionDto>.Fail("INVALID_CHUNK", $"Phần {index} phải dài {expected} byte.");

        return Result<EOfficeUploadSessionDto>.Ok(ToDto(session, await _chunks.ListChunksAsync(uploadId, ct)));
    }

    public async Task<Result<EOfficeAttachmentDto>> CompleteUploadAsync(string ownerType, Guid uploadId, CancellationToken ct = default)
    {
        var session = await FindOpenSessionAsync(ownerType, uploadId, ct);
        if (session == null) return NotFound<EOfficeAttachmentDto>();

        var received = await _chunks.ListChunksAsync(uploadId, ct);
        if (received.Count != session.TotalChunks)
            return Result<EOfficeAttachmentDto>.Fail("UPLOAD_INCOMPLETE", $"Mới nhận {received.Count}/{session.TotalChunks} phần của tệp.");

        StoredDocumentResult stored;
        await using (var assembled = await _chunks.OpenAssembledAsync(uploadId, session.TotalChunks, ct))
        {
            if (assembled.Length != session.TotalBytes)
                return Result<EOfficeAttachmentDto>.Fail("UPLOAD_INCOMPLETE", "Dung lượng tệp nhận được không khớp với khai báo.");
            stored = await _storage.StoreDocumentAsync(assembled, session.FileName, session.ContentType, DataClassification.Internal,
                session.LegalEntityId, session.UserId, partyId: null, EOfficeAttachment.DocumentType, ct);
        }

        var rule = EOfficeFilePolicy.Find(session.FileName)!;
        var attachment = new EOfficeAttachment(session.LegalEntityId, session.OwnerType, stored.DocumentId, session.FileName, session.Extension,
            session.ContentType, session.Kind, stored.FileSizeBytes, EOfficeFilePolicy.InitialPreviewStatus(rule), session.UserId);
        _context.EOfficeAttachments.Add(attachment);
        session.Complete(attachment.Id);
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Hai yêu cầu hoàn tất cùng một phiên: yêu cầu sau bỏ tệp vừa ghi.
            await _storage.DiscardStoredBinaryAsync(stored, ct);
            return Result<EOfficeAttachmentDto>.Fail(EOfficeConcurrency.ConflictCode, "Phiên tải này đã được hoàn tất.");
        }

        await _chunks.DeleteAsync(uploadId, ct);
        return Result<EOfficeAttachmentDto>.Ok(ToDto(attachment), "Đã tải tệp lên.");
    }

    public async Task<Result> CancelUploadAsync(string ownerType, Guid uploadId, CancellationToken ct = default)
    {
        var session = await FindOpenSessionAsync(ownerType, uploadId, ct);
        if (session == null) return Result.Fail("NOT_FOUND", "Không tìm thấy phiên tải tệp.");
        session.Cancel();
        await _context.SaveChangesAsync(ct);
        await _chunks.DeleteAsync(uploadId, ct);
        return Result.Ok("Đã huỷ tải tệp.");
    }

    public async Task<Result<EOfficeFileContent>> OpenAsync(string ownerType, Guid attachmentId, EOfficeFileVariant variant, CancellationToken ct = default)
    {
        var userId = _currentUser.UserId;
        return userId.HasValue ? await OpenForUserAsync(userId.Value, ownerType, attachmentId, variant, ct) : NotFound<EOfficeFileContent>();
    }

    public async Task<IReadOnlyList<EOfficeMediaTokenDto>> IssueMediaTokensAsync(string ownerType, IReadOnlyList<Guid> attachmentIds, CancellationToken ct = default)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue) return Array.Empty<EOfficeMediaTokenDto>();

        var result = new List<EOfficeMediaTokenDto>();
        var expires = DateTime.UtcNow.Add(MediaTokenLifetime);
        foreach (var id in attachmentIds.Distinct().Take(MaxMediaTokensPerRequest))
        {
            var attachment = await _reader.GetAttachmentAsync(id, ct);
            if (attachment == null || attachment.OwnerType != ownerType || !await CanViewAsync(attachment, userId.Value, ct)) continue;
            result.Add(new EOfficeMediaTokenDto
            {
                AttachmentId = id,
                Token = _mediaTokens.Issue(new EOfficeMediaGrant(userId.Value, ownerType, id), MediaTokenLifetime),
                ExpiresAtUtc = expires,
                PreviewStatus = attachment.PreviewStatus,
                HasPreview = attachment.HasPreview,
                HasPoster = attachment.HasPoster
            });
        }
        return result;
    }

    public async Task<Result<EOfficeFileContent>> OpenWithMediaTokenAsync(string token, EOfficeFileVariant variant, CancellationToken ct = default)
    {
        var grant = string.IsNullOrWhiteSpace(token) ? null : _mediaTokens.Read(token);
        return grant == null
            ? NotFound<EOfficeFileContent>()
            : await OpenForUserAsync(grant.UserId, grant.OwnerType, grant.AttachmentId, variant, ct);
    }

    private async Task<Result<EOfficeFileContent>> OpenForUserAsync(Guid userId, string ownerType, Guid attachmentId, EOfficeFileVariant variant,
        CancellationToken ct)
    {
        var attachment = await _reader.GetAttachmentAsync(attachmentId, ct);
        // Không phân biệt "không có" và "không được xem": người ngoài không dò được mã tệp.
        if (attachment == null || attachment.OwnerType != ownerType || !await CanViewAsync(attachment, userId, ct))
            return NotFound<EOfficeFileContent>();

        var (documentId, contentType, fileName) = variant switch
        {
            EOfficeFileVariant.Preview => (attachment.PreviewDocumentId, attachment.PreviewContentType ?? "application/octet-stream",
                Path.ChangeExtension(attachment.FileName, ExtensionOf(attachment.PreviewContentType))),
            EOfficeFileVariant.Poster => (attachment.PosterDocumentId, "image/jpeg", Path.ChangeExtension(attachment.FileName, ".jpg")),
            _ => ((Guid?)attachment.DocumentId, attachment.ContentType, attachment.FileName)
        };
        if (!documentId.HasValue)
            return Result<EOfficeFileContent>.Fail("PREVIEW_NOT_READY", "Tệp chưa có bản xem trực tiếp.");

        var stream = await _storage.GetDocumentStreamForModuleAsync(documentId.Value, EOfficeAttachment.DocumentType, ct);
        return stream == null
            ? Result<EOfficeFileContent>.Fail("NOT_FOUND", "Tệp không còn trong kho lưu trữ.")
            : Result<EOfficeFileContent>.Ok(new EOfficeFileContent { Content = stream, ContentType = contentType, FileName = fileName });
    }

    public async Task<Result> SyncAsync(string ownerType, Guid ownerId, Guid legalEntityId, IReadOnlyList<Guid> attachmentIds, CancellationToken ct = default)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue) return Result.Fail("FORBIDDEN", "Bạn chưa đăng nhập.");
        if (attachmentIds.Distinct().Count() != attachmentIds.Count)
            return Result.Fail("INVALID_ATTACHMENTS", "Danh sách tệp đính kèm bị trùng.");

        var current = await _context.EOfficeAttachments.Where(a => a.OwnerType == ownerType && a.OwnerId == ownerId).ToListAsync(ct);
        var wantedNew = attachmentIds.Except(current.Select(a => a.Id)).ToList();
        var incoming = wantedNew.Count == 0
            ? new List<EOfficeAttachment>()
            : await _context.EOfficeAttachments.Where(a => wantedNew.Contains(a.Id)).ToListAsync(ct);

        foreach (var id in wantedNew)
        {
            var a = incoming.FirstOrDefault(x => x.Id == id);
            if (a == null || a.OwnerType != ownerType || a.OwnerId.HasValue || a.UploadedByUserId != userId.Value || a.LegalEntityId != legalEntityId)
                return Result.Fail("INVALID_ATTACHMENTS", "Có tệp đính kèm không hợp lệ hoặc không phải do bạn tải lên.");
        }

        foreach (var removed in current.Where(a => !attachmentIds.Contains(a.Id)))
            removed.Detach();

        var all = current.Concat(incoming).ToDictionary(a => a.Id);
        for (var i = 0; i < attachmentIds.Count; i++)
            all[attachmentIds[i]].AttachTo(ownerType, ownerId, i);

        return Result.Ok();
    }

    private async Task<bool> CanViewAsync(EOfficeAttachmentDto attachment, Guid userId, CancellationToken ct)
    {
        if (!attachment.OwnerId.HasValue) return attachment.UploadedByUserId == userId;
        return _owners.TryGetValue(attachment.OwnerType, out var owner) && await owner.CanViewAsync(userId, attachment.OwnerId.Value, ct);
    }

    private async Task<EOfficeUploadSession?> FindOpenSessionAsync(string ownerType, Guid uploadId, CancellationToken ct)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue) return null;
        var session = await _context.EOfficeUploadSessions.FirstOrDefaultAsync(s => s.Id == uploadId, ct);
        return session != null && session.UserId == userId.Value && session.OwnerType == ownerType && session.IsOpenAt(DateTime.UtcNow)
            ? session
            : null;
    }

    private static string ExtensionOf(string? contentType) => contentType switch
    {
        "application/pdf" => ".pdf",
        "video/mp4" => ".mp4",
        "image/jpeg" => ".jpg",
        _ => ".bin"
    };

    private static Result<T> NotFound<T>() => Result<T>.Fail("NOT_FOUND", "Không tìm thấy tệp hoặc phiên tải tệp.");

    private static EOfficeUploadSessionDto ToDto(EOfficeUploadSession s, IReadOnlyList<int> received) => new()
    {
        UploadId = s.Id, FileName = s.FileName, Kind = s.Kind, TotalBytes = s.TotalBytes, ChunkSizeBytes = s.ChunkSizeBytes,
        TotalChunks = s.TotalChunks, Status = s.Status, ReceivedChunks = received, AttachmentId = s.AttachmentId, ExpiresAtUtc = s.ExpiresAtUtc
    };

    private static EOfficeAttachmentDto ToDto(EOfficeAttachment a) => new()
    {
        Id = a.Id, LegalEntityId = a.LegalEntityId, OwnerType = a.OwnerType, OwnerId = a.OwnerId, DocumentId = a.DocumentId,
        FileName = a.FileName, Extension = a.Extension, ContentType = a.ContentType, Kind = a.Kind, SizeBytes = a.SizeBytes,
        PreviewStatus = a.PreviewStatus, PreviewDocumentId = a.PreviewDocumentId, PreviewContentType = a.PreviewContentType,
        PosterDocumentId = a.PosterDocumentId, SortOrder = a.SortOrder, UploadedByUserId = a.UploadedByUserId, CreatedAtUtc = a.CreatedAtUtc
    };
}
