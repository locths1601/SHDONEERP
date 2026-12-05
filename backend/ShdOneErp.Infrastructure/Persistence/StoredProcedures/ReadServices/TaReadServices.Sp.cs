using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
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

/// <summary>Đọc lịch TA qua SP (migration 20261204_0100).</summary>
public class TaScheduleReadService : ITaScheduleReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaScheduleReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaScheduleAssignmentDto>> GetAssignmentsAsync(TaScheduleAssignmentQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaScheduleAssignmentDto>("sp_Ta_Schedule_Assignment_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            ScopeType = string.IsNullOrWhiteSpace(q.ScopeType) ? null : q.ScopeType.Trim(),
            q.ScopeId,
            ActiveOn = q.ActiveOn?.Date,
            SearchTerm = string.IsNullOrWhiteSpace(q.SearchTerm) ? null : q.SearchTerm.Trim(),
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<PagedResult<TaDailyOverrideDto>> GetDailyOverridesAsync(TaDailyOverrideQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaDailyOverrideDto>("sp_Ta_Schedule_DailyOverride_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.EmployeeId,
            FromDate = q.FromDate?.Date,
            ToDate = q.ToDate?.Date,
            SearchTerm = string.IsNullOrWhiteSpace(q.SearchTerm) ? null : q.SearchTerm.Trim(),
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<IReadOnlyList<TaResolvedScheduleDayDto>> GetResolvedAsync(TaResolvedScheduleQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaResolvedScheduleDayDto>("sp_Ta_Schedule_GetResolved", new
        {
            CurrentUserId = _currentUser.UserId,
            q.EmployeeId,
            FromDate = q.FromDate.Date,
            ToDate = q.ToDate.Date
        }, ct);

    /// <summary>Bảng phân ca (migration 20261205_0103): phân trang theo nhân viên, mỗi dòng kèm các ngày đã resolve.</summary>
    public Task<PagedResult<TaRosterRowDto>> GetRosterAsync(TaRosterQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaRosterRowDto>("sp_Ta_Schedule_Roster_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.BranchId,
            q.OrgUnitId,
            SearchTerm = string.IsNullOrWhiteSpace(q.SearchTerm) ? null : q.SearchTerm.Trim(),
            FromDate = q.FromDate.Date,
            ToDate = q.ToDate.Date,
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);
}
