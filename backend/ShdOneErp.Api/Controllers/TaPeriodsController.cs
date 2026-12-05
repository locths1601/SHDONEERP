using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Kỳ công (TA_CORE_SPEC_V1 §5.1, §7 — Kỳ; gói TA-5, ticket T30): danh sách, kỳ đề xuất, tạo kỳ, chuyển trạng thái
/// (mở xác nhận → quản lý duyệt → khóa; mở lại có lý do).
/// Đọc cần <c>ta.timecard.view</c> (Q-PERM-1, TBD – default applied); mọi thao tác ghi cần <c>ta.period.manage</c>.
/// Policy của endpoint chỉ là cổng ngoài; pháp nhân được kiểm tra lại ở tầng service và stored procedure.
/// </summary>
[Route("api/v1/ta/periods")]
[Authorize]
public class TaPeriodsController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.timecard.view";
    private const string ManagePolicy = "Permission:ta.period.manage";

    private readonly ITaPeriodViewService _view;
    private readonly ITaPeriodWriteService _write;

    public TaPeriodsController(ITaPeriodViewService view, ITaPeriodWriteService write)
    {
        _view = view;
        _write = write;
    }

    /// <summary>Kỳ công của các pháp nhân người dùng được xem bảng công; mặc định kỳ mới nhất trước.</summary>
    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPaged([FromQuery] TaPeriodQuery q, CancellationToken ct)
        => FromResult(await _view.GetPagedAsync(q, ct)); // Kiểm tra đầu vào: TaPeriodQueryValidator

    [HttpGet("{id:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
        => FromResult(await _view.GetByIdAsync(id, ct));

    /// <summary>Kỳ kế tiếp đề xuất cho form tạo kỳ (theo ngày bắt đầu kỳ của pháp nhân và kỳ muộn nhất đã có).</summary>
    [HttpGet("proposal")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> GetProposal([FromQuery] Guid legalEntityId, CancellationToken ct)
        => FromResult(await _view.GetProposalAsync(legalEntityId, ct));

    [HttpPost]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Create([FromBody] CreateTaPeriodRequest r, CancellationToken ct)
        => FromResult(await _write.CreateAsync(r, ct)); // Kiểm tra đầu vào: CreateTaPeriodRequestValidator

    /// <summary>Chuyển trạng thái kỳ; mở lại kỳ đã khóa = <c>toStatus: "Open"</c> kèm <c>reason</c>.</summary>
    [HttpPost("{id:guid}/transition")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Transition(Guid id, [FromBody] TransitionTaPeriodRequest r, CancellationToken ct)
        => FromResult(await _write.TransitionAsync(id, r, ct)); // Kiểm tra đầu vào: TransitionTaPeriodRequestValidator
}
