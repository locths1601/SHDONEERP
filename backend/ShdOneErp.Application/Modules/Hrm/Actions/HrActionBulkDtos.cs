using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Hrm.Actions;

// =====================================================================================
// Phương án 3 — Quá trình công tác tập trung, Biến động hàng loạt, Tái cơ cấu & Excel
// =====================================================================================

public class WorkHistoryQuery
{
    public string? SearchTerm { get; set; }
    public Guid? LegalEntityId { get; set; }
    public Guid? OrgUnitId { get; set; }
    public Guid? PositionId { get; set; }
    public string? SystemAction { get; set; }
    public string AssignmentScope { get; set; } = "All"; // All | Primary | Concurrent
    public string Validity { get; set; } = "All";        // All | Active | Upcoming | Ended
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public Guid? BatchId { get; set; }
    public string SortBy { get; set; } = "EffectiveFrom";
    public string SortOrder { get; set; } = "DESC";
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class WorkHistoryItemDto
{
    public Guid Id { get; set; }
    public Guid EmploymentId { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string EmployeeStatus { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityCode { get; set; } = string.Empty;
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }
    public Guid? PositionId { get; set; }
    public string PositionTitle { get; set; } = string.Empty;
    public Guid? JobId { get; set; }
    public string? JobName { get; set; }
    public Guid? GradeId { get; set; }
    public string? GradeName { get; set; }
    public Guid? ReportingManagerEmployeeId { get; set; }
    public string? ReportingManagerCode { get; set; }
    public string? ReportingManagerName { get; set; }
    public bool IsPrimary { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string ValidityStatus { get; set; } = string.Empty; // Active | Upcoming | Ended
    public int DurationDays { get; set; }
    public string? ChangeReason { get; set; }
    public Guid? HrActionId { get; set; }
    public Guid? DecisionTypeId { get; set; }
    public string? DecisionTypeName { get; set; }
    public string? DecisionTypeIcon { get; set; }
    public string? SystemAction { get; set; }
    public string? DecisionNumber { get; set; }
    public bool IsCollectiveNumber { get; set; }
    public string? HrActionStatus { get; set; }
    public string? HrActionSummary { get; set; }
    public Guid? BatchId { get; set; }
    public string? BatchCode { get; set; }
    public string? BatchTitle { get; set; }
    public bool HasPendingAction { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class WorkHistorySummaryDto
{
    public int ActivePrimaryAssignments { get; set; }
    public int ActiveConcurrentAssignments { get; set; }
    public int AppliedActionsThisMonth { get; set; }
    public int PendingActions { get; set; }
    public int OpenBatches { get; set; }
}

public class BulkCompensationFormulaInput
{
    /// <summary>KeepCurrent | FixedAmount | DeltaAmount | PercentIncrease</summary>
    public string Mode { get; set; } = "KeepCurrent";
    public decimal Value { get; set; }
    public decimal? InsuranceSalary { get; set; }
    public string? InsuranceSalaryReason { get; set; }
}

public class BulkHrActionDefaultChanges
{
    public Guid? OrgUnitId { get; set; }
    public Guid? OrgUnitPositionId { get; set; }
    public Guid? JobId { get; set; }
    public Guid? GradeId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? ReportingManagerEmployeeId { get; set; }
    public string? OverQuotaReason { get; set; }
    public BulkCompensationFormulaInput? CompensationFormula { get; set; }
    public bool IncludeAmendment { get; set; }
    public NewContractInput? Contract { get; set; }
}

public class BulkHrActionRowInput
{
    public Guid EmployeeId { get; set; }
    public Guid? EmploymentId { get; set; }
    public bool Excluded { get; set; }
    public string? DecisionNumber { get; set; }
    public string? Notes { get; set; }
    /// <summary>Giá trị ghi đè riêng cho nhân sự này; nếu null dùng Defaults.</summary>
    public HrActionChanges? Overrides { get; set; }
}

public class BulkHrActionPreviewRequest
{
    public string? Title { get; set; }
    public string Mode { get; set; } = "BulkSelection";        // BulkSelection | OrgRestructuring | ExcelMatrix
    public string NumberingMode { get; set; } = "PerAction";   // PerAction | Collective
    public string? CollectiveDecisionNumber { get; set; }
    public Guid DecisionTypeId { get; set; }
    public DateTime EffectiveDate { get; set; }
    public string? Notes { get; set; }
    public Guid? SourceOrgUnitId { get; set; }
    public BulkHrActionDefaultChanges Defaults { get; set; } = new();
    public List<BulkHrActionRowInput> Rows { get; set; } = new();
}

/// <summary>Giới hạn xử lý hàng loạt (spec P0 §2).</summary>
public static class BulkHrActionLimits
{
    /// <summary>Số dòng không loại trừ tối đa của một đợt (preview / commit / nhập Excel / mẫu Excel).</summary>
    public const int MaxRows = 500;
    public const string TooManyRowsCode = "BULK_TOO_MANY_ROWS";
}

public class BulkHrActionCommitRequest : BulkHrActionPreviewRequest
{
    public bool SkipBlockedRows { get; set; } = true;
}

public class GradeChoiceDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int Rank { get; set; }
}

public class BulkHrActionPreviewItemDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? EmploymentId { get; set; }
    public bool Excluded { get; set; }
    /// <summary>Ready | Warning | Blocked | Excluded</summary>
    public string Severity { get; set; } = "Ready";
    public string? BlockingCode { get; set; }
    public string? BlockingMessage { get; set; }
    public List<string> Warnings { get; set; } = new();
    /// <summary>
    /// Mã cảnh báo, song song theo chỉ số với <see cref="Warnings"/> (WarningCodes[i] là mã của Warnings[i]).
    /// Mã: OFFBOARDING_PENDING, CONTRACT_AMENDMENT_RECOMMENDED, SALARY_DECREASE_CONSENT (pháp chế — chờ xác nhận),
    /// HEADCOUNT_OVER_QUOTA, OTHER (cảnh báo của engine đơn lẻ chưa gắn mã).
    /// </summary>
    public List<string> WarningCodes { get; set; } = new();
    public string Summary { get; set; } = string.Empty;
    public string? ResolvedDecisionNumber { get; set; }
    public WorkSnapshot Before { get; set; } = new();
    public WorkSnapshot After { get; set; } = new();
    public HrActionChanges EffectiveChanges { get; set; } = new();
    public List<GradeChoiceDto> AvailableGrades { get; set; } = new();
    public bool NeedsGradeSelection { get; set; }
    public bool NeedsOverQuotaReason { get; set; }
    public decimal? CurrentBaseSalary { get; set; }
    public decimal? ProjectedBaseSalary { get; set; }
    public decimal? SalaryDelta { get; set; }
}

public class BulkQuotaImpactDto
{
    public Guid OrgUnitId { get; set; }
    public string OrgUnitName { get; set; } = string.Empty;
    public Guid PositionId { get; set; }
    public string PositionName { get; set; } = string.Empty;
    public int CurrentHolders { get; set; }
    public int IncomingCount { get; set; }
    public int ProjectedHolders => CurrentHolders + IncomingCount;
    public int? HeadcountQuota { get; set; }
    public bool ExceedsQuota => HeadcountQuota.HasValue && ProjectedHolders > HeadcountQuota.Value;
}

public class BulkOrgUnitDeltaDto
{
    public Guid OrgUnitId { get; set; }
    public string OrgUnitName { get; set; } = string.Empty;
    public int CurrentActiveCount { get; set; }
    public int OutgoingCount { get; set; }
    public int IncomingCount { get; set; }
    public int ProjectedCount => CurrentActiveCount - OutgoingCount + IncomingCount;
}

public class BulkHrActionPreviewResponse
{
    public string SystemAction { get; set; } = string.Empty;
    public string DecisionTypeName { get; set; } = string.Empty;
    public string ApprovalMode { get; set; } = string.Empty;
    public string DecisionNumberMode { get; set; } = string.Empty;
    public bool CanViewCompensation { get; set; }
    public int TotalCount { get; set; }
    public int ReadyCount { get; set; }
    public int WarningCount { get; set; }
    public int BlockedCount { get; set; }
    public int ExcludedCount { get; set; }
    public string? CollectiveDecisionError { get; set; }
    public decimal CurrentMonthlyPayroll { get; set; }
    public decimal ProjectedMonthlyPayroll { get; set; }
    public decimal MonthlyPayrollDelta => ProjectedMonthlyPayroll - CurrentMonthlyPayroll;
    public List<BulkQuotaImpactDto> QuotaImpacts { get; set; } = new();
    public List<BulkOrgUnitDeltaDto> OrgUnitDeltas { get; set; } = new();
    public List<BulkHrActionPreviewItemDto> Items { get; set; } = new();
}

public class BulkHrActionCommitResponse
{
    public Guid BatchId { get; set; }
    public string BatchCode { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string? CollectiveDecisionNumber { get; set; }
    public int TotalRequested { get; set; }
    public int CreatedCount { get; set; }
    public int AppliedCount { get; set; }
    public int SubmittedCount { get; set; }
    public int SkippedCount { get; set; }
    public List<BulkCommitFailureDto> SkippedItems { get; set; } = new();
}

public class BulkCommitFailureDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
}

public class OrgRestructureCandidatesRequest
{
    public List<Guid> SourceOrgUnitIds { get; set; } = new();
    public Guid? LegalEntityId { get; set; }
    public bool IncludeInactiveStatuses { get; set; } = false;
}

public class OrgRestructureCandidateDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string EmployeeStatus { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public Guid? OrgUnitPositionId { get; set; }
    public string? PositionName { get; set; }
    public Guid? GradeId { get; set; }
    public string? GradeName { get; set; }
    public Guid? ManagerEmployeeId { get; set; }
    public string? ManagerName { get; set; }
    public decimal? BaseSalary { get; set; }
    public bool HasPendingAction { get; set; }
}

public class HrActionBatchQuery
{
    public string? SearchTerm { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? Status { get; set; }
    public string? Mode { get; set; }
    /// <summary>Chỉ đợt còn quyết định chờ duyệt mà người gọi duyệt được (hrm.action.approve tại pháp nhân, không phải người lập).</summary>
    public bool AwaitingMyApproval { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class HrActionBatchListItemDto
{
    public Guid Id { get; set; }
    public string BatchCode { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid DecisionTypeId { get; set; }
    public string DecisionTypeName { get; set; } = string.Empty;
    public string? DecisionTypeIcon { get; set; }
    public string SystemAction { get; set; } = string.Empty;
    public string Mode { get; set; } = string.Empty;
    public string NumberingMode { get; set; } = string.Empty;
    public string? CollectiveDecisionNumber { get; set; }
    public DateTime EffectiveDate { get; set; }
    public string Status { get; set; } = string.Empty;
    public int TotalRequested { get; set; }
    public int CreatedActionCount { get; set; }
    public int AppliedCount { get; set; }
    public int PendingCount { get; set; }
    public int RejectedCount { get; set; }
    public int CancelledCount { get; set; }
    public int FailedCount { get; set; }
    public decimal? EstimatedPayrollDelta { get; set; }
    public string? Notes { get; set; }
    public string? SourceOrgUnitName { get; set; }
    public string? TargetOrgUnitName { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
    /// <summary>Người gọi duyệt được ít nhất một quyết định chờ duyệt trong đợt (quyền hrm.action.approve tại pháp nhân, không phải người lập).</summary>
    public bool CanApprove { get; set; }
}

public class HrActionBatchItemDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string? CurrentDepartment { get; set; }
    public string? CurrentPosition { get; set; }
    public DateTime EffectiveDate { get; set; }
    public string? DecisionNumber { get; set; }
    public bool IsCollectiveNumber { get; set; }
    public string Status { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public string? BeforeJson { get; set; }
    public string? PayloadJson { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public Guid? DecidedByUserId { get; set; }
    public string? DecidedByName { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
    public string? DecisionComment { get; set; }
    public DateTime? AppliedAtUtc { get; set; }
    public string? CancelReason { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
    public bool CanApprove { get; set; }
    public bool CanCancel { get; set; }
}

public class HrActionBatchDetailDto
{
    public HrActionBatchListItemDto Header { get; set; } = new();
    public List<HrActionBatchItemDto> Items { get; set; } = new();
    public bool CanApproveAny { get; set; }
    public bool CanCancelAny { get; set; }
}

public class BatchDecisionRequest
{
    public string? Comment { get; set; }
}

public class BatchDecisionResultDto
{
    public Guid BatchId { get; set; }
    public string Status { get; set; } = string.Empty;
    public int SucceededCount { get; set; }
    public int FailedCount { get; set; }
    public List<BulkCommitFailureDto> Failures { get; set; } = new();
}

public class ExcelTemplateRequest
{
    public List<Guid> EmployeeIds { get; set; } = new();
    public List<Guid> SourceOrgUnitIds { get; set; } = new();
    public Guid? LegalEntityId { get; set; }
    public Guid? DecisionTypeId { get; set; }
}

public class ExcelMatrixImportResultDto
{
    public List<string> ParseErrors { get; set; } = new();
    public List<BulkHrActionRowInput> ParsedRows { get; set; } = new();
    public BulkHrActionPreviewResponse? Preview { get; set; }
}
