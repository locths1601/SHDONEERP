using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Đơn từ TA — tự phục vụ (TA_CORE_SPEC_V1 §6): nhân viên lập / gửi / hủy đơn của CHÍNH MÌNH và người duyệt xử lý đơn
/// được giao. Không cần quyền <c>ta.*</c>: chỉ cần đăng nhập; service suy ra nhân viên từ tài khoản và nhân duyệt
/// kiểm "đúng người được giao hoặc có quyền duyệt thay". Không endpoint nào ở đây nhận mã nhân viên.
/// </summary>
[Route("api/v1/me/ta")]
[Authorize]
public class MyTaRequestsController : ApiControllerBase
{
    private readonly ITaLeaveRequestReadService _leaveRead;
    private readonly ITaLeaveRequestService _leaveWrite;
    private readonly ITaRequestInboxReadService _inbox;
    private readonly ITaRequestAttachmentService _attachments;

    public MyTaRequestsController(ITaLeaveRequestReadService leaveRead, ITaLeaveRequestService leaveWrite, ITaRequestInboxReadService inbox,
        ITaRequestAttachmentService attachments)
    {
        _leaveRead = leaveRead;
        _leaveWrite = leaveWrite;
        _inbox = inbox;
        _attachments = attachments;
    }

    // ---------------------------------------------------------------- Đơn nghỉ của tôi

    [HttpGet("leave-requests")]
    public async Task<IActionResult> GetMyLeaveRequests([FromQuery] MyTaLeaveRequestQuery q, CancellationToken ct)
        => ApiOk(await _leaveRead.GetMineAsync(q, ct));

    /// <summary>Chi tiết đơn nghỉ: chủ đơn, người duyệt được giao hoặc người có quyền duyệt thay mới xem được.</summary>
    [HttpGet("leave-requests/{id:guid}")]
    public async Task<IActionResult> GetLeaveRequest(Guid id, CancellationToken ct)
    {
        var detail = await _leaveRead.GetByIdAsync(id, TaRequestActor.Self, ct);
        return detail == null ? ApiError("NOT_FOUND", "Không tìm thấy đơn nghỉ.", StatusCodes.Status404NotFound) : ApiOk(detail);
    }

    [HttpGet("leave-type-options")]
    public async Task<IActionResult> GetMyLeaveTypeOptions(CancellationToken ct)
        => ApiOk(await _leaveRead.GetLeaveTypeOptionsAsync(null, ct));

    [HttpPost("leave-requests")]
    public async Task<IActionResult> CreateMyLeaveRequest([FromBody] CreateMyTaLeaveRequestRequest r, CancellationToken ct)
    {
        var result = await _leaveWrite.CreateMineAsync(r, ct);
        return result.Success ? ApiCreated($"/api/v1/me/ta/leave-requests/{result.Data!.Id}", result.Data, result.Message) : FromResult(result);
    }

    [HttpPost("leave-requests/{id:guid}/submit")]
    public async Task<IActionResult> SubmitMyLeaveRequest(Guid id, [FromBody] TaRequestSubmitRequest r, CancellationToken ct)
        => FromResult(await _leaveWrite.SubmitAsync(id, TaRequestActor.Self, r, ct));

    [HttpPost("leave-requests/{id:guid}/cancel")]
    public async Task<IActionResult> CancelMyLeaveRequest(Guid id, [FromBody] TaRequestCancelRequest r, CancellationToken ct)
        => FromResult(await _leaveWrite.CancelAsync(id, TaRequestActor.Self, r, ct));

    /// <summary>Tải tệp đính kèm cho đơn sắp lập (multipart, field "file"); trả mã tài liệu để gửi kèm đơn.</summary>
    [HttpPost("request-attachments")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> UploadMyAttachment(IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _attachments.UploadAsync(TaRequestTypes.Leave, TaRequestActor.Self, null, new TaFormFileUpload(file), ct));

    // ---------------------------------------------------------------- Chờ tôi duyệt

    /// <summary>Đơn TA đang chờ người đăng nhập duyệt (mọi loại đơn) — tab TA của màn "Chờ tôi duyệt".</summary>
    [HttpGet("approvals")]
    public async Task<IActionResult> GetMyApprovals(CancellationToken ct)
        => ApiOk(await _inbox.GetInboxAsync(ct));

    [HttpPost("approvals/leave-requests/{id:guid}/approve")]
    public async Task<IActionResult> ApproveLeaveRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _leaveWrite.ApproveAsync(id, r, ct));

    [HttpPost("approvals/leave-requests/{id:guid}/reject")]
    public async Task<IActionResult> RejectLeaveRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _leaveWrite.RejectAsync(id, r, ct));
}
