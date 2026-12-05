using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Bảng công (TA_CORE_SPEC_V1 §7 — Bảng công, gói TA-3): xem ngày công của một nhân viên, HR tính lại.
/// Policy của endpoint chỉ là cổng ngoài; phạm vi pháp nhân được kiểm tra lại ở tầng service / stored procedure.
/// </summary>
[Route("api/v1/ta/timecards")]
[Authorize]
public class TaTimecardController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.timecard.view";
    private const string ManagePolicy = "Permission:ta.timecard.manage";

    private readonly ITaTimecardReadService _read;
    private readonly ITaTimecardCalculationService _calculation;

    public TaTimecardController(ITaTimecardReadService read, ITaTimecardCalculationService calculation)
    {
        _read = read;
        _calculation = calculation;
    }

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
