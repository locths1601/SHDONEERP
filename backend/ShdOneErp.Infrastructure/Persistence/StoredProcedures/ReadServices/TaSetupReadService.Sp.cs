using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc danh mục thiết lập TA qua SP (migration 20261204_0100). SP tự lọc phạm vi pháp nhân theo @CurrentUserId.</summary>
public class TaSetupReadService : ITaSetupReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaSetupReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<IReadOnlyList<TaLogRuleDto>> GetLogRulesAsync(TaSetupListQuery query, CancellationToken ct = default)
        => ListAsync<TaLogRuleDto>("sp_Ta_Setup_LogRule_GetList", query, ct);

    public Task<IReadOnlyList<TaLateEarlyRuleDto>> GetLateEarlyRulesAsync(TaSetupListQuery query, CancellationToken ct = default)
        => ListAsync<TaLateEarlyRuleDto>("sp_Ta_Setup_LateEarlyRule_GetList", query, ct);

    public Task<IReadOnlyList<TaGeneralRuleDto>> GetGeneralRulesAsync(TaSetupListQuery query, CancellationToken ct = default)
        => ListAsync<TaGeneralRuleDto>("sp_Ta_Setup_GeneralRule_GetList", query, ct);

    public Task<IReadOnlyList<TaOtScaleSetDto>> GetOtScaleSetsAsync(TaSetupListQuery query, CancellationToken ct = default)
        => ListAsync<TaOtScaleSetDto>("sp_Ta_Setup_OtScaleSet_GetList", query, ct);

    public Task<IReadOnlyList<TaShiftDto>> GetShiftsAsync(TaSetupListQuery query, CancellationToken ct = default)
        => ListAsync<TaShiftDto>("sp_Ta_Setup_Shift_GetList", query, ct);

    public Task<IReadOnlyList<TaDailyPatternDto>> GetDailyPatternsAsync(TaSetupListQuery query, CancellationToken ct = default)
        => ListAsync<TaDailyPatternDto>("sp_Ta_Setup_DailyPattern_GetList", query, ct);

    public Task<IReadOnlyList<TaWeeklyPatternDto>> GetWeeklyPatternsAsync(TaSetupListQuery query, CancellationToken ct = default)
        => ListAsync<TaWeeklyPatternDto>("sp_Ta_Setup_WeeklyPattern_GetList", query, ct);

    public Task<IReadOnlyList<TaLeaveTypeDto>> GetLeaveTypesAsync(TaSetupListQuery query, CancellationToken ct = default)
        => ListAsync<TaLeaveTypeDto>("sp_Ta_Setup_LeaveType_GetList", query, ct);

    public Task<IReadOnlyList<TaLegalEntitySettingDto>> GetLegalEntitySettingsAsync(CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaLegalEntitySettingDto>("sp_Ta_Setup_LegalEntitySetting_GetList",
            new { CurrentUserId = _currentUser.UserId }, ct);

    private Task<IReadOnlyList<T>> ListAsync<T>(string procedure, TaSetupListQuery query, CancellationToken ct)
        => _sp.ExecuteStoredProcedureListAsync<T>(procedure, new
        {
            CurrentUserId = _currentUser.UserId,
            query.LegalEntityId,
            query.IncludeInactive,
            SearchTerm = string.IsNullOrWhiteSpace(query.SearchTerm) ? null : query.SearchTerm.Trim()
        }, ct);
}
