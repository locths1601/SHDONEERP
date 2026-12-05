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
    private readonly ITaMissionRequestReadService _missionRead;
    private readonly ITaMissionRequestService _missionWrite;
    private readonly ITaMyRequestReadService _mine;
    private readonly ITaOtRequestReadService _otRead;
    private readonly ITaOtRequestService _otWrite;
    private readonly ITaExplanationReadService _explanationRead;
    private readonly ITaExplanationService _explanationWrite;
    private readonly ITaLateEarlyRequestReadService _lateEarlyRead;
    private readonly ITaLateEarlyRequestService _lateEarlyWrite;

    public MyTaRequestsController(ITaLeaveRequestReadService leaveRead, ITaLeaveRequestService leaveWrite, ITaRequestInboxReadService inbox,
        ITaRequestAttachmentService attachments, ITaMissionRequestReadService missionRead, ITaMissionRequestService missionWrite, ITaMyRequestReadService mine,
        ITaOtRequestReadService otRead, ITaOtRequestService otWrite, ITaExplanationReadService explanationRead, ITaExplanationService explanationWrite,
        ITaLateEarlyRequestReadService lateEarlyRead, ITaLateEarlyRequestService lateEarlyWrite)
    {
        _lateEarlyRead = lateEarlyRead;
        _lateEarlyWrite = lateEarlyWrite;
        _explanationRead = explanationRead;
        _explanationWrite = explanationWrite;
        _leaveRead = leaveRead;
        _leaveWrite = leaveWrite;
        _inbox = inbox;
        _attachments = attachments;
        _missionRead = missionRead;
        _missionWrite = missionWrite;
        _mine = mine;
        _otRead = otRead;
        _otWrite = otWrite;
    }

    // ---------------------------------------------------------------- Đơn của tôi (mọi loại đơn)

    /// <summary>Đơn TA của chính người đăng nhập — mọi loại đơn chung một danh sách, lọc theo <c>requestType</c>.</summary>
    [HttpGet("requests")]
    public async Task<IActionResult> GetMyRequests([FromQuery] MyTaRequestQuery q, CancellationToken ct)
        => ApiOk(await _mine.GetMineAsync(q, ct));

    /// <summary>Tệp đính kèm của một đơn: chủ đơn, người duyệt được giao hoặc người có quyền duyệt thay mới thấy.</summary>
    [HttpGet("requests/{requestType}/{id:guid}/attachments")]
    public async Task<IActionResult> GetRequestAttachments(string requestType, Guid id, CancellationToken ct)
        => TaRequestTypes.Find(requestType) is { } type
            ? ApiOk(await _attachments.ListAsync(type, id, TaRequestActor.Self, ct))
            : ApiError("NOT_FOUND", "Loại đơn không hợp lệ.", StatusCodes.Status404NotFound);

    [HttpGet("requests/{requestType}/{id:guid}/attachments/{documentId:guid}")]
    public async Task<IActionResult> DownloadRequestAttachment(string requestType, Guid id, Guid documentId, CancellationToken ct)
    {
        if (TaRequestTypes.Find(requestType) is not { } type) return ApiError("NOT_FOUND", "Loại đơn không hợp lệ.", StatusCodes.Status404NotFound);
        var file = await _attachments.OpenAsync(type, id, documentId, TaRequestActor.Self, ct);
        return file.Success ? File(file.Data!.Content, file.Data.ContentType, file.Data.FileName) : FromResult(file);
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

    // ---------------------------------------------------------------- Đơn công tác của tôi

    /// <summary>Chi tiết đơn công tác: chủ đơn, người duyệt được giao hoặc người có quyền duyệt thay mới xem được.</summary>
    [HttpGet("mission-requests/{id:guid}")]
    public async Task<IActionResult> GetMissionRequest(Guid id, CancellationToken ct)
    {
        var detail = await _missionRead.GetByIdAsync(id, TaRequestActor.Self, ct);
        return detail == null ? ApiError("NOT_FOUND", "Không tìm thấy đơn công tác.", StatusCodes.Status404NotFound) : ApiOk(detail);
    }

    [HttpPost("mission-requests")]
    public async Task<IActionResult> CreateMyMissionRequest([FromBody] CreateMyTaMissionRequestRequest r, CancellationToken ct)
    {
        var result = await _missionWrite.CreateMineAsync(r, ct);
        return result.Success ? ApiCreated($"/api/v1/me/ta/mission-requests/{result.Data!.Id}", result.Data, result.Message) : FromResult(result);
    }

    [HttpPost("mission-requests/{id:guid}/submit")]
    public async Task<IActionResult> SubmitMyMissionRequest(Guid id, [FromBody] TaRequestSubmitRequest r, CancellationToken ct)
        => FromResult(await _missionWrite.SubmitAsync(id, TaRequestActor.Self, r, ct));

    [HttpPost("mission-requests/{id:guid}/cancel")]
    public async Task<IActionResult> CancelMyMissionRequest(Guid id, [FromBody] TaRequestCancelRequest r, CancellationToken ct)
        => FromResult(await _missionWrite.CancelAsync(id, TaRequestActor.Self, r, ct));

    // ---------------------------------------------------------------- Đơn làm thêm giờ của tôi

    /// <summary>Lựa chọn khi lập đơn OT cho chính mình: nghỉ bù có bật không, được đăng ký bổ sung tới ngày nào.</summary>
    [HttpGet("ot-request-options")]
    public async Task<IActionResult> GetMyOtRequestOptions(CancellationToken ct)
        => ApiOk(await _otRead.GetOptionsAsync(null, ct));

    /// <summary>Chi tiết đơn OT (kèm lũy kế tháng): chủ đơn, người duyệt được giao hoặc người có quyền duyệt thay mới xem được.</summary>
    [HttpGet("ot-requests/{id:guid}")]
    public async Task<IActionResult> GetOtRequest(Guid id, CancellationToken ct)
    {
        var detail = await _otRead.GetByIdAsync(id, TaRequestActor.Self, ct);
        return detail == null ? ApiError("NOT_FOUND", "Không tìm thấy đơn làm thêm giờ.", StatusCodes.Status404NotFound) : ApiOk(detail);
    }

    [HttpPost("ot-requests")]
    public async Task<IActionResult> CreateMyOtRequest([FromBody] CreateMyTaOtRequestRequest r, CancellationToken ct)
    {
        var result = await _otWrite.CreateMineAsync(r, ct);
        return result.Success ? ApiCreated($"/api/v1/me/ta/ot-requests/{result.Data!.Id}", result.Data, result.Message) : FromResult(result);
    }

    [HttpPost("ot-requests/{id:guid}/submit")]
    public async Task<IActionResult> SubmitMyOtRequest(Guid id, [FromBody] TaRequestSubmitRequest r, CancellationToken ct)
        => FromResult(await _otWrite.SubmitAsync(id, TaRequestActor.Self, r, ct));

    [HttpPost("ot-requests/{id:guid}/cancel")]
    public async Task<IActionResult> CancelMyOtRequest(Guid id, [FromBody] TaRequestCancelRequest r, CancellationToken ct)
        => FromResult(await _otWrite.CancelAsync(id, TaRequestActor.Self, r, ct));

    // ---------------------------------------------------------------- Đơn giải trình công của tôi

    /// <summary>Chi tiết đơn giải trình (kèm log do đơn tạo): chủ đơn, người duyệt được giao hoặc người có quyền duyệt thay mới xem được.</summary>
    [HttpGet("explanations/{id:guid}")]
    public async Task<IActionResult> GetExplanation(Guid id, CancellationToken ct)
    {
        var detail = await _explanationRead.GetByIdAsync(id, TaRequestActor.Self, ct);
        return detail == null ? ApiError("NOT_FOUND", "Không tìm thấy đơn giải trình.", StatusCodes.Status404NotFound) : ApiOk(detail);
    }

    [HttpPost("explanations")]
    public async Task<IActionResult> CreateMyExplanation([FromBody] CreateMyTaExplanationRequest r, CancellationToken ct)
    {
        var result = await _explanationWrite.CreateMineAsync(r, ct);
        return result.Success ? ApiCreated($"/api/v1/me/ta/explanations/{result.Data!.Id}", result.Data, result.Message) : FromResult(result);
    }

    [HttpPost("explanations/{id:guid}/submit")]
    public async Task<IActionResult> SubmitMyExplanation(Guid id, [FromBody] TaRequestSubmitRequest r, CancellationToken ct)
        => FromResult(await _explanationWrite.SubmitAsync(id, TaRequestActor.Self, r, ct));

    [HttpPost("explanations/{id:guid}/cancel")]
    public async Task<IActionResult> CancelMyExplanation(Guid id, [FromBody] TaRequestCancelRequest r, CancellationToken ct)
        => FromResult(await _explanationWrite.CancelAsync(id, TaRequestActor.Self, r, ct));

    // ---------------------------------------------------------------- Đơn vào trễ / ra sớm của tôi

    /// <summary>Chi tiết đơn vào trễ / ra sớm: chủ đơn, người duyệt được giao hoặc người có quyền duyệt thay mới xem được.</summary>
    [HttpGet("late-early-requests/{id:guid}")]
    public async Task<IActionResult> GetLateEarlyRequest(Guid id, CancellationToken ct)
    {
        var detail = await _lateEarlyRead.GetByIdAsync(id, TaRequestActor.Self, ct);
        return detail == null ? ApiError("NOT_FOUND", "Không tìm thấy đơn vào trễ / ra sớm.", StatusCodes.Status404NotFound) : ApiOk(detail);
    }

    [HttpPost("late-early-requests")]
    public async Task<IActionResult> CreateMyLateEarlyRequest([FromBody] CreateMyTaLateEarlyRequestRequest r, CancellationToken ct)
    {
        var result = await _lateEarlyWrite.CreateMineAsync(r, ct);
        return result.Success ? ApiCreated($"/api/v1/me/ta/late-early-requests/{result.Data!.Id}", result.Data, result.Message) : FromResult(result);
    }

    [HttpPost("late-early-requests/{id:guid}/submit")]
    public async Task<IActionResult> SubmitMyLateEarlyRequest(Guid id, [FromBody] TaRequestSubmitRequest r, CancellationToken ct)
        => FromResult(await _lateEarlyWrite.SubmitAsync(id, TaRequestActor.Self, r, ct));

    [HttpPost("late-early-requests/{id:guid}/cancel")]
    public async Task<IActionResult> CancelMyLateEarlyRequest(Guid id, [FromBody] TaRequestCancelRequest r, CancellationToken ct)
        => FromResult(await _lateEarlyWrite.CancelAsync(id, TaRequestActor.Self, r, ct));

    // ---------------------------------------------------------------- Chờ tôi duyệt

    /// <summary>Đơn TA đang chờ người đăng nhập duyệt (mọi loại đơn) — tab TA của màn "Chờ tôi duyệt".</summary>
    [HttpGet("approvals")]
    public async Task<IActionResult> GetMyApprovals([FromQuery] string? requestType, CancellationToken ct)
        => ApiOk(await _inbox.GetInboxAsync(requestType, ct));

    [HttpPost("approvals/leave-requests/{id:guid}/approve")]
    public async Task<IActionResult> ApproveLeaveRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _leaveWrite.ApproveAsync(id, r, ct));

    [HttpPost("approvals/leave-requests/{id:guid}/reject")]
    public async Task<IActionResult> RejectLeaveRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _leaveWrite.RejectAsync(id, r, ct));

    [HttpPost("approvals/mission-requests/{id:guid}/approve")]
    public async Task<IActionResult> ApproveMissionRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _missionWrite.ApproveAsync(id, r, ct));

    [HttpPost("approvals/mission-requests/{id:guid}/reject")]
    public async Task<IActionResult> RejectMissionRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _missionWrite.RejectAsync(id, r, ct));

    [HttpPost("approvals/ot-requests/{id:guid}/approve")]
    public async Task<IActionResult> ApproveOtRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _otWrite.ApproveAsync(id, r, ct));

    [HttpPost("approvals/ot-requests/{id:guid}/reject")]
    public async Task<IActionResult> RejectOtRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _otWrite.RejectAsync(id, r, ct));

    /// <summary>Người duyệt được giao duyệt đơn giải trình: tạo log chấm công nguồn Explanation cùng transaction với việc đổi trạng thái.</summary>
    [HttpPost("approvals/explanations/{id:guid}/approve")]
    public async Task<IActionResult> ApproveExplanation(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _explanationWrite.ApproveAsync(id, r, ct));

    [HttpPost("approvals/explanations/{id:guid}/reject")]
    public async Task<IActionResult> RejectExplanation(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _explanationWrite.RejectAsync(id, r, ct));

    [HttpPost("approvals/late-early-requests/{id:guid}/approve")]
    public async Task<IActionResult> ApproveLateEarlyRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _lateEarlyWrite.ApproveAsync(id, r, ct));

    [HttpPost("approvals/late-early-requests/{id:guid}/reject")]
    public async Task<IActionResult> RejectLateEarlyRequest(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _lateEarlyWrite.RejectAsync(id, r, ct));
}
