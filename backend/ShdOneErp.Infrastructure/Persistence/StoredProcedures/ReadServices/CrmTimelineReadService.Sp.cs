using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>FEAT-27 (B6): dòng thời gian hợp nhất — sp_Crm_Timeline_Get (migration 0097).</summary>
public class CrmTimelineReadService : ICrmTimelineReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public CrmTimelineReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<(CrmTimelineScopeRow Scope, IReadOnlyList<CrmTimelineItemDto> Items)?> GetAsync(Guid? leadId, Guid? opportunityId, string? types,
        DateTime? before, int take, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<(CrmTimelineScopeRow, IReadOnlyList<CrmTimelineItemDto>)?>("sp_Crm_Timeline_Get", async reader =>
        {
            var scope = await reader.ReadFirstOrDefaultAsync<CrmTimelineScopeRow>();
            if (scope is null) return null;
            var items = await reader.ReadListAsync<CrmTimelineItemDto>();
            return (scope, items);
        }, new
        {
            CurrentUserId = _currentUser.UserId,
            LeadId = leadId,
            OpportunityId = opportunityId,
            Types = types,
            Before = before,
            PageSize = take
        }, ct);
}
