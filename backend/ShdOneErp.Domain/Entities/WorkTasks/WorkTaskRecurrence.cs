using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.WorkTasks;

public static class RecurrenceFrequency
{
    public const string Daily = "Daily";
    public const string Weekly = "Weekly";
    public const string Monthly = "Monthly";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { Daily, Weekly, Monthly };
}

/// <summary>Một lần xuất hiện của mẫu lặp: ngày + buổi.</summary>
public readonly record struct RecurrenceOccurrence(DateOnly Date, string Session);

/// <summary>
/// Mẫu công việc định kỳ (mục 3.3). Sinh ra các <see cref="WorkTask"/> độc lập theo lịch:
///   Daily   : mỗi ngày (tuỳ chọn chỉ T2–T6), theo các buổi đã chọn.
///   Weekly  : các thứ trong tuần (1 = Thứ 2 … 7 = Chủ nhật), theo các buổi.
///   Monthly : các ngày trong tháng (1–31) và/hoặc -1 = ngày cuối tháng, theo các buổi.
/// </summary>
public class WorkTaskRecurrence : BaseEntity
{
    public const int MaxGenerateAheadDays = 31;

    private readonly List<WorkTaskRecurrenceRelation> _relations = new();

    public string Title { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public string Priority { get; private set; } = WorkTaskPriority.Normal;
    public decimal? EstimatedHours { get; private set; }
    public int? DueAfterDays { get; private set; }

    public Guid AssigneeUserId { get; private set; }
    public Guid? OrgUnitId { get; private set; }
    public Guid? LegalEntityId { get; private set; }

    public string Frequency { get; private set; } = RecurrenceFrequency.Daily;
    /// <summary>CSV buổi: "Morning,Afternoon" | "AllDay".</summary>
    public string Sessions { get; private set; } = WorkTaskSession.AllDay;
    /// <summary>CSV thứ trong tuần ISO (1..7) — dùng cho Weekly.</summary>
    public string? DaysOfWeek { get; private set; }
    /// <summary>CSV ngày trong tháng (1..31, -1 = cuối tháng) — dùng cho Monthly.</summary>
    public string? DaysOfMonth { get; private set; }
    public bool WorkingDaysOnly { get; private set; }

    public DateOnly StartDate { get; private set; }
    public DateOnly? EndDate { get; private set; }
    public int GenerateAheadDays { get; private set; } = 7;
    public DateOnly? LastGeneratedDate { get; private set; }
    public bool IsActive { get; private set; } = true;

    /// <summary>Null = giải theo cấu hình rà soát/duyệt; có giá trị = ghi đè cho mọi lần sinh.</summary>
    public bool? RequiresReviewOverride { get; private set; }
    public Guid? ReviewerUserId { get; private set; }
    public bool? RequiresApprovalOverride { get; private set; }
    public Guid? ApproverUserId { get; private set; }

    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public IReadOnlyCollection<WorkTaskRecurrenceRelation> Relations => _relations.AsReadOnly();

    private WorkTaskRecurrence() { }

    public WorkTaskRecurrence(Guid assigneeUserId, Guid? createdByUserId)
    {
        if (assigneeUserId == Guid.Empty)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Phải chọn người thực hiện.");
        AssigneeUserId = assigneeUserId;
        CreatedByUserId = createdByUserId;
    }

    public void Update(
        string title,
        string? description,
        string priority,
        decimal? estimatedHours,
        int? dueAfterDays,
        Guid assigneeUserId,
        Guid? orgUnitId,
        Guid? legalEntityId,
        Guid? userId)
    {
        if (string.IsNullOrWhiteSpace(title) || title.Trim().Length > WorkTask.MaxTitleLength)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Tiêu đề không được để trống và tối đa {WorkTask.MaxTitleLength} ký tự.");
        if (!WorkTaskPriority.All.Contains(priority))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Mức ưu tiên '{priority}' không hợp lệ.");
        if (estimatedHours is <= 0 or > 24)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Giờ ước tính mỗi lần phải trong khoảng (0, 24].");
        if (dueAfterDays is < 0 or > 365)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Số ngày tới hạn phải trong khoảng 0–365.");
        if (assigneeUserId == Guid.Empty)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Phải chọn người thực hiện.");

        Title = title.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        Priority = priority;
        EstimatedHours = estimatedHours;
        DueAfterDays = dueAfterDays;
        AssigneeUserId = assigneeUserId;
        OrgUnitId = orgUnitId;
        LegalEntityId = legalEntityId;
        Touch(userId);
    }

    public void SetSchedule(
        string frequency,
        IReadOnlyCollection<string> sessions,
        IReadOnlyCollection<int>? daysOfWeek,
        IReadOnlyCollection<int>? daysOfMonth,
        bool workingDaysOnly,
        DateOnly startDate,
        DateOnly? endDate,
        int generateAheadDays,
        Guid? userId)
    {
        if (!RecurrenceFrequency.All.Contains(frequency))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Tần suất '{frequency}' không hợp lệ.");

        var sessionSet = sessions.Select(s => s.Trim()).Where(s => s.Length > 0).Distinct().ToList();
        if (sessionSet.Count == 0 || sessionSet.Any(s => !WorkTaskSession.All.Contains(s)))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Phải chọn ít nhất một buổi hợp lệ (Sáng / Chiều / Cả ngày).");
        if (sessionSet.Contains(WorkTaskSession.AllDay) && sessionSet.Count > 1)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Đã chọn 'Cả ngày' thì không chọn thêm buổi sáng/chiều.");

        string? dow = null, dom = null;
        if (frequency == RecurrenceFrequency.Weekly)
        {
            var days = (daysOfWeek ?? Array.Empty<int>()).Distinct().OrderBy(d => d).ToList();
            if (days.Count == 0 || days.Any(d => d is < 1 or > 7))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", "Lặp theo tuần phải chọn ít nhất một thứ (Thứ 2 – Chủ nhật).");
            dow = string.Join(',', days);
        }
        else if (frequency == RecurrenceFrequency.Monthly)
        {
            var days = (daysOfMonth ?? Array.Empty<int>()).Distinct().OrderBy(d => d == -1 ? 99 : d).ToList();
            if (days.Count == 0 || days.Any(d => d != -1 && (d < 1 || d > 31)))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", "Lặp theo tháng phải chọn ít nhất một ngày (1–31 hoặc ngày cuối tháng).");
            dom = string.Join(',', days);
        }

        if (endDate.HasValue && endDate.Value < startDate)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        if (generateAheadDays is < 0 or > MaxGenerateAheadDays)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Số ngày sinh trước phải trong khoảng 0–{MaxGenerateAheadDays}.");

        var scheduleChanged = Frequency != frequency || StartDate != startDate;
        Frequency = frequency;
        Sessions = string.Join(',', OrderSessions(sessionSet));
        DaysOfWeek = dow;
        DaysOfMonth = dom;
        WorkingDaysOnly = frequency == RecurrenceFrequency.Daily && workingDaysOnly;
        StartDate = startDate;
        EndDate = endDate;
        GenerateAheadDays = generateAheadDays;

        // R-REC-04: dời ngày bắt đầu về sau mốc đã sinh không được sinh lại quá khứ.
        if (scheduleChanged && LastGeneratedDate.HasValue && LastGeneratedDate.Value < startDate.AddDays(-1))
            LastGeneratedDate = startDate.AddDays(-1);
        Touch(userId);
    }

    public void SetReviewOverride(bool? requiresReview, Guid? reviewerUserId, bool? requiresApproval, Guid? approverUserId, Guid? userId)
    {
        if (requiresReview == true && !reviewerUserId.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Bật rà soát thì phải chọn người rà soát.");
        if (requiresApproval == true && !approverUserId.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Bật phê duyệt thì phải chọn người phê duyệt.");
        RequiresReviewOverride = requiresReview;
        ReviewerUserId = requiresReview == true ? reviewerUserId : null;
        RequiresApprovalOverride = requiresApproval;
        ApproverUserId = requiresApproval == true ? approverUserId : null;
        Touch(userId);
    }

    public void ReplaceRelations(IReadOnlyList<WorkTaskRelationInput> inputs, Guid? userId)
    {
        WorkTask.ValidateRelations(inputs);
        _relations.Clear();
        var order = 0;
        foreach (var r in inputs)
            _relations.Add(new WorkTaskRecurrenceRelation(Id, r, order++));
        Touch(userId);
    }

    public void Pause(Guid? userId) { IsActive = false; Touch(userId); }
    public void Resume(Guid? userId) { IsActive = true; Touch(userId); }

    public void SoftDelete(Guid? userId) { IsDeleted = true; IsActive = false; Touch(userId); }

    public void MarkGeneratedThrough(DateOnly date)
    {
        if (!LastGeneratedDate.HasValue || date > LastGeneratedDate.Value)
            LastGeneratedDate = date;
    }

    public IReadOnlyList<string> SessionList =>
        Sessions.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    /// <summary>
    /// Tính các lần xuất hiện trong [from, to] (đã giao với StartDate..EndDate).
    /// Thuần tuý — không phụ thuộc trạng thái sinh, dùng được cho xem trước lịch.
    /// </summary>
    public IReadOnlyList<RecurrenceOccurrence> GetOccurrences(DateOnly from, DateOnly to)
    {
        var start = from < StartDate ? StartDate : from;
        var end = EndDate.HasValue && EndDate.Value < to ? EndDate.Value : to;
        var result = new List<RecurrenceOccurrence>();
        if (end < start)
            return result;

        var sessions = SessionList;
        var dow = ParseCsv(DaysOfWeek);
        var dom = ParseCsv(DaysOfMonth);

        for (var d = start; d <= end; d = d.AddDays(1))
        {
            if (!Matches(d, dow, dom))
                continue;
            foreach (var s in sessions)
                result.Add(new RecurrenceOccurrence(d, s));
        }
        return result;
    }

    private bool Matches(DateOnly date, HashSet<int> dow, HashSet<int> dom)
    {
        var isoDow = date.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)date.DayOfWeek;
        switch (Frequency)
        {
            case RecurrenceFrequency.Daily:
                return !WorkingDaysOnly || isoDow <= 5;
            case RecurrenceFrequency.Weekly:
                return dow.Contains(isoDow);
            case RecurrenceFrequency.Monthly:
                var lastDay = DateTime.DaysInMonth(date.Year, date.Month);
                // R-REC-03: ngày không tồn tại trong tháng thì bỏ qua; -1 = ngày cuối tháng.
                return dom.Contains(date.Day) || (dom.Contains(-1) && date.Day == lastDay);
            default:
                return false;
        }
    }

    private static HashSet<int> ParseCsv(string? csv) =>
        string.IsNullOrWhiteSpace(csv)
            ? new HashSet<int>()
            : csv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(x => int.TryParse(x, out var n) ? n : int.MinValue)
                .Where(n => n != int.MinValue)
                .ToHashSet();

    private static IEnumerable<string> OrderSessions(IEnumerable<string> sessions) =>
        sessions.OrderBy(s => s switch
        {
            WorkTaskSession.Morning => 1,
            WorkTaskSession.Afternoon => 2,
            _ => 0
        });

    private void Touch(Guid? userId)
    {
        UpdatedByUserId = userId;
        MarkUpdated();
    }
}

public class WorkTaskRecurrenceRelation : BaseEntity
{
    public Guid RecurrenceId { get; private set; }
    public string Role { get; private set; } = WorkTaskRelationRole.Related;
    public string EntityType { get; private set; } = string.Empty;
    public Guid? EntityId { get; private set; }
    public string DisplayName { get; private set; } = string.Empty;
    public string? ReferenceCode { get; private set; }
    public string? Note { get; private set; }
    public int DisplayOrder { get; private set; }

    private WorkTaskRecurrenceRelation() { }

    internal WorkTaskRecurrenceRelation(Guid recurrenceId, WorkTaskRelationInput input, int order)
    {
        RecurrenceId = recurrenceId;
        Role = input.Role;
        EntityType = input.EntityType.Trim().ToUpperInvariant();
        EntityId = input.EntityId;
        DisplayName = input.DisplayName.Trim();
        ReferenceCode = string.IsNullOrWhiteSpace(input.ReferenceCode) ? null : input.ReferenceCode.Trim();
        Note = string.IsNullOrWhiteSpace(input.Note) ? null : input.Note.Trim();
        DisplayOrder = order;
    }

    public WorkTaskRelationInput ToInput() => new(Role, EntityType, EntityId, DisplayName, ReferenceCode, Note);
}
