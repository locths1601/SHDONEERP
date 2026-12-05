using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Tệp đính kèm của đơn TA (giấy khám bệnh, giấy mời…): tải lên TRƯỚC khi lập đơn, đơn chỉ giữ mã tài liệu.
/// Tệp lưu qua <see cref="IDocumentStorageService"/> với loại <see cref="DocumentType"/>, mức Bảo mật, chủ sở hữu = người tải.
/// Khi lập đơn, chỉ chấp nhận mã do chính người lập tải lên cho đúng pháp nhân của đơn — không gắn được tài liệu của người khác.
/// </summary>
public class TaRequestAttachmentService : ITaRequestAttachmentService
{
    public const string DocumentType = "TaRequestAttachment";
    public const long MaxFileBytes = 10 * 1024 * 1024;

    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".jpg", ".jpeg", ".png", ".doc", ".docx", ".xls", ".xlsx"
    };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly ITaApprovalKernel _kernel;
    private readonly IDocumentStorageService _storage;
    private readonly ITaRequestAttachmentListReader _reader;

    public TaRequestAttachmentService(IShdOneErpDbContext context, ICurrentUser currentUser, ITaApprovalKernel kernel, IDocumentStorageService storage,
        ITaRequestAttachmentListReader reader)
    {
        _context = context;
        _currentUser = currentUser;
        _kernel = kernel;
        _storage = storage;
        _reader = reader;
    }

    public Task<IReadOnlyList<TaRequestAttachmentFileDto>> ListAsync(TaRequestTypeDescriptor type, Guid requestId, TaRequestActor actor, CancellationToken ct = default)
        => _reader.GetListAsync(type.Code, requestId, actor, ct);

    public async Task<Result<DownloadedFile>> OpenAsync(TaRequestTypeDescriptor type, Guid requestId, Guid documentId, TaRequestActor actor, CancellationToken ct = default)
    {
        // Danh sách đã lọc theo quyền xem đơn: tệp không nằm trong đó = không thuộc đơn này hoặc người gọi không xem được đơn.
        var file = (await _reader.GetListAsync(type.Code, requestId, actor, ct)).FirstOrDefault(f => f.DocumentId == documentId);
        if (file == null) return Result<DownloadedFile>.Fail("NOT_FOUND", "Không tìm thấy tệp đính kèm.");

        var stream = await _storage.GetDocumentStreamForModuleAsync(documentId, DocumentType, ct);
        return stream == null
            ? Result<DownloadedFile>.Fail("NOT_FOUND", "Tệp đính kèm không còn trong kho lưu trữ.")
            : Result<DownloadedFile>.Ok(new DownloadedFile
            {
                Content = stream,
                FileName = file.FileName,
                ContentType = string.IsNullOrWhiteSpace(file.ContentType) ? "application/octet-stream" : file.ContentType
            });
    }

    public async Task<Result<TaRequestAttachmentDto>> UploadAsync(TaRequestTypeDescriptor type, TaRequestActor actor, Guid? employeeId, IUploadedFile file, CancellationToken ct = default)
    {
        // Cùng điều kiện với lập đơn: chính nhân viên, hoặc HR có quyền lập thay tại pháp nhân của nhân viên.
        var owner = await _kernel.ResolveOwnerAsync(type, actor, employeeId, ct);
        if (!owner.Success) return Result<TaRequestAttachmentDto>.Fail(owner.ErrorCode!, owner.Message!);

        if (file.Length <= 0) return Result<TaRequestAttachmentDto>.Fail("INVALID_FILE", "Không có tệp nào được tải lên.");
        if (file.Length > MaxFileBytes) return Result<TaRequestAttachmentDto>.Fail("FILE_TOO_LARGE", "Tệp tối đa 10 MB.");
        var fileName = Path.GetFileName(file.FileName ?? string.Empty);
        if (!AllowedExtensions.Contains(Path.GetExtension(fileName)))
            return Result<TaRequestAttachmentDto>.Fail("FILE_TYPE_NOT_ALLOWED", "Chỉ nhận tệp PDF, ảnh (JPG, PNG), Word hoặc Excel.");

        await using var stream = file.OpenReadStream();
        var stored = await _storage.StoreDocumentAsync(stream, fileName, file.ContentType, DataClassification.Confidential,
            owner.Data!.LegalEntityId, owner.Data.ActorUserId, partyId: null, DocumentType, ct);
        return Result<TaRequestAttachmentDto>.Ok(new TaRequestAttachmentDto { DocumentId = stored.DocumentId, FileName = fileName, FileSizeBytes = stored.FileSizeBytes });
    }

    public async Task<Result?> ValidateAsync(IReadOnlyCollection<Guid> documentIds, Guid legalEntityId, CancellationToken ct = default)
    {
        if (documentIds.Count == 0) return null;
        var userId = _currentUser.UserId;
        var owned = await _context.Documents.AsNoTracking()
            .CountAsync(d => documentIds.Contains(d.Id) && !d.IsDeleted && d.DocumentType == DocumentType
                             && d.OwnerUserId == userId && d.LegalEntityId == legalEntityId, ct);
        return owned == documentIds.Count
            ? null
            : Result.Fail("INVALID_ATTACHMENT", "Có tệp đính kèm không hợp lệ. Hãy tải lại tệp rồi gửi đơn.");
    }
}
