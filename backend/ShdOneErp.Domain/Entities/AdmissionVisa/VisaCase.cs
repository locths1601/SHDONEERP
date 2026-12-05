using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.AdmissionVisa;

/// <summary>
/// Trạng thái một lần nộp visa (US-KR-11, PO-3 06/12/2026).
/// Đang mở: Submitted, SupplementRequested, Interview. Đã đóng (không sửa nữa): Granted, Refused, Withdrawn.
/// Trạng thái riêng của KVAC / đại sứ quán: TBD, cấu hình sau.
/// </summary>
public static class VisaAttemptStatus
{
    public const string Submitted = "Submitted";
    public const string SupplementRequested = "SupplementRequested";
    public const string Interview = "Interview";
    public const string Granted = "Granted";
    public const string Refused = "Refused";
    public const string Withdrawn = "Withdrawn";

    /// <summary>Trạng thái ghi bằng "cập nhật tiến trình" (quyền admission.visa.manage).</summary>
    public static readonly IReadOnlySet<string> ProgressStatuses =
        new HashSet<string> { Submitted, SupplementRequested, Interview, Withdrawn };

    /// <summary>Kết quả chính thức (quyền admission.visa.approve).</summary>
    public static readonly IReadOnlySet<string> ResultStatuses =
        new HashSet<string> { Granted, Refused };

    public static bool IsClosed(string status) =>
        status is Granted or Refused or Withdrawn;
}

/// <summary>
/// Hồ sơ visa của một hồ sơ du học (1 – 1). Phạm vi LE/BU/Branch chép từ hồ sơ du học để kiểm quyền theo dòng.
/// Giữ mọi lần nộp (AC03): lần mới chỉ mở khi lần trước đã đóng và chưa có lần nào Đậu.
/// </summary>
public class VisaCase : BaseEntity
{
    public Guid StudentApplicationId { get; private set; }
    public Guid StudentPartyId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public Guid? BusinessUnitId { get; private set; }
    public Guid? BranchId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }

    public ICollection<VisaAttempt> Attempts { get; private set; } = new List<VisaAttempt>();

    private VisaCase() { }

    public VisaCase(
        Guid studentApplicationId,
        Guid studentPartyId,
        Guid legalEntityId,
        Guid? businessUnitId,
        Guid? branchId,
        Guid? createdByUserId)
    {
        if (studentApplicationId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_APPLICATION", "Hồ sơ du học không hợp lệ.");
        if (studentPartyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_STUDENT_PARTY", "Học viên không hợp lệ.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_LEGAL_ENTITY", "Pháp nhân không hợp lệ.");

        StudentApplicationId = studentApplicationId;
        StudentPartyId = studentPartyId;
        LegalEntityId = legalEntityId;
        BusinessUnitId = businessUnitId;
        BranchId = branchId;
        CreatedByUserId = createdByUserId;
    }

    public VisaAttempt OpenAttempt(
        string submissionChannel,
        DateOnly submittedOn,
        string? receiptNumber,
        string? notes,
        Guid? userId,
        DateOnly today)
    {
        if (Attempts.Any(a => !VisaAttemptStatus.IsClosed(a.Status)))
            throw new BusinessRuleViolationException("VISA_ATTEMPT_OPEN",
                "Lần nộp visa trước chưa có kết quả. Cập nhật kết quả hoặc rút lần nộp đó trước khi ghi lần mới.");
        if (Attempts.Any(a => a.Status == VisaAttemptStatus.Granted))
            throw new BusinessRuleViolationException("VISA_ALREADY_GRANTED", "Hồ sơ này đã đậu visa, không ghi thêm lần nộp.");

        var nextNo = Attempts.Count == 0 ? 1 : Attempts.Max(a => a.AttemptNo) + 1;
        var attempt = new VisaAttempt(Id, nextNo, submissionChannel, submittedOn, receiptNumber, notes, userId, today);
        Attempts.Add(attempt);
        MarkUpdated();
        return attempt;
    }
}

/// <summary>Một lần nộp visa (AC01: nơi nộp, ngày, biên nhận, trạng thái; AC03: kết quả, nguồn, thời điểm).</summary>
public class VisaAttempt : BaseEntity
{
    public Guid VisaCaseId { get; private set; }
    public VisaCase? VisaCase { get; private set; }
    public int AttemptNo { get; private set; }
    public string SubmissionChannel { get; private set; } = string.Empty;
    public DateOnly SubmittedOn { get; private set; }
    public string? ReceiptNumber { get; private set; }
    public string Status { get; private set; } = VisaAttemptStatus.Submitted;
    public string? SupplementNote { get; private set; }
    public DateOnly? SupplementDueDate { get; private set; }
    public DateOnly? InterviewOn { get; private set; }
    public DateOnly? ResultOn { get; private set; }
    public string? ResultSource { get; private set; }
    public string? Notes { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }
    public Guid? ResultRecordedByUserId { get; private set; }

    private VisaAttempt() { }

    internal VisaAttempt(
        Guid visaCaseId,
        int attemptNo,
        string submissionChannel,
        DateOnly submittedOn,
        string? receiptNumber,
        string? notes,
        Guid? userId,
        DateOnly today)
    {
        if (string.IsNullOrWhiteSpace(submissionChannel))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Vui lòng nhập nơi nộp hồ sơ visa.");
        if (submittedOn > today)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Ngày nộp visa không được sau hôm nay.");

        VisaCaseId = visaCaseId;
        AttemptNo = attemptNo;
        SubmissionChannel = submissionChannel.Trim();
        SubmittedOn = submittedOn;
        ReceiptNumber = NormalizeReceipt(receiptNumber);
        Notes = Clean(notes);
        Status = VisaAttemptStatus.Submitted;
        CreatedByUserId = userId;
    }

    /// <summary>Cập nhật tiến trình khi lần nộp còn mở: bổ sung giấy tờ, phỏng vấn, rút hồ sơ.</summary>
    public void UpdateProgress(
        string status,
        string? receiptNumber,
        string? supplementNote,
        DateOnly? supplementDueDate,
        DateOnly? interviewOn,
        string? notes,
        Guid? userId)
    {
        EnsureOpen();
        var next = status?.Trim() ?? string.Empty;
        if (!VisaAttemptStatus.ProgressStatuses.Contains(next))
            throw new BusinessRuleViolationException("INVALID_STATUS",
                $"Trạng thái '{status}' không ghi được ở bước cập nhật tiến trình.");

        if (next == VisaAttemptStatus.SupplementRequested)
        {
            if (string.IsNullOrWhiteSpace(supplementNote))
                throw new BusinessRuleViolationException("VALIDATION_ERROR", "Vui lòng ghi nội dung yêu cầu bổ sung.");
            if (!supplementDueDate.HasValue)
                throw new BusinessRuleViolationException("VALIDATION_ERROR", "Vui lòng nhập hạn nộp bổ sung.");
        }
        if (next == VisaAttemptStatus.Interview && !interviewOn.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Vui lòng nhập ngày phỏng vấn.");

        Status = next;
        ReceiptNumber = NormalizeReceipt(receiptNumber) ?? ReceiptNumber;
        SupplementNote = Clean(supplementNote) ?? SupplementNote;
        SupplementDueDate = supplementDueDate ?? SupplementDueDate;
        InterviewOn = interviewOn ?? InterviewOn;
        Notes = Clean(notes) ?? Notes;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Ghi kết quả chính thức (AC03): bắt buộc ngày có kết quả và nguồn.</summary>
    public void RecordResult(string status, DateOnly resultOn, string resultSource, string? notes, Guid? userId, DateOnly today)
    {
        EnsureOpen();
        var next = status?.Trim() ?? string.Empty;
        if (!VisaAttemptStatus.ResultStatuses.Contains(next))
            throw new BusinessRuleViolationException("INVALID_STATUS", "Kết quả visa chỉ nhận Đậu hoặc Trượt.");
        if (string.IsNullOrWhiteSpace(resultSource))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Vui lòng ghi nguồn kết quả (vd. tra cứu KVAC, thư đại sứ quán).");
        if (resultOn < SubmittedOn)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Ngày có kết quả không được trước ngày nộp.");
        if (resultOn > today)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Ngày có kết quả không được sau hôm nay.");

        Status = next;
        ResultOn = resultOn;
        ResultSource = resultSource.Trim();
        Notes = Clean(notes) ?? Notes;
        ResultRecordedByUserId = userId;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    private void EnsureOpen()
    {
        if (VisaAttemptStatus.IsClosed(Status))
            throw new BusinessRuleViolationException("VISA_ATTEMPT_CLOSED",
                "Lần nộp này đã đóng (đã có kết quả hoặc đã rút), không sửa được nữa.");
    }

    private static string? NormalizeReceipt(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim().ToUpperInvariant();

    private static string? Clean(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
