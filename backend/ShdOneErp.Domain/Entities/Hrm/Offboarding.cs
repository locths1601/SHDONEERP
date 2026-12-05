using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

/// <summary>Trạng thái hồ sơ nghỉ việc (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md mục 2).</summary>
public static class OffboardingStatuses
{
    /// <summary>Nhân viên đang soạn, chưa gửi.</summary>
    public const string Draft = "Draft";
    /// <summary>Đang qua chuỗi duyệt.</summary>
    public const string InApproval = "InApproval";
    /// <summary>Đã duyệt và đã ghi nhận nghỉ việc vào hồ sơ — chờ tới ngày làm việc cuối.</summary>
    public const string Recorded = "Recorded";
    /// <summary>Đã qua ngày làm việc cuối.</summary>
    public const string Left = "Left";
    /// <summary>Đã xong mọi việc (exit interview…) — đóng hồ sơ.</summary>
    public const string Closed = "Closed";
    public const string Rejected = "Rejected";
    /// <summary>Nhân viên rút đơn trước khi duyệt xong.</summary>
    public const string Withdrawn = "Withdrawn";
    /// <summary>HR hủy nghỉ việc (trước ngày làm việc cuối) — hồ sơ nhân sự được trả lại như cũ.</summary>
    public const string Cancelled = "Cancelled";

    public static readonly IReadOnlyList<string> Open = new[] { Draft, InApproval, Recorded };
}

public static class OffboardingChannels
{
    public const string SelfService = "SelfService";
    public const string HrDirect = "HrDirect";
    public const string QuickGrid = "QuickGrid";
    public const string Import = "Import";
}

/// <summary>Khi nào khóa tài khoản đăng nhập của người nghỉ — HR chọn mỗi lần (PO 26/11/2026).</summary>
public static class AccountLockModes
{
    public const string Immediate = "Immediate";
    public const string AtLastDay = "AtLastDay";
    /// <summary>Nhân sự không có tài khoản.</summary>
    public const string None = "None";
}

/// <summary>
/// Hồ sơ nghỉ việc: đơn → duyệt → ghi nhận nghỉ việc → (exit interview) → đóng. Mọi kênh tạo (nhân viên tự tạo,
/// HR tạo trực tiếp, tạo nhanh trên lưới, nhập file) đều ra cùng một loại hồ sơ.
/// </summary>
public class OffboardingCase : BaseEntity
{
    public const string ProcessCode = "OFFBOARDING";

    public string CaseNumber { get; private set; } = string.Empty;
    public Guid LegalEntityId { get; private set; }
    public Guid EmployeeId { get; private set; }
    public Guid EmploymentId { get; private set; }
    public string Channel { get; private set; } = OffboardingChannels.SelfService;
    public string Status { get; private set; } = OffboardingStatuses.Draft;
    public DateTime SubmittedDate { get; private set; }
    public DateTime RequestedLastDay { get; private set; }
    public DateTime? ApprovedLastDay { get; private set; }
    public Guid TerminationReasonId { get; private set; }
    public string? ReasonNote { get; private set; }
    public bool RehireEligible { get; private set; }
    public bool ExitInterviewRequired { get; private set; }
    public string? ExitInterviewWaiverReason { get; private set; }
    public string? AccountLockMode { get; private set; }
    public DateTime? AccountLockedAtUtc { get; private set; }
    public Guid? LetterDocumentId { get; private set; }
    public string? LetterFileName { get; private set; }
    public int? CurrentStepNo { get; private set; }
    public Guid? WorkflowInstanceId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? SubmittedByUserId { get; private set; }
    public DateTime? SubmittedAtUtc { get; private set; }
    public Guid? DecidedByUserId { get; private set; }
    public DateTime? DecidedAtUtc { get; private set; }
    public string? DecisionComment { get; private set; }
    public DateTime? RecordedAtUtc { get; private set; }
    /// <summary>Ảnh chụp những gì việc ghi nhận nghỉ việc đã đóng (phân công, HĐ, gói lương) — dùng cho "Hủy nghỉ việc".</summary>
    public string? UndoJson { get; private set; }
    public Guid? CancelledByUserId { get; private set; }
    public DateTime? CancelledAtUtc { get; private set; }
    public string? CancelReason { get; private set; }

    public DateTime LastDay => ApprovedLastDay ?? RequestedLastDay;
    public bool IsOpen => OffboardingStatuses.Open.Contains(Status);

    private OffboardingCase() { }

    public OffboardingCase(string caseNumber, Guid legalEntityId, Guid employeeId, Guid employmentId, string channel,
        DateTime submittedDate, DateTime requestedLastDay, Guid terminationReasonId, string? reasonNote,
        bool rehireEligible, bool exitInterviewRequired, Guid? createdByUserId)
    {
        if (string.IsNullOrWhiteSpace(caseNumber))
            throw new BusinessRuleViolationException("OFFBOARDING_NUMBER_REQUIRED", "Thiếu số hồ sơ nghỉ việc.");
        if (legalEntityId == Guid.Empty || employeeId == Guid.Empty || employmentId == Guid.Empty || terminationReasonId == Guid.Empty)
            throw new BusinessRuleViolationException("OFFBOARDING_INVALID", "Hồ sơ nghỉ việc thiếu nhân sự / quan hệ lao động / lý do.");
        if (requestedLastDay.Date < submittedDate.Date)
            throw new BusinessRuleViolationException("LAST_DAY_BEFORE_SUBMIT", "Ngày làm việc cuối không thể trước ngày nộp đơn.");
        CaseNumber = caseNumber.Trim();
        LegalEntityId = legalEntityId;
        EmployeeId = employeeId;
        EmploymentId = employmentId;
        Channel = channel;
        SubmittedDate = submittedDate.Date;
        RequestedLastDay = requestedLastDay.Date;
        TerminationReasonId = terminationReasonId;
        ReasonNote = Clean(reasonNote);
        RehireEligible = rehireEligible;
        ExitInterviewRequired = exitInterviewRequired;
        CreatedByUserId = createdByUserId;
    }

    /// <summary>Nhân viên sửa đơn nháp.</summary>
    public void UpdateDraft(DateTime submittedDate, DateTime requestedLastDay, Guid terminationReasonId, string? reasonNote,
        bool rehireEligible, bool exitInterviewRequired)
    {
        EnsureStatus(OffboardingStatuses.Draft);
        if (requestedLastDay.Date < submittedDate.Date)
            throw new BusinessRuleViolationException("LAST_DAY_BEFORE_SUBMIT", "Ngày làm việc cuối không thể trước ngày nộp đơn.");
        SubmittedDate = submittedDate.Date;
        RequestedLastDay = requestedLastDay.Date;
        TerminationReasonId = terminationReasonId;
        ReasonNote = Clean(reasonNote);
        RehireEligible = rehireEligible;
        ExitInterviewRequired = exitInterviewRequired;
        MarkUpdated();
    }

    public void AttachLetter(Guid documentId, string fileName)
    {
        LetterDocumentId = documentId;
        LetterFileName = fileName;
        MarkUpdated();
    }

    public void Submit(Guid userId, int firstStepNo, Guid? workflowInstanceId)
    {
        EnsureStatus(OffboardingStatuses.Draft);
        Status = OffboardingStatuses.InApproval;
        CurrentStepNo = firstStepNo;
        SubmittedByUserId = userId;
        SubmittedAtUtc = DateTime.UtcNow;
        WorkflowInstanceId = workflowInstanceId;
        MarkUpdated();
    }

    public void MoveToStep(int stepNo)
    {
        EnsureStatus(OffboardingStatuses.InApproval);
        CurrentStepNo = stepNo;
        MarkUpdated();
    }

    /// <summary>Bước có quyền sửa ngày (thường là HR) đổi ngày làm việc cuối được duyệt.</summary>
    public void SetApprovedLastDay(DateTime lastDay)
    {
        if (lastDay.Date < SubmittedDate)
            throw new BusinessRuleViolationException("LAST_DAY_BEFORE_SUBMIT", "Ngày làm việc cuối không thể trước ngày nộp đơn.");
        ApprovedLastDay = lastDay.Date;
        MarkUpdated();
    }

    public void SetAccountLockMode(string mode)
    {
        if (mode is not (AccountLockModes.Immediate or AccountLockModes.AtLastDay or AccountLockModes.None))
            throw new BusinessRuleViolationException("ACCOUNT_LOCK_MODE_INVALID", "Hãy chọn thời điểm khóa tài khoản.");
        AccountLockMode = mode;
        MarkUpdated();
    }

    public void SetExitInterview(bool required, string? waiverReason)
    {
        ExitInterviewRequired = required;
        ExitInterviewWaiverReason = required ? null : Clean(waiverReason);
        MarkUpdated();
    }

    public void SetRehireEligible(bool value)
    {
        RehireEligible = value;
        MarkUpdated();
    }

    /// <summary>Duyệt xong (hoặc HR tạo trực tiếp) — ghi nhận nghỉ việc vào hồ sơ nhân sự.</summary>
    public void MarkRecorded(Guid? userId, string? comment, string undoJson)
    {
        if (Status is not (OffboardingStatuses.InApproval or OffboardingStatuses.Draft))
            throw new BusinessRuleViolationException("OFFBOARDING_STATUS", "Hồ sơ nghỉ việc không ở trạng thái chờ ghi nhận.");
        Status = OffboardingStatuses.Recorded;
        ApprovedLastDay ??= RequestedLastDay;
        CurrentStepNo = null;
        DecidedByUserId = userId;
        DecidedAtUtc = DateTime.UtcNow;
        DecisionComment = Clean(comment);
        RecordedAtUtc = DateTime.UtcNow;
        UndoJson = undoJson;
        MarkUpdated();
    }

    public void Reject(Guid userId, string comment)
    {
        EnsureStatus(OffboardingStatuses.InApproval);
        if (string.IsNullOrWhiteSpace(comment))
            throw new BusinessRuleViolationException("REJECT_REASON_REQUIRED", "Hãy ghi lý do từ chối.");
        Status = OffboardingStatuses.Rejected;
        CurrentStepNo = null;
        DecidedByUserId = userId;
        DecidedAtUtc = DateTime.UtcNow;
        DecisionComment = comment.Trim();
        MarkUpdated();
    }

    public void Withdraw(Guid userId, string? reason)
    {
        if (Status is not (OffboardingStatuses.Draft or OffboardingStatuses.InApproval))
            throw new BusinessRuleViolationException("WITHDRAW_NOT_ALLOWED", "Đơn đã được duyệt — hãy liên hệ HR để hủy nghỉ việc.");
        Status = OffboardingStatuses.Withdrawn;
        CurrentStepNo = null;
        CancelledByUserId = userId;
        CancelledAtUtc = DateTime.UtcNow;
        CancelReason = Clean(reason);
        MarkUpdated();
    }

    /// <summary>HR hủy nghỉ việc đã ghi nhận (trước khi qua ngày làm việc cuối).</summary>
    public void CancelRecorded(Guid userId, string reason)
    {
        EnsureStatus(OffboardingStatuses.Recorded);
        if (string.IsNullOrWhiteSpace(reason))
            throw new BusinessRuleViolationException("CANCEL_REASON_REQUIRED", "Hãy ghi lý do hủy nghỉ việc.");
        Status = OffboardingStatuses.Cancelled;
        CancelledByUserId = userId;
        CancelledAtUtc = DateTime.UtcNow;
        CancelReason = reason.Trim();
        MarkUpdated();
    }

    public void MarkLeft()
    {
        if (Status != OffboardingStatuses.Recorded) return;
        Status = OffboardingStatuses.Left;
        MarkUpdated();
    }

    public void MarkAccountLocked()
    {
        AccountLockedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    public void Close()
    {
        if (Status != OffboardingStatuses.Left) return;
        Status = OffboardingStatuses.Closed;
        MarkUpdated();
    }

    private void EnsureStatus(string expected)
    {
        if (Status != expected)
            throw new BusinessRuleViolationException("OFFBOARDING_STATUS", "Hồ sơ nghỉ việc không còn ở trạng thái cho phép thao tác này.");
    }

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
}

// ======================================================================================
// Chuỗi duyệt cấu hình được — dùng chung theo mã quy trình (OFFBOARDING, sau này: nghỉ phép…)
// ======================================================================================

public static class ApproverTypes
{
    /// <summary>Quản lý trực tiếp của người nộp.</summary>
    public const string DirectManager = "DirectManager";
    /// <summary>Người giữ chức vụ trưởng của đơn vị người nộp (hoặc đơn vị cha gần nhất có trưởng).</summary>
    public const string UnitHead = "UnitHead";
    /// <summary>Người giữ chức vụ chuẩn chỉ định, tìm trong đơn vị người nộp rồi lên các đơn vị cha.</summary>
    public const string PositionType = "PositionType";
    /// <summary>Một người dùng cụ thể.</summary>
    public const string SpecificUser = "SpecificUser";
    /// <summary>Bất kỳ ai có quyền duyệt của quy trình tại pháp nhân (nhóm HR).</summary>
    public const string Permission = "Permission";

    public static readonly IReadOnlyList<string> All = new[] { DirectManager, UnitHead, PositionType, SpecificUser, Permission };
}

public static class ApproverMissingBehaviors
{
    public const string Skip = "Skip";
    /// <summary>Chuyển cho người có quyền duyệt của quy trình.</summary>
    public const string Escalate = "Escalate";
}

/// <summary>Chuỗi duyệt của một quy trình, chung tập đoàn (LegalEntityId = null) hoặc riêng pháp nhân (ưu tiên hơn).</summary>
public class ApprovalChain : BaseEntity
{
    public string ProcessCode { get; private set; } = string.Empty;
    public Guid? LegalEntityId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public bool IsActive { get; private set; } = true;

    private readonly List<ApprovalChainStep> _steps = new();
    public IReadOnlyCollection<ApprovalChainStep> Steps => _steps.AsReadOnly();

    private ApprovalChain() { }

    public ApprovalChain(string processCode, Guid? legalEntityId, string name)
    {
        if (string.IsNullOrWhiteSpace(processCode)) throw new BusinessRuleViolationException("PROCESS_CODE_REQUIRED", "Thiếu mã quy trình.");
        if (string.IsNullOrWhiteSpace(name)) throw new BusinessRuleViolationException("CHAIN_NAME_REQUIRED", "Hãy đặt tên chuỗi duyệt.");
        ProcessCode = processCode.Trim();
        LegalEntityId = legalEntityId;
        Name = name.Trim();
    }

    public void Rename(string name, bool isActive)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new BusinessRuleViolationException("CHAIN_NAME_REQUIRED", "Hãy đặt tên chuỗi duyệt.");
        Name = name.Trim();
        IsActive = isActive;
        MarkUpdated();
    }

    /// <summary>Thay toàn bộ các bước (màn cấu hình lưu một lần). Phải có ít nhất 1 bước.</summary>
    public void ReplaceSteps(IEnumerable<ApprovalChainStep> steps)
    {
        var list = steps.OrderBy(s => s.StepNo).ToList();
        if (list.Count == 0) throw new BusinessRuleViolationException("CHAIN_STEPS_REQUIRED", "Chuỗi duyệt phải có ít nhất một bước.");
        for (var i = 0; i < list.Count; i++) list[i].Renumber(i + 1, Id);
        _steps.Clear();
        _steps.AddRange(list);
        MarkUpdated();
    }
}

public class ApprovalChainStep : BaseEntity
{
    public Guid ChainId { get; private set; }
    public int StepNo { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string ApproverType { get; private set; } = ApproverTypes.DirectManager;
    /// <summary>PositionType: Id chức vụ chuẩn · SpecificUser: Id người dùng.</summary>
    public Guid? ApproverRefId { get; private set; }
    public string WhenMissing { get; private set; } = ApproverMissingBehaviors.Escalate;
    public bool SkipIfSameAsRequesterOrPrevious { get; private set; } = true;
    /// <summary>Bước được sửa ngày làm việc cuối và chọn thời điểm khóa tài khoản (thường là bước HR).</summary>
    public bool CanAdjustOutcome { get; private set; }
    public int? DueDays { get; private set; }

    private ApprovalChainStep() { }

    public ApprovalChainStep(int stepNo, string name, string approverType, Guid? approverRefId, string whenMissing,
        bool skipIfSame, bool canAdjustOutcome, int? dueDays)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new BusinessRuleViolationException("STEP_NAME_REQUIRED", "Hãy đặt tên bước duyệt.");
        if (!ApproverTypes.All.Contains(approverType))
            throw new BusinessRuleViolationException("APPROVER_TYPE_INVALID", "Loại người duyệt không hợp lệ.");
        if (approverType is ApproverTypes.PositionType or ApproverTypes.SpecificUser && approverRefId is null)
            throw new BusinessRuleViolationException("APPROVER_REF_REQUIRED",
                approverType == ApproverTypes.PositionType ? "Hãy chọn chức vụ chuẩn của người duyệt." : "Hãy chọn người duyệt.");
        if (whenMissing is not (ApproverMissingBehaviors.Skip or ApproverMissingBehaviors.Escalate))
            throw new BusinessRuleViolationException("WHEN_MISSING_INVALID", "Cách xử lý khi không tìm được người duyệt không hợp lệ.");
        if (dueDays is < 0) throw new BusinessRuleViolationException("DUE_DAYS_INVALID", "Hạn xử lý không hợp lệ.");
        StepNo = stepNo;
        Name = name.Trim();
        ApproverType = approverType;
        ApproverRefId = approverType is ApproverTypes.PositionType or ApproverTypes.SpecificUser ? approverRefId : null;
        WhenMissing = whenMissing;
        SkipIfSameAsRequesterOrPrevious = skipIfSame;
        CanAdjustOutcome = canAdjustOutcome;
        DueDays = dueDays;
    }

    internal void Renumber(int stepNo, Guid chainId)
    {
        StepNo = stepNo;
        ChainId = chainId;
    }
}

public static class ApprovalTaskStatuses
{
    /// <summary>Chưa tới lượt.</summary>
    public const string Waiting = "Waiting";
    public const string Pending = "Pending";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
    public const string Skipped = "Skipped";
    /// <summary>Đơn bị rút / bị từ chối ở bước khác.</summary>
    public const string Cancelled = "Cancelled";
}

/// <summary>
/// Một bước duyệt của một đơn cụ thể — người duyệt được "giải" và lưu lại ngay lúc gửi đơn
/// (đổi quản lý sau đó không làm lạc đơn; HR có thể đổi người duyệt của bước đang chờ).
/// </summary>
public class ApprovalTask : BaseEntity
{
    public string ProcessCode { get; private set; } = string.Empty;
    public Guid EntityId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public int StepNo { get; private set; }
    public string StepName { get; private set; } = string.Empty;
    public string ApproverType { get; private set; } = string.Empty;
    /// <summary>Người duyệt cụ thể; null = bất kỳ ai có <see cref="ApproverPermission"/> tại pháp nhân.</summary>
    public Guid? ApproverUserId { get; private set; }
    public string? ApproverPermission { get; private set; }
    public string? ApproverDisplay { get; private set; }
    public bool CanAdjustOutcome { get; private set; }
    public string Status { get; private set; } = ApprovalTaskStatuses.Waiting;
    public DateTime? ActivatedAtUtc { get; private set; }
    public DateTime? DueAtUtc { get; private set; }
    public int? DueDays { get; private set; }
    public Guid? DecidedByUserId { get; private set; }
    public DateTime? DecidedAtUtc { get; private set; }
    public string? Comment { get; private set; }
    public string? Note { get; private set; }

    private ApprovalTask() { }

    public ApprovalTask(string processCode, Guid entityId, Guid legalEntityId, int stepNo, string stepName, string approverType,
        Guid? approverUserId, string? approverPermission, string? approverDisplay, bool canAdjustOutcome, int? dueDays, string? note)
    {
        ProcessCode = processCode;
        EntityId = entityId;
        LegalEntityId = legalEntityId;
        StepNo = stepNo;
        StepName = stepName;
        ApproverType = approverType;
        ApproverUserId = approverUserId;
        ApproverPermission = approverPermission;
        ApproverDisplay = approverDisplay;
        CanAdjustOutcome = canAdjustOutcome;
        DueDays = dueDays;
        Note = note;
    }

    public void Activate()
    {
        Status = ApprovalTaskStatuses.Pending;
        ActivatedAtUtc = DateTime.UtcNow;
        DueAtUtc = DueDays is > 0 ? DateTime.UtcNow.Date.AddDays(DueDays.Value) : null;
        MarkUpdated();
    }

    public void Skip(string note)
    {
        Status = ApprovalTaskStatuses.Skipped;
        Note = note;
        DecidedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    public void Decide(Guid userId, bool approve, string? comment)
    {
        if (Status != ApprovalTaskStatuses.Pending)
            throw new BusinessRuleViolationException("APPROVAL_NOT_PENDING", "Bước duyệt này không còn chờ xử lý.");
        Status = approve ? ApprovalTaskStatuses.Approved : ApprovalTaskStatuses.Rejected;
        DecidedByUserId = userId;
        DecidedAtUtc = DateTime.UtcNow;
        Comment = string.IsNullOrWhiteSpace(comment) ? null : comment.Trim();
        MarkUpdated();
    }

    public void Cancel()
    {
        if (Status is ApprovalTaskStatuses.Waiting or ApprovalTaskStatuses.Pending)
        {
            Status = ApprovalTaskStatuses.Cancelled;
            MarkUpdated();
        }
    }

    /// <summary>HR đổi người duyệt của bước đang chờ / chưa tới lượt.</summary>
    public void Reassign(Guid? userId, string? permission, string display)
    {
        if (Status is not (ApprovalTaskStatuses.Waiting or ApprovalTaskStatuses.Pending))
            throw new BusinessRuleViolationException("APPROVAL_NOT_PENDING", "Bước duyệt này đã xử lý xong.");
        ApproverUserId = userId;
        ApproverPermission = permission;
        ApproverDisplay = display;
        MarkUpdated();
    }
}
