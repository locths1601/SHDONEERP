namespace ShdOneErp.Application.Modules.StudentDirectory.DTOs;

// =====================================================================
// HỒ SƠ TÀI CHÍNH BẢO LÃNH (G20/G06 — migration 0041)
// =====================================================================

public class StudentSponsorshipFileDto
{
    public Guid Id { get; set; }
    public Guid PartyId { get; set; }
    /// <summary>School (hồ sơ trường) | Visa (hồ sơ visa).</summary>
    public string Purpose { get; set; } = "School";
    public Guid? SponsorFamilyMemberId { get; set; }
    public string? SponsorName { get; set; }
    public string? SponsorRelationshipName { get; set; }
    public string? IncomeSource { get; set; }
    public Guid? DocumentId { get; set; }
    public string? DocumentFileName { get; set; }
    public DateTime? PreparedDate { get; set; }
    public Guid? PreparedByEmployeeId { get; set; }
    public string? PreparedByName { get; set; }
    public string? Note { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    /// <summary>Đã xác định người bảo lãnh và nguồn thu nhập (điều kiện cổng G06).</summary>
    public bool IsSponsorIdentified => !string.IsNullOrWhiteSpace(SponsorName) && !string.IsNullOrWhiteSpace(IncomeSource);
}

public class SaveStudentSponsorshipRequest
{
    public Guid? SponsorFamilyMemberId { get; set; }
    public string? SponsorName { get; set; }
    public string? IncomeSource { get; set; }
    public DateTime? PreparedDate { get; set; }
    public Guid? PreparedByEmployeeId { get; set; }
    public string? Note { get; set; }
}

// =====================================================================
// INVOICE HỌC PHÍ TRƯỜNG (G25 — migration 0041)
// =====================================================================

public class StudentSchoolInvoiceDto
{
    public Guid Id { get; set; }
    public Guid PartyId { get; set; }
    public string? StudentCode { get; set; }
    public string? StudentFullName { get; set; }
    public Guid? TargetSchoolItemId { get; set; }
    public string? TargetSchoolName { get; set; }
    public Guid? IntakeTermItemId { get; set; }
    public string? IntakeTermName { get; set; }
    public string? InvoiceNumber { get; set; }
    public DateTime? ReceivedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public string Currency { get; set; } = "KRW";
    public decimal? Amount { get; set; }
    public decimal? ExchangeRate { get; set; }
    public DateTime? ExchangeRateDate { get; set; }
    public string? ExchangeRateSource { get; set; }
    public decimal? AmountVnd { get; set; }
    public DateTime? TransferDate { get; set; }
    public string Status { get; set; } = "NotReceived";
    public bool IsOverdue { get; set; }
    public int? DaysToDue { get; set; }
    public Guid? InvoiceDocumentId { get; set; }
    public string? InvoiceDocumentFileName { get; set; }
    public Guid? PaymentProofDocumentId { get; set; }
    public string? PaymentProofFileName { get; set; }
    public string? PaymentConfirmedByName { get; set; }
    public DateTime? PaymentConfirmedAtUtc { get; set; }
    public string? SchoolConfirmedByName { get; set; }
    public DateTime? SchoolConfirmedAtUtc { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public int TotalRows { get; set; }
}

public class StudentInvoiceSummaryDto
{
    public int TotalCount { get; set; }
    public int NotReceivedCount { get; set; }
    public int ReceivedCount { get; set; }
    public int AwaitingPaymentCount { get; set; }
    public int PaidCount { get; set; }
    public int SchoolConfirmedCount { get; set; }
    public int OverdueCount { get; set; }
    public int DueSoonCount { get; set; }
    public decimal OutstandingVnd { get; set; }
    public decimal PaidVnd { get; set; }
}

public class StudentInvoiceQuery
{
    public Guid? PartyId { get; set; }
    public string? SearchTerm { get; set; }
    public string? Status { get; set; }
    public Guid? IntakeTermItemId { get; set; }
    public Guid? TargetSchoolItemId { get; set; }
    /// <summary>Overdue | DueSoon | Open.</summary>
    public string? DueFilter { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 50;
}

public class StudentInvoiceListResultDto
{
    public StudentInvoiceSummaryDto Summary { get; set; } = new();
    public List<StudentSchoolInvoiceDto> Items { get; set; } = new();
    public int TotalCount { get; set; }
    public int PageNumber { get; set; }
    public int PageSize { get; set; }
}

public class SaveStudentInvoiceRequest
{
    public Guid? TargetSchoolItemId { get; set; }
    public Guid? IntakeTermItemId { get; set; }
    public string? InvoiceNumber { get; set; }
    public DateTime? ReceivedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public string? Currency { get; set; } = "KRW";
    public decimal? Amount { get; set; }
    public decimal? ExchangeRate { get; set; }
    public DateTime? ExchangeRateDate { get; set; }
    public string? ExchangeRateSource { get; set; }
    public string? Note { get; set; }
    /// <summary>Chỉ dùng khi tạo mới: NotReceived | Received | AwaitingPayment.</summary>
    public string? Status { get; set; }
    public string? RowVersion { get; set; }
}

public class ChangeStudentInvoiceStatusRequest
{
    public string Status { get; set; } = string.Empty;
    public DateTime? TransferDate { get; set; }
    public string? RowVersion { get; set; }
}

// =====================================================================
// TÊN FILE CHUẨN & XUẤT ZIP (G21 — migration 0041)
// =====================================================================

public class StudentChecklistExportFileDto
{
    public Guid ItemId { get; set; }
    public Guid PartyId { get; set; }
    public string? StudentCode { get; set; }
    public string? StudentFullName { get; set; }
    public string StageCode { get; set; } = string.Empty;
    public string StageName { get; set; } = string.Empty;
    public int StageOrder { get; set; }
    public string DocumentCode { get; set; } = string.Empty;
    public string DocumentName { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? FileNamePattern { get; set; }
    public Guid DocumentId { get; set; }
    public string? OriginalFileName { get; set; }
    public string? ContentType { get; set; }
}

public sealed class StudentDossierFileResult
{
    public required Stream Content { get; init; }
    public required string FileName { get; init; }
    public string ContentType { get; init; } = "application/octet-stream";
    public int FileCount { get; init; } = 1;
}
