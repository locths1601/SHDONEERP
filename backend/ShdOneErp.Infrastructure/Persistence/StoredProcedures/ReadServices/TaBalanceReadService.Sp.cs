using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc quỹ phép qua SP (migration 20261205_0123).</summary>
public class TaLeaveBalanceReadService : ITaLeaveBalanceReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaLeaveBalanceReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaLeaveBalanceRowDto>> GetPagedAsync(TaLeaveBalanceQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaLeaveBalanceRowDto>("sp_Ta_LeaveBalance_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.OrgUnitId,
            q.LeaveTypeId,
            Year = q.Year ?? TaClock.Today().Year,
            SearchTerm = Clean(q.SearchTerm),
            // "Hôm nay" theo giờ Việt Nam quyết định phần quỹ theo tháng đã dùng được và đơn vị hiển thị.
            AsOfDate = TaClock.Today(),
            SortBy = Clean(q.SortBy),
            SortOrder = Clean(q.SortOrder),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<IReadOnlyList<TaLeaveBalanceRowDto>> GetMineAsync(MyTaLeaveBalanceQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaLeaveBalanceRowDto>("sp_Ta_LeaveBalance_GetMine", new
        {
            CurrentUserId = _currentUser.UserId,
            Year = q.Year ?? TaClock.Today().Year,
            AsOfDate = TaClock.Today()
        }, ct);

    public Task<IReadOnlyList<TaLeaveEntitlementDto>> GetEntitlementsAsync(TaLeaveEntitlementQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaLeaveEntitlementDto>("sp_Ta_LeaveEntitlement_GetList", new
        {
            CurrentUserId = _currentUser.UserId,
            q.EmployeeId,
            q.LeaveTypeId,
            q.Year
        }, ct);

    public Task<IReadOnlyList<TaLeaveBalanceLeaveTypeDto>> GetLeaveTypesAsync(Guid? legalEntityId, bool forImport = false, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaLeaveBalanceLeaveTypeDto>("sp_Ta_LeaveBalance_LeaveType_GetList", new
        {
            CurrentUserId = _currentUser.UserId,
            LegalEntityId = legalEntityId,
            ForImport = forImport
        }, ct);

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
