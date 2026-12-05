using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;
using ShdOneErp.Application.Modules.AdmissionVisa.Interfaces;
using ShdOneErp.Application.Modules.AdmissionVisa.Validators;

namespace ShdOneErp.Api.Controllers;

[ApiController]
[Authorize]
public class ChecklistsController : ApiControllerBase
{
    private const string UnauthenticatedMessage = "Người dùng chưa xác thực.";

    private readonly IChecklistReadService _readService;
    private readonly IChecklistWriteService _writeService;
    private readonly ICurrentUser _currentUser;

    public ChecklistsController(
        IChecklistReadService readService,
        IChecklistWriteService writeService,
        ICurrentUser currentUser)
    {
        _readService = readService;
        _writeService = writeService;
        _currentUser = currentUser;
    }

    /// <summary>Fail closed: không có UserId hợp lệ thì không gọi service (không dùng Guid.Empty).</summary>
    private bool TryGetCurrentUserId(out Guid userId)
    {
        userId = _currentUser.UserId ?? Guid.Empty;
        return userId != Guid.Empty;
    }

    private IActionResult Unauthenticated() =>
        ApiError("UNAUTHORIZED", UnauthenticatedMessage, StatusCodes.Status401Unauthorized);

    /// <summary>
    /// Lấy danh sách hạng mục checklist tài liệu của hồ sơ tuyển sinh
    /// </summary>
    [HttpGet("api/v1/admissions/applications/{applicationId:guid}/checklist")]
    [Authorize(Policy = "Permission:admission.dossier.view")]
    public async Task<IActionResult> GetChecklist([FromRoute] Guid applicationId, CancellationToken cancellationToken)
    {
        if (!TryGetCurrentUserId(out var currentUserId)) return Unauthenticated();
        var items = await _readService.GetChecklistByApplicationIdAsync(applicationId, currentUserId, cancellationToken);
        return ApiOk(items);
    }

    /// <summary>
    /// Thêm một hạng mục tài liệu tùy chỉnh vào hồ sơ tuyển sinh
    /// </summary>
    [HttpPost("api/v1/admissions/applications/{applicationId:guid}/checklist")]
    [Authorize(Policy = "Permission:admission.dossier.upload")]
    public async Task<IActionResult> AddChecklistItem(
        [FromRoute] Guid applicationId,
        [FromBody] AddChecklistItemRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetCurrentUserId(out var currentUserId)) return Unauthenticated();
        var result = await _writeService.AddChecklistItemAsync(applicationId, request, currentUserId, cancellationToken);
        if (!result.Success)
            return FromResult(result);

        return ApiCreated($"/api/v1/admissions/applications/{applicationId}/checklist/{result.Data}", new { id = result.Data }, result.Message);
    }

    /// <summary>
    /// Thẩm định và xác nhận hợp lệ hạng mục tài liệu (Verified)
    /// </summary>
    [HttpPost("api/v1/admissions/applications/{applicationId:guid}/checklist/{itemId:guid}/verify")]
    [Authorize(Policy = "Permission:admission.dossier.verify")]
    public async Task<IActionResult> VerifyItem(
        [FromRoute] Guid applicationId,
        [FromRoute] Guid itemId,
        [FromBody] VerifyChecklistItemRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetCurrentUserId(out var currentUserId)) return Unauthenticated();
        var result = await _writeService.VerifyChecklistItemAsync(itemId, request, currentUserId, cancellationToken);
        return FromResult(result);
    }

    /// <summary>
    /// Thẩm định và từ chối hạng mục tài liệu (kèm lý do bổ sung/sửa đổi)
    /// </summary>
    [HttpPost("api/v1/admissions/applications/{applicationId:guid}/checklist/{itemId:guid}/reject")]
    [Authorize(Policy = "Permission:admission.dossier.verify")]
    public async Task<IActionResult> RejectItem(
        [FromRoute] Guid applicationId,
        [FromRoute] Guid itemId,
        [FromBody] RejectChecklistItemRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetCurrentUserId(out var currentUserId)) return Unauthenticated();
        var result = await _writeService.RejectChecklistItemAsync(itemId, request, currentUserId, cancellationToken);
        return FromResult(result);
    }

    /// <summary>
    /// Đặt lại trạng thái hạng mục tài liệu về Chờ bổ sung (Pending).
    /// Body tuỳ chọn { rowVersion } — nếu gửi thì phải khớp (409 khi lệch).
    /// </summary>
    [HttpPost("api/v1/admissions/applications/{applicationId:guid}/checklist/{itemId:guid}/reset")]
    [Authorize(Policy = "Permission:admission.dossier.upload")]
    public async Task<IActionResult> ResetItem(
        [FromRoute] Guid applicationId,
        [FromRoute] Guid itemId,
        [FromBody(EmptyBodyBehavior = Microsoft.AspNetCore.Mvc.ModelBinding.EmptyBodyBehavior.Allow)] ResetChecklistItemRequest? request,
        CancellationToken cancellationToken)
    {
        if (!TryGetCurrentUserId(out var currentUserId)) return Unauthenticated();
        var result = await _writeService.ResetChecklistItemAsync(itemId, request, currentUserId, cancellationToken);
        return FromResult(result);
    }

    /// <summary>
    /// Tải lên tập tin tài liệu số hóa và gắn vào hạng mục hồ sơ tuyển sinh.
    /// Thứ tự kiểm tra (service): quyền + phạm vi → hạng mục thuộc hồ sơ → định dạng/MIME/chữ ký → lưu → liên kết.
    /// </summary>
    [HttpPost("api/v1/admissions/applications/{applicationId:guid}/checklist/{itemId:guid}/upload")]
    [Authorize(Policy = "Permission:admission.dossier.upload")]
    [RequestSizeLimit(ChecklistFileValidator.MaxFileSizeBytes + 1024 * 1024)] // tối đa 1 tệp + overhead multipart
    public async Task<IActionResult> UploadDocument(
        [FromRoute] Guid applicationId,
        [FromRoute] Guid itemId,
        IFormFile file,
        CancellationToken cancellationToken)
    {
        if (!TryGetCurrentUserId(out _)) return Unauthenticated();

        if (file == null || file.Length == 0)
        {
            return ApiError("EMPTY_FILE", "Vui lòng chọn tập tin hợp lệ.", StatusCodes.Status400BadRequest);
        }

        var result = await _writeService.UploadChecklistDocumentAsync(
            applicationId, itemId, new FormFileStudentDocumentUpload(file), cancellationToken);
        if (!result.Success || result.Data == null)
            return FromResult(result);

        return ApiCreated($"/api/v1/admissions/documents/{result.Data.DocumentId}/download", new
        {
            documentId = result.Data.DocumentId,
            linkId = result.Data.LinkId,
            fileName = result.Data.FileName,
            fileSize = result.Data.FileSize,
            sha256 = result.Data.Sha256
        }, result.Message);
    }

    /// <summary>
    /// Tải xuống tập tin tài liệu đã được cấp quyền bảo mật.
    /// Không tồn tại hoặc không có quyền đều trả 403 (không lộ sự tồn tại của tài liệu).
    /// </summary>
    [HttpGet("api/v1/admissions/documents/{documentId:guid}/download")]
    [Authorize(Policy = "Permission:admission.dossier.view")]
    public async Task<IActionResult> DownloadDocument([FromRoute] Guid documentId, CancellationToken cancellationToken)
    {
        if (!TryGetCurrentUserId(out _)) return Unauthenticated();

        var download = await _writeService.OpenChecklistDocumentAsync(documentId, cancellationToken);
        if (download == null)
        {
            return ApiError("FORBIDDEN", "Bạn không có quyền truy cập tài liệu này.", StatusCodes.Status403Forbidden);
        }

        Response.Headers.Append("Cache-Control", "private, no-store");
        return File(download.Content, download.ContentType, download.FileName);
    }
}
