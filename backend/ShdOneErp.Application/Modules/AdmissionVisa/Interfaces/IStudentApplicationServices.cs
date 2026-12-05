using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

namespace ShdOneErp.Application.Modules.AdmissionVisa.Interfaces;

public interface IStudentApplicationReadService
{
    Task<PagedResult<StudentApplicationListItemDto>> GetApplicationsPagedAsync(
        StudentApplicationFilterQuery query,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    Task<StudentApplicationDetailDto?> GetApplicationDetailAsync(
        Guid applicationId,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    Task<List<StudentApplicationListItemDto>> GetApplicationsByStudentPartyIdAsync(
        Guid studentPartyId,
        Guid currentUserId,
        CancellationToken cancellationToken = default);
}

public interface IStudentApplicationWriteService
{
    Task<Result<Guid>> CreateApplicationAsync(
        CreateStudentApplicationRequest request,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    Task<Result> UpdateApplicationAsync(
        Guid id,
        UpdateStudentApplicationRequest request,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    Task<Result> UpdateStatusAsync(
        Guid id,
        UpdateStudentApplicationStatusRequest request,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    /// <param name="rowVersion">Base64 rowversion bắt buộc (BE-CC-1): thiếu → ROW_VERSION_REQUIRED, lệch → CONCURRENCY_CONFLICT.</param>
    Task<Result> DeleteApplicationAsync(
        Guid id,
        string? rowVersion,
        Guid currentUserId,
        CancellationToken cancellationToken = default);
}

public interface IChecklistReadService
{
    Task<List<ChecklistItemDto>> GetChecklistByApplicationIdAsync(
        Guid applicationId,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    Task<ChecklistItemDto?> GetChecklistItemByIdAsync(
        Guid checklistItemId,
        Guid currentUserId,
        CancellationToken cancellationToken = default);
}

public interface IChecklistWriteService
{
    Task<Result<Guid>> AddChecklistItemAsync(
        Guid applicationId,
        AddChecklistItemRequest request,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    Task<Result> VerifyChecklistItemAsync(
        Guid checklistItemId,
        VerifyChecklistItemRequest request,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    Task<Result> RejectChecklistItemAsync(
        Guid checklistItemId,
        RejectChecklistItemRequest request,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    Task<Result> ResetChecklistItemAsync(
        Guid checklistItemId,
        ResetChecklistItemRequest? request,
        Guid currentUserId,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// BE-UP-1: quyền + phạm vi → hạng mục thuộc hồ sơ → kiểm tra định dạng/chữ ký tệp → lưu → liên kết.
    /// </summary>
    Task<Result<ChecklistDocumentUploadResult>> UploadChecklistDocumentAsync(
        Guid applicationId,
        Guid checklistItemId,
        IStudentDocumentUpload file,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// BE-UP-1: mở luồng tài liệu đã đính kèm checklist. Trả null khi không tồn tại HOẶC không có quyền
    /// (controller luôn trả 403 để không lộ sự tồn tại).
    /// </summary>
    Task<ChecklistDocumentDownload?> OpenChecklistDocumentAsync(
        Guid documentId,
        CancellationToken cancellationToken = default);

    Task<Result<Guid>> LinkDocumentAsync(
        Guid checklistItemId,
        Guid documentId,
        Guid currentUserId,
        CancellationToken cancellationToken = default);
}
