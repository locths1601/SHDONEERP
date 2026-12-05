using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Lịch làm việc (TA_CORE_SPEC_V1 §7 — Lịch, gói TA-1): gán lịch theo tầng, đổi ca theo ngày, lịch đã resolve.
/// </summary>
[Route("api/v1/ta/schedule")]
[Authorize]
public class TaScheduleController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.schedule.view";
    private const string EditPolicy = "Permission:ta.schedule.edit";

    private readonly ITaScheduleReadService _read;
    private readonly ITaScheduleWriteService _write;

    public TaScheduleController(ITaScheduleReadService read, ITaScheduleWriteService write)
    {
        _read = read;
        _write = write;
    }

    // ---------------------------------------------------------------- Gán lịch

    [HttpGet("assignments")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetAssignments([FromQuery] TaScheduleAssignmentQuery q, CancellationToken ct)
        => ApiOk(await _read.GetAssignmentsAsync(q, ct));

    [HttpPost("assignments")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> CreateAssignment([FromBody] CreateTaScheduleAssignmentRequest r, CancellationToken ct)
    {
        var result = await _write.CreateAssignmentAsync(r, ct);
        return result.Success
            ? ApiCreated($"/api/v1/ta/schedule/assignments/{result.Data}", new { id = result.Data }, result.Message)
            : FromResult(result);
    }

    [HttpPut("assignments/{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> UpdateAssignment(Guid id, [FromBody] UpdateTaScheduleAssignmentRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateAssignmentAsync(id, r, ct));

    [HttpDelete("assignments/{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> DeleteAssignment(Guid id, [FromQuery] string? rowVersion, CancellationToken ct)
        => FromResult(await _write.DeleteAssignmentAsync(id, rowVersion ?? string.Empty, ct));

    // ---------------------------------------------------------------- Đổi ca theo ngày

    [HttpGet("daily-overrides")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDailyOverrides([FromQuery] TaDailyOverrideQuery q, CancellationToken ct)
        => ApiOk(await _read.GetDailyOverridesAsync(q, ct));

    [HttpPost("daily-overrides/bulk")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> BulkUpsertDailyOverrides([FromBody] BulkUpsertTaDailyOverridesRequest r, CancellationToken ct)
        => FromResult(await _write.BulkUpsertDailyOverridesAsync(r, ct));

    [HttpPut("daily-overrides/{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> UpdateDailyOverride(Guid id, [FromBody] UpdateTaDailyOverrideRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateDailyOverrideAsync(id, r, ct));

    [HttpDelete("daily-overrides/{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> DeleteDailyOverride(Guid id, [FromQuery] string? rowVersion, CancellationToken ct)
        => FromResult(await _write.DeleteDailyOverrideAsync(id, rowVersion ?? string.Empty, ct));

    // ---------------------------------------------------------------- Lịch đã resolve

    /// <summary>Lịch từng ngày của 1 nhân viên (tối đa 62 ngày) — cùng logic resolve engine tính công dùng.</summary>
    [HttpGet("resolved")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetResolved([FromQuery] TaResolvedScheduleQuery q, CancellationToken ct)
        => ApiOk(await _read.GetResolvedAsync(q, ct)); // Kiểm tra đầu vào: TaResolvedScheduleQueryValidator

    // ---------------------------------------------------------------- Bảng phân ca

    /// <summary>Bảng phân ca dạng roster: mỗi dòng 1 nhân viên, mỗi ngày 1 ô (tối đa 31 ngày); phân trang theo nhân viên.</summary>
    [HttpGet("roster")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetRoster([FromQuery] TaRosterQuery q, CancellationToken ct)
        => ApiOk(await _read.GetRosterAsync(q, ct)); // Kiểm tra đầu vào: TaRosterQueryValidator
}
