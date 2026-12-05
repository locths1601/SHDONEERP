using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;

namespace ShdOneErp.Application.Modules.SystemGeography.Interfaces;

/// <summary>
/// Write-side của module Địa lý (EF Core). Mọi thao tác đều kiểm tra quyền fail-closed.
/// </summary>
public interface IGeographyWriteService
{
    // Sources
    Task<Result<Guid>> CreateSourceAsync(CreateGeographySourceRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateSourceAsync(Guid id, UpdateGeographySourceRequest request, CancellationToken cancellationToken = default);
    Task<Result> ActivateSourceAsync(Guid id, ChangeGeographySourceStatusRequest request, CancellationToken cancellationToken = default);
    Task<Result> DeactivateSourceAsync(Guid id, ChangeGeographySourceStatusRequest request, CancellationToken cancellationToken = default);

    // Unit types
    Task<Result<Guid>> CreateUnitTypeAsync(CreateGeographyUnitTypeRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateUnitTypeAsync(Guid id, UpdateGeographyUnitTypeRequest request, CancellationToken cancellationToken = default);
    Task<Result> ActivateUnitTypeAsync(Guid id, ChangeGeographyUnitTypeStatusRequest request, CancellationToken cancellationToken = default);
    Task<Result> DeactivateUnitTypeAsync(Guid id, ChangeGeographyUnitTypeStatusRequest request, CancellationToken cancellationToken = default);

    // Units
    Task<Result<Guid>> CreateUnitAsync(CreateGeographyUnitRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateUnitAsync(Guid id, UpdateGeographyUnitRequest request, CancellationToken cancellationToken = default);
    Task<Result> MergeUnitAsync(Guid id, MergeGeographyUnitRequest request, CancellationToken cancellationToken = default);
    Task<Result> ActivateUnitAsync(Guid id, ChangeGeographyUnitStatusRequest request, CancellationToken cancellationToken = default);
    Task<Result> DeactivateUnitAsync(Guid id, ChangeGeographyUnitStatusRequest request, CancellationToken cancellationToken = default);
}
