namespace ShdOneErp.Domain.Entities.Organization;

/// <summary>
/// Lưu vết lịch sử thay đổi cấu trúc phân cấp Org Chart (Reparenting, tách/nhập đơn vị).
/// Đảm bảo tính toàn vẹn và có thể truy vấn sơ đồ tổ chức tại bất kỳ thời điểm nào trong quá khứ.
/// </summary>
public class OrgUnitHierarchyHistory
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid OrgUnitId { get; private set; }
    public Guid? ParentOrgUnitId { get; private set; }
    public DateOnly EffectiveFrom { get; private set; }
    public DateOnly? EffectiveTo { get; private set; }
    public string? ChangeReason { get; private set; }
    public Guid? ActorUserId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    // Navigation properties for EF Core
    public OrgUnit? OrgUnit { get; private set; }
    public OrgUnit? ParentOrgUnit { get; private set; }

    private OrgUnitHierarchyHistory() { } // For EF Core

    public OrgUnitHierarchyHistory(
        Guid orgUnitId,
        Guid? parentOrgUnitId,
        DateOnly effectiveFrom,
        DateOnly? effectiveTo = null,
        string? changeReason = null,
        Guid? actorUserId = null)
    {
        OrgUnitId = orgUnitId;
        ParentOrgUnitId = parentOrgUnitId;
        EffectiveFrom = effectiveFrom;
        EffectiveTo = effectiveTo;
        ChangeReason = string.IsNullOrWhiteSpace(changeReason) ? null : changeReason.Trim();
        ActorUserId = actorUserId;
    }

    public void Close(DateOnly effectiveTo)
    {
        EffectiveTo = effectiveTo;
    }
}
