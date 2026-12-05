using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Hộp duyệt bảng công đơn vị (TA_CORE_SPEC_V1 §5.1, ticket T35). Người duyệt là trưởng đơn vị theo quy tắc Q-UNIT-1 (TBD – owner
/// decision pending) — thường KHÔNG có quyền ta.* nào, nên các action chỉ yêu cầu đăng nhập: service chỉ cho người được giao hoặc
/// người có <c>ta.timecard.approve</c> tại pháp nhân của kỳ, thủ tục đọc lọc theo cùng điều kiện (danh sách lý do và test tương ứng:
/// <c>ControllerActionPolicyGuardTests.SignedInOnlyByDesign</c>).
/// </summary>
[Route("api/v1/me/ta/timecard-approvals")]
[Authorize]
public class MyTaTimecardApprovalsController : ApiControllerBase
{
    private readonly ITaPeriodApprovalViewService _view;
    private readonly ITaPeriodApprovalService _write;

    public MyTaTimecardApprovalsController(ITaPeriodApprovalViewService view, ITaPeriodApprovalService write)
    {
        _view = view;
        _write = write;
    }

    /// <summary>Bảng công đơn vị đang chờ người đăng nhập duyệt.</summary>
    [HttpGet]
    public async Task<IActionResult> GetMyTimecardApprovals(CancellationToken ct)
        => FromResult(await _view.GetInboxAsync(ct));

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetTimecardApproval(Guid id, CancellationToken ct)
        => FromResult(await _view.GetByIdAsync(id, ct));

    /// <summary>Tổng công trong kỳ của từng nhân viên thuộc đơn vị.</summary>
    [HttpGet("{id:guid}/employees")]
    public async Task<IActionResult> GetTimecardApprovalEmployees(Guid id, CancellationToken ct)
        => FromResult(await _view.GetEmployeesAsync(id, ct));

    [HttpPost("{id:guid}/approve")]
    public async Task<IActionResult> ApproveTimecard(Guid id, [FromBody] TaPeriodApprovalDecisionRequest r, CancellationToken ct)
        => FromResult(await _write.ApproveAsync(id, r, ct)); // Kiểm tra đầu vào: TaPeriodApprovalDecisionRequestValidator

    /// <summary>Từ chối — bắt buộc có lý do.</summary>
    [HttpPost("{id:guid}/reject")]
    public async Task<IActionResult> RejectTimecard(Guid id, [FromBody] TaPeriodApprovalDecisionRequest r, CancellationToken ct)
        => FromResult(await _write.RejectAsync(id, r, ct)); // Kiểm tra đầu vào: TaPeriodApprovalDecisionRequestValidator
}
