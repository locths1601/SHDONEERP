using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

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

    /// <summary>
    /// Bảng phân ca (migration 20261205_0103, danh sách nhân viên từ 20261206_0180): phân trang theo nhân viên, mỗi dòng kèm
    /// các ngày đã resolve. <see cref="TaRosterQuery.EmployeeIds"/> rỗng = không lọc theo danh sách.
    /// </summary>
    public Task<PagedResult<TaRosterRowDto>> GetRosterAsync(TaRosterQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaRosterRowDto>("sp_Ta_Schedule_Roster_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.BranchId,
            q.OrgUnitId,
            EmployeeIds = q.EmployeeIds is { Count: > 0 } ? System.Text.Json.JsonSerializer.Serialize(q.EmployeeIds.Distinct()) : null,
            SearchTerm = string.IsNullOrWhiteSpace(q.SearchTerm) ? null : q.SearchTerm.Trim(),
            FromDate = q.FromDate.Date,
            ToDate = q.ToDate.Date,
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    /// <summary>Đơn trên trang roster (migration 20261206_0182).</summary>
    public Task<IReadOnlyList<TaRosterRequestDto>> GetRosterRequestsAsync(TaRosterRequestsQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaRosterRequestDto>("sp_Ta_Schedule_RosterRequests_GetList", new
        {
            CurrentUserId = _currentUser.UserId,
            EmployeeIds = q.EmployeeIds is { Count: > 0 } ? System.Text.Json.JsonSerializer.Serialize(q.EmployeeIds.Distinct()) : null,
            FromDate = q.FromDate.Date,
            ToDate = q.ToDate.Date
        }, ct);

    /// <summary>Tổng hợp theo ngày (migration 20261206_0183): ba tập kết quả — tiêu đề, ngày, số người theo mã ca.</summary>
    public Task<TaRosterSummaryDto> GetRosterSummaryAsync(TaRosterSummaryQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Ta_Schedule_RosterSummary_Get", async r =>
        {
            var header = await r.ReadFirstOrDefaultAsync<TaRosterSummaryDto>() ?? new TaRosterSummaryDto();
            header.Days = (await r.ReadListAsync<TaRosterSummaryDayDto>()).ToList();
            header.ShiftCounts = (await r.ReadListAsync<TaRosterShiftCountDto>()).ToList();
            return header;
        }, new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.BranchId,
            q.OrgUnitId,
            SearchTerm = string.IsNullOrWhiteSpace(q.SearchTerm) ? null : q.SearchTerm.Trim(),
            EmployeeIds = q.EmployeeIds is { Count: > 0 } ? System.Text.Json.JsonSerializer.Serialize(q.EmployeeIds.Distinct()) : null,
            FromDate = q.FromDate.Date,
            ToDate = q.ToDate.Date
        }, ct);

    /// <summary>Mẫu ngày dùng được khi nhập đổi ca từ Excel (migration 20261205_0107): lọc theo quyền ta.schedule.import.</summary>
    public Task<IReadOnlyList<TaDailyOverrideImportPatternDto>> GetImportPatternsAsync(CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaDailyOverrideImportPatternDto>("sp_Ta_Schedule_ImportPattern_GetList", new
        {
            CurrentUserId = _currentUser.UserId
        }, ct);

    /// <summary>Mẫu ngày dùng được khi sửa đổi ca trên lưới của Bảng phân ca (migration 20261207_0190): lọc theo quyền ta.schedule.edit.</summary>
    public Task<IReadOnlyList<TaDailyOverrideImportPatternDto>> GetGridPatternsAsync(CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaDailyOverrideImportPatternDto>("sp_Ta_Schedule_GridPattern_GetList", new
        {
            CurrentUserId = _currentUser.UserId
        }, ct);
}
