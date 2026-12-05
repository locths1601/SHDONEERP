namespace ShdOneErp.Application.Modules.Hrm.Offboarding;

// ================================================================== Chuỗi duyệt

public class ApprovalChainStepDto
{
    public int StepNo { get; set; }
    public string Name { get; set; } = string.Empty;
    public string ApproverType { get; set; } = string.Empty;
    public Guid? ApproverRefId { get; set; }
    public string? ApproverRefName { get; set; }
    public string WhenMissing { get; set; } = "Escalate";
    public bool SkipIfSameAsRequesterOrPrevious { get; set; } = true;
    public bool CanAdjustOutcome { get; set; }
    public int? DueDays { get; set; }
}

public class ApprovalChainDto
{
    public Guid? Id { get; set; }
    public string ProcessCode { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    /// <summary>Chuỗi đang xem là chuỗi riêng của pháp nhân (false = đang thừa hưởng chuỗi chung tập đoàn).</summary>
    public bool IsOwn { get; set; }
    public string? RowVersionBase64 { get; set; }
    public List<ApprovalChainStepDto> Steps { get; set; } = new();
}

public class SaveApprovalChainRequest
{
    public Guid? LegalEntityId { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public string? RowVersionBase64 { get; set; }
    public List<ApprovalChainStepDto> Steps { get; set; } = new();
}

/// <summary>Người duyệt từng bước sau khi "giải" cho một nhân sự cụ thể.</summary>
public class ResolvedApprovalStepDto
{
    public int StepNo { get; set; }
    public string StepName { get; set; } = string.Empty;
    public string ApproverType { get; set; } = string.Empty;
    public Guid? ApproverUserId { get; set; }
    public string? ApproverPermission { get; set; }
    public string ApproverDisplay { get; set; } = string.Empty;
    public bool CanAdjustOutcome { get; set; }
    public int? DueDays { get; set; }
    /// <summary>Bỏ qua bước này (không tìm được người duyệt / trùng người nộp / trùng bước trước).</summary>
    public bool Skipped { get; set; }
    public string? Note { get; set; }
}

// ================================================================== Hồ sơ nghỉ việc

public class OffboardingReasonOptionDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid GroupId { get; set; }
    public string GroupName { get; set; } = string.Empty;
    public string Nature { get; set; } = string.Empty;
    public bool DefaultRehireEligible { get; set; }
    public bool RequiresExitInterview { get; set; }
}

public class ApprovalTaskDto
{
    public Guid Id { get; set; }
    public int StepNo { get; set; }
    public string StepName { get; set; } = string.Empty;
    public string ApproverType { get; set; } = string.Empty;
    public string? ApproverDisplay { get; set; }
    /// <summary>Tài khoản được giao duyệt (null = theo quyền, vd. Phòng Nhân sự).</summary>
    public Guid? ApproverUserId { get; set; }
    public Guid? DecidedByUserId { get; set; }
    public string Status { get; set; } = string.Empty;
    public bool CanAdjustOutcome { get; set; }
    public DateTime? ActivatedAtUtc { get; set; }
    public DateTime? DueAtUtc { get; set; }
    public string? DecidedByName { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
    public string? Comment { get; set; }
    public string? Note { get; set; }
}

public class OffboardingCaseDto
{
    public Guid Id { get; set; }
    public string CaseNumber { get; set; } = string.Empty;
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string? PositionName { get; set; }
    public string? Department { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string? ManagerName { get; set; }
    /// <summary>Hồ sơ nhân sự của quản lý trực tiếp — nút liên hệ nhanh (migration 0073).</summary>
    public Guid? ManagerEmployeeId { get; set; }
    public string? ManagerEmployeeCode { get; set; }
    public DateTime? JoinedDate { get; set; }
    public string? CurrentContractTypeName { get; set; }
    public DateTime? CurrentContractTo { get; set; }
    public string Channel { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime SubmittedDate { get; set; }
    public DateTime RequestedLastDay { get; set; }
    public DateTime? ApprovedLastDay { get; set; }
    public int NoticeDays { get; set; }
    public Guid TerminationReasonId { get; set; }
    public string ReasonName { get; set; } = string.Empty;
    public string ReasonGroupName { get; set; } = string.Empty;
    public string? ReasonNote { get; set; }
    public bool RehireEligible { get; set; }
    public bool ExitInterviewRequired { get; set; }
    public string? ExitInterviewWaiverReason { get; set; }
    public string? AccountLockMode { get; set; }
    public bool HasUserAccount { get; set; }
    public DateTime? AccountLockedAtUtc { get; set; }
    public string? LetterFileName { get; set; }
    public int? CurrentStepNo { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? SubmittedAtUtc { get; set; }
    public string? DecisionComment { get; set; }
    public string? CancelReason { get; set; }
    /// <summary>E5.3 — phiếu phỏng vấn nghỉ việc của hồ sơ (nếu đã phát).</summary>
    public Guid? ExitInterviewId { get; set; }
    public string? ExitInterviewStatus { get; set; }
    public DateTime? ExitInterviewDueDate { get; set; }
    public List<ApprovalTaskDto> Steps { get; set; } = new();

    // Người đang xem được làm gì
    public bool CanEdit { get; set; }
    public bool CanSubmit { get; set; }
    public bool CanWithdraw { get; set; }
    public bool CanDecide { get; set; }
    /// <summary>Bước đang chờ cho phép sửa ngày làm việc cuối, chọn khóa tài khoản, tái tuyển, exit interview.</summary>
    public bool CanAdjustOutcome { get; set; }
    /// <summary>E5.2 — HR hủy nghỉ việc (đã ghi nhận, chưa qua ngày làm việc cuối).</summary>
    public bool CanCancel { get; set; }
    /// <summary>E5.2 — HR đổi người duyệt bước đang chờ / chưa tới.</summary>
    public bool CanReassign { get; set; }
    public int VoidedActionCount { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class OffboardingListItemDto
{
    public Guid Id { get; set; }
    public string CaseNumber { get; set; } = string.Empty;
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string? Department { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string Channel { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime SubmittedDate { get; set; }
    public DateTime LastDay { get; set; }
    public string ReasonName { get; set; } = string.Empty;
    public string? CurrentStepName { get; set; }
    public string? CurrentApprover { get; set; }
    public DateTime? DueAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public string? JobTitle { get; set; }
    public DateTime? ApprovedLastDay { get; set; }
    public bool RehireEligible { get; set; }
    public bool ExitInterviewRequired { get; set; }
    public string? AccountLockMode { get; set; }
    public string? CreatedByName { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? ExitInterviewStatus { get; set; }
}

/// <summary>Màn "Đơn nghỉ việc của tôi".</summary>
public class MyOffboardingContextDto
{
    public bool HasEmployeeProfile { get; set; }
    public Guid? EmployeeId { get; set; }
    public string? EmployeeCode { get; set; }
    public string? EmployeeName { get; set; }
    public string? PositionName { get; set; }
    public string? Department { get; set; }
    public string? LegalEntityName { get; set; }
    public string? ManagerName { get; set; }
    /// <summary>Hồ sơ nhân sự của quản lý trực tiếp — nút liên hệ nhanh (migration 0073).</summary>
    public Guid? ManagerEmployeeId { get; set; }
    public string? ManagerEmployeeCode { get; set; }
    public DateTime? JoinedDate { get; set; }
    public string? CurrentContractTypeName { get; set; }
    public DateTime? CurrentContractTo { get; set; }
    public bool IsEmployed { get; set; }
    public List<OffboardingReasonOptionDto> Reasons { get; set; } = new();
    public List<ResolvedApprovalStepDto> ApprovalPreview { get; set; } = new();
    public OffboardingCaseDto? OpenCase { get; set; }
    public List<OffboardingListItemDto> History { get; set; } = new();
}

public class SaveMyOffboardingRequest
{
    public DateTime RequestedLastDay { get; set; }
    public Guid TerminationReasonId { get; set; }
    public string? ReasonNote { get; set; }
    /// <summary>true = gửi duyệt ngay; false = lưu nháp.</summary>
    public bool Submit { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class CreateOffboardingDirectRequest
{
    public Guid EmployeeId { get; set; }
    public Guid? EmploymentId { get; set; }
    public DateTime SubmittedDate { get; set; }
    public DateTime LastDay { get; set; }
    public Guid TerminationReasonId { get; set; }
    public string? ReasonNote { get; set; }
    public bool? RehireEligible { get; set; }
    public bool? ExitInterviewRequired { get; set; }
    public string? ExitInterviewWaiverReason { get; set; }
    /// <summary>Immediate | AtLastDay — bắt buộc khi nhân sự có tài khoản (PO: HR chọn mỗi lần).</summary>
    public string? AccountLockMode { get; set; }
    public string Channel { get; set; } = "HrDirect";
}

public class DecideOffboardingRequest
{
    public string? Comment { get; set; }
    public DateTime? ApprovedLastDay { get; set; }
    public string? AccountLockMode { get; set; }
    public bool? RehireEligible { get; set; }
    public bool? ExitInterviewRequired { get; set; }
    public string? ExitInterviewWaiverReason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class OffboardingListQuery
{
    public Guid? LegalEntityId { get; set; }
    public string? Status { get; set; }
    public string? SearchTerm { get; set; }
    public string? Channel { get; set; }
    public Guid? EmployeeId { get; set; }
    /// <summary>Chỉ hồ sơ đang mở (nháp / đang duyệt / đã ghi nhận chờ ngày nghỉ).</summary>
    public bool OpenOnly { get; set; }
    /// <summary>Lọc theo ngày làm việc cuối (từ / đến, gồm cả hai đầu).</summary>
    public DateTime? LastDayFrom { get; set; }
    public DateTime? LastDayTo { get; set; }
    /// <summary>CaseNumber | EmployeeName | LastDay | SubmittedDate | Status | CreatedAtUtc (whitelist trong SP).</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

/// <summary>E5.2 — Hủy nghỉ việc đã ghi nhận (trước ngày làm việc cuối).</summary>
public class CancelOffboardingRequest
{
    public string? Reason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

/// <summary>E5.2 — HR đổi người duyệt của một bước chưa xử lý.</summary>
public class ReassignApprovalRequest
{
    public Guid TaskId { get; set; }
    public Guid UserId { get; set; }
}

// ---------------------------------------------------------------- E5.2 Nhập Excel

public class OffboardingImportRowDto
{
    public int RowNumber { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public Guid? EmployeeId { get; set; }
    public Guid? EmploymentId { get; set; }
    public string? EmployeeName { get; set; }
    public string? LegalEntityName { get; set; }
    public DateTime? SubmittedDate { get; set; }
    public DateTime? LastDay { get; set; }
    public string ReasonCode { get; set; } = string.Empty;
    public Guid? TerminationReasonId { get; set; }
    public string? ReasonName { get; set; }
    public string? ReasonNote { get; set; }
    public bool? RehireEligible { get; set; }
    public bool? ExitInterviewRequired { get; set; }
    public string? ExitInterviewWaiverReason { get; set; }
    public string? AccountLockMode { get; set; }
    public bool HasUserAccount { get; set; }
    public List<string> Errors { get; set; } = new();
    public bool IsValid => Errors.Count == 0;
}

public class OffboardingImportPreviewDto
{
    public string FileName { get; set; } = string.Empty;
    public int TotalRows { get; set; }
    public int ValidRows { get; set; }
    public List<OffboardingImportRowDto> Rows { get; set; } = new();
}

public class OffboardingImportCommitRow : CreateOffboardingDirectRequest
{
    public int RowNumber { get; set; }
}

public class OffboardingImportCommitRequest
{
    public List<OffboardingImportCommitRow> Rows { get; set; } = new();
}

public class OffboardingImportRowResultDto
{
    public int RowNumber { get; set; }
    public bool Success { get; set; }
    public string? CaseNumber { get; set; }
    public string? EmployeeCode { get; set; }
    public string Message { get; set; } = string.Empty;
}

public class OffboardingImportCommitResultDto
{
    public int Created { get; set; }
    public int Failed { get; set; }
    public List<OffboardingImportRowResultDto> Rows { get; set; } = new();
}
