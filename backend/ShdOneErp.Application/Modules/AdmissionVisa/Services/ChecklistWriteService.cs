using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;
using ShdOneErp.Application.Modules.AdmissionVisa.Interfaces;
using ShdOneErp.Application.Modules.AdmissionVisa.Validators;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Domain.Entities.AdmissionVisa;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.AdmissionVisa.Services;

public class ChecklistWriteService : IChecklistWriteService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly IDocumentStorageService _documentStorageService;

    public ChecklistWriteService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissionResolver,
        IDocumentStorageService documentStorageService)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _documentStorageService = documentStorageService;
    }

    public async Task<Result<Guid>> AddChecklistItemAsync(
        Guid applicationId,
        AddChecklistItemRequest request,
        Guid currentUserId,
        CancellationToken cancellationToken = default)
    {
        var application = await _context.StudentApplications
            .FirstOrDefaultAsync(a => a.Id == applicationId && !a.IsDeleted, cancellationToken);

        if (application == null)
        {
            return Result<Guid>.Fail("APPLICATION_NOT_FOUND", "Không tìm thấy hồ sơ tuyển sinh.");
        }

        if (!await HasPermissionAsync("admission.dossier.upload", application.LegalEntityId, cancellationToken))
        {
            return Result<Guid>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền quản lý danh mục tài liệu của hồ sơ này.");
        }

        var normalizedCode = request.ItemCode.Trim().ToUpperInvariant();
        var exists = await _context.ChecklistItems
            .AnyAsync(c => c.StudentApplicationId == applicationId && c.ItemCode == normalizedCode, cancellationToken);

        if (exists)
        {
            return Result<Guid>.Fail("DUPLICATE_CHECKLIST_ITEM", $"Hạng mục tài liệu '{normalizedCode}' đã tồn tại trong hồ sơ này.");
        }

        var item = new ChecklistItem(
            applicationId,
            normalizedCode,
            request.ItemName,
            request.Category,
            request.IsRequired,
            request.Notes);

        _context.ChecklistItems.Add(item);
        await _context.SaveChangesAsync(cancellationToken);

        return Result<Guid>.Ok(item.Id, "Thêm hạng mục tài liệu thành công.");
    }

    public async Task<Result> VerifyChecklistItemAsync(
        Guid checklistItemId,
        VerifyChecklistItemRequest request,
        Guid currentUserId,
        CancellationToken cancellationToken = default)
    {
        var item = await _context.ChecklistItems
            .Include(c => c.StudentApplication)
            .FirstOrDefaultAsync(c => c.Id == checklistItemId, cancellationToken);

        if (item == null || item.StudentApplication == null || item.StudentApplication.IsDeleted)
        {
            return Result.Fail("NOT_FOUND", "Không tìm thấy hạng mục tài liệu.");
        }

        if (!await HasPermissionAsync("admission.dossier.verify", item.StudentApplication.LegalEntityId, cancellationToken))
        {
            return Result.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền thẩm định tài liệu tại pháp nhân này.");
        }

        if (!VerifyRowVersion(item.RowVersion, request.RowVersion))
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu hạng mục đã bị thay đổi bởi phiên làm việc khác. Vui lòng tải lại.");
        }

        item.Verify(currentUserId, request.Notes);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
            return Result.Ok("Thẩm định tài liệu thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu hạng mục đã bị thay đổi bởi phiên làm việc khác.");
        }
    }

    public async Task<Result> RejectChecklistItemAsync(
        Guid checklistItemId,
        RejectChecklistItemRequest request,
        Guid currentUserId,
        CancellationToken cancellationToken = default)
    {
        var item = await _context.ChecklistItems
            .Include(c => c.StudentApplication)
            .FirstOrDefaultAsync(c => c.Id == checklistItemId, cancellationToken);

        if (item == null || item.StudentApplication == null || item.StudentApplication.IsDeleted)
        {
            return Result.Fail("NOT_FOUND", "Không tìm thấy hạng mục tài liệu.");
        }

        if (!await HasPermissionAsync("admission.dossier.verify", item.StudentApplication.LegalEntityId, cancellationToken))
        {
            return Result.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền thẩm định/từ chối tài liệu tại pháp nhân này.");
        }

        if (!VerifyRowVersion(item.RowVersion, request.RowVersion))
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu hạng mục đã bị thay đổi bởi phiên làm việc khác. Vui lòng tải lại.");
        }

        item.Reject(currentUserId, request.RejectionReason);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
            return Result.Ok("Từ chối hạng mục tài liệu thành công.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu hạng mục đã bị thay đổi bởi phiên làm việc khác.");
        }
    }

    public async Task<Result> ResetChecklistItemAsync(
        Guid checklistItemId,
        ResetChecklistItemRequest? request,
        Guid currentUserId,
        CancellationToken cancellationToken = default)
    {
        var item = await _context.ChecklistItems
            .Include(c => c.StudentApplication)
            .FirstOrDefaultAsync(c => c.Id == checklistItemId, cancellationToken);

        if (item == null || item.StudentApplication == null || item.StudentApplication.IsDeleted)
        {
            return Result.Fail("NOT_FOUND", "Không tìm thấy hạng mục tài liệu.");
        }

        if (!await HasPermissionAsync("admission.dossier.upload", item.StudentApplication.LegalEntityId, cancellationToken))
        {
            return Result.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền thay đổi trạng thái hạng mục tài liệu này.");
        }

        // BE-CC-1: rowversion tuỳ chọn trong giai đoạn chuyển tiếp — nếu FE gửi thì bắt buộc khớp.
        // TODO: bắt buộc RowVersion khi FE đã cập nhật (xem báo cáo BE-2).
        if (!string.IsNullOrWhiteSpace(request?.RowVersion) && !VerifyRowVersion(item.RowVersion, request.RowVersion))
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu hạng mục đã bị thay đổi bởi phiên làm việc khác. Vui lòng tải lại.");
        }

        item.ResetToPending();

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu hạng mục đã bị thay đổi bởi phiên làm việc khác.");
        }

        return Result.Ok("Đặt lại trạng thái hạng mục về 'Chờ bổ sung' thành công.");
    }

    public async Task<Result<ChecklistDocumentUploadResult>> UploadChecklistDocumentAsync(
        Guid applicationId,
        Guid checklistItemId,
        IStudentDocumentUpload file,
        CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue || userId.Value == Guid.Empty)
        {
            return Result<ChecklistDocumentUploadResult>.Fail("UNAUTHORIZED", "Người dùng chưa xác thực.");
        }

        // 1) Quyền + phạm vi pháp nhân. Hồ sơ không tồn tại cũng trả 403 để không lộ sự tồn tại.
        var application = await _context.StudentApplications
            .Where(a => a.Id == applicationId && !a.IsDeleted)
            .Select(a => new { a.Id, a.LegalEntityId })
            .FirstOrDefaultAsync(cancellationToken);

        if (application == null
            || !await HasPermissionAsync("admission.dossier.upload", application.LegalEntityId, cancellationToken))
        {
            return Result<ChecklistDocumentUploadResult>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền tải lên/liên kết tài liệu cho hồ sơ này.");
        }

        // 2) Hạng mục phải thuộc đúng hồ sơ trên route.
        var item = await _context.ChecklistItems
            .FirstOrDefaultAsync(c => c.Id == checklistItemId && c.StudentApplicationId == applicationId, cancellationToken);
        if (item == null)
        {
            return Result<ChecklistDocumentUploadResult>.Fail("NOT_FOUND", "Không tìm thấy hạng mục tài liệu trong hồ sơ này.");
        }

        // 3) Kiểm tra tệp: kích thước, phần mở rộng, MIME, chữ ký — TRƯỚC khi lưu binary.
        if (file == null)
        {
            return Result<ChecklistDocumentUploadResult>.Fail("EMPTY_FILE", "Vui lòng chọn tập tin hợp lệ.");
        }

        var header = new byte[ChecklistFileValidator.HeaderLength];
        var read = 0;
        if (file.Length > 0)
        {
            await using var headerStream = file.OpenReadStream();
            while (read < header.Length)
            {
                var n = await headerStream.ReadAsync(header.AsMemory(read), cancellationToken);
                if (n <= 0) break;
                read += n;
            }
        }

        var validation = ChecklistFileValidator.Validate(file.FileName, file.ContentType, file.Length, header.AsSpan(0, read));
        if (validation != null)
        {
            return Result<ChecklistDocumentUploadResult>.Fail(validation.Value.Code, validation.Value.Message);
        }

        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var contentType = ChecklistFileValidator.GetCanonicalContentType(extension) ?? "application/octet-stream";

        // 4) + 5) Lưu binary (Document Foundation) và liên kết vào hạng mục trong CÙNG một transaction:
        // StoreDocumentAsync tự SaveChanges dòng Doc_Documents trên cùng DbContext (scoped), nên nếu
        // lưu link thất bại thì dòng Doc_Documents rollback theo, còn binary đã ghi được bù trừ (xoá).
        // SqlServerRetryingExecutionStrategy bắt buộc chạy transaction thủ công trong execution strategy.
        var strategy = _context.Database.CreateExecutionStrategy();
        try
        {
            return await strategy.ExecuteAsync(async () =>
            {
                var ownsTx = _context.Database.CurrentTransaction == null
                             && _context.Database.ProviderName != "Microsoft.EntityFrameworkCore.InMemory";
                await using var tx = ownsTx ? await _context.Database.BeginTransactionAsync(cancellationToken) : null;

                // Lấy lại hạng mục trong khối (an toàn khi strategy retry sau ChangeTracker.Clear).
                var target = await _context.ChecklistItems
                    .FirstOrDefaultAsync(c => c.Id == checklistItemId && c.StudentApplicationId == applicationId, cancellationToken);
                if (target == null)
                {
                    return Result<ChecklistDocumentUploadResult>.Fail("NOT_FOUND", "Không tìm thấy hạng mục tài liệu trong hồ sơ này.");
                }

                StoredDocumentResult? stored = null;
                ApplicationDocumentLink link;
                try
                {
                    await using (var stream = file.OpenReadStream())
                    {
                        stored = await _documentStorageService.StoreDocumentAsync(
                            stream,
                            file.FileName,
                            contentType,
                            DataClassification.Confidential,
                            application.LegalEntityId,
                            userId.Value,
                            cancellationToken);
                    }

                    link = target.LinkDocument(stored.DocumentId, userId.Value);
                    _context.ApplicationDocumentLinks.Add(link);
                    await _context.SaveChangesAsync(cancellationToken);
                }
                catch
                {
                    await CompensateFailedUploadAsync(tx, stored);
                    throw;
                }

                // Commit nằm ngoài khối bù trừ: nếu commit lỗi (kết quả không xác định) thì thà để
                // binary mồ côi còn hơn xoá binary mà link có thể đã được ghi.
                if (tx != null)
                {
                    await tx.CommitAsync(cancellationToken);
                }

                return Result<ChecklistDocumentUploadResult>.Ok(new ChecklistDocumentUploadResult
                {
                    DocumentId = stored.DocumentId,
                    LinkId = link.Id,
                    FileName = Path.GetFileName(file.FileName),
                    FileSize = stored.FileSizeBytes,
                    Sha256 = stored.Sha256Checksum
                }, "Tải lên và đính kèm tài liệu thành công.");
            });
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<ChecklistDocumentUploadResult>.Fail("CONCURRENCY_CONFLICT", "Dữ liệu hạng mục đã bị thay đổi bởi phiên làm việc khác.");
        }
    }

    /// <summary>
    /// Bù trừ khi upload checklist thất bại sau khi đã lưu tài liệu: rollback transaction (xoá dòng Doc_Documents),
    /// bỏ theo dõi các entity đang dở (để strategy retry sạch) và xoá binary đã ghi.
    /// Lỗi trong lúc bù trừ không được che lỗi gốc.
    /// </summary>
    private async Task CompensateFailedUploadAsync(
        Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction? tx,
        StoredDocumentResult? stored)
    {
        if (tx != null)
        {
            try { await tx.RollbackAsync(CancellationToken.None); } catch { /* dispose cũng rollback */ }
        }

        _context.ChangeTracker.Clear();

        if (stored != null)
        {
            try { await _documentStorageService.DiscardStoredBinaryAsync(stored, CancellationToken.None); }
            catch { /* giữ lỗi gốc; binary mồ côi (nếu còn) cần dọn bằng job ngoài phạm vi */ }
        }
    }

    public async Task<ChecklistDocumentDownload?> OpenChecklistDocumentAsync(
        Guid documentId,
        CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue || userId.Value == Guid.Empty) return null;

        // Chỉ tài liệu đã đính kèm checklist của hồ sơ chưa xoá mới tải qua endpoint admission
        // (chặn dùng quyền admission.dossier.view để tải tài liệu của module khác cùng pháp nhân).
        // Truy vấn kiểm tra quyền/meta cho luồng binary — không phải GET danh sách nghiệp vụ (rule 15 ngoại lệ auth internals).
        var legalEntityIds = await _context.ApplicationDocumentLinks
            .Where(l => l.DocumentId == documentId
                        && l.ChecklistItem != null
                        && l.ChecklistItem.StudentApplication != null
                        && !l.ChecklistItem.StudentApplication.IsDeleted)
            .Select(l => l.ChecklistItem!.StudentApplication!.LegalEntityId)
            .Distinct()
            .ToListAsync(cancellationToken);

        var allowed = false;
        foreach (var legalEntityId in legalEntityIds)
        {
            if (await HasPermissionAsync("admission.dossier.view", legalEntityId, cancellationToken))
            {
                allowed = true;
                break;
            }
        }
        if (!allowed) return null;

        var meta = await _context.Documents
            .Where(d => d.Id == documentId && !d.IsDeleted)
            .Select(d => new { d.OriginalFileName, d.ContentType })
            .FirstOrDefaultAsync(cancellationToken);
        if (meta == null) return null;

        var stream = await _documentStorageService.GetDocumentStreamAsync(
            documentId, userId.Value, "admission.dossier.view", cancellationToken);
        if (stream == null) return null;

        return new ChecklistDocumentDownload
        {
            Content = stream,
            ContentType = string.IsNullOrWhiteSpace(meta.ContentType) ? "application/octet-stream" : meta.ContentType,
            FileName = string.IsNullOrWhiteSpace(meta.OriginalFileName) ? $"document-{documentId}" : meta.OriginalFileName
        };
    }

    public async Task<Result<Guid>> LinkDocumentAsync(
        Guid checklistItemId,
        Guid documentId,
        Guid currentUserId,
        CancellationToken cancellationToken = default)
    {
        var item = await _context.ChecklistItems
            .Include(c => c.StudentApplication)
            .FirstOrDefaultAsync(c => c.Id == checklistItemId, cancellationToken);

        if (item == null || item.StudentApplication == null || item.StudentApplication.IsDeleted)
        {
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hạng mục tài liệu.");
        }

        if (!await HasPermissionAsync("admission.dossier.upload", item.StudentApplication.LegalEntityId, cancellationToken))
        {
            return Result<Guid>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền tải lên/liên kết tài liệu cho hồ sơ này.");
        }

        var document = await _context.Documents
            .FirstOrDefaultAsync(d => d.Id == documentId && !d.IsDeleted, cancellationToken);

        if (document == null)
        {
            return Result<Guid>.Fail("DOCUMENT_NOT_FOUND", "Không tìm thấy tài liệu lưu trữ chỉ định.");
        }

        var link = item.LinkDocument(documentId, currentUserId);
        _context.ApplicationDocumentLinks.Add(link);
        await _context.SaveChangesAsync(cancellationToken);

        return Result<Guid>.Ok(link.Id, "Đính kèm tài liệu vào hạng mục thành công.");
    }

    private async Task<bool> HasPermissionAsync(string permissionCode, Guid legalEntityId, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue) return false;

        return await _permissionResolver.HasPermissionAsync(
            userId.Value,
            permissionCode,
            legalEntityId,
            cancellationToken: cancellationToken);
    }

    private static bool VerifyRowVersion(byte[] currentRowVersion, string requestRowVersionBase64)
    {
        if (currentRowVersion == null || currentRowVersion.Length == 0) return true;
        if (string.IsNullOrWhiteSpace(requestRowVersionBase64)) return false;

        try
        {
            var requestBytes = Convert.FromBase64String(requestRowVersionBase64);
            return currentRowVersion.SequenceEqual(requestBytes);
        }
        catch
        {
            return false;
        }
    }
}

