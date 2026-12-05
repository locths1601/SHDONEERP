using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.StudentDirectory;

/// <summary>
/// Hồ sơ tài chính bảo lãnh (file dựng thu nhập – cam kết bảo lãnh) — migration 0041 (G20/G06).
/// Mỗi học viên tối đa một bản cho hồ sơ trường (School) và một bản cho hồ sơ visa (Visa).
/// "Đã xác định nguồn tài chính bảo lãnh" = có người bảo lãnh và nguồn thu nhập/nghề nghiệp.
/// </summary>
public class StudentSponsorshipFile : BaseEntity
{
    public const string PurposeSchool = "School";
    public const string PurposeVisa = "Visa";
    public static readonly IReadOnlyList<string> Purposes = new[] { PurposeSchool, PurposeVisa };

    public Guid PartyId { get; private set; }
    public string Purpose { get; private set; } = PurposeSchool;
    public Guid? SponsorFamilyMemberId { get; private set; }
    public string? SponsorName { get; private set; }
    public string? IncomeSource { get; private set; }
    public Guid? DocumentId { get; private set; }
    public DateOnly? PreparedDate { get; private set; }
    public Guid? PreparedByEmployeeId { get; private set; }
    public string? Note { get; private set; }
    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private StudentSponsorshipFile() { }

    public StudentSponsorshipFile(Guid partyId, string purpose, Guid? userId)
    {
        if (partyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_PARTY_ID", "PartyId không hợp lệ.");
        if (!Purposes.Contains(purpose))
            throw new BusinessRuleViolationException("INVALID_PURPOSE", "Mục đích hồ sơ tài chính chỉ nhận School (hồ sơ trường) hoặc Visa (hồ sơ visa).");

        PartyId = partyId;
        Purpose = purpose;
        CreatedByUserId = userId;
    }

    public void Update(
        Guid? sponsorFamilyMemberId,
        string? sponsorName,
        string? incomeSource,
        DateOnly? preparedDate,
        Guid? preparedByEmployeeId,
        string? note,
        DateOnly today,
        Guid? userId)
    {
        var name = Clean(sponsorName, 200, "Tên người bảo lãnh");
        if (sponsorFamilyMemberId.HasValue && sponsorFamilyMemberId.Value == Guid.Empty)
            sponsorFamilyMemberId = null;
        if (preparedDate.HasValue && preparedDate.Value > today)
            throw new BusinessRuleViolationException("INVALID_PREPARED_DATE", "Ngày dựng hồ sơ tài chính không được ở tương lai.");

        SponsorFamilyMemberId = sponsorFamilyMemberId;
        SponsorName = sponsorFamilyMemberId.HasValue ? null : name;
        IncomeSource = Clean(incomeSource, 500, "Nguồn thu nhập/nghề nghiệp");
        PreparedDate = preparedDate;
        PreparedByEmployeeId = preparedByEmployeeId == Guid.Empty ? null : preparedByEmployeeId;
        Note = Clean(note, 1000, "Ghi chú");
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Đính kèm file dựng; nếu chưa có ngày/người dựng thì ghi nhận theo người tải.</summary>
    public void AttachDocument(Guid documentId, DateOnly today, Guid? userId)
    {
        if (documentId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_DOCUMENT", "Tài liệu không hợp lệ.");
        DocumentId = documentId;
        PreparedDate ??= today;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    public void SoftDelete(Guid? userId)
    {
        IsDeleted = true;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Đã xác định nguồn tài chính bảo lãnh: có người bảo lãnh và nguồn thu nhập/nghề nghiệp.</summary>
    public static bool IsSponsorIdentified(bool hasSponsor, string? incomeSource) =>
        hasSponsor && !string.IsNullOrWhiteSpace(incomeSource);

    private static string? Clean(string? value, int max, string label)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var v = value.Trim();
        if (v.Length > max)
            throw new BusinessRuleViolationException("VALUE_TOO_LONG", $"{label} tối đa {max} ký tự.");
        return v;
    }
}

/// <summary>
/// Invoice học phí trường (Excel SHD › Invoice & Thanh toán; US-KR-09) — migration 0041 (G25).
///   IV01 Trạng thái: NotReceived → Received → AwaitingPayment → Paid → SchoolConfirmed.
///   IV02 Từ "Đã nhận" trở đi phải có số invoice, số tiền, hạn thanh toán.
///   IV03 Quy đổi VNĐ = số tiền gốc × tỷ giá, làm tròn đến đồng; giữ nguyên số tiền gốc, nguồn & ngày tỷ giá.
///   IV04 "Đã thanh toán" bắt buộc ngày chuyển tiền + tỷ giá; chỉ người có quyền xác nhận thanh toán.
///   IV05 Invoice đã thanh toán bị khoá chỉnh sửa số liệu (chỉ người xác nhận được hoàn tác trạng thái).
/// </summary>
public class StudentSchoolInvoice : BaseEntity
{
    public const string StatusNotReceived = "NotReceived";
    public const string StatusReceived = "Received";
    public const string StatusAwaitingPayment = "AwaitingPayment";
    public const string StatusPaid = "Paid";
    public const string StatusSchoolConfirmed = "SchoolConfirmed";

    public static readonly IReadOnlyList<string> Statuses = new[]
    {
        StatusNotReceived, StatusReceived, StatusAwaitingPayment, StatusPaid, StatusSchoolConfirmed
    };

    public static bool IsPaymentStatus(string status) => status is StatusPaid or StatusSchoolConfirmed;

    public Guid PartyId { get; private set; }
    public Guid? TargetSchoolItemId { get; private set; }
    public Guid? IntakeTermItemId { get; private set; }
    public string? InvoiceNumber { get; private set; }
    public DateOnly? ReceivedDate { get; private set; }
    public DateOnly? DueDate { get; private set; }
    public string Currency { get; private set; } = "KRW";
    public decimal? Amount { get; private set; }
    public decimal? ExchangeRate { get; private set; }
    public DateOnly? ExchangeRateDate { get; private set; }
    public string? ExchangeRateSource { get; private set; }
    public decimal? AmountVnd { get; private set; }
    public DateOnly? TransferDate { get; private set; }
    public string Status { get; private set; } = StatusNotReceived;
    public Guid? InvoiceDocumentId { get; private set; }
    public Guid? PaymentProofDocumentId { get; private set; }
    public Guid? PaymentConfirmedByUserId { get; private set; }
    public DateTime? PaymentConfirmedAtUtc { get; private set; }
    public Guid? SchoolConfirmedByUserId { get; private set; }
    public DateTime? SchoolConfirmedAtUtc { get; private set; }
    public string? Note { get; private set; }
    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private StudentSchoolInvoice() { }

    public StudentSchoolInvoice(Guid partyId, Guid? userId)
    {
        if (partyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_PARTY_ID", "PartyId không hợp lệ.");
        PartyId = partyId;
        CreatedByUserId = userId;
    }

    /// <summary>Cập nhật số liệu invoice (không đổi trạng thái thanh toán).</summary>
    public void UpdateDetails(
        Guid? targetSchoolItemId,
        Guid? intakeTermItemId,
        string? invoiceNumber,
        DateOnly? receivedDate,
        DateOnly? dueDate,
        string? currency,
        decimal? amount,
        decimal? exchangeRate,
        DateOnly? exchangeRateDate,
        string? exchangeRateSource,
        string? note,
        DateOnly today,
        Guid? userId)
    {
        if (IsPaymentStatus(Status))
            throw new BusinessRuleViolationException("INVOICE_LOCKED", "Invoice đã thanh toán, không được sửa số liệu. Người có quyền xác nhận thanh toán cần hoàn tác trạng thái trước.");

        var cur = string.IsNullOrWhiteSpace(currency) ? "KRW" : currency.Trim().ToUpperInvariant();
        if (cur.Length != 3 || !cur.All(char.IsLetter))
            throw new BusinessRuleViolationException("INVALID_CURRENCY", "Mã tiền tệ phải gồm 3 chữ cái (ví dụ KRW, USD).");
        if (amount.HasValue && amount.Value <= 0)
            throw new BusinessRuleViolationException("INVALID_AMOUNT", "Số tiền invoice phải lớn hơn 0.");
        if (exchangeRate.HasValue && exchangeRate.Value <= 0)
            throw new BusinessRuleViolationException("INVALID_EXCHANGE_RATE", "Tỷ giá phải lớn hơn 0.");
        if (receivedDate.HasValue && receivedDate.Value > today)
            throw new BusinessRuleViolationException("INVALID_RECEIVED_DATE", "Ngày nhận invoice không được ở tương lai.");
        if (receivedDate.HasValue && dueDate.HasValue && dueDate.Value < receivedDate.Value)
            throw new BusinessRuleViolationException("INVALID_DUE_DATE", "Hạn thanh toán không được trước ngày nhận invoice.");

        var number = string.IsNullOrWhiteSpace(invoiceNumber) ? null : invoiceNumber.Trim();
        if (number is { Length: > 100 })
            throw new BusinessRuleViolationException("VALUE_TOO_LONG", "Số invoice tối đa 100 ký tự.");

        TargetSchoolItemId = targetSchoolItemId == Guid.Empty ? null : targetSchoolItemId;
        IntakeTermItemId = intakeTermItemId == Guid.Empty ? null : intakeTermItemId;
        InvoiceNumber = number;
        ReceivedDate = receivedDate;
        DueDate = dueDate;
        Currency = cur;
        Amount = amount;
        ExchangeRate = exchangeRate;
        ExchangeRateDate = exchangeRate.HasValue ? exchangeRateDate : null;
        ExchangeRateSource = exchangeRate.HasValue ? Trim(exchangeRateSource, 200) : null;
        AmountVnd = ComputeVnd(cur, amount, exchangeRate);
        Note = Trim(note, 1000);
        UpdatedByUserId = userId;

        EnsureRequiredForStatus(Status);
        MarkUpdated();
    }

    /// <summary>Đổi trạng thái. Việc kiểm tra quyền xác nhận thanh toán do Application thực hiện.</summary>
    public void ChangeStatus(string status, DateOnly? transferDate, DateOnly today, Guid? userId)
    {
        if (!Statuses.Contains(status))
            throw new BusinessRuleViolationException("INVALID_STATUS", "Trạng thái invoice không hợp lệ.");
        if (status == StatusSchoolConfirmed && Status != StatusPaid && Status != StatusSchoolConfirmed)
            throw new BusinessRuleViolationException("INVALID_STATUS", "Chỉ ghi nhận \"Trường đã xác nhận\" sau khi đã thanh toán.");

        if (status == StatusPaid || status == StatusSchoolConfirmed)
        {
            var transfer = transferDate ?? TransferDate;
            if (!transfer.HasValue)
                throw new BusinessRuleViolationException("TRANSFER_DATE_REQUIRED", "Vui lòng nhập ngày chuyển tiền cho trường.");
            if (transfer.Value > today)
                throw new BusinessRuleViolationException("INVALID_TRANSFER_DATE", "Ngày chuyển tiền không được ở tương lai.");
            TransferDate = transfer;
        }
        else
        {
            TransferDate = null;
        }

        EnsureRequiredForStatus(status);

        var now = DateTime.UtcNow;
        if (status == StatusPaid && Status != StatusPaid)
        {
            PaymentConfirmedByUserId = userId;
            PaymentConfirmedAtUtc = now;
        }
        if (status == StatusSchoolConfirmed && Status != StatusSchoolConfirmed)
        {
            SchoolConfirmedByUserId = userId;
            SchoolConfirmedAtUtc = now;
        }
        if (!IsPaymentStatus(status))
        {
            PaymentConfirmedByUserId = null;
            PaymentConfirmedAtUtc = null;
        }
        if (status != StatusSchoolConfirmed)
        {
            SchoolConfirmedByUserId = null;
            SchoolConfirmedAtUtc = null;
        }

        Status = status;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    public void AttachInvoiceDocument(Guid documentId, Guid? userId)
    {
        InvoiceDocumentId = documentId;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    public void AttachPaymentProof(Guid documentId, Guid? userId)
    {
        PaymentProofDocumentId = documentId;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    public void SoftDelete(Guid? userId)
    {
        if (IsPaymentStatus(Status))
            throw new BusinessRuleViolationException("INVOICE_LOCKED", "Không xoá được invoice đã thanh toán.");
        IsDeleted = true;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>VNĐ = số tiền gốc × tỷ giá, làm tròn đến đồng (MidpointRounding.AwayFromZero). VND gốc giữ nguyên.</summary>
    public static decimal? ComputeVnd(string currency, decimal? amount, decimal? exchangeRate)
    {
        if (!amount.HasValue) return null;
        if (string.Equals(currency, "VND", StringComparison.OrdinalIgnoreCase))
            return Math.Round(amount.Value, 0, MidpointRounding.AwayFromZero);
        if (!exchangeRate.HasValue) return null;
        return Math.Round(amount.Value * exchangeRate.Value, 0, MidpointRounding.AwayFromZero);
    }

    private void EnsureRequiredForStatus(string status)
    {
        if (status == StatusNotReceived)
            return;
        if (string.IsNullOrWhiteSpace(InvoiceNumber) || !Amount.HasValue || !DueDate.HasValue)
            throw new BusinessRuleViolationException("INVOICE_INCOMPLETE", "Invoice đã nhận phải có số invoice, số tiền và hạn thanh toán.");
        if (IsPaymentStatus(status) && !AmountVnd.HasValue)
            throw new BusinessRuleViolationException("EXCHANGE_RATE_REQUIRED", "Vui lòng nhập tỷ giá để quy đổi VNĐ trước khi xác nhận thanh toán.");
    }

    private static string? Trim(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var v = value.Trim();
        return v.Length > max ? v[..max] : v;
    }
}
