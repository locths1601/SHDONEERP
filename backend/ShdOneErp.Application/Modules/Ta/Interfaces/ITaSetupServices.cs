using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>Đọc danh mục thiết lập TA qua Stored Procedure (migration 20261204_0100). SP tự lọc phạm vi theo user.</summary>
public interface ITaSetupReadService
{
    Task<IReadOnlyList<TaLogRuleDto>> GetLogRulesAsync(TaSetupListQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<TaLateEarlyRuleDto>> GetLateEarlyRulesAsync(TaSetupListQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<TaGeneralRuleDto>> GetGeneralRulesAsync(TaSetupListQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<TaOtScaleSetDto>> GetOtScaleSetsAsync(TaSetupListQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<TaShiftDto>> GetShiftsAsync(TaSetupListQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<TaDailyPatternDto>> GetDailyPatternsAsync(TaSetupListQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<TaWeeklyPatternDto>> GetWeeklyPatternsAsync(TaSetupListQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<TaLeaveTypeDto>> GetLeaveTypesAsync(TaSetupListQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<TaLegalEntitySettingDto>> GetLegalEntitySettingsAsync(CancellationToken ct = default);
}

/// <summary>Ghi danh mục thiết lập TA (EF Core). Quyền ta.setup.manage theo pháp nhân của mục.</summary>
public interface ITaSetupWriteService
{
    Task<Result<Guid>> CreateLogRuleAsync(CreateTaLogRuleRequest request, CancellationToken ct = default);
    Task<Result> UpdateLogRuleAsync(Guid id, UpdateTaLogRuleRequest request, CancellationToken ct = default);
    Task<Result<Guid>> CreateLateEarlyRuleAsync(CreateTaLateEarlyRuleRequest request, CancellationToken ct = default);
    Task<Result> UpdateLateEarlyRuleAsync(Guid id, UpdateTaLateEarlyRuleRequest request, CancellationToken ct = default);
    Task<Result<Guid>> CreateGeneralRuleAsync(CreateTaGeneralRuleRequest request, CancellationToken ct = default);
    Task<Result> UpdateGeneralRuleAsync(Guid id, UpdateTaGeneralRuleRequest request, CancellationToken ct = default);
    Task<Result<Guid>> CreateOtScaleSetAsync(CreateTaOtScaleSetRequest request, CancellationToken ct = default);
    Task<Result> UpdateOtScaleSetAsync(Guid id, UpdateTaOtScaleSetRequest request, CancellationToken ct = default);
    Task<Result<Guid>> CreateShiftAsync(CreateTaShiftRequest request, CancellationToken ct = default);
    Task<Result> UpdateShiftAsync(Guid id, UpdateTaShiftRequest request, CancellationToken ct = default);
    Task<Result<Guid>> CreateDailyPatternAsync(CreateTaDailyPatternRequest request, CancellationToken ct = default);
    Task<Result> UpdateDailyPatternAsync(Guid id, UpdateTaDailyPatternRequest request, CancellationToken ct = default);
    Task<Result<Guid>> CreateWeeklyPatternAsync(CreateTaWeeklyPatternRequest request, CancellationToken ct = default);
    Task<Result> UpdateWeeklyPatternAsync(Guid id, UpdateTaWeeklyPatternRequest request, CancellationToken ct = default);
    Task<Result<Guid>> CreateLeaveTypeAsync(CreateTaLeaveTypeRequest request, CancellationToken ct = default);
    Task<Result> UpdateLeaveTypeAsync(Guid id, UpdateTaLeaveTypeRequest request, CancellationToken ct = default);
    Task<Result> SaveLegalEntitySettingAsync(Guid legalEntityId, SaveTaLegalEntitySettingRequest request, CancellationToken ct = default);
    Task<Result> ChangeStatusAsync(string catalogKey, Guid id, bool activate, ChangeTaStatusRequest request, CancellationToken ct = default);
}
