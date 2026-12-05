using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;

namespace ShdOneErp.Application.Modules.SystemGeography.Interfaces;

/// <summary>
/// Read-side của module Địa lý. Mọi truy vấn phải đi qua Stored Procedure (ISpExecutor), không dùng LINQ.
/// </summary>
public interface IGeographyReadService
{
    // Sources
    Task<PagedResult<GeographySourceDto>> GetSourcesPagedAsync(GeographySourceFilterQuery query, CancellationToken cancellationToken = default);
    Task<GeographySourceDto?> GetSourceByIdAsync(Guid id, CancellationToken cancellationToken = default);

    // Unit types
    Task<PagedResult<GeographyUnitTypeDto>> GetUnitTypesPagedAsync(GeographyUnitTypeFilterQuery query, CancellationToken cancellationToken = default);
    Task<GeographyUnitTypeDto?> GetUnitTypeByIdAsync(Guid id, CancellationToken cancellationToken = default);

    // Countries (đơn vị cấp gốc)
    Task<PagedResult<GeographyUnitDto>> GetCountriesPagedAsync(GeographySourceFilterQuery query, CancellationToken cancellationToken = default);
    Task<GeographyUnitDto?> GetCountryByIdAsync(Guid id, CancellationToken cancellationToken = default);

    // Units
    Task<PagedResult<GeographyUnitDto>> GetUnitsPagedAsync(GeographyUnitFilterQuery query, CancellationToken cancellationToken = default);
    Task<GeographyUnitDto?> GetUnitByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<PagedResult<GeographyUnitDto>> GetChildrenAsync(Guid? countryId, Guid? parentUnitId, DateTime? asOfDate, int page, int pageSize, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<GeographyUnitTreeDto>> GetTreeAsync(Guid? countryId, DateTime? asOfDate, CancellationToken cancellationToken = default);
    Task<PagedResult<GeographyUnitVersionDto>> GetHistoryAsync(Guid unitId, int page, int pageSize, CancellationToken cancellationToken = default);
    Task<GeographyUnitResolveDto?> ResolveAsOfAsync(Guid unitId, DateTime? asOfDate, CancellationToken cancellationToken = default);

    // Imports
    Task<PagedResult<GeographyImportBatchDto>> GetImportBatchesPagedAsync(GeographyImportFilterQuery query, CancellationToken cancellationToken = default);
    Task<GeographyImportDetailDto?> GetImportBatchByIdAsync(Guid batchId, CancellationToken cancellationToken = default);
}
