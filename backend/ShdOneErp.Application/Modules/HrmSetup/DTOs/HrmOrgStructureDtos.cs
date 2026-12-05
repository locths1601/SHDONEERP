namespace ShdOneErp.Application.Modules.HrmSetup.DTOs;

// =====================================================================================
// S3 — Chức danh, chức vụ, thang cấp bậc (HRM-SETUP-001 mục 3, 4, 5).
// Nhóm chức danh / chức danh / chức vụ chuẩn đi qua màn danh mục chung (api/v1/hrm/setup/{key}).
// Chức vụ theo bộ phận, bộ mẫu, thang & bậc có màn riêng (api/v1/hrm/org-structure).
// =====================================================================================

// ---------------------------------------------------------------- Danh mục chung

public class JobFamilyDto : HrmScopedSetupItemDto
{
    public int ActiveJobCount { get; set; }
}

public class JobDto : HrmScopedSetupItemDto
{
    public Guid? JobFamilyId { get; set; }
    public string? JobFamilyName { get; set; }
    public string? DefaultEmployeeRoleType { get; set; }
    public int ActiveHolderCount { get; set; }
}

public class PositionTypeDto : HrmSetupItemDto
{
    public int AuthorityLevel { get; set; }
    public bool IsManagerial { get; set; }
    public bool IsHeadOfUnit { get; set; }
    public int OrgUnitPositionCount { get; set; }
}

public class CreateJobFamilyRequest : CreateScopedHrmSetupItemRequest { }
public class UpdateJobFamilyRequest : UpdateHrmSetupItemRequest { }

public class CreateJobRequest : CreateScopedHrmSetupItemRequest
{
    public Guid? JobFamilyId { get; set; }
    public string? DefaultEmployeeRoleType { get; set; }
}

public class UpdateJobRequest : UpdateHrmSetupItemRequest
{
    public Guid? JobFamilyId { get; set; }
    public string? DefaultEmployeeRoleType { get; set; }
}

public class CreatePositionTypeRequest : CreateHrmSetupItemRequest
{
    public int AuthorityLevel { get; set; } = 9;
    public bool IsManagerial { get; set; }
    public bool IsHeadOfUnit { get; set; }
}

public class UpdatePositionTypeRequest : UpdateHrmSetupItemRequest
{
    public int AuthorityLevel { get; set; } = 9;
    public bool IsManagerial { get; set; }
    public bool IsHeadOfUnit { get; set; }
}

// ---------------------------------------------------------------- Chức vụ theo bộ phận

public class OrgUnitPositionDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public Guid OrgUnitId { get; set; }
    public string OrgUnitCode { get; set; } = string.Empty;
    public string OrgUnitName { get; set; } = string.Empty;
    public Guid PositionTypeId { get; set; }
    public string PositionTypeCode { get; set; } = string.Empty;
    public string PositionTypeName { get; set; } = string.Empty;
    public int AuthorityLevel { get; set; }
    public bool IsManagerial { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public bool IsHead { get; set; }
    public Guid? ReportsToOrgUnitPositionId { get; set; }
    public Guid? EffectiveReportsToId { get; set; }
    public string? EffectiveReportsToName { get; set; }
    public bool ReportsToIsDefault { get; set; }
    public int? HeadcountQuota { get; set; }
    public Guid? DefaultJobId { get; set; }
    public string? DefaultJobName { get; set; }
    public Guid? MinGradeId { get; set; }
    public string? MinGradeName { get; set; }
    public Guid? MaxGradeId { get; set; }
    public string? MaxGradeName { get; set; }
    public bool AllowConcurrent { get; set; }
    /// <summary>Số phân công CHÍNH đang hiệu lực — so với định biên.</summary>
    public int OccupiedCount { get; set; }
    public int ConcurrentCount { get; set; }
    public string? HolderNames { get; set; }
    public bool IsOverQuota => HeadcountQuota.HasValue && OccupiedCount > HeadcountQuota.Value;
    public bool IsFull => HeadcountQuota.HasValue && OccupiedCount >= HeadcountQuota.Value;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public class OrgUnitPositionListQuery
{
    public Guid? OrgUnitId { get; set; }
    public Guid? LegalEntityId { get; set; }
    public bool IncludeInactive { get; set; }
    public DateTime? AsOfDate { get; set; }
}

public interface IOrgUnitPositionAttributes
{
    Guid PositionTypeId { get; }
    string Name { get; }
    string? Description { get; }
    int SortOrder { get; }
    bool IsHead { get; }
    Guid? ReportsToOrgUnitPositionId { get; }
    int? HeadcountQuota { get; }
    Guid? DefaultJobId { get; }
    Guid? MinGradeId { get; }
    Guid? MaxGradeId { get; }
    bool AllowConcurrent { get; }
}

public class CreateOrgUnitPositionRequest : IOrgUnitPositionAttributes
{
    public Guid OrgUnitId { get; set; }
    public string Code { get; set; } = string.Empty;
    public Guid PositionTypeId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; } = 100;
    public bool IsHead { get; set; }
    public Guid? ReportsToOrgUnitPositionId { get; set; }
    public int? HeadcountQuota { get; set; }
    public Guid? DefaultJobId { get; set; }
    public Guid? MinGradeId { get; set; }
    public Guid? MaxGradeId { get; set; }
    public bool AllowConcurrent { get; set; } = true;
}

public class UpdateOrgUnitPositionRequest : IOrgUnitPositionAttributes
{
    public Guid PositionTypeId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; } = 100;
    public bool IsHead { get; set; }
    public Guid? ReportsToOrgUnitPositionId { get; set; }
    public int? HeadcountQuota { get; set; }
    public Guid? DefaultJobId { get; set; }
    public Guid? MinGradeId { get; set; }
    public Guid? MaxGradeId { get; set; }
    public bool AllowConcurrent { get; set; } = true;
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class GeneratePositionsResultDto
{
    public int CreatedCount { get; set; }
    public IReadOnlyList<string> CreatedNames { get; set; } = Array.Empty<string>();
}

// ---------------------------------------------------------------- Bộ chức vụ mẫu

public class PositionTemplateDto
{
    public Guid Id { get; set; }
    public string OrgUnitType { get; set; } = string.Empty;
    public Guid PositionTypeId { get; set; }
    public string PositionTypeCode { get; set; } = string.Empty;
    public string PositionTypeName { get; set; } = string.Empty;
    public string PositionCode { get; set; } = string.Empty;
    public string DefaultName { get; set; } = string.Empty;
    public bool IsHead { get; set; }
    public int? HeadcountQuota { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public class CreatePositionTemplateRequest
{
    public string OrgUnitType { get; set; } = string.Empty;
    public Guid PositionTypeId { get; set; }
    public string PositionCode { get; set; } = string.Empty;
    public string DefaultName { get; set; } = string.Empty;
    public bool IsHead { get; set; }
    public int? HeadcountQuota { get; set; }
    public int SortOrder { get; set; } = 100;
}

public class UpdatePositionTemplateRequest
{
    public string DefaultName { get; set; } = string.Empty;
    public bool IsHead { get; set; }
    public int? HeadcountQuota { get; set; }
    public int SortOrder { get; set; } = 100;
    public string RowVersionBase64 { get; set; } = string.Empty;
}

// ---------------------------------------------------------------- Thang cấp bậc

public class GradeScaleDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public bool IsSystem { get; set; }
    public string ScopeType { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public int ActiveGradeCount { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public class GradeDto
{
    public Guid Id { get; set; }
    public Guid GradeScaleId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int Rank { get; set; }
    public bool IsActive { get; set; }
    /// <summary>Chỉ trả về khi người xem có hrm.compensation.view (DEC-ORG-06); ngược lại null.</summary>
    public decimal? SalaryMin { get; set; }
    public decimal? SalaryMid { get; set; }
    public decimal? SalaryMax { get; set; }
    public bool SalaryVisible { get; set; }
    public int ActiveHolderCount { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>Thang áp dụng cho một đơn vị (đơn vị gần nhất → pháp nhân → tập đoàn) kèm các bậc đang dùng.</summary>
public class ResolvedGradeScaleDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ScopeType { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public IReadOnlyList<GradeDto> Grades { get; set; } = Array.Empty<GradeDto>();
}

public class CreateGradeScaleRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; } = 100;
    public string ScopeType { get; set; } = "Group";
    public Guid? LegalEntityId { get; set; }
    public Guid? OrgUnitId { get; set; }
}

public class UpdateGradeScaleRequest
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; } = 100;
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class CreateGradeRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int Rank { get; set; }
    public decimal? SalaryMin { get; set; }
    public decimal? SalaryMid { get; set; }
    public decimal? SalaryMax { get; set; }
}

public class UpdateGradeRequest
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int Rank { get; set; }
    /// <summary>Chỉ áp dụng khi người sửa có hrm.compensation.view; ngược lại khung lương giữ nguyên.</summary>
    public decimal? SalaryMin { get; set; }
    public decimal? SalaryMid { get; set; }
    public decimal? SalaryMax { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class ChangeOrgStructureStatusRequest
{
    public string RowVersionBase64 { get; set; } = string.Empty;
}
