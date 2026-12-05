using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Tầng gán lịch (spec §4.1, TA-DEC-01): DailyOverride > Employee > OrgUnit > Branch > LegalEntity > Global.</summary>
public static class TaScheduleScopeTypes
{
    public const string Employee = "Employee";
    public const string OrgUnit = "OrgUnit";
    public const string Branch = "Branch";
    public const string LegalEntity = "LegalEntity";
    public const string Global = "Global";

    public static readonly IReadOnlyList<string> All = new[] { Employee, OrgUnit, Branch, LegalEntity, Global };
}

/// <summary>Gán mẫu tuần cho một phạm vi trong khoảng hiệu lực (thay TA_EmployeeWeeklyShift / Department… ).</summary>
public class TaScheduleAssignment : BaseEntity
{
    public Guid? LegalEntityId { get; private set; }
    public string ScopeType { get; private set; } = TaScheduleScopeTypes.Employee;
    public Guid? ScopeId { get; private set; }
    public Guid WeeklyPatternId { get; private set; }
    public DateOnly EffectiveFrom { get; private set; }
    public DateOnly? EffectiveTo { get; private set; }
    public string? Note { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private TaScheduleAssignment() { }

    /// <param name="legalEntityId">Pháp nhân của phạm vi; bắt buộc trừ khi <paramref name="scopeType"/> = Global.</param>
    public TaScheduleAssignment(string scopeType, Guid? scopeId, Guid? legalEntityId, Guid weeklyPatternId,
        DateOnly effectiveFrom, DateOnly? effectiveTo, string? note, Guid? userId)
    {
        if (!TaScheduleScopeTypes.All.Contains(scopeType))
            throw new BusinessRuleViolationException("TA_INVALID_SCOPE_TYPE", "Phạm vi gán lịch không hợp lệ.");
        var isGlobal = scopeType == TaScheduleScopeTypes.Global;
        if (isGlobal && (scopeId != null || legalEntityId != null))
            throw new BusinessRuleViolationException("TA_GLOBAL_SCOPE_HAS_ID", "Lịch dùng chung toàn tập đoàn không gắn với đối tượng cụ thể.");
        if (!isGlobal && (scopeId == null || scopeId == Guid.Empty || legalEntityId == null || legalEntityId == Guid.Empty))
            throw new BusinessRuleViolationException("TA_SCOPE_ID_REQUIRED", "Phải chọn đối tượng được gán lịch.");
        if (scopeType == TaScheduleScopeTypes.LegalEntity && scopeId != legalEntityId)
            throw new BusinessRuleViolationException("TA_SCOPE_LEGAL_ENTITY_MISMATCH", "Phạm vi pháp nhân không khớp.");

        ScopeType = scopeType;
        ScopeId = scopeId;
        LegalEntityId = legalEntityId;
        CreatedByUserId = userId;
        Apply(weeklyPatternId, effectiveFrom, effectiveTo, note);
    }

    public void Update(Guid weeklyPatternId, DateOnly effectiveFrom, DateOnly? effectiveTo, string? note, Guid? userId)
    {
        Apply(weeklyPatternId, effectiveFrom, effectiveTo, note);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    public bool Overlaps(DateOnly from, DateOnly? to)
        => EffectiveFrom <= (to ?? DateOnly.MaxValue) && from <= (EffectiveTo ?? DateOnly.MaxValue);

    private void Apply(Guid weeklyPatternId, DateOnly effectiveFrom, DateOnly? effectiveTo, string? note)
    {
        if (weeklyPatternId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_WEEKLY_PATTERN_REQUIRED", "Phải chọn mẫu tuần.");
        if (effectiveTo.HasValue && effectiveTo.Value < effectiveFrom)
            throw new BusinessRuleViolationException("TA_INVALID_EFFECTIVE_RANGE", "Ngày kết thúc hiệu lực phải sau hoặc bằng ngày bắt đầu.");
        if (note != null && note.Trim().Length > 500)
            throw new BusinessRuleViolationException("TA_NOTE_TOO_LONG", "Ghi chú tối đa 500 ký tự.");
        WeeklyPatternId = weeklyPatternId;
        EffectiveFrom = effectiveFrom;
        EffectiveTo = effectiveTo;
        Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
    }
}

public static class TaDailyOverrideSources
{
    public const string Manual = "Manual";
    public const string Import = "Import";
    /// <summary>Gán ca "Công tác cuối tuần" (quyết định PO 2026-12-03, survey §3).</summary>
    public const string MissionWeekend = "MissionWeekend";

    public static readonly IReadOnlyList<string> All = new[] { Manual, Import, MissionWeekend };
}

/// <summary>Đổi ca theo ngày cho một nhân viên (thay TA_EmployeeSpecialShift / DailyOverride) — tầng ưu tiên cao nhất.</summary>
public class TaDailyOverride : BaseEntity
{
    public Guid EmployeeId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public DateOnly WorkDate { get; private set; }
    public Guid DailyPatternId { get; private set; }
    public string Source { get; private set; } = TaDailyOverrideSources.Manual;
    public string? Reason { get; private set; }
    public Guid? LogRuleId { get; private set; }
    public Guid? LateEarlyRuleId { get; private set; }
    public Guid? GeneralRuleId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private TaDailyOverride() { }

    public TaDailyOverride(Guid employeeId, Guid legalEntityId, DateOnly workDate, Guid dailyPatternId, string source, string? reason, Guid? userId)
    {
        if (employeeId == Guid.Empty || legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        if (!TaDailyOverrideSources.All.Contains(source))
            throw new BusinessRuleViolationException("TA_INVALID_OVERRIDE_SOURCE", "Nguồn đổi ca không hợp lệ.");
        EmployeeId = employeeId;
        LegalEntityId = legalEntityId;
        WorkDate = workDate;
        Source = source;
        CreatedByUserId = userId;
        Apply(dailyPatternId, reason);
    }

    /// <param name="source">Truyền khi thao tác ghi đè đến từ nguồn khác (vd. đổi ca hàng loạt thủ công đè lên dòng Import).</param>
    public void Update(Guid dailyPatternId, string? reason, Guid? userId, string? source = null)
    {
        if (source != null)
        {
            if (!TaDailyOverrideSources.All.Contains(source))
                throw new BusinessRuleViolationException("TA_INVALID_OVERRIDE_SOURCE", "Nguồn đổi ca không hợp lệ.");
            Source = source;
        }
        Apply(dailyPatternId, reason);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    private void Apply(Guid dailyPatternId, string? reason)
    {
        if (dailyPatternId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_DAILY_PATTERN_REQUIRED", "Phải chọn mẫu ngày.");
        if (reason != null && reason.Trim().Length > 500)
            throw new BusinessRuleViolationException("TA_REASON_TOO_LONG", "Lý do tối đa 500 ký tự.");
        DailyPatternId = dailyPatternId;
        Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
    }
}
