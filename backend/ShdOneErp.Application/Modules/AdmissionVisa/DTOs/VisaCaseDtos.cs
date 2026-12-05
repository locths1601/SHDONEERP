namespace ShdOneErp.Application.Modules.AdmissionVisa.DTOs;

/// <summary>Hồ sơ visa của một hồ sơ du học (PO-3, US-KR-11). Null khi chưa ghi lần nộp nào.</summary>
public class VisaCaseDto
{
    public Guid Id { get; set; }
    public Guid StudentApplicationId { get; set; }
    public Guid StudentPartyId { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public string? RowVersion { get; set; }
    public List<VisaAttemptDto> Attempts { get; set; } = new();
}

public class VisaAttemptDto
{
    public Guid Id { get; set; }
    public Guid VisaCaseId { get; set; }
    public int AttemptNo { get; set; }
    public string SubmissionChannel { get; set; } = string.Empty;
    public DateTime SubmittedOn { get; set; }
    public string? ReceiptNumber { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? SupplementNote { get; set; }
    public DateTime? SupplementDueDate { get; set; }
    public DateTime? InterviewOn { get; set; }
    public DateTime? ResultOn { get; set; }
    public string? ResultSource { get; set; }
    public string? Notes { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public Guid? UpdatedByUserId { get; set; }
    public string? UpdatedByName { get; set; }
    public Guid? ResultRecordedByUserId { get; set; }
    public string? ResultRecordedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public string? RowVersion { get; set; }
}

/// <summary>Ghi một lần nộp visa mới (AC01).</summary>
public class CreateVisaAttemptRequest
{
    public string SubmissionChannel { get; set; } = string.Empty;
    public DateOnly SubmittedOn { get; set; }
    public string? ReceiptNumber { get; set; }
    public string? Notes { get; set; }
}

/// <summary>Cập nhật tiến trình của lần nộp đang mở: bổ sung, phỏng vấn, rút (AC02 phần ghi nhận).</summary>
public class UpdateVisaAttemptProgressRequest
{
    public string Status { get; set; } = string.Empty;
    public string? ReceiptNumber { get; set; }
    public string? SupplementNote { get; set; }
    public DateOnly? SupplementDueDate { get; set; }
    public DateOnly? InterviewOn { get; set; }
    public string? Notes { get; set; }
    public string RowVersion { get; set; } = string.Empty;
}

/// <summary>Ghi kết quả chính thức (AC03).</summary>
public class RecordVisaResultRequest
{
    public string Status { get; set; } = string.Empty;
    public DateOnly ResultOn { get; set; }
    public string ResultSource { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public string RowVersion { get; set; } = string.Empty;
}
