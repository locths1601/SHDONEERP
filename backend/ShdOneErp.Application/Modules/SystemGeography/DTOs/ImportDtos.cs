namespace ShdOneErp.Application.Modules.SystemGeography.DTOs;

public class GeographyImportBatchDto
{
    public Guid Id { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentHash { get; set; } = string.Empty;
    public Guid? SourceId { get; set; }
    public string Status { get; set; } = string.Empty;
    public int TotalRows { get; set; }
    public int CreateCount { get; set; }
    public int UpdateCount { get; set; }
    public int UnchangedCount { get; set; }
    public int ErrorCount { get; set; }
    public DateTime? CommittedAtUtc { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public byte[]? RowVersion { get; set; }
    public string RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class GeographyImportRowDto
{
    public Guid? Id { get; set; }
    public int RowNumber { get; set; }
    public string Action { get; set; } = string.Empty;
    public string? Code { get; set; }
    public string? Name { get; set; }
    public string? ParentCode { get; set; }
    public string? UnitTypeCode { get; set; }
    public string? CountryCode { get; set; }
    public string? ErrorMessage { get; set; }
}

public class GeographyImportDetailDto : GeographyImportBatchDto
{
    public List<GeographyImportRowDto> Rows { get; set; } = new();
}

/// <summary>
/// Dòng phẳng trả về từ sp_System_Geography_Import_GetById (batch + các dòng import nối bằng LEFT JOIN).
/// Dùng để gom thành GeographyImportDetailDto ở tầng read-side.
/// </summary>
public class GeographyImportFlatRowDto
{
    public Guid BatchId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentHash { get; set; } = string.Empty;
    public Guid? SourceId { get; set; }
    public string Status { get; set; } = string.Empty;
    public int TotalRows { get; set; }
    public int CreateCount { get; set; }
    public int UpdateCount { get; set; }
    public int UnchangedCount { get; set; }
    public int ErrorCount { get; set; }
    public DateTime? CommittedAtUtc { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public byte[]? RowVersion { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }

    public Guid? RowId { get; set; }
    public int RowNumber { get; set; }
    public string Action { get; set; } = string.Empty;
    public string? Code { get; set; }
    public string? Name { get; set; }
    public string? ParentCode { get; set; }
    public string? UnitTypeCode { get; set; }
    public string? CountryCode { get; set; }
    public string? ErrorMessage { get; set; }
}

public class GeographyImportFilterQuery
{
    public string? SearchTerm { get; set; }
    public string? Status { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
    public string SortBy { get; set; } = "CreatedAtUtc";
    public string SortOrder { get; set; } = "DESC";
}

public class GeographyImportPreviewRequest
{
    public string FileName { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public Guid? SourceId { get; set; }
}

public class GeographyImportPreviewResult
{
    public Guid BatchId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentHash { get; set; } = string.Empty;
    public int TotalRows { get; set; }
    public int CreateCount { get; set; }
    public int UpdateCount { get; set; }
    public int UnchangedCount { get; set; }
    public int ErrorCount { get; set; }
    public bool HasErrors { get; set; }
    public List<GeographyImportRowDto> Rows { get; set; } = new();
}

public class GeographyImportCommitResult
{
    public Guid BatchId { get; set; }
    public string Status { get; set; } = string.Empty;
    public int CreatedCount { get; set; }
    public int UpdateCount { get; set; }
    public int UnchangedCount { get; set; }
    public int ErrorCount { get; set; }
    public bool AlreadyCommitted { get; set; }
}

/// <summary>
/// Một dòng CSV đã được parse (chưa validate nghiệp vụ).
/// </summary>
public class GeographyCsvRow
{
    public int RowNumber { get; set; }
    public string? Code { get; set; }
    public string? Name { get; set; }
    public string? ParentCode { get; set; }
    public string? UnitTypeCode { get; set; }
    public string? CountryCode { get; set; }
}
