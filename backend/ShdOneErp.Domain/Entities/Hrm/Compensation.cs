using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

/// <summary>Trạng thái gói lương. "Inactive" = đã có ngày kết thúc (bị gói mới thay / nghỉ việc) nhưng vẫn hiệu lực tới ngày đó.</summary>
public static class CompensationPackageStatuses
{
    public const string Draft = "Draft";
    public const string Approved = "Approved";
    public const string Inactive = "Inactive";
    public const string Cancelled = "Cancelled";

    /// <summary>
    /// Gói đã thỏa thuận (không nháp, không hủy) — gói "hiện tại" tại một ngày là gói thuộc nhóm này có khoảng hiệu lực chứa ngày đó.
    /// IReadOnlyList để EF dịch Contains thành IN (...).
    /// </summary>
    public static readonly IReadOnlyList<string> InForce = new[] { Approved, Inactive };
}

public class CompensationPackage : BaseEntity
{
    public Guid EmploymentId { get; private set; }
    public Guid EmployeeId { get; private set; }
    public string PackageName { get; private set; } = string.Empty;
    public string Currency { get; private set; } = "VND";
    public DateTime EffectiveFrom { get; private set; }
    public DateTime? EffectiveTo { get; private set; }
    public string Status { get; private set; } = "Approved"; // Draft, Approved, Inactive
    public Guid? ApprovedByUserId { get; private set; }
    public DateTime? ApprovalDate { get; private set; }
    public string? ChangeReason { get; private set; }

    /// <summary>Quyết định nhân sự đã tạo bản ghi này (HRM-EMP-001 E2) — để liên kết và hủy.</summary>
    public Guid? HrActionId { get; private set; }

    public void LinkHrAction(Guid hrActionId)
    {
        HrActionId = hrActionId;
    }

    /// <summary>Lương đóng BHXH (DEC-EMP-08): tự tính từ các khoản có cờ BHXH; HR được sửa kèm lý do.</summary>
    public decimal? InsuranceSalary { get; private set; }
    public bool InsuranceSalaryOverridden { get; private set; }
    public string? InsuranceSalaryReason { get; private set; }

    /// <summary>Văn bản nguồn (mục 6.3): hợp đồng hoặc phụ lục đã thỏa thuận mức lương này.</summary>
    public Guid? SourceContractId { get; private set; }
    public Guid? SourceAmendmentId { get; private set; }

    public void LinkSource(Guid? contractId, Guid? amendmentId)
    {
        SourceContractId = contractId;
        SourceAmendmentId = amendmentId;
        MarkUpdated();
    }

    /// <summary>
    /// Ghi lương đóng BHXH. <paramref name="overrideAmount"/> khác số tự tính thì bắt buộc lý do.
    /// </summary>
    public void SetInsuranceSalary(decimal computed, decimal? overrideAmount, string? reason)
    {
        if (overrideAmount.HasValue && overrideAmount.Value < 0)
            throw new BusinessRuleViolationException("INVALID_INSURANCE_SALARY", "Lương đóng BHXH không được âm.");
        if (overrideAmount.HasValue && overrideAmount.Value != computed)
        {
            if (string.IsNullOrWhiteSpace(reason))
                throw new BusinessRuleViolationException("INSURANCE_SALARY_REASON_REQUIRED", "Sửa lương đóng BHXH khác số hệ thống tính thì phải ghi lý do.");
            InsuranceSalary = overrideAmount.Value;
            InsuranceSalaryOverridden = true;
            InsuranceSalaryReason = reason.Trim().Length > 500 ? reason.Trim()[..500] : reason.Trim();
        }
        else
        {
            InsuranceSalary = computed;
            InsuranceSalaryOverridden = false;
            InsuranceSalaryReason = null;
        }
        MarkUpdated();
    }

    private readonly List<CompensationComponent> _components = new();
    public IReadOnlyCollection<CompensationComponent> Components => _components.AsReadOnly();

    private CompensationPackage() { }

    public CompensationPackage(
        Guid employmentId,
        Guid employeeId,
        string packageName,
        string currency,
        DateTime effectiveFrom,
        DateTime? effectiveTo = null,
        string status = "Approved",
        Guid? approvedByUserId = null,
        DateTime? approvalDate = null,
        string? changeReason = null)
    {
        if (employmentId == Guid.Empty)
            throw new BusinessRuleViolationException("EmploymentId không được để trống.");
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("EmployeeId không được để trống.");
        if (string.IsNullOrWhiteSpace(packageName))
            throw new BusinessRuleViolationException("Tên gói thu nhập không được để trống.");
        if (effectiveTo.HasValue && effectiveTo.Value < effectiveFrom)
            throw new BusinessRuleViolationException("Ngày hết hiệu lực không thể trước ngày bắt đầu.");

        EmploymentId = employmentId;
        EmployeeId = employeeId;
        PackageName = packageName.Trim();
        Currency = string.IsNullOrWhiteSpace(currency) ? "VND" : currency.Trim().ToUpperInvariant();
        EffectiveFrom = effectiveFrom.Date;
        EffectiveTo = effectiveTo?.Date;
        Status = string.IsNullOrWhiteSpace(status) ? "Approved" : status.Trim();
        ApprovedByUserId = approvedByUserId;
        ApprovalDate = approvalDate?.Date;
        ChangeReason = string.IsNullOrWhiteSpace(changeReason) ? null : changeReason.Trim();
    }

    public void AddComponent(string componentType, string componentName, decimal amount, string frequency = "Monthly", bool isTaxable = true, string? notes = null)
    {
        var component = new CompensationComponent(
            Id,
            componentType,
            componentName,
            amount,
            frequency,
            isTaxable,
            notes
        );
        _components.Add(component);
        MarkUpdated();
    }

    /// <summary>Thêm khoản theo danh mục khoản lương / phụ cấp (E3). <paramref name="amount"/> là số tiền đã quy đổi.</summary>
    public CompensationComponent AddCatalogComponent(Guid? payComponentTypeId, string componentType, string componentName, decimal amount,
        string calculationMethod, decimal? percent, bool isInsurable, bool isTaxable, string frequency = "Monthly", string? notes = null)
    {
        var component = new CompensationComponent(Id, componentType, componentName, amount, frequency, isTaxable, notes);
        component.SetCatalog(payComponentTypeId, calculationMethod, percent, isInsurable);
        _components.Add(component);
        MarkUpdated();
        return component;
    }

    /// <summary>
    /// Gói nối tiếp giữ nguyên mọi khoản và lương đóng BHXH, bắt đầu từ <paramref name="from"/> — dùng khi ký HĐ mới mà không đổi lương,
    /// để lương từ ngày đó có căn cứ là HĐ mới (HĐ mới phải ghi lại mức lương). Gọi trước <see cref="Deactivate"/> để giữ ngày kết thúc cũ.
    /// </summary>
    public CompensationPackage CarryOver(DateTime from, string packageName, Guid? approvedByUserId, string? changeReason)
    {
        if (from.Date <= EffectiveFrom)
            throw new BusinessRuleViolationException("CARRY_OVER_DATE", "Gói nối tiếp phải bắt đầu sau ngày bắt đầu của gói hiện tại.");
        if (EffectiveTo.HasValue && from.Date > EffectiveTo.Value)
            throw new BusinessRuleViolationException("CARRY_OVER_DATE", "Gói lương hiện tại đã kết thúc trước ngày này.");

        var copy = new CompensationPackage(EmploymentId, EmployeeId, packageName, Currency, from, EffectiveTo,
            EffectiveTo.HasValue ? CompensationPackageStatuses.Inactive : CompensationPackageStatuses.Approved,
            approvedByUserId, DateTime.UtcNow.Date, changeReason)
        {
            InsuranceSalary = InsuranceSalary,
            InsuranceSalaryOverridden = InsuranceSalaryOverridden,
            InsuranceSalaryReason = InsuranceSalaryReason
        };
        foreach (var c in _components)
        {
            var component = new CompensationComponent(copy.Id, c.ComponentType, c.ComponentName, c.Amount, c.Frequency, c.IsTaxable, c.Notes);
            component.SetCatalog(c.PayComponentTypeId, c.CalculationMethod, c.Percent, c.IsInsurable);
            copy._components.Add(component);
        }
        return copy;
    }

    public void Approve(Guid approvedByUserId)
    {
        ApprovedByUserId = approvedByUserId;
        ApprovalDate = DateTime.UtcNow.Date;
        Status = "Approved";
        MarkUpdated();
    }

    public void Deactivate(DateTime effectiveTo)
    {
        if (effectiveTo < EffectiveFrom)
            throw new BusinessRuleViolationException("Ngày ngưng áp dụng gói lương không thể trước ngày bắt đầu.");
        EffectiveTo = effectiveTo.Date;
        Status = "Inactive";
        MarkUpdated();
    }

    /// <summary>Trả lại ngày kết thúc / trạng thái như trước (khi hủy hoặc đính chính quyết định nhân sự).</summary>
    public void Restore(DateTime? effectiveTo, string status)
    {
        EffectiveTo = effectiveTo?.Date;
        Status = status;
        MarkUpdated();
    }

    /// <summary>Hủy gói lương chưa từng có hiệu lực (bắt đầu sau ngày nghỉ việc).</summary>
    public void Cancel()
    {
        Status = "Cancelled";
        MarkUpdated();
    }
}

public class CompensationComponent
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid PackageId { get; private set; }
    public string ComponentType { get; private set; } = "BaseSalary"; // BaseSalary, PositionAllowance, PhoneAllowance, TransportAllowance, MealAllowance, Other
    public string ComponentName { get; private set; } = string.Empty;
    public decimal Amount { get; private set; }
    public string Frequency { get; private set; } = "Monthly";
    public bool IsTaxable { get; private set; } = true;
    public string? Notes { get; private set; }
    /// <summary>Khoản trong danh mục (E3). Null = dữ liệu cũ nhập tự do.</summary>
    public Guid? PayComponentTypeId { get; private set; }
    /// <summary>Fixed / PercentOfBase — chụp lại tại thời điểm lập gói để lịch sử không đổi khi danh mục đổi.</summary>
    public string CalculationMethod { get; private set; } = "Fixed";
    public decimal? Percent { get; private set; }
    public bool IsInsurable { get; private set; }

    internal void SetCatalog(Guid? payComponentTypeId, string calculationMethod, decimal? percent, bool isInsurable)
    {
        if (percent is < 0 or > 1000)
            throw new BusinessRuleViolationException("INVALID_PERCENT", "Tỷ lệ % phải từ 0 đến 1000.");
        PayComponentTypeId = payComponentTypeId;
        CalculationMethod = string.IsNullOrWhiteSpace(calculationMethod) ? "Fixed" : calculationMethod.Trim();
        Percent = CalculationMethod == "PercentOfBase" ? percent : null;
        IsInsurable = isInsurable;
    }

    private CompensationComponent() { }

    public CompensationComponent(
        Guid packageId,
        string componentType,
        string componentName,
        decimal amount,
        string frequency = "Monthly",
        bool isTaxable = true,
        string? notes = null)
    {
        if (packageId == Guid.Empty)
            throw new BusinessRuleViolationException("PackageId không được để trống.");
        if (string.IsNullOrWhiteSpace(componentName))
            throw new BusinessRuleViolationException("Tên thành phần lương/phụ cấp không được để trống.");
        if (amount < 0)
            throw new BusinessRuleViolationException("Số tiền thành phần thu nhập không thể âm.");

        Id = Guid.NewGuid();
        PackageId = packageId;
        ComponentType = string.IsNullOrWhiteSpace(componentType) ? "BaseSalary" : componentType.Trim();
        ComponentName = componentName.Trim();
        Amount = amount;
        Frequency = string.IsNullOrWhiteSpace(frequency) ? "Monthly" : frequency.Trim();
        IsTaxable = isTaxable;
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
    }
}
