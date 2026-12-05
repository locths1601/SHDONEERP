using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.WorkTasks;

// =========================================================================
// HẰNG SỐ NGHIỆP VỤ — xem docs/task/TASK_MODULE_BUSINESS_ANALYSIS_V1.md
// =========================================================================

/// <summary>Trạng thái vòng đời công việc (mục 4).</summary>
public static class WorkTaskStatus
{
    public const string Todo = "Todo";
    public const string InProgress = "InProgress";
    public const string Blocked = "Blocked";
    public const string InReview = "InReview";
    public const string PendingApproval = "PendingApproval";
    public const string Done = "Done";
    public const string Cancelled = "Cancelled";

    public static readonly IReadOnlySet<string> All = new HashSet<string>
        { Todo, InProgress, Blocked, InReview, PendingApproval, Done, Cancelled };

    public static bool IsClosed(string status) => status is Done or Cancelled;
}

public static class WorkTaskPriority
{
    public const string Low = "Low";
    public const string Normal = "Normal";
    public const string High = "High";
    public const string Urgent = "Urgent";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { Low, Normal, High, Urgent };

    public static int Rank(string? priority) => priority switch
    {
        Low => 1,
        Normal => 2,
        High => 3,
        Urgent => 4,
        _ => 0
    };
}

/// <summary>Buổi làm việc.</summary>
public static class WorkTaskSession
{
    public const string AllDay = "AllDay";
    public const string Morning = "Morning";
    public const string Afternoon = "Afternoon";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { AllDay, Morning, Afternoon };

    /// <summary>Giờ ước tính mặc định khi người dùng không nhập.</summary>
    public static decimal DefaultHours(string session) => session == AllDay ? 8m : 4m;
}

public static class WorkTaskSource
{
    public const string Manual = "Manual";
    public const string Recurring = "Recurring";
}

/// <summary>Vai trò của một quan hệ đầu mối / liên kết.</summary>
public static class WorkTaskRelationRole
{
    public const string PrimaryContact = "PrimaryContact";
    public const string SecondaryContact = "SecondaryContact";
    public const string Related = "Related";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { PrimaryContact, SecondaryContact, Related };
}

/// <summary>Hành động ghi vào lịch sử công việc.</summary>
public static class WorkTaskHistoryAction
{
    public const string Created = "Created";
    public const string Updated = "Updated";
    public const string Started = "Started";
    public const string Blocked = "Blocked";
    public const string Unblocked = "Unblocked";
    public const string Submitted = "Submitted";
    public const string ReviewPassed = "ReviewPassed";
    public const string ReviewReturned = "ReviewReturned";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
    public const string Cancelled = "Cancelled";
    public const string Reopened = "Reopened";
    public const string StepSkipped = "StepSkipped";
}

/// <summary>Danh mục loại đầu mối / liên kết (seed trong migration, mở rộng không cần sửa code).</summary>
public class WorkTaskRelationEntityType
{
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public bool CanBeContact { get; private set; }
    public bool HasLookup { get; private set; }
    public string? Icon { get; private set; }
    public int SortOrder { get; private set; }
    public bool IsActive { get; private set; }

    private WorkTaskRelationEntityType() { }
}

/// <summary>Đầu vào khai báo một quan hệ đầu mối / liên kết.</summary>
public sealed record WorkTaskRelationInput(
    string Role,
    string EntityType,
    Guid? EntityId,
    string DisplayName,
    string? ReferenceCode,
    string? Note);

// =========================================================================
// AGGREGATE: CÔNG VIỆC
// =========================================================================

/// <summary>
/// Công việc của nhân viên (aggregate root). Mọi chuyển trạng thái đi qua phương thức domain
/// và được ghi lịch sử. Kiểm tra quyền/vai trò người thao tác nằm ở tầng Application.
/// </summary>
public class WorkTask : BaseEntity
{
    public const int MaxTitleLength = 300;
    public const int MaxDescriptionLength = 4000;

    private readonly List<WorkTaskRelation> _relations = new();
    private readonly List<WorkTaskWorkLog> _workLogs = new();
    private readonly List<WorkTaskHistory> _histories = new();

    public string Code { get; private set; } = string.Empty;
    public string Title { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public string Priority { get; private set; } = WorkTaskPriority.Normal;
    public string Status { get; private set; } = WorkTaskStatus.Todo;
    public string Session { get; private set; } = WorkTaskSession.AllDay;
    public DateOnly PlannedDate { get; private set; }
    public DateOnly? DueDate { get; private set; }
    public decimal? EstimatedHours { get; private set; }
    public int ProgressPercent { get; private set; }

    public Guid AssigneeUserId { get; private set; }
    public Guid? AssignedByUserId { get; private set; }
    public Guid? OrgUnitId { get; private set; }
    public Guid? LegalEntityId { get; private set; }
    public Guid? ParentTaskId { get; private set; }

    public bool RequiresReview { get; private set; }
    public Guid? ReviewerUserId { get; private set; }
    public bool RequiresApproval { get; private set; }
    public Guid? ApproverUserId { get; private set; }
    public int ReturnCount { get; private set; }

    public string Source { get; private set; } = WorkTaskSource.Manual;
    public Guid? RecurrenceId { get; private set; }
    public DateOnly? OccurrenceDate { get; private set; }

    public DateTime? StartedAtUtc { get; private set; }
    public DateTime? SubmittedAtUtc { get; private set; }
    public DateTime? CompletedAtUtc { get; private set; }
    public DateOnly? CompletedDate { get; private set; }
    public string? ResultSummary { get; private set; }
    public string? BlockedReason { get; private set; }
    public string? LastReviewNote { get; private set; }

    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public IReadOnlyCollection<WorkTaskRelation> Relations => _relations.AsReadOnly();
    public IReadOnlyCollection<WorkTaskWorkLog> WorkLogs => _workLogs.AsReadOnly();
    public IReadOnlyCollection<WorkTaskHistory> Histories => _histories.AsReadOnly();

    private WorkTask() { }

    public WorkTask(string code, string title, Guid assigneeUserId, DateOnly plannedDate, Guid? createdByUserId)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Mã công việc không được để trống.");
        if (assigneeUserId == Guid.Empty)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Phải chọn người thực hiện.");

        Code = code.Trim().ToUpperInvariant();
        AssigneeUserId = assigneeUserId;
        AssignedByUserId = createdByUserId;
        CreatedByUserId = createdByUserId;
        PlannedDate = plannedDate;
        SetTitle(title);
        AddHistory(WorkTaskHistoryAction.Created, null, WorkTaskStatus.Todo, null, createdByUserId);
    }

    public bool IsClosed => WorkTaskStatus.IsClosed(Status);

    /// <summary>Khi việc đã nộp kết quả, không được đổi người rà soát/duyệt hay người thực hiện.</summary>
    public bool IsInApprovalFlow => Status is WorkTaskStatus.InReview or WorkTaskStatus.PendingApproval;

    public bool IsOverdue(DateOnly today) => !IsClosed && DueDate.HasValue && DueDate.Value < today;

    /// <summary>Giờ dùng tính workload (giờ ước tính hoặc mặc định theo buổi).</summary>
    public decimal EffectiveEstimatedHours => EstimatedHours ?? WorkTaskSession.DefaultHours(Session);

    // ---------------------------------------------------------------- thông tin

    public void UpdateDetails(
        string title,
        string? description,
        string priority,
        string session,
        DateOnly plannedDate,
        DateOnly? dueDate,
        decimal? estimatedHours,
        Guid? orgUnitId,
        Guid? legalEntityId,
        Guid? parentTaskId,
        Guid? userId)
    {
        EnsureEditable();

        if (!WorkTaskPriority.All.Contains(priority))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Mức ưu tiên '{priority}' không hợp lệ.");
        if (!WorkTaskSession.All.Contains(session))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Buổi làm việc '{session}' không hợp lệ.");
        if (dueDate.HasValue && dueDate.Value < plannedDate)
            throw new BusinessRuleViolationException("INVALID_DUE_DATE", "Hạn hoàn thành phải sau hoặc bằng ngày làm.");
        if (estimatedHours.HasValue && (estimatedHours.Value <= 0 || estimatedHours.Value > 999))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Giờ ước tính phải lớn hơn 0 và không quá 999.");
        if (parentTaskId.HasValue && parentTaskId.Value == Id)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Công việc không thể là việc cha của chính nó.");
        if (description is { Length: > MaxDescriptionLength })
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Mô tả tối đa {MaxDescriptionLength} ký tự.");

        SetTitle(title);
        Description = Normalize(description);
        Priority = priority;
        Session = session;
        PlannedDate = plannedDate;
        DueDate = dueDate;
        EstimatedHours = estimatedHours;
        OrgUnitId = orgUnitId;
        LegalEntityId = legalEntityId;
        ParentTaskId = parentTaskId;
        Touch(userId);
    }

    public void AssignTo(Guid assigneeUserId, Guid? userId)
    {
        EnsureEditable();
        if (IsInApprovalFlow)
            throw new BusinessRuleViolationException("INVALID_STATE", "Không đổi người thực hiện khi công việc đang chờ rà soát/phê duyệt.");
        if (assigneeUserId == Guid.Empty)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Phải chọn người thực hiện.");

        if (AssigneeUserId != assigneeUserId)
        {
            AssigneeUserId = assigneeUserId;
            AssignedByUserId = userId;
        }
        Touch(userId);
    }

    /// <summary>Cấu hình luồng rà soát/phê duyệt. Người thực hiện không được tự rà soát/duyệt (R-REV-01).</summary>
    public void SetReviewFlow(bool requiresReview, Guid? reviewerUserId, bool requiresApproval, Guid? approverUserId, Guid? userId)
    {
        EnsureEditable();
        if (IsInApprovalFlow)
            throw new BusinessRuleViolationException("INVALID_STATE", "Không đổi người rà soát/phê duyệt khi công việc đã nộp kết quả.");

        if (requiresReview && !reviewerUserId.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Bật rà soát thì phải chọn người rà soát.");
        if (requiresApproval && !approverUserId.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Bật phê duyệt thì phải chọn người phê duyệt.");
        if (requiresReview && reviewerUserId == AssigneeUserId)
            throw new BusinessRuleViolationException("SELF_REVIEW_NOT_ALLOWED", "Người thực hiện không thể tự rà soát công việc của mình.");
        if (requiresApproval && approverUserId == AssigneeUserId)
            throw new BusinessRuleViolationException("SELF_REVIEW_NOT_ALLOWED", "Người thực hiện không thể tự phê duyệt công việc của mình.");

        RequiresReview = requiresReview;
        ReviewerUserId = requiresReview ? reviewerUserId : null;
        RequiresApproval = requiresApproval;
        ApproverUserId = requiresApproval ? approverUserId : null;
        Touch(userId);
    }

    public void MarkAsRecurringOccurrence(Guid recurrenceId, DateOnly occurrenceDate)
    {
        Source = WorkTaskSource.Recurring;
        RecurrenceId = recurrenceId;
        OccurrenceDate = occurrenceDate;
    }

    /// <summary>Thay toàn bộ danh sách đầu mối / liên kết. Tối đa 1 đầu mối chính.</summary>
    public void ReplaceRelations(IReadOnlyList<WorkTaskRelationInput> inputs, Guid? userId)
    {
        EnsureEditable();
        ValidateRelations(inputs);

        _relations.Clear();
        var order = 0;
        foreach (var r in inputs)
            _relations.Add(new WorkTaskRelation(Id, r, order++));
        Touch(userId);
    }

    public static void ValidateRelations(IReadOnlyList<WorkTaskRelationInput> inputs)
    {
        if (inputs.Count > 50)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Tối đa 50 đầu mối / liên kết cho một công việc.");
        if (inputs.Count(r => r.Role == WorkTaskRelationRole.PrimaryContact) > 1)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Một công việc chỉ có tối đa 1 đầu mối chính.");

        var keys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var r in inputs)
        {
            if (!WorkTaskRelationRole.All.Contains(r.Role))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Vai trò đầu mối '{r.Role}' không hợp lệ.");
            if (string.IsNullOrWhiteSpace(r.EntityType))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", "Loại đầu mối không được để trống.");
            if (string.IsNullOrWhiteSpace(r.DisplayName))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", "Tên đầu mối không được để trống.");

            var key = $"{r.EntityType.Trim()}|{(r.EntityId?.ToString() ?? r.DisplayName.Trim())}";
            if (!keys.Add(key))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Đầu mối '{r.DisplayName}' bị khai báo trùng.");
        }
    }

    // ---------------------------------------------------------------- vòng đời

    public void Start(Guid? userId)
    {
        EnsureStatus(WorkTaskStatus.Todo);
        ChangeStatus(WorkTaskStatus.InProgress, WorkTaskHistoryAction.Started, null, userId);
        StartedAtUtc ??= DateTime.UtcNow;
    }

    public void Block(string reason, Guid? userId)
    {
        EnsureStatus(WorkTaskStatus.Todo, WorkTaskStatus.InProgress);
        var note = Require(reason, "Phải mô tả khó khăn / vướng mắc.");
        BlockedReason = note;
        StartedAtUtc ??= DateTime.UtcNow;
        ChangeStatus(WorkTaskStatus.Blocked, WorkTaskHistoryAction.Blocked, note, userId);
    }

    public void Unblock(string? note, Guid? userId)
    {
        EnsureStatus(WorkTaskStatus.Blocked);
        BlockedReason = null;
        ChangeStatus(WorkTaskStatus.InProgress, WorkTaskHistoryAction.Unblocked, Normalize(note), userId);
    }

    /// <summary>Nộp kết quả: chuyển rà soát → phê duyệt → hoàn thành tuỳ cấu hình.</summary>
    public void Submit(string resultSummary, DateOnly today, Guid? userId)
    {
        EnsureStatus(WorkTaskStatus.Todo, WorkTaskStatus.InProgress, WorkTaskStatus.Blocked);
        ResultSummary = Require(resultSummary, "Phải nhập tóm tắt kết quả công việc.");
        ProgressPercent = 100;
        BlockedReason = null;
        SubmittedAtUtc = DateTime.UtcNow;
        StartedAtUtc ??= SubmittedAtUtc;

        if (RequiresReview)
            ChangeStatus(WorkTaskStatus.InReview, WorkTaskHistoryAction.Submitted, ResultSummary, userId);
        else if (RequiresApproval)
            ChangeStatus(WorkTaskStatus.PendingApproval, WorkTaskHistoryAction.Submitted, ResultSummary, userId);
        else
            Complete(WorkTaskHistoryAction.Submitted, ResultSummary, today, userId);
    }

    public void Review(bool passed, string? note, DateOnly today, Guid? userId)
    {
        EnsureStatus(WorkTaskStatus.InReview);
        if (passed)
        {
            LastReviewNote = Normalize(note);
            if (RequiresApproval)
                ChangeStatus(WorkTaskStatus.PendingApproval, WorkTaskHistoryAction.ReviewPassed, LastReviewNote, userId);
            else
                Complete(WorkTaskHistoryAction.ReviewPassed, LastReviewNote, today, userId);
        }
        else
        {
            LastReviewNote = Require(note, "Phải nhập lý do trả lại.");
            ReturnCount++;
            ChangeStatus(WorkTaskStatus.InProgress, WorkTaskHistoryAction.ReviewReturned, LastReviewNote, userId);
        }
    }

    public void Approve(bool approved, string? note, DateOnly today, Guid? userId)
    {
        EnsureStatus(WorkTaskStatus.PendingApproval);
        if (approved)
        {
            LastReviewNote = Normalize(note);
            Complete(WorkTaskHistoryAction.Approved, LastReviewNote, today, userId);
        }
        else
        {
            LastReviewNote = Require(note, "Phải nhập lý do từ chối.");
            ReturnCount++;
            ChangeStatus(WorkTaskStatus.InProgress, WorkTaskHistoryAction.Rejected, LastReviewNote, userId);
        }
    }

    public void Cancel(string reason, Guid? userId)
    {
        if (IsClosed)
            throw new BusinessRuleViolationException("INVALID_STATE", "Công việc đã đóng, không thể huỷ.");
        var note = Require(reason, "Phải nhập lý do huỷ.");
        ChangeStatus(WorkTaskStatus.Cancelled, WorkTaskHistoryAction.Cancelled, note, userId);
    }

    public void Reopen(string reason, Guid? userId)
    {
        EnsureStatus(WorkTaskStatus.Done);
        var note = Require(reason, "Phải nhập lý do mở lại.");
        CompletedAtUtc = null;
        CompletedDate = null;
        ChangeStatus(WorkTaskStatus.InProgress, WorkTaskHistoryAction.Reopened, note, userId);
    }

    /// <summary>Ghi nhận bỏ qua bước rà soát/duyệt (vd. người được cấu hình trùng người thực hiện).</summary>
    public void NoteSkippedStep(string note, Guid? userId) =>
        AddHistory(WorkTaskHistoryAction.StepSkipped, Status, Status, note, userId);

    public WorkTaskWorkLog AddWorkLog(
        DateOnly logDate,
        decimal hours,
        int? progressPercent,
        string content,
        string? difficulty,
        string? nextPlan,
        DateOnly today,
        int maxBackfillDays,
        Guid? userId)
    {
        if (IsClosed)
            throw new BusinessRuleViolationException("INVALID_STATE", "Công việc đã đóng, không thể ghi nhật ký.");
        if (logDate > today)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Không ghi nhật ký cho ngày trong tương lai.");
        if (logDate < today.AddDays(-maxBackfillDays))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Chỉ được ghi bù nhật ký tối đa {maxBackfillDays} ngày.");
        if (hours < 0 || hours > 24)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Số giờ phải trong khoảng 0–24.");
        if (progressPercent is < 0 or > 100)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Tiến độ phải trong khoảng 0–100%.");

        var log = new WorkTaskWorkLog(Id, logDate, hours, progressPercent ?? ProgressPercent,
            Require(content, "Phải nhập nội dung đã làm."), Normalize(difficulty), Normalize(nextPlan), userId);
        _workLogs.Add(log);

        if (progressPercent.HasValue && !IsInApprovalFlow)
            ProgressPercent = Math.Min(progressPercent.Value, 99); // 100% chỉ đạt khi nộp kết quả

        if (Status == WorkTaskStatus.Todo)
        {
            StartedAtUtc ??= DateTime.UtcNow;
            ChangeStatus(WorkTaskStatus.InProgress, WorkTaskHistoryAction.Started, null, userId);
        }
        Touch(userId);
        return log;
    }

    public void SoftDelete(Guid? userId)
    {
        if (Status is not (WorkTaskStatus.Todo or WorkTaskStatus.Cancelled))
            throw new BusinessRuleViolationException("INVALID_STATE", "Chỉ xoá được công việc chưa bắt đầu hoặc đã huỷ.");
        IsDeleted = true;
        Touch(userId);
    }

    // ---------------------------------------------------------------- helpers

    private void Complete(string action, string? note, DateOnly today, Guid? userId)
    {
        CompletedAtUtc = DateTime.UtcNow;
        CompletedDate = today;
        ProgressPercent = 100;
        ChangeStatus(WorkTaskStatus.Done, action, note, userId);
    }

    private void ChangeStatus(string toStatus, string action, string? note, Guid? userId)
    {
        var from = Status;
        Status = toStatus;
        AddHistory(action, from, toStatus, note, userId);
        Touch(userId);
    }

    private void AddHistory(string action, string? from, string? to, string? note, Guid? userId) =>
        _histories.Add(new WorkTaskHistory(Id, action, from, to, note, userId));

    private void SetTitle(string title)
    {
        if (string.IsNullOrWhiteSpace(title))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Tiêu đề công việc không được để trống.");
        var t = title.Trim();
        if (t.Length > MaxTitleLength)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Tiêu đề tối đa {MaxTitleLength} ký tự.");
        Title = t;
    }

    private void EnsureEditable()
    {
        if (IsDeleted || IsClosed)
            throw new BusinessRuleViolationException("INVALID_STATE", "Công việc đã đóng hoặc đã xoá, không thể chỉnh sửa.");
    }

    private void EnsureStatus(params string[] allowed)
    {
        if (IsDeleted)
            throw new BusinessRuleViolationException("INVALID_STATE", "Công việc đã bị xoá.");
        if (!allowed.Contains(Status))
            throw new BusinessRuleViolationException("INVALID_STATE",
                $"Không thể thực hiện thao tác khi công việc đang ở trạng thái '{Status}'.");
    }

    private void Touch(Guid? userId)
    {
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    private static string? Normalize(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static string Require(string? value, string message) =>
        string.IsNullOrWhiteSpace(value) ? throw new BusinessRuleViolationException("VALIDATION_ERROR", message) : value.Trim();
}

/// <summary>Đầu mối chính / phụ hoặc liên kết thực thể của công việc.</summary>
public class WorkTaskRelation : BaseEntity
{
    public Guid TaskId { get; private set; }
    public string Role { get; private set; } = WorkTaskRelationRole.Related;
    public string EntityType { get; private set; } = string.Empty;
    public Guid? EntityId { get; private set; }
    public string DisplayName { get; private set; } = string.Empty;
    public string? ReferenceCode { get; private set; }
    public string? Note { get; private set; }
    public int DisplayOrder { get; private set; }

    private WorkTaskRelation() { }

    internal WorkTaskRelation(Guid taskId, WorkTaskRelationInput input, int order)
    {
        TaskId = taskId;
        Role = input.Role;
        EntityType = input.EntityType.Trim().ToUpperInvariant();
        EntityId = input.EntityId;
        DisplayName = input.DisplayName.Trim();
        ReferenceCode = string.IsNullOrWhiteSpace(input.ReferenceCode) ? null : input.ReferenceCode.Trim();
        Note = string.IsNullOrWhiteSpace(input.Note) ? null : input.Note.Trim();
        DisplayOrder = order;
    }
}

/// <summary>Nhật ký tiến độ — nguồn sự thật cho "hôm trước làm gì / hôm nay làm gì / khó khăn".</summary>
public class WorkTaskWorkLog : BaseEntity
{
    public Guid TaskId { get; private set; }
    public DateOnly LogDate { get; private set; }
    public decimal Hours { get; private set; }
    public int ProgressPercent { get; private set; }
    public string Content { get; private set; } = string.Empty;
    public string? Difficulty { get; private set; }
    public string? NextPlan { get; private set; }
    public Guid? CreatedByUserId { get; private set; }

    private WorkTaskWorkLog() { }

    internal WorkTaskWorkLog(Guid taskId, DateOnly logDate, decimal hours, int progressPercent,
        string content, string? difficulty, string? nextPlan, Guid? userId)
    {
        TaskId = taskId;
        LogDate = logDate;
        Hours = hours;
        ProgressPercent = progressPercent;
        Content = content;
        Difficulty = difficulty;
        NextPlan = nextPlan;
        CreatedByUserId = userId;
    }
}

public class WorkTaskHistory : BaseEntity
{
    public Guid TaskId { get; private set; }
    public string Action { get; private set; } = string.Empty;
    public string? FromStatus { get; private set; }
    public string? ToStatus { get; private set; }
    public string? Note { get; private set; }
    public Guid? ActorUserId { get; private set; }

    private WorkTaskHistory() { }

    internal WorkTaskHistory(Guid taskId, string action, string? fromStatus, string? toStatus, string? note, Guid? actorUserId)
    {
        TaskId = taskId;
        Action = action;
        FromStatus = fromStatus;
        ToStatus = toStatus;
        Note = note is { Length: > 2000 } ? note[..2000] : note;
        ActorUserId = actorUserId;
    }
}
