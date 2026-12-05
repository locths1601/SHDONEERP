using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Danh bạ Học viên (STUDENT-DIR-01).
///
/// Controller chỉ nhận HTTP request, gọi Application service và trả về ActionResult —
/// KHÔNG chứa business logic (Rule 50).
///
/// Phân quyền (deny-by-default):
///   - Read  : Policy "Permission:student.directory.view"
///   - Write : Policy "Permission:student.directory.manage"
/// Service layer kiểm tra scope (LegalEntity) và bổ sung fail-closed (BR09).
/// </summary>
[Route("api/v1/students")]
[Authorize]
public class StudentsController : ApiControllerBase
{
    private readonly IStudentDirectoryReadService _readService;
    private readonly IStudentDirectoryWriteService _writeService;
    private readonly IStudentDirectoryTransferService _transferService;
    private readonly IDocumentStorageService _documentStorage;
    private readonly ICurrentUser _currentUser;

    public StudentsController(
        IStudentDirectoryReadService readService,
        IStudentDirectoryWriteService writeService,
        IStudentDirectoryTransferService transferService,
        IDocumentStorageService documentStorage,
        ICurrentUser currentUser)
    {
        _readService = readService;
        _writeService = writeService;
        _transferService = transferService;
        _documentStorage = documentStorage;
        _currentUser = currentUser;
    }

    // ------------------------------------------------------------------
    // READ (Stored Procedure read-side)
    // ------------------------------------------------------------------

    /// <summary>Danh sách học viên phân trang + tìm kiếm + lọc + sắp xếp.</summary>
    [HttpGet]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetPaged(
        [FromQuery] StudentDirectoryFilterQuery query,
        CancellationToken cancellationToken)
    {
        var result = await _readService.GetPagedAsync(query, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>Tra cứu nhanh Party để liên kết hoặc chọn trong ô DataGrid.</summary>
    [HttpGet("lookup")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> Lookup(
        [FromQuery] StudentDirectoryLookupQuery query,
        CancellationToken cancellationToken)
    {
        var result = await _readService.LookupAsync(query, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>Tra cứu nhân sự phụ trách / tư vấn viên từ danh sách nhân sự (student.directory.view).</summary>
    [HttpGet("staff-lookup")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> LookupStaff(
        [FromQuery] string? searchTerm,
        [FromQuery] bool? isSalesman,
        [FromQuery] string? roleType,
        [FromQuery] Guid? branchId,
        [FromQuery] Guid? legalEntityId,
        CancellationToken cancellationToken)
    {
        var result = await _readService.LookupStaffAsync(
            searchTerm, isSalesman, roleType, branchId, legalEntityId, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>Chi tiết hồ sơ học viên.</summary>
    [HttpGet("{partyId:guid}")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetById(
        [FromRoute] Guid partyId,
        CancellationToken cancellationToken)
    {
        var result = await _readService.GetByPartyIdAsync(partyId, cancellationToken);
        if (result is null)
            return ApiError("NOT_FOUND", "Không tìm thấy hồ sơ học viên.", StatusCodes.Status404NotFound);

        return ApiOk(result);
    }

    /// <summary>Danh sách tài liệu đính kèm của hồ sơ học viên.</summary>
    [HttpGet("{partyId:guid}/documents")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetDocuments(
        [FromRoute] Guid partyId,
        CancellationToken cancellationToken)
    {
        var result = await _readService.GetDocumentsAsync(partyId, cancellationToken);
        return ApiOk(result);
    }

    // ------------------------------------------------------------------
    // WRITE
    // ------------------------------------------------------------------

    /// <summary>Tạo mới hồ sơ học viên (Party + Person + vai trò Student + Profile).</summary>
    [HttpPost]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> Create(
        [FromBody] CreateStudentDirectoryRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.CreateStudentAsync(request, cancellationToken);
        if (!result.Success)
            return FromStudentResult(result);

        return ApiCreated($"/api/v1/students/{result.Data}", result.Data,
            "Tạo hồ sơ học viên thành công.");
    }

    /// <summary>Cập nhật hồ sơ học viên — yêu cầu RowVersion (BR10).</summary>
    [HttpPut("{partyId:guid}")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> Update(
        [FromRoute] Guid partyId,
        [FromBody] UpdateStudentDirectoryRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.UpdateStudentAsync(partyId, request, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Liên kết Party đã tồn tại thành học viên (BR03).</summary>
    [HttpPost("link-existing")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> LinkExisting(
        [FromBody] LinkExistingStudentRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.LinkExistingStudentAsync(request, cancellationToken);
        if (!result.Success)
            return FromStudentResult(result);

        return ApiCreated($"/api/v1/students/{result.Data}", result.Data,
            "Đã liên kết Party thành học viên và tạo hồ sơ.");
    }

    /// <summary>Batch tạo mới — mỗi dòng là 1 transaction độc lập (BR12/BR13).</summary>
    [HttpPost("batch")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> BatchCreate(
        [FromBody] StudentBatchRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.BatchCreateAsync(request, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Batch cập nhật — mỗi dòng là 1 transaction độc lập (BR12/BR13).</summary>
    [HttpPut("batch")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> BatchUpdate(
        [FromBody] StudentBatchRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.BatchUpdateAsync(request, cancellationToken);
        return FromStudentResult(result);
    }

    // ------------------------------------------------------------------
    // TÀI LIỆU
    // ------------------------------------------------------------------

    /// <summary>Tải lên tài liệu cho hồ sơ học viên (BR08).</summary>
    [HttpPost("{partyId:guid}/documents")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    [RequestSizeLimit(10L * 10 * 1024 * 1024 + 1024 * 1024)] // = DocumentUpload:StudentProfile MaxFilesPerRequest(10) × MaxFileSizeBytes(10 MB) + 1 MB overhead multipart; service kiểm tra từng tệp theo cấu hình
    public async Task<IActionResult> UploadDocuments(
        [FromRoute] Guid partyId,
        [FromForm] List<IFormFile> files,
        CancellationToken cancellationToken)
    {
        if (files is null || files.Count == 0)
            return ApiError("INVALID_FILE", "Không có tệp nào được tải lên.");

        var uploads = files.Select(f => new FormFileStudentDocumentUpload(f)).ToList();

        var result = await _writeService.UploadDocumentsAsync(partyId, uploads, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Gỡ liên kết tài liệu khỏi hồ sơ + soft delete Document.</summary>
    [HttpDelete("documents/{documentId:guid}")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> UnlinkDocument(
        [FromRoute] Guid documentId,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.UnlinkDocumentAsync(documentId, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Tải tài liệu đính kèm. Yêu cầu quyền student.directory.view trên pháp nhân của tài liệu.</summary>
    [HttpGet("documents/{documentId:guid}/download")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> DownloadDocument(
        [FromRoute] Guid documentId,
        CancellationToken cancellationToken)
    {
        var requesterUserId = _currentUser.UserId;
        if (requesterUserId is null)
            return ApiError("UNAUTHORIZED", "Người dùng chưa xác thực.", StatusCodes.Status401Unauthorized);

        Stream? stream;
        try
        {
            stream = await _documentStorage.GetDocumentStreamAsync(
                documentId,
                requesterUserId.Value,
                "student.directory.view",
                cancellationToken);
        }
        catch (UnauthorizedAccessException)
        {
            return ApiError("FORBIDDEN", "Bạn không có quyền truy cập tài liệu này.",
                StatusCodes.Status403Forbidden);
        }

        if (stream is null)
        {
            // Không phân biệt "không tồn tại" và "không có quyền" — trả 403 để không lộ thông tin tồn tại.
            return ApiError("FORBIDDEN", "Bạn không có quyền truy cập tài liệu này.",
                StatusCodes.Status403Forbidden);
        }

        return File(stream, "application/octet-stream", $"document-{documentId}");
    }

    /// <summary>Tải lên ảnh đại diện cho học viên. Tỷ lệ đề xuất: 1:1, định dạng PNG/JPG/JPEG/WEBP, tối đa 5MB.</summary>
    [HttpPost("{partyId:guid}/avatar")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    [RequestSizeLimit(5 * 1024 * 1024)]
    public async Task<IActionResult> UploadAvatar(
        [FromRoute] Guid partyId,
        IFormFile file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            return ApiError("INVALID_FILE", "Vui lòng chọn tệp ảnh đại diện.", StatusCodes.Status400BadRequest);
        }

        var upload = new FormFileStudentDocumentUpload(file);
        var result = await _writeService.UploadAvatarAsync(partyId, upload, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Xoá ảnh đại diện của học viên.</summary>
    [HttpDelete("{partyId:guid}/avatar")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> DeleteAvatar(
        [FromRoute] Guid partyId,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.DeleteAvatarAsync(partyId, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Xem ảnh đại diện học viên (stream hình ảnh binary). Hỗ trợ cache client.</summary>
    [HttpGet("{partyId:guid}/avatar")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetAvatar(
        [FromRoute] Guid partyId,
        CancellationToken cancellationToken)
    {
        var requesterUserId = _currentUser.UserId;
        if (requesterUserId is null)
            return ApiError("UNAUTHORIZED", "Người dùng chưa xác thực.", StatusCodes.Status401Unauthorized);

        var avatarDoc = await _readService.GetActiveAvatarAsync(partyId, cancellationToken);
        if (avatarDoc is null)
            return ApiError("NOT_FOUND", "Học viên chưa có ảnh đại diện.", StatusCodes.Status404NotFound);

        Stream? stream;
        try
        {
            stream = await _documentStorage.GetDocumentStreamAsync(
                avatarDoc.DocumentId,
                requesterUserId.Value,
                "student.directory.view",
                cancellationToken);
        }
        catch (UnauthorizedAccessException)
        {
            return ApiError("FORBIDDEN", "Bạn không có quyền truy cập ảnh đại diện này.",
                StatusCodes.Status403Forbidden);
        }

        if (stream is null)
        {
            return ApiError("NOT_FOUND", "Không tìm thấy tệp ảnh đại diện.", StatusCodes.Status404NotFound);
        }

        Response.Headers.Append("Cache-Control", "private, max-age=86400, stale-while-revalidate=604800");

        var contentType = string.IsNullOrWhiteSpace(avatarDoc.ContentType)
            ? "image/jpeg"
            : avatarDoc.ContentType;

        return File(stream, contentType, avatarDoc.OriginalFileName);
    }

    // ------------------------------------------------------------------
    // ENTERPRISE WORKSPACE: KPI STATS, ORG FILTERS, QUICK VIEW 360, DUPLICATES
    // ------------------------------------------------------------------

    /// <summary>Thống kê 4 KPI chính & Data Quality đồng bộ theo cùng bộ lọc và phạm vi dữ liệu.</summary>
    [HttpGet("stats")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetStats(
        [FromQuery] StudentDirectoryFilterQuery query,
        CancellationToken cancellationToken)
    {
        var result = await _readService.GetStatsAsync(query, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>Danh sách Pháp nhân / Business Unit / Cơ sở trong phạm vi truy cập của người dùng.</summary>
    [HttpGet("org-filters")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetOrgFilters(CancellationToken cancellationToken)
    {
        var result = await _readService.GetOrgFiltersAsync(cancellationToken);
        return ApiOk(result);
    }

    /// <summary>Xem nhanh hồ sơ 360 độ (Tổng quan, Chất lượng, Trùng lặp, Party 360, Hồ sơ tuyển sinh, Audit).</summary>
    [HttpGet("{partyId:guid}/quick-view")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetQuickView360(
        [FromRoute] Guid partyId,
        CancellationToken cancellationToken)
    {
        var result = await _readService.GetQuickView360Async(partyId, cancellationToken);
        if (result is null)
            return ApiError("NOT_FOUND", "Không tìm thấy hồ sơ học viên hoặc nằm ngoài phạm vi truy cập.", StatusCodes.Status404NotFound);

        return ApiOk(result);
    }

    /// <summary>Danh sách cặp hồ sơ trùng chắc chắn hoặc nghi vấn trùng lặp trong phạm vi truy cập.</summary>
    [HttpGet("duplicates")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetDuplicates(
        [FromQuery] Guid? legalEntityId,
        [FromQuery] string? severity,
        CancellationToken cancellationToken)
    {
        var result = await _readService.GetDuplicatesAsync(legalEntityId, severity, cancellationToken);
        return ApiOk(result);
    }

    // ------------------------------------------------------------------
    // SAVED WORKSPACE VIEWS (PER-USER ISOLATED)
    // ------------------------------------------------------------------

    /// <summary>Danh sách góc nhìn cá nhân đã lưu của người dùng hiện tại.</summary>
    [HttpGet("views")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetWorkspaceViews(
        [FromQuery] string workspaceKey = "STUDENT_DIRECTORY",
        CancellationToken cancellationToken = default)
    {
        var result = await _readService.GetWorkspaceViewsAsync(workspaceKey, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>Lưu góc nhìn cá nhân mới cho người dùng hiện tại.</summary>
    [HttpPost("views")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> CreateWorkspaceView(
        [FromBody] SaveUserWorkspaceViewRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.CreateWorkspaceViewAsync(request, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Cập nhật góc nhìn cá nhân (kiểm tra quyền sở hữu và RowVersion).</summary>
    [HttpPut("views/{id:guid}")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> UpdateWorkspaceView(
        [FromRoute] Guid id,
        [FromBody] SaveUserWorkspaceViewRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.UpdateWorkspaceViewAsync(id, request, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Xoá góc nhìn cá nhân (chỉ chủ sở hữu).</summary>
    [HttpDelete("views/{id:guid}")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> DeleteWorkspaceView(
        [FromRoute] Guid id,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.DeleteWorkspaceViewAsync(id, cancellationToken);
        return FromStudentResult(result);
    }

    // ------------------------------------------------------------------
    // BULK OPERATIONS & QUALITY CHECK
    // ------------------------------------------------------------------

    /// <summary>Phân công Sales / cán bộ xử lý hàng loạt.</summary>
    [HttpPost("bulk-assign-sales")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> BulkAssignSales(
        [FromBody] BulkAssignSalesRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.BulkAssignSalesAsync(request, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Cập nhật trạng thái hàng loạt (Active/Inactive).</summary>
    [HttpPost("bulk-status")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> BulkUpdateStatus(
        [FromBody] BulkUpdateStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.BulkUpdateStatusAsync(request, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Kiểm tra chất lượng dữ liệu hàng loạt (trả về điểm đầy đủ, thiếu trường, bất thường, trùng lặp).</summary>
    [HttpPost("bulk-quality-check")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> BulkQualityCheck(
        [FromBody] BulkQualityCheckRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _readService.CheckQualityAsync(request, cancellationToken);
        return ApiOk(result);
    }

    // ------------------------------------------------------------------
    // EXCEL IMPORT / EXPORT MANAGEMENT
    // ------------------------------------------------------------------

    /// <summary>Xuất danh sách học viên ra tệp .xlsx hoặc .csv theo đúng scope & quyền xem PII.</summary>
    [HttpPost("export")]
    [Authorize(Policy = "Permission:student.directory.export")]
    public async Task<IActionResult> ExportStudents(
        [FromBody] StudentExportRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _transferService.ExportAsync(request, cancellationToken);
        if (!result.Success || result.Data is null)
            return FromStudentResult(result);

        return File(result.Data.Content, result.Data.ContentType, result.Data.FileName);
    }

    /// <summary>Tải tệp mẫu Excel (.xlsx) nhập danh sách học viên.</summary>
    [HttpGet("import/template")]
    [Authorize(Policy = "Permission:student.directory.import")]
    public IActionResult DownloadImportTemplate()
    {
        var bytes = _transferService.GenerateImportTemplate();
        return File(
            bytes,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "mau-nhap-hoc-vien-shd.xlsx");
    }

    /// <summary>Bước 1-2: Đọc và tự động gợi ý ánh xạ cột từ tệp .xlsx / .csv.</summary>
    [HttpPost("import/parse")]
    [Authorize(Policy = "Permission:student.directory.import")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<IActionResult> ParseImportFile(
        [FromForm] IFormFile? file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            return ApiError("VALIDATION_ERROR", "Vui lòng chọn tệp .xlsx hoặc .csv để tải lên.", StatusCodes.Status400BadRequest);

        var result = await _transferService.ParseImportFileAsync(new FormFileStudentDocumentUpload(file), cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Bước 3: Kiểm tra trước toàn bộ dữ liệu nhập & phát hiện trùng lặp phía server.</summary>
    [HttpPost("import/preview")]
    [Authorize(Policy = "Permission:student.directory.import")]
    public async Task<IActionResult> PreviewImport(
        [FromBody] StudentImportPreviewRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _transferService.PreviewImportAsync(request, cancellationToken);
        return FromStudentResult(result);
    }

    /// <summary>Bước 4-5: Lưu chính thức dữ liệu nhập vào hệ thống (partial success per row + audit).</summary>
    [HttpPost("import/commit")]
    [Authorize(Policy = "Permission:student.directory.import")]
    public async Task<IActionResult> CommitImport(
        [FromBody] StudentImportCommitRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _transferService.CommitImportAsync(request, cancellationToken);
        return FromStudentResult(result);
    }

    // ==================================================================
    // Ánh xạ mã lỗi riêng của module Student Directory sang HTTP status.
    // ApiControllerBase.FromResult chỉ biết các mã lỗi dùng chung;
    // các mã dưới đây thuộc riêng module này (contract §3.2) nên ánh xạ tại chỗ
    // để không phải sửa shared base class ảnh hưởng module khác.
    // ==================================================================

    private IActionResult FromStudentResult(Result result)
    {
        if (result.Success)
            return ApiOk(result.Message);

        return ApiError(
            result.ErrorCode ?? "BAD_REQUEST",
            result.Message ?? "Đã xảy ra lỗi.",
            StudentErrorStatus(result.ErrorCode),
            result.Details);
    }

    private IActionResult FromStudentResult<T>(Result<T> result)
    {
        if (result.Success)
            return ApiOk(result.Data, result.Message);

        return ApiError(
            result.ErrorCode ?? "BAD_REQUEST",
            result.Message ?? "Đã xảy ra lỗi.",
            StudentErrorStatus(result.ErrorCode),
            result.Details);
    }

    /// <summary>Ánh xạ ErrorCode của module Student Directory sang HTTP status code.</summary>
    private static int StudentErrorStatus(string? errorCode) => errorCode switch
    {
        "NOT_FOUND" => StatusCodes.Status404NotFound,
        "UNAUTHORIZED" => StatusCodes.Status401Unauthorized,
        "FORBIDDEN" or "UNAUTHORIZED_SCOPE" => StatusCodes.Status403Forbidden,

        // 409 - xung đột trạng thái / trùng lặp
        "CONCURRENCY_CONFLICT" => StatusCodes.Status409Conflict,
        "DUPLICATE_CODE" => StatusCodes.Status409Conflict,
        "DUPLICATE_PARTY" => StatusCodes.Status409Conflict,
        "DUPLICATE_STUDENT_ROLE" => StatusCodes.Status409Conflict,
        "DUPLICATE_BATCH_REQUEST" => StatusCodes.Status409Conflict,
        "DUPLICATE_VIEW_NAME" => StatusCodes.Status409Conflict,
        "HAS_DEPENDENT_RECORDS" => StatusCodes.Status409Conflict,

        "LEGAL_ENTITY_NOT_FOUND" => StatusCodes.Status404NotFound,

        // 400 - lỗi dữ liệu đầu vào
        "VALIDATION_ERROR" => StatusCodes.Status400BadRequest,
        "INVALID_REFERENCE_DATA" => StatusCodes.Status400BadRequest,
        "INVALID_GEOGRAPHY" => StatusCodes.Status400BadRequest,
        "INVALID_FILE" => StatusCodes.Status400BadRequest,
        "INVALID_FILE_TYPE" => StatusCodes.Status400BadRequest,
        "FILE_TOO_LARGE" => StatusCodes.Status400BadRequest,
        "EMPTY_FILE" => StatusCodes.Status400BadRequest,
        "BATCH_TOO_LARGE" => StatusCodes.Status400BadRequest,
        "BATCH_LIMIT_EXCEEDED" => StatusCodes.Status400BadRequest,
        "LIMIT_EXCEEDED" => StatusCodes.Status400BadRequest,
        "IMPORT_FAILED" => StatusCodes.Status400BadRequest,

        _ => StatusCodes.Status400BadRequest
    };
}

/// <summary>
/// Adapter từ IFormFile sang IStudentDocumentUpload để tầng Application không phụ thuộc ASP.NET.
/// </summary>
internal sealed class FormFileStudentDocumentUpload : IStudentDocumentUpload
{
    private readonly IFormFile _file;

    public FormFileStudentDocumentUpload(IFormFile file)
    {
        _file = file;
    }

    public string FileName => _file.FileName;
    public string ContentType => string.IsNullOrWhiteSpace(_file.ContentType)
        ? "application/octet-stream"
        : _file.ContentType;
    public long Length => _file.Length;

    public Stream OpenReadStream() => _file.OpenReadStream();
}
