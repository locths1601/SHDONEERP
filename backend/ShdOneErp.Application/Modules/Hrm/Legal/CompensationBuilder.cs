using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;

namespace ShdOneErp.Application.Modules.Hrm.Legal;

/// <summary>Một khoản đã kiểm tra và quy đổi ra số tiền.</summary>
public sealed class BuiltPayComponent
{
    public Guid? PayComponentTypeId { get; init; }
    public string ComponentType { get; init; } = "Allowance";
    public string Name { get; init; } = string.Empty;
    public decimal Amount { get; init; }
    public string CalculationMethod { get; init; } = PayCalculationMethods.Fixed;
    public decimal? Percent { get; init; }
    public bool IsInsurable { get; init; }
    public bool IsTaxable { get; init; } = true;
    public string Frequency { get; init; } = PayFrequencies.Monthly;
}

/// <summary>Gói lương đã kiểm tra: các khoản đã quy đổi, lương đóng BHXH tự tính / do HR sửa.</summary>
public sealed class BuiltCompensation
{
    public string Currency { get; init; } = "VND";
    public decimal BaseSalary { get; init; }
    public List<BuiltPayComponent> Components { get; init; } = new();
    public decimal ComputedInsuranceSalary { get; init; }
    public decimal? InsuranceSalaryOverride { get; init; }
    public string? InsuranceSalaryReason { get; init; }
    public decimal InsuranceSalary => InsuranceSalaryOverride ?? ComputedInsuranceSalary;
    public List<string> Warnings { get; init; } = new();

    public IEnumerable<BuiltPayComponent> Allowances => Components.Where(c => c.ComponentType != "BaseSalary");

    public List<AllowanceInput> AllowanceSnapshot() => Allowances.Select(a => new AllowanceInput
    {
        PayComponentTypeId = a.PayComponentTypeId, Name = a.Name, Amount = a.Amount, Percent = a.Percent,
        IsInsurable = a.IsInsurable, CalculationMethod = a.CalculationMethod
    }).ToList();

    /// <summary>Tạo gói lương (chưa thêm vào context). Văn bản nguồn do người gọi gắn.</summary>
    public CompensationPackage ToPackage(Guid employmentId, Guid employeeId, string packageName, DateTime effectiveFrom, Guid? actorUserId, string? changeReason)
    {
        var package = new CompensationPackage(employmentId, employeeId, packageName.Length > 150 ? packageName[..150] : packageName, Currency,
            effectiveFrom, null, "Approved", actorUserId, DateTime.UtcNow, changeReason is { Length: > 500 } ? changeReason[..500] : changeReason);
        foreach (var c in Components)
            package.AddCatalogComponent(c.PayComponentTypeId, c.ComponentType, c.Name, c.Amount, c.CalculationMethod, c.Percent, c.IsInsurable, c.IsTaxable, c.Frequency);
        package.SetInsuranceSalary(ComputedInsuranceSalary, InsuranceSalaryOverride, InsuranceSalaryReason);
        return package;
    }
}

/// <summary>
/// Kiểm tra + quy đổi gói lương dùng chung cho tiếp nhận, "Ghi nhận thay đổi" và "Thêm phụ lục" (HRM-EMP-001 mục 6.3, DEC-EMP-08).
/// </summary>
public sealed class CompensationBuilder
{
    private readonly IShdOneErpDbContext _context;

    public CompensationBuilder(IShdOneErpDbContext context)
    {
        _context = context;
    }

    /// <param name="positionAuthorityLevel">Cấp thẩm quyền của chức vụ (để cảnh báo khoản chỉ dành cho cấp cao hơn). Null = không kiểm tra.</param>
    public async Task<Result<BuiltCompensation>> BuildAsync(Guid legalEntityId, CompensationInput input, int? positionAuthorityLevel, CancellationToken ct)
    {
        if (input.BaseSalary <= 0) return Fail("INVALID_SALARY", "Lương cơ bản phải lớn hơn 0.");

        var types = await _context.PayComponentTypes.AsNoTracking()
            .Where(t => t.LegalEntityId == null || t.LegalEntityId == legalEntityId)
            .ToListAsync(ct);
        var minLevels = await _context.PositionTypes.AsNoTracking()
            .Select(p => new { p.Id, p.AuthorityLevel, p.Name }).ToListAsync(ct);

        var baseType = types.Where(t => t.IsActive && t.Category == PayComponentCategories.BaseSalary)
            .OrderBy(t => t.LegalEntityId == null ? 1 : 0).ThenBy(t => t.SortOrder).FirstOrDefault();
        var components = new List<BuiltPayComponent>
        {
            new()
            {
                PayComponentTypeId = baseType?.Id, ComponentType = "BaseSalary", Name = baseType?.Name ?? "Lương cơ bản",
                Amount = input.BaseSalary, IsInsurable = baseType?.IsInsurable ?? true, IsTaxable = baseType?.IsTaxable ?? true
            }
        };
        var warnings = new List<string>();
        var seen = new HashSet<Guid>();

        foreach (var a in input.Allowances)
        {
            if (a.PayComponentTypeId.HasValue)
            {
                var type = types.FirstOrDefault(t => t.Id == a.PayComponentTypeId.Value);
                if (type == null || type.Category != PayComponentCategories.Allowance)
                    return Fail("PAY_COMPONENT_NOT_FOUND", "Khoản phụ cấp không có trong danh mục của pháp nhân.");
                if (!type.IsActive)
                    return Fail("PAY_COMPONENT_INACTIVE", $"Khoản \"{type.Name}\" đã ngừng sử dụng.");
                if (!seen.Add(type.Id) && type.Code != "PC_KHAC")
                    return Fail("DUPLICATE_PAY_COMPONENT", $"Khoản \"{type.Name}\" bị nhập hai lần.");

                decimal amount;
                decimal? percent = null;
                if (type.CalculationMethod == PayCalculationMethods.PercentOfBase)
                {
                    percent = a.Percent ?? type.DefaultPercent;
                    if (percent is not > 0 || percent > 1000)
                        return Fail("INVALID_PERCENT", $"Hãy nhập tỷ lệ % cho \"{type.Name}\" (lớn hơn 0).");
                    amount = CompensationMath.PercentAmount(input.BaseSalary, percent.Value);
                }
                else
                {
                    if (a.Amount <= 0) return Fail("INVALID_ALLOWANCE", $"Hãy nhập số tiền cho \"{type.Name}\".");
                    amount = a.Amount;
                }

                if (type.MinPositionTypeId.HasValue && positionAuthorityLevel.HasValue)
                {
                    var min = minLevels.FirstOrDefault(m => m.Id == type.MinPositionTypeId.Value);
                    if (min != null && !CompensationMath.IsEligible(min.AuthorityLevel, positionAuthorityLevel))
                        warnings.Add($"\"{type.Name}\" thường chỉ áp dụng từ {min.Name} trở lên.");
                }

                var name = type.Code == "PC_KHAC" && !string.IsNullOrWhiteSpace(a.Name) ? a.Name.Trim() : type.Name;
                components.Add(new BuiltPayComponent
                {
                    PayComponentTypeId = type.Id, ComponentType = "Allowance", Name = name.Length > 100 ? name[..100] : name,
                    Amount = amount, CalculationMethod = type.CalculationMethod, Percent = percent,
                    IsInsurable = type.IsInsurable, IsTaxable = type.IsTaxable, Frequency = type.Frequency
                });
            }
            else
            {
                if (string.IsNullOrWhiteSpace(a.Name) || a.Amount < 0)
                    return Fail("INVALID_ALLOWANCE", "Mỗi phụ cấp cần tên và số tiền không âm.");
                var name = a.Name.Trim();
                components.Add(new BuiltPayComponent { ComponentType = "Allowance", Name = name.Length > 100 ? name[..100] : name, Amount = a.Amount });
            }
        }

        // Lương đóng BHXH: chỉ cộng khoản tính theo tháng có cờ BHXH (DEC-EMP-08).
        var computed = CompensationMath.InsuranceSalary(components.Where(c => c.Frequency == PayFrequencies.Monthly).Select(c => (c.Amount, c.IsInsurable)));
        decimal? overrideAmount = null;
        string? reason = null;
        if (input.InsuranceSalary.HasValue && input.InsuranceSalary.Value != computed)
        {
            if (input.InsuranceSalary.Value < 0) return Fail("INVALID_INSURANCE_SALARY", "Lương đóng BHXH không được âm.");
            if (string.IsNullOrWhiteSpace(input.InsuranceSalaryReason))
                return Fail("INSURANCE_SALARY_REASON_REQUIRED", "Sửa lương đóng BHXH khác số hệ thống tính thì phải ghi lý do.");
            overrideAmount = input.InsuranceSalary.Value;
            reason = input.InsuranceSalaryReason.Trim();
        }

        return Result<BuiltCompensation>.Ok(new BuiltCompensation
        {
            Currency = string.IsNullOrWhiteSpace(input.Currency) ? "VND" : input.Currency,
            BaseSalary = input.BaseSalary, Components = components, ComputedInsuranceSalary = computed,
            InsuranceSalaryOverride = overrideAmount, InsuranceSalaryReason = reason, Warnings = warnings
        });
    }

    /// <summary>Cấp thẩm quyền của chức vụ theo bộ phận (null nếu chưa gắn danh mục).</summary>
    public async Task<int?> AuthorityLevelAsync(Guid? orgUnitPositionId, CancellationToken ct)
    {
        if (!orgUnitPositionId.HasValue) return null;
        return await (from p in _context.OrgUnitPositions.AsNoTracking()
                      join t in _context.PositionTypes.AsNoTracking() on p.PositionTypeId equals t.Id
                      where p.Id == orgUnitPositionId.Value
                      select (int?)t.AuthorityLevel).FirstOrDefaultAsync(ct);
    }

    private static Result<BuiltCompensation> Fail(string code, string message) => Result<BuiltCompensation>.Fail(code, message);
}

/// <summary>Số hợp đồng tự sinh theo mẫu đánh số của loại HĐ (danh mục S1) — E3.</summary>
public sealed class ContractNumberAllocator
{
    public const string FallbackPattern = "{LE}/{YYYY}/HĐ-{SEQ:0000}";
    private readonly IShdOneErpDbContext _context;

    public ContractNumberAllocator(IShdOneErpDbContext context)
    {
        _context = context;
    }

    /// <summary>Loại HĐ trong danh mục theo mã (chấp nhận mã cũ DefinitePeriod / Probation…).</summary>
    public async Task<ContractType?> FindTypeAsync(Guid legalEntityId, string? contractType, CancellationToken ct)
    {
        var code = ContractTypeRules.NormalizeCode(contractType);
        if (string.IsNullOrEmpty(code)) return null;
        return await _context.ContractTypes.AsNoTracking()
            .Where(t => t.Code == code && (t.LegalEntityId == null || t.LegalEntityId == legalEntityId))
            .OrderBy(t => t.LegalEntityId == null ? 1 : 0).FirstOrDefaultAsync(ct);
    }

    /// <summary>Xem trước số kế tiếp (không giữ số).</summary>
    public async Task<string> PreviewAsync(Guid legalEntityId, ContractType? type, DateTime date, CancellationToken ct)
    {
        var (pattern, series) = Series(type);
        var le = await _context.LegalEntities.AsNoTracking().Where(l => l.Id == legalEntityId).Select(l => l.Code).FirstAsync(ct);
        var last = await _context.DocumentNumberSequences.AsNoTracking()
            .Where(s => s.LegalEntityId == legalEntityId && s.Series == series && s.Year == date.Year)
            .Select(s => (int?)s.LastValue).FirstOrDefaultAsync(ct) ?? 0;
        return DecisionNumberPattern.Render(pattern, last + 1, date, le).ToUpperInvariant();
    }

    /// <summary>Cấp số (tăng dãy trong context; người gọi lưu). Bỏ qua số đã có người nhập tay.</summary>
    public async Task<string> AllocateAsync(Guid legalEntityId, ContractType? type, DateTime date, CancellationToken ct)
    {
        var (pattern, series) = Series(type);
        var le = await _context.LegalEntities.AsNoTracking().Where(l => l.Id == legalEntityId).Select(l => l.Code).FirstAsync(ct);
        var seq = await _context.DocumentNumberSequences.FirstOrDefaultAsync(s => s.LegalEntityId == legalEntityId && s.Series == series && s.Year == date.Year, ct)
                  ?? _context.DocumentNumberSequences.Local.FirstOrDefault(s => s.LegalEntityId == legalEntityId && s.Series == series && s.Year == date.Year);
        if (seq == null)
        {
            seq = new DocumentNumberSequence(legalEntityId, series, date.Year);
            _context.DocumentNumberSequences.Add(seq);
        }
        for (var guard = 0; guard < 1000; guard++)
        {
            var number = DecisionNumberPattern.Render(pattern, seq.Next(), date, le).ToUpperInvariant();
            if (!await _context.EmploymentContracts.AnyAsync(c => c.ContractNumber == number, ct)
                && !_context.EmploymentContracts.Local.Any(c => c.ContractNumber == number))
                return number;
        }
        throw new InvalidOperationException("Không cấp được số hợp đồng mới.");
    }

    private static (string Pattern, string Series) Series(ContractType? type)
    {
        var raw = string.IsNullOrWhiteSpace(type?.NumberingPattern) ? FallbackPattern : type!.NumberingPattern!.Trim();
        // Mẫu loại HĐ viết {SEQ:0000} (4 chữ số) — đổi về cú pháp {SEQ:4} của bộ sinh số quyết định.
        var pattern = System.Text.RegularExpressions.Regex.Replace(raw, @"\{SEQ:(0+)\}", m => $"{{SEQ:{Math.Min(9, m.Groups[1].Value.Length)}}}");
        if (!pattern.Contains("{SEQ")) pattern += "-{SEQ:4}";
        return (pattern, $"CONTRACT:{pattern}");
    }
}
