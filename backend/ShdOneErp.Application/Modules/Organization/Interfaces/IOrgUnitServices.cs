using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Organization.DTOs;

namespace ShdOneErp.Application.Modules.Organization.Interfaces;

public interface IOrgUnitReadService
{
    Task<IReadOnlyList<OrgUnitTreeDto>> GetTreeAsync(Guid? legalEntityId, bool includeInactive = false, CancellationToken cancellationToken = default);
    Task<OrgUnitDetailDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<OrgUnitLookupDto>> GetLookupAsync(Guid? legalEntityId = null, bool onlyActive = true, CancellationToken cancellationToken = default);
}

public interface IOrgUnitWriteService
{
    Task<Result<Guid>> CreateAsync(CreateOrgUnitRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateAsync(Guid id, UpdateOrgUnitRequest request, CancellationToken cancellationToken = default);
    Task<Result> MoveAsync(Guid id, MoveOrgUnitRequest request, CancellationToken cancellationToken = default);
    Task<Result> DeleteAsync(Guid id, CancellationToken cancellationToken = default);
}
