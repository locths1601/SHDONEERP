using System.Text.RegularExpressions;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

public static class EmployeeCodeSequenceScopes
{
    /// <summary>Một dãy số chung cho mọi công thức (mã khác pháp nhân không bao giờ trùng số).</summary>
    public const string Global = "Global";
    /// <summary>Mỗi công thức một dãy số riêng.</summary>
    public const string PerRule = "PerRule";
    public static readonly IReadOnlyList<string> All = new[] { Global, PerRule };
}

public static class EmployeeCodeSequenceResets
{
    public const string Never = "Never";
    public const string Yearly = "Yearly";
    public const string Monthly = "Monthly";
    public static readonly IReadOnlyList<string> All = new[] { Never, Yearly, Monthly };
}

/// <summary>Giá trị thay vào các mã {LE}, {BR}, {YYYY}, {YY}, {MM} khi dựng mã nhân viên.</summary>
public sealed record EmployeeCodeContext(string? LegalEntityCode, string? BranchCode, DateTime HireDate);

/// <summary>
/// Công thức sinh mã nhân viên (HRM-EMP-001 mục 4.4, DEC-EMP-01).
/// LegalEntityId null = công thức chung tập đoàn; có giá trị = công thức riêng của pháp nhân (được ưu tiên).
/// </summary>
public partial class EmployeeCodeRule : BaseEntity
{
    public const int MaxCodeLength = 50;

    public Guid? LegalEntityId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string Pattern { get; private set; } = string.Empty;
    public string SequenceScope { get; private set; } = EmployeeCodeSequenceScopes.Global;
    public string SequenceReset { get; private set; } = EmployeeCodeSequenceResets.Never;
    public int SequenceStart { get; private set; } = 1;
    public bool AllowEditOnCreate { get; private set; }
    public bool IsActive { get; private set; } = true;

    private EmployeeCodeRule() { }

    public EmployeeCodeRule(Guid? legalEntityId, string name, string pattern, string sequenceScope, string sequenceReset, int sequenceStart, bool allowEditOnCreate)
    {
        LegalEntityId = legalEntityId;
        Update(name, pattern, sequenceScope, sequenceReset, sequenceStart, allowEditOnCreate);
    }

    public void Update(string name, string pattern, string sequenceScope, string sequenceReset, int sequenceStart, bool allowEditOnCreate)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_RULE_NAME_REQUIRED", "Tên công thức không được để trống.");
        ValidatePattern(pattern);
        if (!EmployeeCodeSequenceScopes.All.Contains(sequenceScope))
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_RULE_INVALID_SCOPE", "Dãy số chỉ được là Dùng chung hoặc Riêng công thức.");
        if (!EmployeeCodeSequenceResets.All.Contains(sequenceReset))
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_RULE_INVALID_RESET", "Đặt lại số chỉ được là Không, Theo năm hoặc Theo tháng.");
        if (sequenceStart < 0)
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_RULE_INVALID_START", "Số bắt đầu không được âm.");

        Name = name.Trim();
        Pattern = pattern.Trim();
        SequenceScope = sequenceScope;
        SequenceReset = sequenceReset;
        SequenceStart = sequenceStart;
        AllowEditOnCreate = allowEditOnCreate;
        MarkUpdated();
    }

    public void SetActive(bool isActive)
    {
        IsActive = isActive;
        MarkUpdated();
    }

    public bool RequiresBranch => Pattern.Contains("{BR}", StringComparison.Ordinal);

    /// <summary>Khóa bộ đếm: phụ thuộc phạm vi dãy số và kỳ đặt lại (theo ngày vào làm).</summary>
    public string SequenceKey(DateTime hireDate)
    {
        var scope = SequenceScope == EmployeeCodeSequenceScopes.Global ? "GLOBAL" : $"RULE:{Id:N}";
        return SequenceReset switch
        {
            EmployeeCodeSequenceResets.Yearly => $"{scope}|{hireDate:yyyy}",
            EmployeeCodeSequenceResets.Monthly => $"{scope}|{hireDate:yyyyMM}",
            _ => scope,
        };
    }

    /// <summary>Dựng mã từ công thức với số thứ tự cho trước.</summary>
    public string Render(EmployeeCodeContext context, int sequence)
    {
        var code = TokenRegex().Replace(Pattern, m =>
        {
            var token = m.Groups["name"].Value;
            return token switch
            {
                "LE" => Required(context.LegalEntityCode, "mã pháp nhân"),
                "BR" => Required(context.BranchCode, "chi nhánh / nơi làm việc"),
                "YYYY" => context.HireDate.ToString("yyyy"),
                "YY" => context.HireDate.ToString("yy"),
                "MM" => context.HireDate.ToString("MM"),
                "SEQ" => sequence.ToString().PadLeft(int.Parse(m.Groups["width"].Value), '0'),
                _ => m.Value,
            };
        });
        code = code.Trim().ToUpperInvariant();
        if (code.Length > MaxCodeLength)
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_TOO_LONG", $"Mã sinh ra dài quá {MaxCodeLength} ký tự.");
        return code;
    }

    public static void ValidatePattern(string? pattern)
    {
        if (string.IsNullOrWhiteSpace(pattern))
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_RULE_PATTERN_REQUIRED", "Công thức không được để trống.");

        var seqCount = SeqRegex().Matches(pattern).Count;
        if (seqCount != 1)
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_RULE_PATTERN_SEQ", "Công thức phải có đúng một mã {SEQ:n} (n từ 1 đến 9), vd. {SEQ:4}.");

        var unknown = AnyTokenRegex().Matches(pattern).Select(m => m.Value)
            .Where(t => !TokenRegex().IsMatch(t)).ToList();
        if (unknown.Count > 0)
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_RULE_PATTERN_TOKEN",
                $"Mã thay thế không hợp lệ: {string.Join(", ", unknown)}. Chỉ dùng {{LE}}, {{BR}}, {{YYYY}}, {{YY}}, {{MM}}, {{SEQ:n}}.");

        var literal = AnyTokenRegex().Replace(pattern, string.Empty);
        if (!LiteralRegex().IsMatch(literal))
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_RULE_PATTERN_CHARS", "Phần chữ cố định chỉ được dùng chữ không dấu, số, dấu gạch ngang (-), gạch dưới (_) hoặc dấu chấm.");
    }

    private static string Required(string? value, string label)
    {
        if (string.IsNullOrWhiteSpace(value))
            throw new BusinessRuleViolationException("EMPLOYEE_CODE_CONTEXT_MISSING", $"Công thức mã nhân viên cần {label}. Hãy chọn trước khi tạo mã.");
        return value.Trim();
    }

    [GeneratedRegex(@"\{(?:(?<name>LE|BR|YYYY|YY|MM)|(?<name>SEQ):(?<width>[1-9]))\}")]
    private static partial Regex TokenRegex();

    [GeneratedRegex(@"\{SEQ:[1-9]\}")]
    private static partial Regex SeqRegex();

    [GeneratedRegex(@"\{[^}]*\}")]
    private static partial Regex AnyTokenRegex();

    [GeneratedRegex(@"^[A-Za-z0-9_.\-]*$")]
    private static partial Regex LiteralRegex();
}

/// <summary>Bộ đếm số thứ tự cho mã nhân viên. Ghi cùng transaction với hồ sơ; RowVersion chặn hai người lấy cùng số.</summary>
public class EmployeeCodeSequence
{
    public string ScopeKey { get; private set; } = string.Empty;
    public int LastValue { get; private set; }
    public DateTime UpdatedAtUtc { get; private set; } = DateTime.UtcNow;
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private EmployeeCodeSequence() { }

    public EmployeeCodeSequence(string scopeKey, int lastValue)
    {
        ScopeKey = scopeKey;
        LastValue = lastValue;
    }

    public void Advance(int value)
    {
        LastValue = value;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}
