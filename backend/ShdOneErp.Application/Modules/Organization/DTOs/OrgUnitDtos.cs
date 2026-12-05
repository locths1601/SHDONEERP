namespace ShdOneErp.Application.Modules.Organization.DTOs;

public class OrgUnitTreeDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? ParentOrgUnitId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? ShortName { get; set; }
    public string OrgUnitType { get; set; } = "Department";
    public string? Description { get; set; }
    public int SortOrder { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public string? LeaderName { get; set; }
    public string Status { get; set; } = "Active";
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public int Level { get; set; }
    public string HierarchyPath { get; set; } = string.Empty;
    public int ChildCount { get; set; }
    public int ActiveEmployeeCount { get; set; }
    public List<OrgUnitTreeDto> Children { get; set; } = new();
}

public class OrgUnitDetailDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? ParentOrgUnitId { get; set; }
    public string? ParentOrgUnitName { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? ShortName { get; set; }
    public string OrgUnitType { get; set; } = "Department";
    public string? Description { get; set; }
    public int SortOrder { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public string? LeaderName { get; set; }
    public string Status { get; set; } = "Active";
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public int ChildCount { get; set; }
    public int ActiveEmployeeCount { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
    public List<OrgUnitHierarchyHistoryDto> Histories { get; set; } = new();
}

public class OrgUnitHierarchyHistoryDto
{
    public Guid Id { get; set; }
    public Guid OrgUnitId { get; set; }
    public Guid? ParentOrgUnitId { get; set; }
    public string? ParentOrgUnitName { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string? ChangeReason { get; set; }
    public string? ActorUsername { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class OrgUnitLookupDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? ParentOrgUnitId { get; set; }
    public string? ParentOrgUnitName { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? ShortName { get; set; }
    public string OrgUnitType { get; set; } = "Department";
    public string? LeaderName { get; set; }
    public string Status { get; set; } = "Active";
    public int SortOrder { get; set; }
}

public class CreateOrgUnitRequest
{
    public Guid LegalEntityId { get; set; }
    public Guid? ParentOrgUnitId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? ShortName { get; set; }
    public string OrgUnitType { get; set; } = "Department";
    public string? Description { get; set; }
    public string? LeaderName { get; set; }
    public int SortOrder { get; set; } = 100;
    public Guid? BusinessUnitId { get; set; }
    public string Status { get; set; } = "Active";
    public DateOnly? EffectiveFrom { get; set; }
    public DateOnly? EffectiveTo { get; set; }
}

public class UpdateOrgUnitRequest
{
    public string Name { get; set; } = string.Empty;
    public string? ShortName { get; set; }
    public string OrgUnitType { get; set; } = "Department";
    public string? Description { get; set; }
    public string? LeaderName { get; set; }
    public int SortOrder { get; set; } = 100;
    public Guid? BusinessUnitId { get; set; }
    public string Status { get; set; } = "Active";
    public DateOnly? EffectiveTo { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class MoveOrgUnitRequest
{
    public Guid? NewParentOrgUnitId { get; set; }
    public string? ChangeReason { get; set; }
    public DateOnly? EffectiveFrom { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}
