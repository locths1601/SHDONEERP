using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;
using ShdOneErp.Application.Modules.SystemGeography.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Read-side của module Địa lý (SYS-REF-03).
/// Chỉ gọi Stored Procedure qua ISpExecutor — KHÔNG dùng LINQ/EF Core cho truy vấn nghiệp vụ.
/// </summary>
public class GeographyReadService : IGeographyReadService
{
    private readonly ISpExecutor _spExecutor;

    public GeographyReadService(ISpExecutor spExecutor)
    {
        _spExecutor = spExecutor;
    }

    // ------------------------------------------------------------------
    // Sources
    // ------------------------------------------------------------------

    public Task<PagedResult<GeographySourceDto>> GetSourcesPagedAsync(GeographySourceFilterQuery query, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedurePagedAsync<GeographySourceDto>(
            "sp_System_Geography_Source_GetPagedList",
            new
            {
                SearchTerm = query.SearchTerm,
                IsActive = query.IsActive,
                PageNumber = query.Page,
                PageSize = query.PageSize,
                SortBy = query.SortBy,
                SortOrder = query.SortOrder
            },
            cancellationToken: cancellationToken);
    }

    public Task<GeographySourceDto?> GetSourceByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureSingleAsync<GeographySourceDto>(
            "sp_System_Geography_Source_GetById",
            new { SourceId = id },
            cancellationToken: cancellationToken);
    }

    // ------------------------------------------------------------------
    // Unit types
    // ------------------------------------------------------------------

    public Task<PagedResult<GeographyUnitTypeDto>> GetUnitTypesPagedAsync(GeographyUnitTypeFilterQuery query, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedurePagedAsync<GeographyUnitTypeDto>(
            "sp_System_Geography_UnitType_GetPagedList",
            new
            {
                SearchTerm = query.SearchTerm,
                ParentTypeId = query.ParentTypeId,
                IsActive = query.IsActive,
                PageNumber = query.Page,
                PageSize = query.PageSize,
                SortBy = query.SortBy,
                SortOrder = query.SortOrder
            },
            cancellationToken: cancellationToken);
    }

    public Task<GeographyUnitTypeDto?> GetUnitTypeByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureSingleAsync<GeographyUnitTypeDto>(
            "sp_System_Geography_UnitType_GetById",
            new { UnitTypeId = id },
            cancellationToken: cancellationToken);
    }

    // ------------------------------------------------------------------
    // Countries (đơn vị cấp gốc)
    // ------------------------------------------------------------------

    public Task<PagedResult<GeographyUnitDto>> GetCountriesPagedAsync(GeographySourceFilterQuery query, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedurePagedAsync<GeographyUnitDto>(
            "sp_System_Geography_Country_GetPagedList",
            new
            {
                SearchTerm = query.SearchTerm,
                IsActive = query.IsActive,
                PageNumber = query.Page,
                PageSize = query.PageSize,
                SortBy = query.SortBy,
                SortOrder = query.SortOrder
            },
            cancellationToken: cancellationToken);
    }

    public Task<GeographyUnitDto?> GetCountryByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureSingleAsync<GeographyUnitDto>(
            "sp_System_Geography_Country_GetById",
            new { CountryId = id },
            cancellationToken: cancellationToken);
    }

    // ------------------------------------------------------------------
    // Units
    // ------------------------------------------------------------------

    public Task<PagedResult<GeographyUnitDto>> GetUnitsPagedAsync(GeographyUnitFilterQuery query, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedurePagedAsync<GeographyUnitDto>(
            "sp_System_Geography_Unit_GetPagedList",
            new
            {
                CountryId = query.CountryId,
                ParentUnitId = query.ParentUnitId,
                UnitTypeCode = query.UnitTypeCode,
                SearchTerm = query.SearchTerm,
                AsOfDate = query.AsOfDate,
                IsActive = query.IsActive,
                PageNumber = query.Page,
                PageSize = query.PageSize,
                SortBy = query.SortBy,
                SortOrder = query.SortOrder
            },
            cancellationToken: cancellationToken);
    }

    public Task<GeographyUnitDto?> GetUnitByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureSingleAsync<GeographyUnitDto>(
            "sp_System_Geography_Unit_GetById",
            new { UnitId = id },
            cancellationToken: cancellationToken);
    }

    public Task<PagedResult<GeographyUnitDto>> GetChildrenAsync(
        Guid? countryId,
        Guid? parentUnitId,
        DateTime? asOfDate,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedurePagedAsync<GeographyUnitDto>(
            "sp_System_Geography_Unit_GetChildren",
            new
            {
                CountryId = countryId,
                ParentUnitId = parentUnitId,
                AsOfDate = asOfDate,
                PageNumber = page,
                PageSize = pageSize
            },
            cancellationToken: cancellationToken);
    }

    public Task<IReadOnlyList<GeographyUnitTreeDto>> GetTreeAsync(
        Guid? countryId,
        DateTime? asOfDate,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureListAsync<GeographyUnitTreeDto>(
            "sp_System_Geography_Unit_GetTree",
            new
            {
                CountryId = countryId,
                AsOfDate = asOfDate
            },
            cancellationToken: cancellationToken);
    }

    public Task<PagedResult<GeographyUnitVersionDto>> GetHistoryAsync(
        Guid unitId,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedurePagedAsync<GeographyUnitVersionDto>(
            "sp_System_Geography_Unit_GetHistory",
            new
            {
                UnitId = unitId,
                PageNumber = page,
                PageSize = pageSize
            },
            cancellationToken: cancellationToken);
    }

    public Task<GeographyUnitResolveDto?> ResolveAsOfAsync(
        Guid unitId,
        DateTime? asOfDate,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedureSingleAsync<GeographyUnitResolveDto>(
            "sp_System_Geography_Unit_ResolveAsOf",
            new
            {
                UnitId = unitId,
                AsOfDate = asOfDate
            },
            cancellationToken: cancellationToken);
    }

    // ------------------------------------------------------------------
    // Imports
    // ------------------------------------------------------------------

    public Task<PagedResult<GeographyImportBatchDto>> GetImportBatchesPagedAsync(
        GeographyImportFilterQuery query,
        CancellationToken cancellationToken = default)
    {
        return _spExecutor.ExecuteStoredProcedurePagedAsync<GeographyImportBatchDto>(
            "sp_System_Geography_Import_GetPagedList",
            new
            {
                SearchTerm = query.SearchTerm,
                Status = query.Status,
                PageNumber = query.Page,
                PageSize = query.PageSize,
                SortBy = query.SortBy,
                SortOrder = query.SortOrder
            },
            cancellationToken: cancellationToken);
    }

    public async Task<GeographyImportDetailDto?> GetImportBatchByIdAsync(Guid batchId, CancellationToken cancellationToken = default)
    {
        // SP trả về tập hợp phẳng (batch LEFT JOIN các dòng) -> gom thành DTO chi tiết.
        var flatRows = await _spExecutor.ExecuteStoredProcedureListAsync<GeographyImportFlatRowDto>(
            "sp_System_Geography_Import_GetById",
            new { BatchId = batchId },
            cancellationToken: cancellationToken);

        if (flatRows.Count == 0)
            return null;

        var first = flatRows[0];

        var detail = new GeographyImportDetailDto
        {
            Id = first.BatchId,
            FileName = first.FileName,
            ContentHash = first.ContentHash,
            SourceId = first.SourceId,
            Status = first.Status,
            TotalRows = first.TotalRows,
            CreateCount = first.CreateCount,
            UpdateCount = first.UpdateCount,
            UnchangedCount = first.UnchangedCount,
            ErrorCount = first.ErrorCount,
            CommittedAtUtc = first.CommittedAtUtc,
            CreatedByUserId = first.CreatedByUserId,
            RowVersion = first.RowVersion,
            CreatedAtUtc = first.CreatedAtUtc,
            UpdatedAtUtc = first.UpdatedAtUtc,
            Rows = flatRows
                .Where(r => r.RowId.HasValue)
                .Select(r => new GeographyImportRowDto
                {
                    Id = r.RowId,
                    RowNumber = r.RowNumber,
                    Action = r.Action,
                    Code = r.Code,
                    Name = r.Name,
                    ParentCode = r.ParentCode,
                    UnitTypeCode = r.UnitTypeCode,
                    CountryCode = r.CountryCode,
                    ErrorMessage = r.ErrorMessage
                })
                .ToList()
        };

        return detail;
    }
}
