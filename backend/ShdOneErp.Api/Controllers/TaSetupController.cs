using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Thiết lập chấm công (TA_CORE_SPEC_V1 §7 — Setup, gói TA-1): quy tắc log / trễ-sớm / chung, bộ hệ số OT, ca,
/// mẫu ngày, mẫu tuần, loại nghỉ, cài đặt pháp nhân. Phạm vi pháp nhân được kiểm tra ở SP (đọc) và service (ghi).
/// </summary>
[Route("api/v1/ta/setup")]
[Authorize]
public class TaSetupController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.setup.view";
    private const string ManagePolicy = "Permission:ta.setup.manage";

    private readonly ITaSetupReadService _read;
    private readonly ITaSetupWriteService _write;
    private readonly ITaShiftSimulationService _simulation;

    public TaSetupController(ITaSetupReadService read, ITaSetupWriteService write, ITaShiftSimulationService simulation)
    {
        _read = read;
        _write = write;
        _simulation = simulation;
    }

    // ---------------------------------------------------------------- Đọc

    [HttpGet(TaSetupKeys.LogRules)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLogRules([FromQuery] TaSetupListQuery q, CancellationToken ct) => ApiOk(await _read.GetLogRulesAsync(q, ct));

    [HttpGet(TaSetupKeys.LateEarlyRules)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLateEarlyRules([FromQuery] TaSetupListQuery q, CancellationToken ct) => ApiOk(await _read.GetLateEarlyRulesAsync(q, ct));

    [HttpGet(TaSetupKeys.GeneralRules)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetGeneralRules([FromQuery] TaSetupListQuery q, CancellationToken ct) => ApiOk(await _read.GetGeneralRulesAsync(q, ct));

    [HttpGet(TaSetupKeys.OtScaleSets)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetOtScaleSets([FromQuery] TaSetupListQuery q, CancellationToken ct) => ApiOk(await _read.GetOtScaleSetsAsync(q, ct));

    [HttpGet(TaSetupKeys.Shifts)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetShifts([FromQuery] TaSetupListQuery q, CancellationToken ct) => ApiOk(await _read.GetShiftsAsync(q, ct));

    [HttpGet(TaSetupKeys.DailyPatterns)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDailyPatterns([FromQuery] TaSetupListQuery q, CancellationToken ct) => ApiOk(await _read.GetDailyPatternsAsync(q, ct));

    [HttpGet(TaSetupKeys.WeeklyPatterns)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetWeeklyPatterns([FromQuery] TaSetupListQuery q, CancellationToken ct) => ApiOk(await _read.GetWeeklyPatternsAsync(q, ct));

    [HttpGet(TaSetupKeys.LeaveTypes)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLeaveTypes([FromQuery] TaSetupListQuery q, CancellationToken ct) => ApiOk(await _read.GetLeaveTypesAsync(q, ct));

    [HttpGet(TaSetupKeys.LegalEntitySettings)]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLegalEntitySettings(CancellationToken ct) => ApiOk(await _read.GetLegalEntitySettingsAsync(ct));

    // ---------------------------------------------------------------- Tạo

    [HttpPost(TaSetupKeys.LogRules)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateLogRule([FromBody] CreateTaLogRuleRequest r, CancellationToken ct)
        => Created(TaSetupKeys.LogRules, await _write.CreateLogRuleAsync(r, ct));

    [HttpPost(TaSetupKeys.LateEarlyRules)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateLateEarlyRule([FromBody] CreateTaLateEarlyRuleRequest r, CancellationToken ct)
        => Created(TaSetupKeys.LateEarlyRules, await _write.CreateLateEarlyRuleAsync(r, ct));

    [HttpPost(TaSetupKeys.GeneralRules)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateGeneralRule([FromBody] CreateTaGeneralRuleRequest r, CancellationToken ct)
        => Created(TaSetupKeys.GeneralRules, await _write.CreateGeneralRuleAsync(r, ct));

    [HttpPost(TaSetupKeys.OtScaleSets)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateOtScaleSet([FromBody] CreateTaOtScaleSetRequest r, CancellationToken ct)
        => Created(TaSetupKeys.OtScaleSets, await _write.CreateOtScaleSetAsync(r, ct));

    [HttpPost(TaSetupKeys.Shifts)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateShift([FromBody] CreateTaShiftRequest r, CancellationToken ct)
        => Created(TaSetupKeys.Shifts, await _write.CreateShiftAsync(r, ct));

    [HttpPost(TaSetupKeys.DailyPatterns)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateDailyPattern([FromBody] CreateTaDailyPatternRequest r, CancellationToken ct)
        => Created(TaSetupKeys.DailyPatterns, await _write.CreateDailyPatternAsync(r, ct));

    [HttpPost(TaSetupKeys.WeeklyPatterns)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateWeeklyPattern([FromBody] CreateTaWeeklyPatternRequest r, CancellationToken ct)
        => Created(TaSetupKeys.WeeklyPatterns, await _write.CreateWeeklyPatternAsync(r, ct));

    [HttpPost(TaSetupKeys.LeaveTypes)]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateLeaveType([FromBody] CreateTaLeaveTypeRequest r, CancellationToken ct)
        => Created(TaSetupKeys.LeaveTypes, await _write.CreateLeaveTypeAsync(r, ct));

    // ---------------------------------------------------------------- Sửa

    [HttpPut(TaSetupKeys.LogRules + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateLogRule(Guid id, [FromBody] UpdateTaLogRuleRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateLogRuleAsync(id, r, ct));

    [HttpPut(TaSetupKeys.LateEarlyRules + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateLateEarlyRule(Guid id, [FromBody] UpdateTaLateEarlyRuleRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateLateEarlyRuleAsync(id, r, ct));

    [HttpPut(TaSetupKeys.GeneralRules + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateGeneralRule(Guid id, [FromBody] UpdateTaGeneralRuleRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateGeneralRuleAsync(id, r, ct));

    [HttpPut(TaSetupKeys.OtScaleSets + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateOtScaleSet(Guid id, [FromBody] UpdateTaOtScaleSetRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateOtScaleSetAsync(id, r, ct));

    [HttpPut(TaSetupKeys.Shifts + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateShift(Guid id, [FromBody] UpdateTaShiftRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateShiftAsync(id, r, ct));

    [HttpPut(TaSetupKeys.DailyPatterns + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateDailyPattern(Guid id, [FromBody] UpdateTaDailyPatternRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateDailyPatternAsync(id, r, ct));

    [HttpPut(TaSetupKeys.WeeklyPatterns + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateWeeklyPattern(Guid id, [FromBody] UpdateTaWeeklyPatternRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateWeeklyPatternAsync(id, r, ct));

    [HttpPut(TaSetupKeys.LeaveTypes + "/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateLeaveType(Guid id, [FromBody] UpdateTaLeaveTypeRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateLeaveTypeAsync(id, r, ct));

    [HttpPut(TaSetupKeys.LegalEntitySettings + "/{legalEntityId:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> SaveLegalEntitySetting(Guid legalEntityId, [FromBody] SaveTaLegalEntitySettingRequest r, CancellationToken ct)
        => FromResult(await _write.SaveLegalEntitySettingAsync(legalEntityId, r, ct));

    // ---------------------------------------------------------------- Giả lập (chỉ đọc: POST vì đầu vào là một bộ lần chấm + đơn)

    [HttpPost(TaSetupKeys.Shifts + "/{id:guid}/simulate")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> SimulateShift(Guid id, [FromBody] TaShiftSimulationRequest r, CancellationToken ct)
    {
        var result = await _simulation.SimulateAsync(id, r, ct);
        return result.ErrorCode == TaShiftSimulation.NotFound
            ? ApiError(result.ErrorCode, result.Message ?? "Không giả lập được.", StatusCodes.Status404NotFound)
            : FromResult(result);
    }

    // ---------------------------------------------------------------- Trạng thái

    [HttpPost("{catalog}/{id:guid}/activate")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Activate(string catalog, Guid id, [FromBody] ChangeTaStatusRequest r, CancellationToken ct)
        => FromResult(await _write.ChangeStatusAsync(catalog, id, activate: true, r, ct));

    [HttpPost("{catalog}/{id:guid}/deactivate")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Deactivate(string catalog, Guid id, [FromBody] ChangeTaStatusRequest r, CancellationToken ct)
        => FromResult(await _write.ChangeStatusAsync(catalog, id, activate: false, r, ct));

    private IActionResult Created(string catalogKey, Result<Guid> result)
        => result.Success
            ? ApiCreated($"/api/v1/ta/setup/{catalogKey}/{result.Data}", new { id = result.Data }, result.Message)
            : FromResult(result);
}
