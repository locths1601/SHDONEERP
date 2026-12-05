using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm.Setup;

/// <summary>Tông màu hiển thị chuẩn của badge trạng thái nhân sự (khớp BadgeProps['variant'] ở frontend).</summary>
public static class EmployeeStatusBadges
{
    public const string Success = "success";
    public const string Info = "info";
    public const string Warning = "warning";
    public const string Danger = "danger";
    public const string Neutral = "neutral";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        Success, Info, Warning, Danger, Neutral,
    };

    public static string Normalize(string? tone)
    {
        var value = string.IsNullOrWhiteSpace(tone) ? Info : tone.Trim().ToLowerInvariant();
        if (!All.Contains(value))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_BADGE_TONE", "Tông màu hiển thị phải là success, info, warning, danger hoặc neutral.");
        return value;
    }
}

/// <summary>
/// Danh mục trạng thái nhân sự (/hrm/setup → employee-statuses, global).
/// 4 trạng thái cốt lõi (PROBATION, ACTIVE, ON_LEAVE, RESIGNED) gắn IsSystem = true để bảo toàn quy tắc vòng đời.
/// </summary>
public class EmployeeStatus : HrmSetupCatalogItem
{
    public string BadgeTone { get; private set; } = EmployeeStatusBadges.Info;
    public bool AllowedOnOnboarding { get; private set; }
    public bool CountsAsWorking { get; private set; } = true;

    private EmployeeStatus() { }

    public EmployeeStatus(
        string code,
        string name,
        string? description,
        int sortOrder,
        string badgeTone,
        bool allowedOnOnboarding,
        bool countsAsWorking,
        bool isSystem = false)
        : base(null, code, name, description, sortOrder, isSystem)
    {
        SetAttributes(badgeTone, allowedOnOnboarding, countsAsWorking);
    }

    public void SetAttributes(string badgeTone, bool allowedOnOnboarding, bool countsAsWorking)
    {
        BadgeTone = EmployeeStatusBadges.Normalize(badgeTone);
        AllowedOnOnboarding = allowedOnOnboarding;
        CountsAsWorking = countsAsWorking;
        MarkUpdated();
    }
}
