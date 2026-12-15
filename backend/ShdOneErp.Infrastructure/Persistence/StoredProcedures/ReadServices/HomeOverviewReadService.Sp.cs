using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.MyWork;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

public class HomeOverviewReadService : IHomeOverviewReadService
{
    private readonly ISpExecutor _sp;

    public HomeOverviewReadService(ISpExecutor sp) => _sp = sp;

    public Task<HrHeadcountOverviewDto> GetHrHeadcountAsync(Guid currentUserId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Home_HrHeadcount_GetStats", async r => new HrHeadcountOverviewDto
        {
            Summary = await r.ReadFirstOrDefaultAsync<HrHeadcountSummaryDto>() ?? new HrHeadcountSummaryDto(),
            ByDepartment = (await r.ReadListAsync<HomeCountItemDto>()).ToList(),
            ByAgeBand = (await r.ReadListAsync<HomeCountItemDto>()).ToList(),
            Trend = (await r.ReadListAsync<HrMonthTrendDto>()).ToList(),
        }, new { CurrentUserId = currentUserId }, ct);

    public Task<CrmOverviewDto> GetCrmOverviewAsync(Guid currentUserId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Home_CrmOverview_GetStats", async r => new CrmOverviewDto
        {
            Summary = await r.ReadFirstOrDefaultAsync<CrmOverviewSummaryDto>() ?? new CrmOverviewSummaryDto(),
            LeadsByStatus = (await r.ReadListAsync<CrmLeadStatusCountDto>()).ToList(),
            Trend = (await r.ReadListAsync<CrmMonthTrendDto>()).ToList(),
        }, new { CurrentUserId = currentUserId }, ct);
}
