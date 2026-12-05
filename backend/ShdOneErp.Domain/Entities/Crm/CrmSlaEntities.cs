using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Crm;

// CRM Phase B — B2 (FEAT-15): chính sách SLA, vi phạm, nhóm phân bổ vòng tròn. Migration 0092.

/// <summary>Chính sách SLA phản hồi lead theo (khối, mức ưu tiên). BusinessUnitId null = mặc định toàn hệ thống (BR-CRM-004..006).</summary>
public class CrmSlaPolicy : BaseEntity
{
    public static readonly IReadOnlyList<string> Tiers = new[] { "Hot", "Warm", "Cold" };

    public Guid? BusinessUnitId { get; private set; }
    public string PriorityTier { get; private set; } = "Warm";
    public int FirstResponseMinutes { get; private set; }

    /// <summary>Mốc cảnh báo (% thời hạn), phân tách dấu phẩy, ví dụ "50,80".</summary>
    public string WarnAtPercents { get; private set; } = "50,80";

    /// <summary>Phút làm việc sau hạn thì thu hồi; null = không tự thu hồi.</summary>
    public int? ReclaimAfterMinutes { get; private set; }
    public bool IsActive { get; private set; } = true;
    public Guid? UpdatedByUserId { get; private set; }

    private CrmSlaPolicy() { }

    public CrmSlaPolicy(Guid? businessUnitId, string priorityTier, int firstResponseMinutes, IEnumerable<int> warnAtPercents, int? reclaimAfterMinutes,
        Guid? actorUserId)
    {
        BusinessUnitId = businessUnitId;
        if (!Tiers.Contains(priorityTier))
            throw new BusinessRuleViolationException("CRM_SLA_INVALID_TIER", "Mức ưu tiên phải là Hot, Warm hoặc Cold.");
        PriorityTier = priorityTier;
        Update(firstResponseMinutes, warnAtPercents, reclaimAfterMinutes, true, actorUserId);
    }

    public IReadOnlyList<int> WarnPercents =>
        WarnAtPercents.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(int.Parse).Where(p => p is > 0 and < 100).Distinct().OrderBy(p => p).ToList();

    public void Update(int firstResponseMinutes, IEnumerable<int> warnAtPercents, int? reclaimAfterMinutes, bool isActive, Guid? actorUserId)
    {
        if (firstResponseMinutes is < 1 or > 60 * 24 * 30)
            throw new BusinessRuleViolationException("CRM_SLA_INVALID_MINUTES", "Thời hạn phản hồi phải từ 1 phút tới 30 ngày.");
        var warns = warnAtPercents.Distinct().OrderBy(p => p).ToList();
        if (warns.Any(p => p is <= 0 or >= 100) || warns.Count > 3)
            throw new BusinessRuleViolationException("CRM_SLA_INVALID_WARN", "Mốc cảnh báo là phần trăm 1–99, tối đa 3 mốc.");
        if (reclaimAfterMinutes is < 0 or > 60 * 24 * 30)
            throw new BusinessRuleViolationException("CRM_SLA_INVALID_RECLAIM", "Thời gian thu hồi không hợp lệ.");
        FirstResponseMinutes = firstResponseMinutes;
        WarnAtPercents = string.Join(',', warns);
        ReclaimAfterMinutes = reclaimAfterMinutes;
        IsActive = isActive;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

/// <summary>Vi phạm SLA (append-only, BR-CRM-036).</summary>
public class CrmSlaViolation
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid LeadId { get; private set; }
    public Guid AssignedToUserId { get; private set; }
    public DateTime AssignedAtUtc { get; private set; }
    public DateTime SlaDeadlineUtc { get; private set; }
    public DateTime BreachedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? ReclaimedAtUtc { get; private set; }
    public int MinutesOverdue { get; private set; }
    public Guid? PolicyId { get; private set; }
    public string PriorityTier { get; private set; } = "Warm";
    public Guid BusinessUnitId { get; private set; }

    private CrmSlaViolation() { }

    public CrmSlaViolation(Guid leadId, Guid assignedToUserId, DateTime assignedAtUtc, DateTime slaDeadlineUtc, Guid? policyId, string priorityTier,
        Guid businessUnitId)
    {
        LeadId = leadId;
        AssignedToUserId = assignedToUserId;
        AssignedAtUtc = assignedAtUtc;
        SlaDeadlineUtc = slaDeadlineUtc;
        PolicyId = policyId;
        PriorityTier = priorityTier;
        BusinessUnitId = businessUnitId;
    }

    public void MarkReclaimed(int minutesOverdue)
    {
        ReclaimedAtUtc = DateTime.UtcNow;
        MinutesOverdue = minutesOverdue;
    }
}

/// <summary>Nhóm phân bổ vòng tròn (BR-CRM-007): chọn nhóm cụ thể nhất (chi nhánh + chương trình &gt; chi nhánh &gt; khối).</summary>
public class CrmAssignmentPool : BaseEntity
{
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public Guid BusinessUnitId { get; private set; }
    public Guid? BranchId { get; private set; }
    public Guid? ProgramId { get; private set; }
    public string Strategy { get; private set; } = "RoundRobin";
    public int WipLimit { get; private set; } = 50;
    public bool IsActive { get; private set; } = true;
    public Guid? LastAssignedUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public ICollection<CrmAssignmentPoolMember> Members { get; private set; } = new List<CrmAssignmentPoolMember>();

    private CrmAssignmentPool() { }

    public CrmAssignmentPool(string code, string name, Guid businessUnitId, Guid? branchId, Guid? programId, int wipLimit, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("CRM_POOL_INVALID_CODE", "Nhập mã nhóm phân bổ.");
        Code = code.Trim().ToUpperInvariant();
        BusinessUnitId = businessUnitId;
        Update(name, branchId, programId, wipLimit, true, actorUserId);
    }

    public void Update(string name, Guid? branchId, Guid? programId, int wipLimit, bool isActive, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("CRM_POOL_INVALID_NAME", "Nhập tên nhóm phân bổ.");
        if (wipLimit is < 1 or > 1000)
            throw new BusinessRuleViolationException("CRM_POOL_INVALID_WIP", "Giới hạn lead đang xử lý phải từ 1 tới 1000.");
        Name = name.Trim();
        BranchId = branchId;
        ProgramId = programId;
        WipLimit = wipLimit;
        IsActive = isActive;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void ReplaceMembers(IEnumerable<(Guid UserId, bool IsActive)> members)
    {
        var list = members.GroupBy(m => m.UserId).Select(g => g.First()).ToList();
        Members.Clear();
        var order = 0;
        foreach (var (userId, active) in list)
            Members.Add(new CrmAssignmentPoolMember(Id, userId, active, order++));
        MarkUpdated();
    }

    public void RecordAssigned(Guid userId)
    {
        LastAssignedUserId = userId;
        MarkUpdated();
    }

    /// <summary>Thành viên kế tiếp sau người được giao gần nhất (vòng tròn), lọc theo điều kiện.</summary>
    public Guid? NextMember(Func<Guid, bool> eligible)
    {
        var ordered = Members.Where(m => m.IsActive).OrderBy(m => m.DisplayOrder).Select(m => m.UserId).ToList();
        if (ordered.Count == 0) return null;
        var start = LastAssignedUserId is { } last ? ordered.IndexOf(last) + 1 : 0;
        for (var i = 0; i < ordered.Count; i++)
        {
            var candidate = ordered[(start + i) % ordered.Count];
            if (eligible(candidate)) return candidate;
        }
        return null;
    }
}

public class CrmAssignmentPoolMember
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid PoolId { get; private set; }
    public Guid UserId { get; private set; }
    public bool IsActive { get; private set; } = true;
    public int DisplayOrder { get; private set; }

    private CrmAssignmentPoolMember() { }

    public CrmAssignmentPoolMember(Guid poolId, Guid userId, bool isActive, int displayOrder)
    {
        PoolId = poolId;
        UserId = userId;
        IsActive = isActive;
        DisplayOrder = displayOrder;
    }
}
