using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc khu vực log chấm công qua SP (migration 20261205_0105).</summary>
public class TaLogsReadService : ITaLogsReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaLogsReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaEmployeeTimeProfileRowDto>> GetProfilesAsync(TaEmployeeTimeProfileQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaEmployeeTimeProfileRowDto>("sp_Ta_Log_Profile_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.OrgUnitId,
            SearchTerm = string.IsNullOrWhiteSpace(q.SearchTerm) ? null : q.SearchTerm.Trim(),
            // Đơn vị hiển thị = phân công công tác đang hiệu lực "hôm nay" theo giờ Việt Nam.
            AsOfDate = TaClock.Today(),
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);
}
