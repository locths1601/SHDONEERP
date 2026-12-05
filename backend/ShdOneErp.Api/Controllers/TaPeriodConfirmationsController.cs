using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Xác nhận công của một kỳ — phía HR (TA_CORE_SPEC_V1 §5.1, ticket T34): tiến độ, danh sách từng nhân viên, xử lý khiếu nại. Mọi action
/// cần <c>ta.period.manage</c>; pháp nhân của kỳ được kiểm lại ở tầng service và stored procedure. Nhân viên trả lời ở
/// <see cref="MyTaPeriodConfirmationsController"/>.
/// </summary>
[Route("api/v1/ta/periods")]
[Authorize]
public class TaPeriodConfirmationsController : ApiControllerBase
{
    private const string ManagePolicy = "Permission:ta.period.manage";

    private readonly ITaPeriodConfirmationViewService _view;
    private readonly ITaPeriodConfirmationService _write;

    public TaPeriodConfirmationsController(ITaPeriodConfirmationViewService view, ITaPeriodConfirmationService write)
    {
        _view = view;
        _write = write;
    }

    /// <summary>Tiến độ xác nhận: số nhân viên theo trạng thái, hạn, nhân viên có ngày công mà chưa có dòng xác nhận.</summary>
    [HttpGet("{periodId:guid}/confirmations/summary")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> GetPeriodConfirmationSummary(Guid periodId, CancellationToken ct)
        => FromResult(await _view.GetSummaryAsync(periodId, ct));

    [HttpGet("{periodId:guid}/confirmations")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> GetPeriodConfirmations(Guid periodId, [FromQuery] TaPeriodConfirmationQuery query, CancellationToken ct)
        => FromResult(await _view.GetPagedAsync(periodId, query, ct));

    /// <summary>Xử lý một khiếu nại — ghi chú bắt buộc.</summary>
    [HttpPost("confirmations/{id:guid}/resolve")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> ResolvePeriodConfirmation(Guid id, [FromBody] ResolveTaConfirmationRequest r, CancellationToken ct)
        => FromResult(await _write.ResolveAsync(id, r, ct)); // Kiểm tra đầu vào: ResolveTaConfirmationRequestValidator
}
