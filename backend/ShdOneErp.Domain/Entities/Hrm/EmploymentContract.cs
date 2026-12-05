using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

/// <summary>Trạng thái hợp đồng lao động (DEC-HRM-07). Chỉ được tạo mới ở Draft hoặc Signed.</summary>
public static class ContractStatuses
{
    public const string Draft = "Draft";
    public const string Signed = "Signed";
    public const string Effective = "Effective";
    public const string Expired = "Expired";
    public const string Terminated = "Terminated";
    public const string Cancelled = "Cancelled";

    public static readonly IReadOnlyList<string> Creatable = new[] { Draft, Signed };

    /// <summary>Hợp đồng chưa kết thúc (còn phải chấm dứt / hủy khi nhân sự nghỉ việc). Xem ghi chú kiểu ở EmploymentStatuses.Effective.</summary>
    public static readonly IReadOnlyList<string> Open = new[] { Draft, Signed, Effective };
}

public class EmploymentContract : BaseEntity
{
    public Guid EmploymentId { get; private set; }
    public Guid EmployeeId { get; private set; }
    public string ContractNumber { get; private set; } = string.Empty;
    public string ContractType { get; private set; } = "DefinitePeriod"; // DefinitePeriod, IndefinitePeriod, ProbationAgreement
    public DateTime SignDate { get; private set; }
    public DateTime EffectiveFrom { get; private set; }
    public DateTime? EffectiveTo { get; private set; }
    public string? SignerRepresentativeName { get; private set; }
    public Guid? DocumentId { get; private set; }
    public string Status { get; private set; } = "Signed";                // Draft, Signed, Effective, Expired, Terminated
    public string? Notes { get; private set; }

    /// <summary>Quyết định nhân sự đã tạo bản ghi này (HRM-EMP-001 E2) — để liên kết và hủy.</summary>
    public Guid? HrActionId { get; private set; }

    public void LinkHrAction(Guid hrActionId)
    {
        HrActionId = hrActionId;
    }

    private readonly List<ContractAmendment> _amendments = new();
    public IReadOnlyCollection<ContractAmendment> Amendments => _amendments.AsReadOnly();

    private EmploymentContract() { }

    public EmploymentContract(
        Guid employmentId,
        Guid employeeId,
        string contractNumber,
        string contractType,
        DateTime signDate,
        DateTime effectiveFrom,
        DateTime? effectiveTo = null,
        string? signerRepresentativeName = null,
        Guid? documentId = null,
        string status = "Signed",
        string? notes = null)
    {
        if (employmentId == Guid.Empty)
            throw new BusinessRuleViolationException("EmploymentId không được để trống.");
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("EmployeeId không được để trống.");
        if (string.IsNullOrWhiteSpace(contractNumber))
            throw new BusinessRuleViolationException("Số hợp đồng lao động không được để trống.");
        if (effectiveTo.HasValue && effectiveTo.Value < effectiveFrom)
            throw new BusinessRuleViolationException("Ngày hết hạn hợp đồng không thể trước ngày bắt đầu hiệu lực.");

        EmploymentId = employmentId;
        EmployeeId = employeeId;
        ContractNumber = contractNumber.Trim().ToUpperInvariant();
        ContractType = string.IsNullOrWhiteSpace(contractType) ? "DefinitePeriod" : contractType.Trim();
        SignDate = signDate.Date;
        EffectiveFrom = effectiveFrom.Date;
        EffectiveTo = effectiveTo?.Date;
        SignerRepresentativeName = string.IsNullOrWhiteSpace(signerRepresentativeName) ? null : signerRepresentativeName.Trim();
        DocumentId = documentId;
        var normalizedStatus = string.IsNullOrWhiteSpace(status) ? ContractStatuses.Signed : status.Trim();
        if (!ContractStatuses.Creatable.Contains(normalizedStatus))
            throw new BusinessRuleViolationException("INVALID_CONTRACT_STATUS", "Hợp đồng mới chỉ được ở trạng thái Nháp hoặc Đã ký.");
        Status = normalizedStatus;
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
    }

    public ContractAmendment AddAmendment(string amendmentNumber, DateTime signDate, DateTime effectiveFrom, string contentSummary, Guid? documentId = null,
        Guid? amendmentTypeId = null)
    {
        if (Status != ContractStatuses.Signed && Status != ContractStatuses.Effective)
            throw new BusinessRuleViolationException("CONTRACT_NOT_SIGNED", "Chỉ có thể tạo phụ lục cho hợp đồng đã ký kết hoặc đang có hiệu lực.");
        if (effectiveFrom.Date < EffectiveFrom)
            throw new BusinessRuleViolationException("AMENDMENT_BEFORE_CONTRACT", "Phụ lục không thể có hiệu lực trước ngày hiệu lực của hợp đồng.");
        if (EffectiveTo.HasValue && effectiveFrom.Date > EffectiveTo.Value)
            throw new BusinessRuleViolationException("AMENDMENT_AFTER_CONTRACT", "Phụ lục không thể có hiệu lực sau ngày hết hạn của hợp đồng.");

        var amendment = new ContractAmendment(
            Id,
            amendmentNumber,
            signDate,
            effectiveFrom,
            contentSummary,
            documentId
        );
        amendment.SetType(amendmentTypeId);
        _amendments.Add(amendment);
        MarkUpdated();
        return amendment;
    }

    /// <summary>"Chưa ký" → "Đã ký" (mục 6.4): khi tải file đã ký lên hoặc tick "Đã ký".</summary>
    public void MarkSigned(DateTime? signDate, Guid? documentId)
    {
        if (Status != ContractStatuses.Draft)
            throw new BusinessRuleViolationException("INVALID_CONTRACT_STATUS", "Chỉ hợp đồng chưa ký mới đánh dấu đã ký được.");
        if (signDate.HasValue) SignDate = signDate.Value.Date;
        if (documentId.HasValue) DocumentId = documentId;
        Status = ContractStatuses.Signed;
        MarkUpdated();
    }

    /// <summary>Gắn file hợp đồng đã ký (bản scan). Không đổi nội dung hợp đồng.</summary>
    public void AttachDocument(Guid documentId)
    {
        if (Status == ContractStatuses.Cancelled)
            throw new BusinessRuleViolationException("INVALID_CONTRACT_STATUS", "Hợp đồng đã hủy.");
        DocumentId = documentId;
        MarkUpdated();
    }

    /// <summary>HĐ chưa ký thì sửa được; đã ký thì không sửa (mục 6.4) — dùng phụ lục.</summary>
    public void UpdateDraft(string contractNumber, string contractType, DateTime signDate, DateTime effectiveFrom, DateTime? effectiveTo,
        string? signerRepresentativeName, string? notes)
    {
        if (Status != ContractStatuses.Draft)
            throw new BusinessRuleViolationException("CONTRACT_SIGNED_READONLY", "Hợp đồng đã ký không sửa được. Hãy lập phụ lục.");
        if (string.IsNullOrWhiteSpace(contractNumber))
            throw new BusinessRuleViolationException("Số hợp đồng lao động không được để trống.");
        if (effectiveTo.HasValue && effectiveTo.Value < effectiveFrom)
            throw new BusinessRuleViolationException("Ngày hết hạn hợp đồng không thể trước ngày bắt đầu hiệu lực.");
        ContractNumber = contractNumber.Trim().ToUpperInvariant();
        ContractType = string.IsNullOrWhiteSpace(contractType) ? ContractType : contractType.Trim();
        SignDate = signDate.Date;
        EffectiveFrom = effectiveFrom.Date;
        EffectiveTo = effectiveTo?.Date;
        SignerRepresentativeName = string.IsNullOrWhiteSpace(signerRepresentativeName) ? null : signerRepresentativeName.Trim();
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        MarkUpdated();
    }

    public void Terminate(DateTime terminationDate)
    {
        if (terminationDate < EffectiveFrom)
            throw new BusinessRuleViolationException("Ngày chấm dứt hợp đồng không thể trước ngày hiệu lực.");
        EffectiveTo = terminationDate.Date;
        Status = ContractStatuses.Terminated;
        MarkUpdated();
    }

    /// <summary>Trả lại ngày kết thúc / trạng thái như trước (khi hủy hoặc đính chính quyết định nhân sự).</summary>
    public void Restore(DateTime? effectiveTo, string status)
    {
        EffectiveTo = effectiveTo?.Date;
        Status = status;
        MarkUpdated();
    }

    /// <summary>Hủy hợp đồng chưa từng có hiệu lực (nháp, hoặc đã ký nhưng bắt đầu sau ngày nghỉ việc).</summary>
    public void Cancel()
    {
        if (!ContractStatuses.Open.Contains(Status))
            throw new BusinessRuleViolationException("INVALID_CONTRACT_STATUS", "Chỉ hủy được hợp đồng chưa kết thúc.");
        Status = ContractStatuses.Cancelled;
        MarkUpdated();
    }
}

public class ContractAmendment : BaseEntity
{
    public Guid ContractId { get; private set; }
    public string AmendmentNumber { get; private set; } = string.Empty;
    public DateTime SignDate { get; private set; }
    public DateTime EffectiveFrom { get; private set; }
    public string ContentSummary { get; private set; } = string.Empty;
    public Guid? DocumentId { get; private set; }
    public string Status { get; private set; } = "Signed";

    /// <summary>Quyết định nhân sự đã tạo bản ghi này (HRM-EMP-001 E2) — để liên kết và hủy.</summary>
    public Guid? HrActionId { get; private set; }

    public void LinkHrAction(Guid hrActionId)
    {
        HrActionId = hrActionId;
    }

    /// <summary>Loại phụ lục (danh mục S1). Null = phụ lục do quyết định nhân sự tạo / dữ liệu cũ.</summary>
    public Guid? AmendmentTypeId { get; private set; }

    internal void SetType(Guid? amendmentTypeId) => AmendmentTypeId = amendmentTypeId;

    /// <summary>Hủy phụ lục do quyết định nhân sự tạo ra khi quyết định bị hủy / đính chính.</summary>
    public void Cancel()
    {
        Status = ContractStatuses.Cancelled;
        MarkUpdated();
    }

    public void AttachDocument(Guid documentId)
    {
        if (Status == ContractStatuses.Cancelled)
            throw new BusinessRuleViolationException("INVALID_CONTRACT_STATUS", "Phụ lục đã hủy.");
        DocumentId = documentId;
        MarkUpdated();
    }

    private ContractAmendment() { }

    public ContractAmendment(
        Guid contractId,
        string amendmentNumber,
        DateTime signDate,
        DateTime effectiveFrom,
        string contentSummary,
        Guid? documentId = null,
        string status = "Signed")
    {
        if (contractId == Guid.Empty)
            throw new BusinessRuleViolationException("ContractId không được để trống.");
        if (string.IsNullOrWhiteSpace(amendmentNumber))
            throw new BusinessRuleViolationException("Số phụ lục hợp đồng không được để trống.");
        if (string.IsNullOrWhiteSpace(contentSummary))
            throw new BusinessRuleViolationException("Tóm tắt nội dung sửa đổi trong phụ lục không được để trống.");

        ContractId = contractId;
        AmendmentNumber = amendmentNumber.Trim();
        SignDate = signDate.Date;
        EffectiveFrom = effectiveFrom.Date;
        ContentSummary = contentSummary.Trim();
        DocumentId = documentId;
        Status = string.IsNullOrWhiteSpace(status) ? "Signed" : status.Trim();
    }
}

/// <summary>
/// Vòng đời HĐ giản lược cho người dùng (mục 6.4): Chưa ký → Đã ký → Hết hiệu lực.
/// Trạng thái chi tiết (Effective / Terminated / Expired…) do hệ thống tự quản lý.
/// </summary>
public static class ContractLifecycle
{
    public const string Unsigned = "Unsigned";
    /// <summary>Đã ký, chưa đến ngày hiệu lực.</summary>
    public const string Upcoming = "Upcoming";
    /// <summary>Đã ký, đang hiệu lực.</summary>
    public const string InEffect = "InEffect";
    public const string Ended = "Ended";
    public const string Cancelled = "Cancelled";

    public static string DisplayStatus(string status, DateTime effectiveFrom, DateTime? effectiveTo, DateTime today)
    {
        if (status == ContractStatuses.Cancelled) return Cancelled;
        if (status == ContractStatuses.Draft) return Unsigned;
        if (status is ContractStatuses.Terminated or ContractStatuses.Expired) return Ended;
        if (effectiveTo.HasValue && effectiveTo.Value.Date < today.Date) return Ended;
        return effectiveFrom.Date > today.Date ? Upcoming : InEffect;
    }

    /// <summary>Số ngày còn lại tới ngày hết hạn (tính cả ngày hết hạn là ngày làm việc cuối). Null = không thời hạn.</summary>
    public static int? DaysRemaining(DateTime? effectiveTo, DateTime today)
        => effectiveTo.HasValue ? (int)(effectiveTo.Value.Date - today.Date).TotalDays : null;

    /// <summary>Số tháng tròn của hợp đồng tính cả ngày cuối (01/05/2026 → 30/04/2027 = 12).</summary>
    public static int TermMonths(DateTime from, DateTime to)
    {
        var endExclusive = to.Date.AddDays(1);
        var months = (endExclusive.Year - from.Year) * 12 + endExclusive.Month - from.Month;
        if (from.Date.AddMonths(months) > endExclusive) months--;
        return Math.Max(0, months);
    }

    /// <summary>Hợp đồng dài hơn <paramref name="maxMonths"/> tháng (kể cả lẻ ngày).</summary>
    public static bool ExceedsMonths(DateTime from, DateTime to, int maxMonths) => to.Date >= from.Date.AddMonths(maxMonths);

    /// <summary>Hợp đồng ngắn hơn <paramref name="minMonths"/> tháng.</summary>
    public static bool ShorterThanMonths(DateTime from, DateTime to, int minMonths) => to.Date.AddDays(1) < from.Date.AddMonths(minMonths);
}
