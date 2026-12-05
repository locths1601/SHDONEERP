using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Read-side board / list cơ hội (migration 20261201_0088). Phạm vi xem do fn_Crm_VisibleOpportunities bảo đảm
/// (fail-closed khi @CurrentUserId NULL) — view chia sẻ không mở rộng quyền dữ liệu (BR-CRM-029).
/// </summary>
public class CrmOpportunityReadService : ICrmOpportunityReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public CrmOpportunityReadService(ISpExecutor spExecutor, ICurrentUser currentUser)
    {
        _sp = spExecutor;
        _currentUser = currentUser;
    }

    public async Task<PagedResult<CrmOpportunityRowDto>> GetPagedAsync(CrmOpportunityListQuery q, CancellationToken ct = default)
    {
        var page = await _sp.ExecuteStoredProcedurePagedAsync<OpportunityRow>(
            "sp_Crm_Opportunity_GetPaged",
            new
            {
                CurrentUserId = _currentUser.UserId,
                q.PipelineId,
                q.Status,
                q.StageCodes,
                q.Mine,
                q.MyBranches,
                q.AssignedToUserId,
                q.BusinessUnitId,
                q.BranchId,
                q.ProgramId,
                q.IntakeId,
                q.PriorityTier,
                q.OverriddenOnly,
                q.MinDaysInStage,
                q.CreatedWithinDays,
                q.IntakeStartWithinDays,
                q.SearchTerm,
                q.SortBy,
                q.SortOrder,
                PageNumber = q.PageNumber < 1 ? 1 : q.PageNumber,
                PageSize = q.PageSize < 1 ? 50 : q.PageSize
            },
            cancellationToken: ct);
        return new PagedResult<CrmOpportunityRowDto>(page.Items.Select(Finish).ToList(), page.Page, page.PageSize, page.TotalItems);
    }

    public Task<(IReadOnlyList<CrmBoardColumnDto> Aggregates, IReadOnlyList<CrmOpportunityRowDto> Cards)> GetBoardAsync(
        CrmOpportunityBoardQuery q, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<(IReadOnlyList<CrmBoardColumnDto>, IReadOnlyList<CrmOpportunityRowDto>)>(
            "sp_Crm_Opportunity_GetBoard",
            async reader =>
            {
                var aggregates = await reader.ReadListAsync<CrmBoardColumnDto>();
                var cards = await reader.ReadListAsync<OpportunityRow>();
                return (aggregates.ToList(), cards.Select(Finish).ToList());
            },
            new
            {
                CurrentUserId = _currentUser.UserId,
                q.PipelineId,
                q.StageCodes,
                q.Mine,
                q.MyBranches,
                q.AssignedToUserId,
                q.BusinessUnitId,
                q.BranchId,
                q.ProgramId,
                q.IntakeId,
                q.PriorityTier,
                q.OverriddenOnly,
                q.MinDaysInStage,
                q.CreatedWithinDays,
                q.IntakeStartWithinDays,
                q.SearchTerm,
                q.PerStageLimit,
                q.StageCode,
                q.Offset
            },
            ct);

    private static CrmOpportunityRowDto Finish(OpportunityRow r)
    {
        r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        return r;
    }

    /// <summary>Dòng đọc từ SP: RowVersion trả dạng nhị phân rồi chuyển Base64.</summary>
    private sealed class OpportunityRow : CrmOpportunityRowDto
    {
        public byte[]? RowVersionBytes { get; set; }
    }
}
