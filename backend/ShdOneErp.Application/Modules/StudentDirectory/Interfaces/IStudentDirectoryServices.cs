using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;

namespace ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

/// <summary>
/// Read-side của module Danh bạ Học viên (STUDENT-DIR-01).
/// Mọi truy vấn đều đi qua Stored Procedure (rule 15) - KHÔNG dùng LINQ/EF cho dữ liệu nghiệp vụ.
/// </summary>
public interface IStudentDirectoryReadService
{
    Task<PagedResult<StudentDirectoryListItemDto>> GetPagedAsync(
        StudentDirectoryFilterQuery query,
        CancellationToken cancellationToken = default);

    Task<StudentDirectoryDetailDto?> GetByPartyIdAsync(
        Guid partyId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<StudentDirectoryLookupItemDto>> LookupAsync(
        StudentDirectoryLookupQuery query,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<StudentDirectoryDocumentDto>> GetDocumentsAsync(
        Guid partyId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<StudentDirectoryBatchLookupItemDto>> GetBatchLookupAsync(
        IReadOnlyCollection<Guid> partyIds,
        CancellationToken cancellationToken = default);

    /// <summary>Lấy thông tin tài liệu ảnh đại diện đang kích hoạt của học viên.</summary>
    /// <summary>Tra cứu danh sách nhân sự phụ trách (Hrm_Employees).</summary>
    Task<IReadOnlyList<StaffLookupItemDto>> LookupStaffAsync(
        string? searchTerm,
        bool? isSalesman = null,
        string? roleType = null,
        Guid? branchId = null,
        Guid? legalEntityId = null,
        CancellationToken cancellationToken = default);

    Task<StudentDirectoryDocumentDto?> GetActiveAvatarAsync(
        Guid partyId,
        CancellationToken cancellationToken = default);

    /// <summary>Thống kê 4 KPI chính & Data Quality đồng bộ theo cùng filter & GBAC scope.</summary>
    Task<StudentDirectoryStatsDto> GetStatsAsync(
        StudentDirectoryFilterQuery query,
        CancellationToken cancellationToken = default);

    /// <summary>Danh sách Pháp nhân / BU / Cơ sở nằm trong phạm vi xem học viên của người dùng.</summary>
    Task<StudentOrgFiltersDto> GetOrgFiltersAsync(
        CancellationToken cancellationToken = default);

    /// <summary>Xem nhanh hồ sơ 360 độ (Tổng quan, Chất lượng, Trùng lặp, Party 360, Hồ sơ tuyển sinh, Audit).</summary>
    Task<StudentQuickView360Dto?> GetQuickView360Async(
        Guid partyId,
        CancellationToken cancellationToken = default);

    /// <summary>Danh sách các cặp hồ sơ nghi vấn trùng lặp hoặc trùng chắc chắn trong phạm vi truy cập.</summary>
    Task<IReadOnlyList<StudentDuplicatePairDto>> GetDuplicatesAsync(
        Guid? legalEntityId = null,
        string? severity = null,
        CancellationToken cancellationToken = default);

    /// <summary>Danh sách góc nhìn cá nhân (Saved Views) thuộc về riêng người dùng đăng nhập.</summary>
    Task<IReadOnlyList<UserWorkspaceViewDto>> GetWorkspaceViewsAsync(
        string workspaceKey = "STUDENT_DIRECTORY",
        CancellationToken cancellationToken = default);

    /// <summary>Truy xuất dữ liệu phục vụ xuất Excel/CSV an toàn theo scope và PII masking.</summary>
    Task<IReadOnlyList<StudentExportRowDto>> GetExportRowsAsync(
        StudentExportRequest request,
        int maxRows = 10000,
        CancellationToken cancellationToken = default);

    /// <summary>Kiểm tra chất lượng dữ liệu hàng loạt (điểm đầy đủ, thiếu thông tin, dữ liệu bất thường, trùng lặp).</summary>
    Task<BulkQualityCheckResultDto> CheckQualityAsync(
        BulkQualityCheckRequest request,
        CancellationToken cancellationToken = default);
}

/// <summary>
/// Write-side của module Danh bạ Học viên (STUDENT-DIR-01).
/// Áp dụng BR01-BR14. Mỗi lần ghi hồ sơ là một transaction riêng (BR12).
/// </summary>
public interface IStudentDirectoryWriteService
{
    /// <summary>BR01/BR12: tạo Party (Person) + Person + role Student + Std_StudentProfiles trong MỘT transaction.</summary>
    Task<Result<Guid>> CreateStudentAsync(
        CreateStudentDirectoryRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>BR03: gắn role Student + tạo hồ sơ cho Party đã tồn tại.</summary>
    Task<Result<Guid>> LinkExistingStudentAsync(
        LinkExistingStudentRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>BR10: cập nhật hồ sơ + địa chỉ, kiểm tra RowVersion.</summary>
    Task<Result> UpdateStudentAsync(
        Guid partyId,
        UpdateStudentDirectoryRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>BR12/BR13: batch tạo mới - mỗi dòng là 1 transaction độc lập.</summary>
    Task<Result<StudentBatchResultDto>> BatchCreateAsync(
        StudentBatchRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>BR12/BR13: batch cập nhật - mỗi dòng là 1 transaction độc lập.</summary>
    Task<Result<StudentBatchResultDto>> BatchUpdateAsync(
        StudentBatchRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>BR08: upload tài liệu hồ sơ (kiểm tra extension + magic bytes, không lộ StoragePath).</summary>
    Task<Result<IReadOnlyList<StudentDirectoryDocumentDto>>> UploadDocumentsAsync(
        Guid partyId,
        IReadOnlyList<IStudentDocumentUpload> files,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Bản scan hạng mục checklist: như <see cref="UploadDocumentsAsync"/> nhưng nhận thêm ảnh .jpg/.jpeg/.png
    /// (kiểm chữ ký tệp, lưu kiểu nội dung chuẩn). Tab tài liệu học viên vẫn chỉ nhận định dạng cấu hình.
    /// </summary>
    Task<Result<IReadOnlyList<StudentDirectoryDocumentDto>>> UploadChecklistScanAsync(
        Guid partyId,
        IStudentDocumentUpload file,
        CancellationToken cancellationToken = default);

    /// <summary>BR08/BR11: gỡ liên kết tài liệu + soft delete Document.</summary>
    Task<Result> UnlinkDocumentAsync(
        Guid documentId,
        CancellationToken cancellationToken = default);

    /// <summary>Tải lên hoặc cập nhật ảnh đại diện học viên (1:1, PNG/JPG/WEBP, tối đa 5MB).</summary>
    Task<Result<StudentAvatarUploadResultDto>> UploadAvatarAsync(
        Guid partyId,
        IStudentDocumentUpload file,
        CancellationToken cancellationToken = default);

    /// <summary>Xoá ảnh đại diện của học viên.</summary>
    Task<Result> DeleteAvatarAsync(
        Guid partyId,
        CancellationToken cancellationToken = default);

    /// <summary>Phân công Sales / cán bộ xử lý hàng loạt (kiểm tra GBAC scope, concurrency, audit).</summary>
    Task<Result<BulkOperationResultDto>> BulkAssignSalesAsync(
        BulkAssignSalesRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>Cập nhật trạng thái hàng loạt (Active/Inactive) an toàn theo scope và concurrency.</summary>
    Task<Result<BulkOperationResultDto>> BulkUpdateStatusAsync(
        BulkUpdateStatusRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>Lưu mới góc nhìn cá nhân (Saved View) cho người dùng hiện tại.</summary>
    Task<Result<UserWorkspaceViewDto>> CreateWorkspaceViewAsync(
        SaveUserWorkspaceViewRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>Cập nhật góc nhìn cá nhân (kiểm tra quyền sở hữu UserId + RowVersion).</summary>
    Task<Result<UserWorkspaceViewDto>> UpdateWorkspaceViewAsync(
        Guid id,
        SaveUserWorkspaceViewRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>Xóa mềm góc nhìn cá nhân của người dùng hiện tại.</summary>
    Task<Result> DeleteWorkspaceViewAsync(
        Guid id,
        CancellationToken cancellationToken = default);
}

/// <summary>
/// Service xử lý Import Wizard (.xlsx / .csv) & Export Center cho module Học viên.
/// </summary>
public interface IStudentDirectoryTransferService
{
    byte[] GenerateImportTemplate();

    Task<Result<StudentImportParseResultDto>> ParseImportFileAsync(
        IStudentDocumentUpload file,
        CancellationToken cancellationToken = default);

    Task<Result<StudentImportPreviewResultDto>> PreviewImportAsync(
        StudentImportPreviewRequest request,
        CancellationToken cancellationToken = default);

    Task<Result<StudentBatchResultDto>> CommitImportAsync(
        StudentImportCommitRequest request,
        CancellationToken cancellationToken = default);

    Task<Result<StudentExportFileResult>> ExportAsync(
        StudentExportRequest request,
        CancellationToken cancellationToken = default);
}

public class StudentExportFileResult
{
    public byte[] Content { get; set; } = Array.Empty<byte>();
    public string ContentType { get; set; } = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public string FileName { get; set; } = "danh-sach-hoc-vien.xlsx";
    public int ExportedCount { get; set; }
}

/// <summary>
/// Abstraction file upload để tầng Application không phụ thuộc ASP.NET.
/// Controller sẽ adapter từ IFormFile sang interface này.
/// </summary>
public interface IStudentDocumentUpload
{
    string FileName { get; }
    string ContentType { get; }
    long Length { get; }
    Stream OpenReadStream();
}

/// <summary>
/// Cấu hình giới hạn upload tài liệu cho hồ sơ học viên (BR08).
/// Nạp từ appsettings.json: DocumentUpload:StudentProfile.
/// </summary>
public interface IStudentDirectoryUploadOptions
{
    /// <summary>Dung lượng tối đa cho 1 file (byte). Mặc định 10 MB.</summary>
    long MaxFileSizeBytes { get; }

    /// <summary>Số file tối đa cho 1 lần upload. Mặc định 10.</summary>
    int MaxFilesPerRequest { get; }

    /// <summary>Danh sách phần mở rộng được phép, ví dụ: ".doc", ".docx", ".pdf".</summary>
    IReadOnlyList<string> AllowedExtensions { get; }
}
