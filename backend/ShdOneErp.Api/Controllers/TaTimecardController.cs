using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Bảng công (TA_CORE_SPEC_V1 §7 — Bảng công, gói TA-3): lưới tháng nhân viên × ngày, chi tiết một ngày, ngày công của một
/// nhân viên, HR tính lại.
/// Policy của endpoint chỉ là cổng ngoài; phạm vi pháp nhân được kiểm tra lại ở tầng service / stored procedure.
/// </summary>
[Route("api/v1/ta/timecards")]
[Authorize]
public class TaTimecardController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.timecard.view";
    private const string ManagePolicy = "Permission:ta.timecard.manage";

    private readonly ITaTimecardReadService _read;
    private readonly ITaTimecardViewService _view;
    private readonly ITaTimecardCalculationService _calculation;

    public TaTimecardController(ITaTimecardReadService read, ITaTimecardViewService view, ITaTimecardCalculationService calculation)
    {
        _read = read;
        _view = view;
        _calculation = calculation;
    }

    /// <summary>Lưới bảng công: phân trang theo nhân viên, mỗi dòng kèm các ngày trong khoảng (tối đa 62 ngày) và tổng.</summary>
    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetGrid([FromQuery] TaTimecardGridQuery q, CancellationToken ct)
        => FromResult(await _view.GetGridAsync(q, ct)); // Kiểm tra đầu vào: TaTimecardGridQueryValidator

    /// <summary>
    /// Chi tiết một ngày công của một nhân viên. <c>debug=true</c> kèm phần debug và cần thêm quyền <c>ta.timecard.manage</c>
    /// tại pháp nhân của ngày (kiểm tra ở tầng service — thiếu quyền trả 403).
    /// </summary>
    [HttpGet("{employeeId:guid}/{date:datetime}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDay(Guid employeeId, DateTime date, [FromQuery] bool debug = false, CancellationToken ct = default)
        => FromResult(await _view.GetDayAsync(employeeId, DateOnly.FromDateTime(date), debug, ct));

    /// <summary>Ngày công đã lưu của một nhân viên trong khoảng ngày (tối đa 62 ngày).</summary>
    [HttpGet("days")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDays([FromQuery] TaTimecardDayQuery q, CancellationToken ct)
        => ApiOk(await _read.GetDaysAsync(q, ct)); // Kiểm tra đầu vào: TaTimecardDayQueryValidator

    /// <summary>HR tính lại bảng công cho (các) nhân viên trong khoảng ngày; trả về lần chạy vừa thực hiện.</summary>
    [HttpPost("recalculate")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Recalculate([FromBody] RecalculateTaTimecardRequest r, CancellationToken ct)
        => FromResult(await _calculation.RecalculateAsync(r, ct));
}
