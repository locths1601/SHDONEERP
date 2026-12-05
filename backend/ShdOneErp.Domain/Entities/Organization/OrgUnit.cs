using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Organization;

/// <summary>
/// Đại diện cho Đơn vị tổ chức trong sơ đồ phân cấp Org Chart động (Pháp nhân -> Khối -> Phòng ban -> Bộ phận -> Team).
/// Tuân thủ tài liệu SHD_ORGANIZATION_HIERARCHY_CHANGE_REQUEST_V1.
/// </summary>
public class OrgUnit : BaseEntity
{
    private static readonly HashSet<string> ValidOrgUnitTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "Division",
        "Department",
        "Section",
        "Team",
        "Unit"
    };

    private static readonly HashSet<string> ValidStatuses = new(StringComparer.OrdinalIgnoreCase)
    {
        "Active",
        "Inactive",
        "Archived"
    };

    public Guid LegalEntityId { get; private set; }
    public Guid? ParentOrgUnitId { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? ShortName { get; private set; }
    public string OrgUnitType { get; private set; } = "Department";
    public string? Description { get; private set; }
    public int SortOrder { get; private set; } = 100;
    public Guid? BusinessUnitId { get; private set; }
    public string? LeaderName { get; private set; }
    public string Status { get; private set; } = "Active";
    public DateOnly EffectiveFrom { get; private set; }
    public DateOnly? EffectiveTo { get; private set; }

    // Navigation properties for EF Core
    public OrgUnit? ParentOrgUnit { get; private set; }
    public ICollection<OrgUnit> Children { get; private set; } = new List<OrgUnit>();
    public ICollection<OrgUnitHierarchyHistory> HierarchyHistories { get; private set; } = new List<OrgUnitHierarchyHistory>();

    private OrgUnit() { } // For EF Core

    public OrgUnit(
        Guid legalEntityId,
        Guid? parentOrgUnitId,
        string code,
        string name,
        string? shortName,
        string orgUnitType,
        string? description = null,
        int sortOrder = 100,
        Guid? businessUnitId = null,
        string status = "Active",
        DateOnly? effectiveFrom = null,
        DateOnly? effectiveTo = null,
        string? leaderName = null)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("ORG_INVALID_LEGAL_ENTITY", "Pháp nhân trực thuộc không được để trống.");

        LegalEntityId = legalEntityId;
        ParentOrgUnitId = parentOrgUnitId;
        SetCode(code);
        SetName(name);
        ShortName = string.IsNullOrWhiteSpace(shortName) ? null : shortName.Trim();
        SetOrgUnitType(orgUnitType);
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        SortOrder = sortOrder;
        BusinessUnitId = businessUnitId;
        LeaderName = string.IsNullOrWhiteSpace(leaderName) ? null : leaderName.Trim();
        SetStatus(status);
        
        EffectiveFrom = effectiveFrom ?? DateOnly.FromDateTime(DateTime.UtcNow);
        if (effectiveTo.HasValue && effectiveTo.Value < EffectiveFrom)
            throw new BusinessRuleViolationException("ORG_INVALID_EFFECTIVE_DATES", "Ngày hết hiệu lực không thể trước ngày bắt đầu hiệu lực.");
        EffectiveTo = effectiveTo;
    }

    public void UpdateDetails(
        string name,
        string? shortName,
        string orgUnitType,
        string? description,
        int sortOrder,
        Guid? businessUnitId,
        string status,
        DateOnly? effectiveTo = null,
        string? leaderName = null)
    {
        SetName(name);
        ShortName = string.IsNullOrWhiteSpace(shortName) ? null : shortName.Trim();
        SetOrgUnitType(orgUnitType);
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        SortOrder = sortOrder;
        BusinessUnitId = businessUnitId;
        LeaderName = string.IsNullOrWhiteSpace(leaderName) ? null : leaderName.Trim();
        SetStatus(status);

        if (effectiveTo.HasValue && effectiveTo.Value < EffectiveFrom)
            throw new BusinessRuleViolationException("ORG_INVALID_EFFECTIVE_DATES", "Ngày hết hiệu lực không thể trước ngày bắt đầu hiệu lực.");
        EffectiveTo = effectiveTo;

        MarkUpdated();
    }

    /// <summary>
    /// Thay đổi đơn vị cha (Reparenting / Move).
    /// Quy tắc:
    /// - Không thể tự làm cha của chính mình (Self-parenting).
    /// - Đơn vị cha phải thuộc cùng một Pháp nhân (LegalEntityId).
    /// </summary>
    public void ChangeParent(
        Guid? newParentOrgUnitId,
        Guid? newParentLegalEntityId,
        string? changeReason = null,
        Guid? actorUserId = null)
    {
        if (newParentOrgUnitId.HasValue && newParentOrgUnitId.Value == Id)
            throw new BusinessRuleViolationException("ORG_CYCLE_SELF_PARENT", "Một đơn vị không thể tự làm đơn vị cấp trên của chính mình.");

        if (newParentOrgUnitId.HasValue && newParentLegalEntityId.HasValue && newParentLegalEntityId.Value != LegalEntityId)
            throw new BusinessRuleViolationException("ORG_CROSS_LEGAL_ENTITY", "Không thể gán đơn vị cha thuộc pháp nhân khác. Cơ cấu cây phải nằm trong cùng một pháp nhân.");

        if (ParentOrgUnitId == newParentOrgUnitId)
            return; // Không có sự thay đổi

        ParentOrgUnitId = newParentOrgUnitId;
        MarkUpdated();
    }

    public void Deactivate(DateOnly? effectiveTo = null)
    {
        Status = "Inactive";
        EffectiveTo = effectiveTo ?? DateOnly.FromDateTime(DateTime.UtcNow);
        MarkUpdated();
    }

    public void Activate()
    {
        Status = "Active";
        EffectiveTo = null;
        MarkUpdated();
    }

    private void SetCode(string code)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("ORG_EMPTY_CODE", "Mã đơn vị tổ chức không được để trống.");
        Code = code.Trim().ToUpperInvariant();
    }

    private void SetName(string name)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("ORG_EMPTY_NAME", "Tên đơn vị tổ chức không được để trống.");
        Name = name.Trim();
    }

    private void SetOrgUnitType(string orgUnitType)
    {
        if (string.IsNullOrWhiteSpace(orgUnitType) || !ValidOrgUnitTypes.Contains(orgUnitType))
            throw new BusinessRuleViolationException("ORG_INVALID_TYPE", $"Loại đơn vị '{orgUnitType}' không hợp lệ. Hỗ trợ: {string.Join(", ", ValidOrgUnitTypes)}.");
        OrgUnitType = orgUnitType.Trim();
    }

    private void SetStatus(string status)
    {
        if (string.IsNullOrWhiteSpace(status) || !ValidStatuses.Contains(status))
            throw new BusinessRuleViolationException("ORG_INVALID_STATUS", $"Trạng thái '{status}' không hợp lệ. Hỗ trợ: {string.Join(", ", ValidStatuses)}.");
        Status = status.Trim();
    }
}
