using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Organization.DTOs;
using ShdOneErp.Application.Modules.Organization.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

public class OrgUnitReadService : IOrgUnitReadService
{
    private readonly ISpExecutor _spExecutor;

    public OrgUnitReadService(ISpExecutor spExecutor)
    {
        _spExecutor = spExecutor;
    }

    public async Task<IReadOnlyList<OrgUnitTreeDto>> GetTreeAsync(
        Guid? legalEntityId,
        bool includeInactive = false,
        CancellationToken cancellationToken = default)
    {
        var flatItems = await _spExecutor.ExecuteStoredProcedureListAsync<OrgUnitTreeDto>(
            "sp_Org_Unit_GetTreeByLegalEntity",
            new
            {
                LegalEntityId = legalEntityId,
                IncludeInactive = includeInactive
            },
            cancellationToken: cancellationToken);

        // Xây dựng cây phân cấp lồng nhau (Nested Tree)
        var dict = flatItems.ToDictionary(x => x.Id);
        var rootNodes = new List<OrgUnitTreeDto>();

        foreach (var item in flatItems)
        {
            if (item.ParentOrgUnitId.HasValue && dict.TryGetValue(item.ParentOrgUnitId.Value, out var parent))
            {
                parent.Children.Add(item);
            }
            else
            {
                rootNodes.Add(item);
            }
        }

        return rootNodes;
    }

    public async Task<OrgUnitDetailDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureMultipleAsync<OrgUnitDetailDto?>(
            "sp_Org_Unit_GetById",
            async reader =>
            {
                var detail = await reader.ReadFirstOrDefaultAsync<OrgUnitDetailDto>();
                if (detail == null) return null;

                var histories = await reader.ReadListAsync<OrgUnitHierarchyHistoryDto>();
                detail.Histories = histories.ToList();

                return detail;
            },
            new { Id = id },
            cancellationToken: cancellationToken);
    }

    public async Task<IReadOnlyList<OrgUnitLookupDto>> GetLookupAsync(
        Guid? legalEntityId = null,
        bool onlyActive = true,
        CancellationToken cancellationToken = default)
    {
        return await _spExecutor.ExecuteStoredProcedureListAsync<OrgUnitLookupDto>(
            "sp_Org_Unit_GetLookup",
            new
            {
                LegalEntityId = legalEntityId,
                OnlyActive = onlyActive
            },
            cancellationToken: cancellationToken);
    }
}
