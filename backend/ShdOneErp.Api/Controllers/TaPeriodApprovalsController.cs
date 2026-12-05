using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Bảng công đơn vị của một kỳ — phía HR (TA_CORE_SPEC_V1 §5.1, ticket T35): xem các đơn vị duyệt của kỳ, cập nhật đơn vị duyệt
/// khi có nhân viên mới có ngày công trong kỳ, gửi duyệt lại đơn vị bị từ chối. Quyết định duyệt / từ chối của người duyệt nằm ở
/// <see cref="MyTaTimecardApprovalsController"/>. Pháp nhân của kỳ được kiểm lại ở tầng service và stored procedure.
/// </summary>
[Route("api/v1/ta/periods")]
[Authorize]
public class TaPeriodApprovalsController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.timecard.view";
    private const string ManagePolicy = "Permission:ta.period.manage";

    private readonly ITaPeriodApprovalViewService _view;
    private readonly ITaPeriodApprovalService _write;

    public TaPeriodApprovalsController(ITaPeriodApprovalViewService view, ITaPeriodApprovalService write)
    {
        _view = view;
        _write = write;
    }

    /// <summary>Các đơn vị duyệt của kỳ (trạng thái, người được giao, số nhân viên, số lần về chờ duyệt).</summary>
    [HttpGet("{periodId:guid}/approvals")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPeriodApprovals(Guid periodId, CancellationToken ct)
        => FromResult(await _view.GetByPeriodAsync(periodId, ct));

    /// <summary>Đưa nhân viên có ngày công trong kỳ mà chưa thuộc đơn vị duyệt nào vào đơn vị của họ (kỳ đang ở bước quản lý duyệt).</summary>
    [HttpPost("{periodId:guid}/approvals/sync")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> SyncPeriodApprovals(Guid periodId, CancellationToken ct)
        => FromResult(await _write.SyncAsync(periodId, ct));

    /// <summary>Gửi duyệt lại một đơn vị bị từ chối (sau khi đã xử lý lý do từ chối).</summary>
    [HttpPost("approvals/{id:guid}/resubmit")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> ResubmitPeriodApproval(Guid id, [FromBody] TaPeriodApprovalResubmitRequest r, CancellationToken ct)
        => FromResult(await _write.ResubmitAsync(id, r, ct)); // Kiểm tra đầu vào: TaPeriodApprovalResubmitRequestValidator
}
