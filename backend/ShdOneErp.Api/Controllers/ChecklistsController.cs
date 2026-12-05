using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.AdmissionVisa.Interfaces;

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

    // PO-2 (06/12/2026): checklist 9 mục gắn từng hồ sơ du học chỉ còn để tra cứu. Các API ghi (thêm hạng mục,
    // thẩm định, từ chối, đặt lại, tải file) đã gỡ; giấy tờ được theo dõi ở checklist theo mẫu của học viên
    // (/api/v1/students/{partyId}/checklist). Đọc danh sách và tải file đã nộp vẫn giữ.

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
