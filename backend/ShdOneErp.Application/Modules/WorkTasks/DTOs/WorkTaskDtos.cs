namespace ShdOneErp.Application.Modules.WorkTasks.DTOs;

// =========================================================================
// REQUESTS (write-side)
// =========================================================================

public class WorkTaskRelationRequest
{
    public string Role { get; set; } = "Related";
    public string EntityType { get; set; } = string.Empty;
    public Guid? EntityId { get; set; }
    public string DisplayName { get; set; } = string.Empty;
    public string? ReferenceCode { get; set; }
    public string? Note { get; set; }
}

public class SaveWorkTaskRequest
{
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Priority { get; set; } = "Normal";
    public string Session { get; set; } = "AllDay";
    public DateTime PlannedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public decimal? EstimatedHours { get; set; }
    /// <summary>Null = giao cho chính mình.</summary>
    public Guid? AssigneeUserId { get; set; }
    /// <summary>Null = tự suy ra từ phân công chính của người thực hiện.</summary>
    public Guid? OrgUnitId { get; set; }
    public Guid? ParentTaskId { get; set; }

    /// <summary>
    /// false (mặc định) = giải người rà soát/duyệt theo cấu hình;
    /// true = dùng các giá trị khai báo dưới đây (R-REV-02).
    /// </summary>
    public bool OverrideReviewFlow { get; set; }
    public bool RequiresReview { get; set; }
    public Guid? ReviewerUserId { get; set; }
    public bool RequiresApproval { get; set; }
    public Guid? ApproverUserId { get; set; }

    public List<WorkTaskRelationRequest> Relations { get; set; } = new();
    /// <summary>Bắt buộc khi cập nhật (optimistic concurrency).</summary>
    public string? RowVersion { get; set; }
}

public class WorkTaskActionRequest
{
    public string? Note { get; set; }
    public string? RowVersion { get; set; }
}

public class WorkTaskDecisionRequest
{
    /// <summary>Review: true = đạt, false = trả lại. Approve: true = duyệt, false = từ chối.</summary>
    public bool Accepted { get; set; }
    public string? Note { get; set; }
    public string? RowVersion { get; set; }
}

public class AddWorkLogRequest
{
    public DateTime? LogDate { get; set; }
    public decimal Hours { get; set; }
    public int? ProgressPercent { get; set; }
    public string Content { get; set; } = string.Empty;
    public string? Difficulty { get; set; }
    public string? NextPlan { get; set; }
}

public class SaveRecurrenceRequest
{
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Priority { get; set; } = "Normal";
    public decimal? EstimatedHours { get; set; }
    public int? DueAfterDays { get; set; }
    public Guid? AssigneeUserId { get; set; }
    public Guid? OrgUnitId { get; set; }

    public string Frequency { get; set; } = "Daily";
    public List<string> Sessions { get; set; } = new() { "AllDay" };
    public List<int>? DaysOfWeek { get; set; }
    public List<int>? DaysOfMonth { get; set; }
    public bool WorkingDaysOnly { get; set; }
    public DateTime StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    public int GenerateAheadDays { get; set; } = 7;

    public bool? RequiresReview { get; set; }
    public Guid? ReviewerUserId { get; set; }
    public bool? RequiresApproval { get; set; }
    public Guid? ApproverUserId { get; set; }

    public List<WorkTaskRelationRequest> Relations { get; set; } = new();
    public string? RowVersion { get; set; }
}

public class RecurrencePreviewItemDto
{
    public DateTime Date { get; set; }
    public string Session { get; set; } = string.Empty;
}

public class RecurrenceGenerationResultDto
{
    public int RecurrenceCount { get; set; }
    public int CreatedCount { get; set; }
    public DateTime ThroughDate { get; set; }
}

public class SaveReviewRuleRequest
{
    public string Name { get; set; } = string.Empty;
    public string TargetType { get; set; } = "Default";
    public Guid? TargetUserId { get; set; }
    public Guid? TargetOrgUnitId { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string ReviewMode { get; set; } = "None";
    public Guid? ReviewerUserId { get; set; }
    public string ApprovalMode { get; set; } = "None";
    public Guid? ApproverUserId { get; set; }
    public string? MinPriority { get; set; }
    public bool IsActive { get; set; } = true;
    public string? Note { get; set; }
    public string? RowVersion { get; set; }
}

public class ResolvedReviewFlowDto
{
    public bool RequiresReview { get; set; }
    public Guid? ReviewerUserId { get; set; }
    public string? ReviewerName { get; set; }
    public bool RequiresApproval { get; set; }
    public Guid? ApproverUserId { get; set; }
    public string? ApproverName { get; set; }
    public Guid? RuleId { get; set; }
    public string? RuleName { get; set; }
    public List<string> Notes { get; set; } = new();
}

// =========================================================================
// QUERY PARAMETERS & READ MODELS (SP)
// =========================================================================

public class WorkTaskQuery
{
    public string? View { get; set; } = "mine";
    public string? Status { get; set; }
    public string? Priority { get; set; }
    public Guid? AssigneeUserId { get; set; }
    public Guid? OrgUnitId { get; set; }
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public string? RelationEntityType { get; set; }
    public Guid? RelationEntityId { get; set; }
    public Guid? RecurrenceId { get; set; }
    public string? SearchTerm { get; set; }
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class WorkTaskListItemDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Priority { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string Session { get; set; } = string.Empty;
    public DateTime PlannedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public int ProgressPercent { get; set; }
    public decimal? EstimatedHours { get; set; }
    public decimal LoggedHours { get; set; }
    public string Source { get; set; } = string.Empty;
    public Guid? RecurrenceId { get; set; }
    public int ReturnCount { get; set; }
    public Guid AssigneeUserId { get; set; }
    public string? AssigneeName { get; set; }
    public Guid? AssignedByUserId { get; set; }
    public string? AssignedByName { get; set; }
    public bool RequiresReview { get; set; }
    public Guid? ReviewerUserId { get; set; }
    public string? ReviewerName { get; set; }
    public bool RequiresApproval { get; set; }
    public Guid? ApproverUserId { get; set; }
    public string? ApproverName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public string? PrimaryContactName { get; set; }
    public string? PrimaryContactType { get; set; }
    public int RelationCount { get; set; }
    public bool IsOverdue { get; set; }
    public DateTime? CompletedDate { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
}

public class WorkTaskRelationDto
{
    public Guid Id { get; set; }
    public string Role { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public string? EntityTypeName { get; set; }
    public Guid? EntityId { get; set; }
    public string DisplayName { get; set; } = string.Empty;
    public string? ReferenceCode { get; set; }
    public string? Note { get; set; }
    public int DisplayOrder { get; set; }
}

public class WorkTaskWorkLogDto
{
    public Guid Id { get; set; }
    public DateTime LogDate { get; set; }
    public decimal Hours { get; set; }
    public int ProgressPercent { get; set; }
    public string Content { get; set; } = string.Empty;
    public string? Difficulty { get; set; }
    public string? NextPlan { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class WorkTaskHistoryDto
{
    public Guid Id { get; set; }
    public string Action { get; set; } = string.Empty;
    public string? FromStatus { get; set; }
    public string? ToStatus { get; set; }
    public string? Note { get; set; }
    public Guid? ActorUserId { get; set; }
    public string? ActorName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class WorkTaskChildDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public int ProgressPercent { get; set; }
    public DateTime? DueDate { get; set; }
    public string? AssigneeName { get; set; }
}

/// <summary>Các thao tác người xem hiện tại được phép trên công việc (tính ở tầng Application).</summary>
public class WorkTaskCapabilitiesDto
{
    public bool CanEdit { get; set; }
    public bool CanStart { get; set; }
    public bool CanBlock { get; set; }
    public bool CanUnblock { get; set; }
    public bool CanSubmit { get; set; }
    public bool CanLogWork { get; set; }
    public bool CanReview { get; set; }
    public bool CanApprove { get; set; }
    public bool CanCancel { get; set; }
    public bool CanReopen { get; set; }
    public bool CanDelete { get; set; }
}

public class WorkTaskDetailDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Priority { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string Session { get; set; } = string.Empty;
    public DateTime PlannedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public decimal? EstimatedHours { get; set; }
    public int ProgressPercent { get; set; }
    public Guid AssigneeUserId { get; set; }
    public string? AssigneeName { get; set; }
    public Guid? AssignedByUserId { get; set; }
    public string? AssignedByName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? ParentTaskId { get; set; }
    public string? ParentTaskCode { get; set; }
    public string? ParentTaskTitle { get; set; }
    public bool RequiresReview { get; set; }
    public Guid? ReviewerUserId { get; set; }
    public string? ReviewerName { get; set; }
    public bool RequiresApproval { get; set; }
    public Guid? ApproverUserId { get; set; }
    public string? ApproverName { get; set; }
    public int ReturnCount { get; set; }
    public string Source { get; set; } = string.Empty;
    public Guid? RecurrenceId { get; set; }
    public string? RecurrenceTitle { get; set; }
    public DateTime? OccurrenceDate { get; set; }
    public DateTime? StartedAtUtc { get; set; }
    public DateTime? SubmittedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
    public DateTime? CompletedDate { get; set; }
    public string? ResultSummary { get; set; }
    public string? BlockedReason { get; set; }
    public string? LastReviewNote { get; set; }
    public decimal LoggedHours { get; set; }
    public bool IsOverdue { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }

    public List<WorkTaskRelationDto> Relations { get; set; } = new();
    public List<WorkTaskWorkLogDto> WorkLogs { get; set; } = new();
    public List<WorkTaskHistoryDto> Histories { get; set; } = new();
    public List<WorkTaskChildDto> Children { get; set; } = new();
    public WorkTaskCapabilitiesDto Capabilities { get; set; } = new();
}

public class MyDaySummaryDto
{
    public DateTime Date { get; set; }
    public DateTime? PreviousLogDate { get; set; }
    public int TodayCount { get; set; }
    public int TodayDoneCount { get; set; }
    public int OverdueCount { get; set; }
    public int BlockedCount { get; set; }
    public int PendingMyReviewCount { get; set; }
    public int PendingMyApprovalCount { get; set; }
    public decimal LoggedHoursToday { get; set; }
}

public class MyDayTaskDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Priority { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string Session { get; set; } = string.Empty;
    public DateTime PlannedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public int ProgressPercent { get; set; }
    public decimal? EstimatedHours { get; set; }
    public string Source { get; set; } = string.Empty;
    public string? PrimaryContactName { get; set; }
    public string? PrimaryContactType { get; set; }
    public decimal LoggedHoursToday { get; set; }
    public bool IsOverdue { get; set; }
    /// <summary>Today | Overdue | CarryOver</summary>
    public string Bucket { get; set; } = string.Empty;
    public string? BlockedReason { get; set; }
    public int ReturnCount { get; set; }
    public string? LastReviewNote { get; set; }
    public byte[]? RowVersion { get; set; }
}

public class MyDayLogDto
{
    public Guid Id { get; set; }
    public Guid TaskId { get; set; }
    public string TaskCode { get; set; } = string.Empty;
    public string TaskTitle { get; set; } = string.Empty;
    public string TaskStatus { get; set; } = string.Empty;
    public DateTime LogDate { get; set; }
    public decimal Hours { get; set; }
    public int ProgressPercent { get; set; }
    public string Content { get; set; } = string.Empty;
    public string? Difficulty { get; set; }
    public string? NextPlan { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class MyDayDto
{
    public MyDaySummaryDto Summary { get; set; } = new();
    public List<MyDayTaskDto> Tasks { get; set; } = new();
    public List<MyDayLogDto> PreviousLogs { get; set; } = new();
}

public class AttentionCountDto
{
    public string Kind { get; set; } = string.Empty;
    public int Count { get; set; }
}

/// <summary>Một mục nhắc việc "Cần chú ý" (sp_Task_Attention_Get).</summary>
public class AttentionItemDto
{
    /// <summary>MyOverdue | MyBlocked | MyReturned | MyDueToday | MyStale | ReviewWaiting | ApprovalWaiting | TeamBlocked | TeamOverdue</summary>
    public string Kind { get; set; } = string.Empty;
    /// <summary>1 = khẩn, 2 = cần làm, 3 = nhắc nhẹ.</summary>
    public int Severity { get; set; }
    /// <summary>Số ngày trễ / đã chờ / chưa cập nhật (tuỳ loại); MyReturned = số lần bị trả lại.</summary>
    public int Days { get; set; }
    public string? Detail { get; set; }
    public Guid TaskId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string Priority { get; set; } = string.Empty;
    public string Session { get; set; } = string.Empty;
    public DateTime PlannedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public int ProgressPercent { get; set; }
    public int ReturnCount { get; set; }
    public byte[]? RowVersion { get; set; }
    public Guid AssigneeUserId { get; set; }
    public string? AssigneeName { get; set; }
    public string? PrimaryContactName { get; set; }
}

public class AttentionDto
{
    public List<AttentionCountDto> Counts { get; set; } = new();
    public List<AttentionItemDto> Items { get; set; } = new();
}

public class WorkloadRowDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
    public string? JobTitle { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public int OpenCount { get; set; }
    public int OverdueCount { get; set; }
    public int BlockedCount { get; set; }
    public int InApprovalCount { get; set; }
    public int PlannedInPeriodCount { get; set; }
    public int DoneInPeriodCount { get; set; }
    public decimal PlannedHours { get; set; }
    public decimal LoggedHours { get; set; }
    public decimal CapacityHours { get; set; }
    public int LoadPercent { get; set; }
    /// <summary>Low | Balanced | Overloaded</summary>
    public string LoadLevel { get; set; } = string.Empty;
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    public int WorkingDays { get; set; }
}

public class PeriodInfoDto
{
    public string PeriodType { get; set; } = string.Empty;
    public DateTime AnchorDate { get; set; }
    public DateTime CurrentFrom { get; set; }
    public DateTime CurrentTo { get; set; }
    public DateTime PreviousFrom { get; set; }
    public DateTime PreviousTo { get; set; }
    /// <summary>Kỳ Tuần/Tháng chứa hôm nay và chưa hết: chỉ số so trên cùng số ngày đã qua của hai kỳ.</summary>
    public bool IsInProgress { get; set; }
    /// <summary>Ngày cuối của khoảng tính chỉ số kỳ này (hôm nay khi kỳ đang diễn ra).</summary>
    public DateTime CurrentEffectiveTo { get; set; }
    /// <summary>Ngày cuối của khoảng tính chỉ số kỳ trước (cùng số ngày với kỳ này khi kỳ đang diễn ra).</summary>
    public DateTime PreviousEffectiveTo { get; set; }
}

/// <summary>
/// Chỉ số một người, kỳ trước (Prev*) và kỳ này (Cur*). Định nghĩa: migration 0184.
/// Phát sinh trong kỳ: Planned, PlanDone, Done, DueDone, OnTime, NewOverdue, Rework, Hours, Logs, Difficulties.
/// Tồn tại cuối kỳ: Overdue. BlockedNow chỉ có khi kỳ này chứa hôm nay (null với kỳ đã qua).
/// </summary>
public class PeriodUserSummaryDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public int PrevPlanned { get; set; }
    public int PrevPlanDone { get; set; }
    public int PrevDone { get; set; }
    public int PrevDueDone { get; set; }
    public int PrevOnTime { get; set; }
    public int PrevOverdue { get; set; }
    public int PrevNewOverdue { get; set; }
    public int PrevRework { get; set; }
    public decimal PrevHours { get; set; }
    public int PrevLogs { get; set; }
    public int PrevDifficulties { get; set; }
    public int CurPlanned { get; set; }
    public int CurPlanDone { get; set; }
    public int CurDone { get; set; }
    public int CurDueDone { get; set; }
    public int CurOnTime { get; set; }
    public int CurOverdue { get; set; }
    public int CurNewOverdue { get; set; }
    public int CurRework { get; set; }
    public decimal CurHours { get; set; }
    public int CurLogs { get; set; }
    public int CurDifficulties { get; set; }
    public int? PrevCompletionRate { get; set; }
    public int? CurCompletionRate { get; set; }
    public int? PrevOnTimeRate { get; set; }
    public int? CurOnTimeRate { get; set; }
    public int? BlockedNow { get; set; }
    /// <summary>Improving | Stable | NeedsAttention | NoData</summary>
    public string Trend { get; set; } = string.Empty;
    /// <summary>NoActivity | OverdueUp | OnTimeDrop | StalledOverdue | DoneUp | Steady</summary>
    public string TrendReason { get; set; } = string.Empty;
}

public class PeriodActivityDto
{
    public string Period { get; set; } = string.Empty;
    public Guid UserId { get; set; }
    public DateTime LogDate { get; set; }
    public Guid TaskId { get; set; }
    public string TaskCode { get; set; } = string.Empty;
    public string TaskTitle { get; set; } = string.Empty;
    public string TaskStatus { get; set; } = string.Empty;
    public decimal Hours { get; set; }
    public int ProgressPercent { get; set; }
    public string Content { get; set; } = string.Empty;
    public string? NextPlan { get; set; }
    public string? Difficulty { get; set; }
}

public class PeriodTaskDto
{
    public string Period { get; set; } = string.Empty;
    public Guid UserId { get; set; }
    public Guid TaskId { get; set; }
    public string TaskCode { get; set; } = string.Empty;
    public string TaskTitle { get; set; } = string.Empty;
    public string TaskStatus { get; set; } = string.Empty;
    public string Priority { get; set; } = string.Empty;
    public DateTime PlannedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public DateTime? CompletedDate { get; set; }
    public int ProgressPercent { get; set; }
    public bool IsOverdue { get; set; }
}

public class PeriodDifficultyDto
{
    /// <summary>Blocked | LogDifficulty</summary>
    public string Kind { get; set; } = string.Empty;
    public Guid UserId { get; set; }
    public Guid TaskId { get; set; }
    public string TaskCode { get; set; } = string.Empty;
    public string TaskTitle { get; set; } = string.Empty;
    public string? Content { get; set; }
    public DateTime Date { get; set; }
}

public class PeriodReportDto
{
    public PeriodInfoDto Period { get; set; } = new();
    public List<PeriodUserSummaryDto> Users { get; set; } = new();
}

/// <summary>Tổng của cả nhóm trong một kỳ của chuỗi xu hướng (migration 0185). PeriodIndex 0 = kỳ mới nhất.</summary>
public class PeriodTrendPointDto
{
    public int PeriodIndex { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>Ngày cuối tính chỉ số (hôm nay nếu kỳ mới nhất đang diễn ra).</summary>
    public DateTime EffectiveTo { get; set; }
    public int Planned { get; set; }
    public int PlanDone { get; set; }
    public int Done { get; set; }
    public int DueDone { get; set; }
    public int OnTime { get; set; }
    public int NewOverdue { get; set; }
    public int Overdue { get; set; }
    public decimal Hours { get; set; }
    public int? CompletionRate { get; set; }
    public int? OnTimeRate { get; set; }
}

/// <summary>Chi tiết một người trong hai kỳ — tải khi mở dòng trên báo cáo.</summary>
public class PeriodUserDetailDto
{
    public List<PeriodActivityDto> Activities { get; set; } = new();
    public List<PeriodTaskDto> Tasks { get; set; } = new();
    public List<PeriodDifficultyDto> Difficulties { get; set; } = new();
}

public class RecurrenceListItemDto
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Priority { get; set; } = string.Empty;
    public string Frequency { get; set; } = string.Empty;
    public string Sessions { get; set; } = string.Empty;
    public string? DaysOfWeek { get; set; }
    public string? DaysOfMonth { get; set; }
    public bool WorkingDaysOnly { get; set; }
    public DateTime StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    public int GenerateAheadDays { get; set; }
    public DateTime? LastGeneratedDate { get; set; }
    public bool IsActive { get; set; }
    public decimal? EstimatedHours { get; set; }
    public int? DueAfterDays { get; set; }
    public Guid AssigneeUserId { get; set; }
    public string? AssigneeName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public int GeneratedCount { get; set; }
    public int OpenCount { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
}

public class RecurrenceDetailDto
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Priority { get; set; } = string.Empty;
    public decimal? EstimatedHours { get; set; }
    public int? DueAfterDays { get; set; }
    public Guid AssigneeUserId { get; set; }
    public string? AssigneeName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string Frequency { get; set; } = string.Empty;
    public string Sessions { get; set; } = string.Empty;
    public string? DaysOfWeek { get; set; }
    public string? DaysOfMonth { get; set; }
    public bool WorkingDaysOnly { get; set; }
    public DateTime StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    public int GenerateAheadDays { get; set; }
    public DateTime? LastGeneratedDate { get; set; }
    public bool IsActive { get; set; }
    public bool? RequiresReviewOverride { get; set; }
    public Guid? ReviewerUserId { get; set; }
    public string? ReviewerName { get; set; }
    public bool? RequiresApprovalOverride { get; set; }
    public Guid? ApproverUserId { get; set; }
    public string? ApproverName { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public List<WorkTaskRelationDto> Relations { get; set; } = new();
}

public class ReviewRuleDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string TargetType { get; set; } = string.Empty;
    public Guid? TargetUserId { get; set; }
    public string? TargetUserName { get; set; }
    public Guid? TargetOrgUnitId { get; set; }
    public string? TargetOrgUnitName { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string ReviewMode { get; set; } = string.Empty;
    public Guid? ReviewerUserId { get; set; }
    public string? ReviewerName { get; set; }
    public string ApprovalMode { get; set; } = string.Empty;
    public Guid? ApproverUserId { get; set; }
    public string? ApproverName { get; set; }
    public string? MinPriority { get; set; }
    public bool IsActive { get; set; }
    public string? Note { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
}

public class RelationEntityTypeDto
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool CanBeContact { get; set; }
    public bool HasLookup { get; set; }
    public string? Icon { get; set; }
    public int SortOrder { get; set; }
}

public class RelationTargetDto
{
    public Guid EntityId { get; set; }
    public string? Code { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? SubTitle { get; set; }
}
