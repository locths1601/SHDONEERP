namespace ShdOneErp.Application.Modules.SystemGeography.DTOs;

public class GeographySourceDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? SourceUrl { get; set; }
    public bool IsActive { get; set; }
    public string StatusLabel => IsActive ? "ACTIVE" : "INACTIVE";
    public byte[]? RowVersion { get; set; }
    public string RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class GeographySourceFilterQuery
{
    public string? SearchTerm { get; set; }
    public bool? IsActive { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
    public string SortBy { get; set; } = "Code";
    public string SortOrder { get; set; } = "ASC";
}

public class GeographyUnitTypeDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public Guid? ParentTypeId { get; set; }
    public string? ParentTypeCode { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public bool IsCountryLevel { get; set; }
    public string StatusLabel => IsActive ? "ACTIVE" : "INACTIVE";
    public byte[]? RowVersion { get; set; }
    public string RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class GeographyUnitTypeFilterQuery
{
    public string? SearchTerm { get; set; }
    public Guid? ParentTypeId { get; set; }
    public bool? IsActive { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
    public string SortBy { get; set; } = "SortOrder";
    public string SortOrder { get; set; } = "ASC";
}

public class GeographyUnitDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid UnitTypeId { get; set; }
    public string? UnitTypeCode { get; set; }
    public string? UnitTypeName { get; set; }
    public Guid? CountryId { get; set; }
    public string? CountryCode { get; set; }
    public Guid? ParentUnitId { get; set; }
    public string? ParentCode { get; set; }
    public bool IsActive { get; set; }
    public Guid? MergedIntoUnitId { get; set; }
    public int VersionNo { get; set; }
    public DateTime? EffectiveFromUtc { get; set; }
    public DateTime? EffectiveToUtc { get; set; }
    public Guid? SourceId { get; set; }
    public string? SourceVersion { get; set; }
    public string? ChangeType { get; set; }
    public string StatusLabel => IsActive ? "ACTIVE" : "INACTIVE";
    public byte[]? RowVersion { get; set; }
    public string RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class GeographyUnitFilterQuery
{
    public Guid? CountryId { get; set; }
    public Guid? ParentUnitId { get; set; }
    public string? UnitTypeCode { get; set; }
    public string? SearchTerm { get; set; }
    public DateTime? AsOfDate { get; set; }
    public bool? IsActive { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
    public string SortBy { get; set; } = "Code";
    public string SortOrder { get; set; } = "ASC";
}

public class GeographyUnitTreeDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid UnitTypeId { get; set; }
    public string? UnitTypeCode { get; set; }
    public string? UnitTypeName { get; set; }
    public Guid? CountryId { get; set; }
    public Guid? ParentUnitId { get; set; }
    public bool IsActive { get; set; }
    public Guid? MergedIntoUnitId { get; set; }
    public int VersionNo { get; set; }
    public int Level { get; set; }
    public byte[]? RowVersion { get; set; }
    public string RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : string.Empty;
}

public class GeographyUnitVersionDto
{
    public Guid Id { get; set; }
    public Guid UnitId { get; set; }
    public int VersionNo { get; set; }
    public string Name { get; set; } = string.Empty;
    public DateTime EffectiveFromUtc { get; set; }
    public DateTime? EffectiveToUtc { get; set; }
    public Guid? SourceId { get; set; }
    public string? SourceVersion { get; set; }
    public string ChangeType { get; set; } = string.Empty;
    public byte[]? RowVersion { get; set; }
    public string RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class GeographyUnitHistoryFilterQuery
{
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class GeographyUnitResolveDto
{
    public Guid UnitId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string? Name { get; set; }
    public Guid? CountryId { get; set; }
    public Guid? ParentUnitId { get; set; }
    public int VersionNo { get; set; }
    public DateTime? EffectiveFromUtc { get; set; }
    public DateTime? EffectiveToUtc { get; set; }
    public string? ChangeType { get; set; }
    public Guid? SourceId { get; set; }
    public string? SourceVersion { get; set; }
    public bool IsValidAtAsOf { get; set; }
}

public class CreateGeographySourceRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? SourceUrl { get; set; }
}

public class UpdateGeographySourceRequest
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? SourceUrl { get; set; }
    public string RowVersion { get; set; } = string.Empty;
}

public class ChangeGeographySourceStatusRequest
{
    public string RowVersion { get; set; } = string.Empty;
}

public class CreateGeographyUnitTypeRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public Guid? ParentTypeId { get; set; }
    public int SortOrder { get; set; } = 0;
}

public class UpdateGeographyUnitTypeRequest
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public Guid? ParentTypeId { get; set; }
    public int SortOrder { get; set; } = 0;
    public string RowVersion { get; set; } = string.Empty;
}

public class ChangeGeographyUnitTypeStatusRequest
{
    public string RowVersion { get; set; } = string.Empty;
}

public class CreateGeographyUnitRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid UnitTypeId { get; set; }
    public Guid? CountryId { get; set; }
    public Guid? ParentUnitId { get; set; }
    public Guid? SourceId { get; set; }
    public string? SourceVersion { get; set; }
    public DateTime? EffectiveFromUtc { get; set; }
}

public class UpdateGeographyUnitRequest
{
    public string Name { get; set; } = string.Empty;
    public Guid? ParentUnitId { get; set; }
    public Guid? SourceId { get; set; }
    public string? SourceVersion { get; set; }
    public DateTime? EffectiveFromUtc { get; set; }
    public string RowVersion { get; set; } = string.Empty;
}

public class MergeGeographyUnitRequest
{
    public Guid MergedIntoUnitId { get; set; }
    public Guid? SourceId { get; set; }
    public string? SourceVersion { get; set; }
    public DateTime? EffectiveFromUtc { get; set; }
    public string RowVersion { get; set; } = string.Empty;
}

public class ChangeGeographyUnitStatusRequest
{
    public string RowVersion { get; set; } = string.Empty;
}
