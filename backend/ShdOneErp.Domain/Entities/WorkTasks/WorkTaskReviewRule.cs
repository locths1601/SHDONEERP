using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.WorkTasks;

public static class ReviewRuleTargetType
{
    public const string User = "User";
    public const string OrgUnit = "OrgUnit";
    public const string Default = "Default";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { User, OrgUnit, Default };

    /// <summary>Thứ tự ưu tiên giải quy tắc: nhân viên → phòng ban → mặc định.</summary>
    public static int Precedence(string targetType) => targetType switch
    {
        User => 1,
        OrgUnit => 2,
        _ => 3
    };
}

public static class ReviewerMode
{
    public const string None = "None";
    public const string DirectManager = "DirectManager";
    public const string SpecificUser = "SpecificUser";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { None, DirectManager, SpecificUser };
}

/// <summary>
/// Cấu hình người rà soát & người phê duyệt kết quả công việc (mục 3.4).
/// Giải theo thứ tự User → OrgUnit → Default; trong cùng mức, quy tắc có pháp nhân cụ thể được ưu tiên hơn quy tắc toàn hệ thống.
/// </summary>
public class WorkTaskReviewRule : BaseEntity
{
    public string Name { get; private set; } = string.Empty;
    public string TargetType { get; private set; } = ReviewRuleTargetType.Default;
    public Guid? TargetUserId { get; private set; }
    public Guid? TargetOrgUnitId { get; private set; }
    public Guid? LegalEntityId { get; private set; }

    public string ReviewMode { get; private set; } = ReviewerMode.None;
    public Guid? ReviewerUserId { get; private set; }
    public string ApprovalMode { get; private set; } = ReviewerMode.None;
    public Guid? ApproverUserId { get; private set; }
    /// <summary>Chỉ áp dụng cho công việc có ưu tiên ≥ giá trị này (null = mọi mức).</summary>
    public string? MinPriority { get; private set; }

    public bool IsActive { get; private set; } = true;
    public string? Note { get; private set; }
    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private WorkTaskReviewRule() { }

    public WorkTaskReviewRule(Guid? userId)
    {
        CreatedByUserId = userId;
    }

    public void Update(
        string name,
        string targetType,
        Guid? targetUserId,
        Guid? targetOrgUnitId,
        Guid? legalEntityId,
        string reviewMode,
        Guid? reviewerUserId,
        string approvalMode,
        Guid? approverUserId,
        string? minPriority,
        bool isActive,
        string? note,
        Guid? userId)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Trim().Length > 200)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Tên quy tắc không được để trống và tối đa 200 ký tự.");
        if (!ReviewRuleTargetType.All.Contains(targetType))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Đối tượng áp dụng '{targetType}' không hợp lệ.");
        if (targetType == ReviewRuleTargetType.User && !targetUserId.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Quy tắc theo nhân viên phải chọn nhân viên.");
        if (targetType == ReviewRuleTargetType.OrgUnit && !targetOrgUnitId.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Quy tắc theo phòng ban phải chọn phòng ban.");
        if (!ReviewerMode.All.Contains(reviewMode) || !ReviewerMode.All.Contains(approvalMode))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Chế độ rà soát / phê duyệt không hợp lệ.");
        if (reviewMode == ReviewerMode.SpecificUser && !reviewerUserId.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Phải chọn người rà soát cụ thể.");
        if (approvalMode == ReviewerMode.SpecificUser && !approverUserId.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Phải chọn người phê duyệt cụ thể.");
        if (minPriority is not null && !WorkTaskPriority.All.Contains(minPriority))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Mức ưu tiên '{minPriority}' không hợp lệ.");

        Name = name.Trim();
        TargetType = targetType;
        TargetUserId = targetType == ReviewRuleTargetType.User ? targetUserId : null;
        TargetOrgUnitId = targetType == ReviewRuleTargetType.OrgUnit ? targetOrgUnitId : null;
        LegalEntityId = legalEntityId;
        ReviewMode = reviewMode;
        ReviewerUserId = reviewMode == ReviewerMode.SpecificUser ? reviewerUserId : null;
        ApprovalMode = approvalMode;
        ApproverUserId = approvalMode == ReviewerMode.SpecificUser ? approverUserId : null;
        MinPriority = minPriority;
        IsActive = isActive;
        Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    public bool AppliesToPriority(string priority) =>
        MinPriority is null || WorkTaskPriority.Rank(priority) >= WorkTaskPriority.Rank(MinPriority);

    public void SoftDelete(Guid? userId)
    {
        IsDeleted = true;
        IsActive = false;
        UpdatedByUserId = userId;
        MarkUpdated();
    }
}

/// <summary>Kết quả giải luồng rà soát/duyệt cho một công việc cụ thể.</summary>
public sealed record ResolvedReviewFlow(
    bool RequiresReview,
    Guid? ReviewerUserId,
    bool RequiresApproval,
    Guid? ApproverUserId,
    Guid? RuleId,
    IReadOnlyList<string> Notes);

/// <summary>
/// Bộ giải quy tắc rà soát/duyệt — thuần domain để kiểm thử độc lập.
/// </summary>
public static class ReviewRuleResolver
{
    public static ResolvedReviewFlow Resolve(
        IEnumerable<WorkTaskReviewRule> rules,
        Guid assigneeUserId,
        Guid? orgUnitId,
        Guid? legalEntityId,
        string priority,
        Guid? directManagerUserId)
    {
        var candidates = rules
            .Where(r => r.IsActive && !r.IsDeleted)
            .Where(r => r.LegalEntityId is null || r.LegalEntityId == legalEntityId)
            .Where(r => r.TargetType switch
            {
                ReviewRuleTargetType.User => r.TargetUserId == assigneeUserId,
                ReviewRuleTargetType.OrgUnit => orgUnitId.HasValue && r.TargetOrgUnitId == orgUnitId,
                _ => true
            })
            .Where(r => r.AppliesToPriority(priority))
            .OrderBy(r => ReviewRuleTargetType.Precedence(r.TargetType))
            .ThenBy(r => r.LegalEntityId.HasValue ? 0 : 1)
            .ThenByDescending(r => WorkTaskPriority.Rank(r.MinPriority))
            .ThenBy(r => r.CreatedAtUtc)
            .ToList();

        var rule = candidates.FirstOrDefault();
        var notes = new List<string>();
        if (rule is null)
            return new ResolvedReviewFlow(false, null, false, null, null, notes);

        var reviewer = Pick(rule.ReviewMode, rule.ReviewerUserId, directManagerUserId, "rà soát", assigneeUserId, notes);
        var approver = Pick(rule.ApprovalMode, rule.ApproverUserId, directManagerUserId, "phê duyệt", assigneeUserId, notes);

        return new ResolvedReviewFlow(reviewer.HasValue, reviewer, approver.HasValue, approver, rule.Id, notes);
    }

    private static Guid? Pick(string mode, Guid? specific, Guid? manager, string stepName, Guid assignee, List<string> notes)
    {
        Guid? picked = mode switch
        {
            ReviewerMode.SpecificUser => specific,
            ReviewerMode.DirectManager => manager,
            _ => null
        };

        if (mode == ReviewerMode.DirectManager && !manager.HasValue)
        {
            notes.Add($"Bỏ qua bước {stepName}: người thực hiện chưa có quản lý trực tiếp liên kết tài khoản.");
            return null;
        }

        // R-REV-01: không tự rà soát / tự duyệt.
        if (picked.HasValue && picked.Value == assignee)
        {
            notes.Add($"Bỏ qua bước {stepName}: người được cấu hình trùng người thực hiện.");
            return null;
        }
        return picked;
    }
}
