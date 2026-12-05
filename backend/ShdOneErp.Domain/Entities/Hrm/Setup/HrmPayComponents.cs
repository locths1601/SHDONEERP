using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm.Setup;

// =====================================================================================
// HRM-EMP-001 E3 — Danh mục khoản lương / phụ cấp (mục 6.3).
// HRM chỉ lưu mức đã thỏa thuận, không tính lương tháng (DEC-HRM-08).
// Các cờ BHXH / thuế ⚖️ chờ Pháp chế xác nhận — HR tự cấu hình.
// =====================================================================================

public static class PayComponentCategories
{
    public const string BaseSalary = "BaseSalary";
    public const string Allowance = "Allowance";

    public static readonly IReadOnlyList<string> All = new[] { BaseSalary, Allowance };
}

public static class PayCalculationMethods
{
    /// <summary>Số tiền cố định.</summary>
    public const string Fixed = "Fixed";
    /// <summary>% lương cơ bản (phụ cấp theo lương).</summary>
    public const string PercentOfBase = "PercentOfBase";

    public static readonly IReadOnlyList<string> All = new[] { Fixed, PercentOfBase };
}

public static class PayFrequencies
{
    public const string Monthly = "Monthly";
    public const string Daily = "Daily";
    public const string Yearly = "Yearly";
    public const string OneTime = "OneTime";

    public static readonly IReadOnlyList<string> All = new[] { Monthly, Daily, Yearly, OneTime };
}

/// <summary>Khoản lương / phụ cấp (mục 6.3). Phạm vi theo DEC-ORG-01 (chung tập đoàn hoặc riêng pháp nhân).</summary>
public class PayComponentType : HrmSetupCatalogItem
{
    public string Category { get; private set; } = PayComponentCategories.Allowance;
    public string CalculationMethod { get; private set; } = PayCalculationMethods.Fixed;
    /// <summary>Số tiền gợi ý khi chọn khoản (cách tính cố định).</summary>
    public decimal? DefaultAmount { get; private set; }
    /// <summary>% gợi ý (cách tính % lương cơ bản).</summary>
    public decimal? DefaultPercent { get; private set; }
    /// <summary>Có tính vào lương đóng BHXH ⚖️.</summary>
    public bool IsInsurable { get; private set; }
    public bool IsTaxable { get; private set; } = true;
    /// <summary>Mức miễn thuế mỗi kỳ ⚖️ (chỉ lưu để hiển thị / xuất cho tính lương).</summary>
    public decimal? TaxExemptAmount { get; private set; }
    public string Frequency { get; private set; } = PayFrequencies.Monthly;
    /// <summary>Chỉ áp dụng từ chức vụ chuẩn này trở lên (so theo cấp thẩm quyền). Null = mọi chức vụ.</summary>
    public Guid? MinPositionTypeId { get; private set; }

    private PayComponentType() { }

    public PayComponentType(Guid? legalEntityId, string code, string name, string? description, int sortOrder,
        string category, string calculationMethod, decimal? defaultAmount, decimal? defaultPercent, bool isInsurable,
        bool isTaxable, decimal? taxExemptAmount, string frequency, Guid? minPositionTypeId, bool isSystem = false)
        : base(legalEntityId, code, name, description, sortOrder, isSystem)
    {
        SetAttributes(category, calculationMethod, defaultAmount, defaultPercent, isInsurable, isTaxable, taxExemptAmount, frequency, minPositionTypeId);
    }

    public void SetAttributes(string category, string calculationMethod, decimal? defaultAmount, decimal? defaultPercent, bool isInsurable,
        bool isTaxable, decimal? taxExemptAmount, string frequency, Guid? minPositionTypeId)
    {
        var cat = string.IsNullOrWhiteSpace(category) ? PayComponentCategories.Allowance : category.Trim();
        if (!PayComponentCategories.All.Contains(cat))
            throw new BusinessRuleViolationException("INVALID_PAY_CATEGORY", "Nhóm khoản không hợp lệ.");
        if (IsSystem && Category == PayComponentCategories.BaseSalary && cat != PayComponentCategories.BaseSalary)
            throw new BusinessRuleViolationException("HRM_SETUP_SYSTEM_ITEM", "Khoản lương cơ bản của hệ thống không được đổi nhóm.");
        var method = string.IsNullOrWhiteSpace(calculationMethod) ? PayCalculationMethods.Fixed : calculationMethod.Trim();
        if (!PayCalculationMethods.All.Contains(method))
            throw new BusinessRuleViolationException("INVALID_PAY_METHOD", "Cách tính không hợp lệ.");
        if (cat == PayComponentCategories.BaseSalary && method != PayCalculationMethods.Fixed)
            throw new BusinessRuleViolationException("INVALID_PAY_METHOD", "Lương cơ bản phải là số tiền cố định.");
        if (defaultAmount is < 0)
            throw new BusinessRuleViolationException("HRM_SETUP_NEGATIVE_VALUE", "Số tiền gợi ý không được âm.");
        if (defaultPercent is < 0 or > 1000)
            throw new BusinessRuleViolationException("INVALID_PERCENT", "Tỷ lệ % phải từ 0 đến 1000.");
        if (taxExemptAmount is < 0)
            throw new BusinessRuleViolationException("HRM_SETUP_NEGATIVE_VALUE", "Mức miễn thuế không được âm.");
        var freq = string.IsNullOrWhiteSpace(frequency) ? PayFrequencies.Monthly : frequency.Trim();
        if (!PayFrequencies.All.Contains(freq))
            throw new BusinessRuleViolationException("INVALID_PAY_FREQUENCY", "Tần suất không hợp lệ.");

        Category = cat;
        CalculationMethod = method;
        DefaultAmount = method == PayCalculationMethods.Fixed ? defaultAmount : null;
        DefaultPercent = method == PayCalculationMethods.PercentOfBase ? defaultPercent : null;
        IsInsurable = isInsurable;
        IsTaxable = isTaxable;
        TaxExemptAmount = isTaxable ? taxExemptAmount : null;
        Frequency = freq;
        MinPositionTypeId = cat == PayComponentCategories.BaseSalary ? null : minPositionTypeId;
    }
}

/// <summary>
/// Phép tính của gói lương (mục 6.3 + DEC-EMP-08): quy đổi phụ cấp theo %, lương đóng BHXH tự tính từ các khoản có cờ BHXH.
/// </summary>
public static class CompensationMath
{
    /// <summary>Quy đổi % lương cơ bản ra số tiền, làm tròn tới đồng.</summary>
    public static decimal PercentAmount(decimal baseSalary, decimal percent)
        => Math.Round(baseSalary * percent / 100m, 0, MidpointRounding.AwayFromZero);

    /// <summary>Lương đóng BHXH = tổng các khoản có tính BHXH (tính theo tháng).</summary>
    public static decimal InsuranceSalary(IEnumerable<(decimal Amount, bool IsInsurable)> components)
        => components.Where(c => c.IsInsurable).Sum(c => c.Amount);

    /// <summary>
    /// Khoản chỉ áp dụng từ chức vụ chuẩn <paramref name="minAuthorityLevel"/> trở lên.
    /// Cấp thẩm quyền: số nhỏ = cấp cao (1 = Giám đốc … 9 = Nhân viên).
    /// </summary>
    public static bool IsEligible(int? minAuthorityLevel, int? positionAuthorityLevel)
        => !minAuthorityLevel.HasValue || (positionAuthorityLevel.HasValue && positionAuthorityLevel.Value <= minAuthorityLevel.Value);
}
