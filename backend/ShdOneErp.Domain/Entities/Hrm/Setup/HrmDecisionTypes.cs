using System.Text.RegularExpressions;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm.Setup;

/// <summary>Mã hành vi cố định của loại quyết định — code đọc mã này để biết thay đổi gì (HRM-SETUP-001 mục 8).</summary>
public static class HrSystemActions
{
    public const string Transfer = "TRANSFER";
    public const string Promote = "PROMOTE";
    public const string Demote = "DEMOTE";
    public const string Appoint = "APPOINT";
    public const string DismissPosition = "DISMISS_POSITION";
    public const string ChangeGrade = "CHANGE_GRADE";
    public const string ChangeManager = "CHANGE_MANAGER";
    public const string Relocate = "RELOCATE";
    public const string ConcurrentAssign = "CONCURRENT_ASSIGN";
    public const string EndConcurrent = "END_CONCURRENT";
    public const string ChangeCompensation = "CHANGE_COMPENSATION";
    public const string ConfirmProbation = "CONFIRM_PROBATION";
    public const string RenewContract = "RENEW_CONTRACT";
    public const string Terminate = "TERMINATE";

    /// <summary>Thay đổi phân công chính (đóng phân công cũ, mở phân công mới từ ngày hiệu lực).</summary>
    public static readonly IReadOnlySet<string> PrimaryAssignmentChanges = new HashSet<string>(StringComparer.Ordinal)
    {
        Transfer, Promote, Demote, Appoint, DismissPosition, ChangeGrade, ChangeManager, Relocate
    };

    /// <summary>Các hành vi E2 áp dụng được qua màn "Ghi nhận thay đổi". Nghỉ việc dùng màn riêng (E5).</summary>
    public static readonly IReadOnlySet<string> Supported = new HashSet<string>(StringComparer.Ordinal)
    {
        Transfer, Promote, Demote, Appoint, DismissPosition, ChangeGrade, ChangeManager, Relocate,
        ConcurrentAssign, EndConcurrent, ChangeCompensation, ConfirmProbation, RenewContract
    };

    public static readonly IReadOnlySet<string> All = new HashSet<string>(Supported, StringComparer.Ordinal) { Terminate };
}

public static class DecisionCategories
{
    public const string Movement = "Movement";
    public const string Compensation = "Compensation";
    public const string Contract = "Contract";
    public const string Termination = "Termination";
    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal) { Movement, Compensation, Contract, Termination };
}

/// <summary>Văn bản pháp lý đi kèm (HRM-EMP-001 mục 5.1).</summary>
public static class LegalDocumentModes
{
    public const string None = "None";
    public const string Optional = "Optional";
    public const string Amendment = "Amendment";
    public const string NewContract = "NewContract";
    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal) { None, Optional, Amendment, NewContract };
}

public static class DecisionNumberModes
{
    public const string Hidden = "Hidden";
    public const string Optional = "Optional";
    public const string Required = "Required";
    public const string Auto = "Auto";
    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal) { Hidden, Optional, Required, Auto };
}

public static class ApprovalModes
{
    public const string ApplyImmediately = "ApplyImmediately";
    public const string RequiresApproval = "RequiresApproval";
    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal) { ApplyImmediately, RequiresApproval };
}

/// <summary>Ba cấu hình quyết định cách màn "Ghi nhận thay đổi" hoạt động.</summary>
public readonly record struct DecisionTypeConfig(string LegalDocumentMode, string DecisionNumberMode, string ApprovalMode)
{
    public static void Validate(string? legalDocumentMode, string? decisionNumberMode, string? approvalMode)
    {
        if (legalDocumentMode != null && !LegalDocumentModes.All.Contains(legalDocumentMode))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_LEGAL_DOC_MODE", $"Cấu hình văn bản đi kèm '{legalDocumentMode}' không hợp lệ.");
        if (decisionNumberMode != null && !DecisionNumberModes.All.Contains(decisionNumberMode))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_NUMBER_MODE", $"Cấu hình số quyết định '{decisionNumberMode}' không hợp lệ.");
        if (approvalMode != null && !ApprovalModes.All.Contains(approvalMode))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_APPROVAL_MODE", $"Cấu hình phê duyệt '{approvalMode}' không hợp lệ.");
    }
}

/// <summary>
/// Loại quyết định nhân sự (S4 — HRM-SETUP-001 mục 8) với 3 cấu hình của HRM-EMP-001 mục 5.1.
/// Tên do HR đặt; <see cref="SystemAction"/> là hành vi cố định code hiểu.
/// </summary>
public class DecisionType : HrmSetupCatalogItem
{
    public string Category { get; private set; } = DecisionCategories.Movement;
    public string SystemAction { get; private set; } = HrSystemActions.Transfer;
    public string LegalDocumentMode { get; private set; } = LegalDocumentModes.None;
    public string DecisionNumberMode { get; private set; } = DecisionNumberModes.Optional;
    public string? NumberingPattern { get; private set; }
    public string ApprovalMode { get; private set; } = ApprovalModes.ApplyImmediately;
    /// <summary>Số ngày được ghi nhận hồi tố; null = không giới hạn (DEC-HRM-17 chưa chốt).</summary>
    public int? AllowBackdateDays { get; private set; }
    /// <summary>Hiện thành nút lớn ở bước chọn loại thay đổi; còn lại nằm trong "Loại khác".</summary>
    public bool IsQuickAction { get; private set; } = true;
    public string? Icon { get; private set; }

    public DecisionTypeConfig Config => new(LegalDocumentMode, DecisionNumberMode, ApprovalMode);

    private DecisionType() { }

    public DecisionType(Guid? legalEntityId, string code, string name, string? description, int sortOrder,
        string category, string systemAction, string legalDocumentMode, string decisionNumberMode, string? numberingPattern,
        string approvalMode, int? allowBackdateDays, bool isQuickAction, string? icon, bool isSystem = false)
        : base(legalEntityId, code, name, description, sortOrder, isSystem)
    {
        var action = systemAction?.Trim().ToUpperInvariant() ?? string.Empty;
        if (!HrSystemActions.All.Contains(action))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_SYSTEM_ACTION", $"Hành vi hệ thống '{systemAction}' không hợp lệ.");
        SystemAction = action;
        SetAttributes(category, legalDocumentMode, decisionNumberMode, numberingPattern, approvalMode, allowBackdateDays, isQuickAction, icon);
    }

    /// <summary>Hành vi hệ thống không đổi sau khi tạo (nghiệp vụ phụ thuộc).</summary>
    public void SetAttributes(string category, string legalDocumentMode, string decisionNumberMode, string? numberingPattern,
        string approvalMode, int? allowBackdateDays, bool isQuickAction, string? icon)
    {
        if (!DecisionCategories.All.Contains(category ?? string.Empty))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_CATEGORY", $"Nhóm quyết định '{category}' không hợp lệ.");
        DecisionTypeConfig.Validate(legalDocumentMode, decisionNumberMode, approvalMode);
        var pattern = string.IsNullOrWhiteSpace(numberingPattern) ? null : numberingPattern.Trim();
        if (decisionNumberMode == DecisionNumberModes.Auto)
            DecisionNumberPattern.Validate(pattern ?? DecisionNumberPattern.Default);
        else if (pattern != null)
            DecisionNumberPattern.Validate(pattern);
        if (allowBackdateDays.HasValue && allowBackdateDays.Value < 0)
            throw new BusinessRuleViolationException("HRM_SETUP_NEGATIVE_VALUE", "Số ngày hồi tố không được âm.");
        if (SystemAction is HrSystemActions.ConfirmProbation or HrSystemActions.RenewContract && legalDocumentMode != LegalDocumentModes.NewContract)
            throw new BusinessRuleViolationException("HRM_SETUP_CONTRACT_REQUIRED",
                "Hết thử việc và ký tiếp hợp đồng luôn phải kèm hợp đồng mới.");

        Category = category!;
        LegalDocumentMode = legalDocumentMode;
        DecisionNumberMode = decisionNumberMode;
        NumberingPattern = pattern;
        ApprovalMode = approvalMode;
        AllowBackdateDays = allowBackdateDays;
        IsQuickAction = isQuickAction;
        Icon = string.IsNullOrWhiteSpace(icon) ? null : icon.Trim();
    }

    /// <summary>Cấu hình hiệu lực cho pháp nhân: ghi đè của pháp nhân (nếu có) rồi tới cấu hình chung.</summary>
    public DecisionTypeConfig EffectiveConfig(DecisionTypeOverride? overrideForLegalEntity)
    {
        var legal = overrideForLegalEntity?.LegalDocumentMode ?? LegalDocumentMode;
        if (SystemAction is HrSystemActions.ConfirmProbation or HrSystemActions.RenewContract) legal = LegalDocumentModes.NewContract;
        return new DecisionTypeConfig(
            legal,
            overrideForLegalEntity?.DecisionNumberMode ?? DecisionNumberMode,
            overrideForLegalEntity?.ApprovalMode ?? ApprovalMode);
    }
}

/// <summary>Pháp nhân tự chỉnh 3 cấu hình của loại quyết định dùng chung. Null = theo cấu hình chung.</summary>
public class DecisionTypeOverride : BaseEntity
{
    public Guid DecisionTypeId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public string? LegalDocumentMode { get; private set; }
    public string? DecisionNumberMode { get; private set; }
    public string? ApprovalMode { get; private set; }

    private DecisionTypeOverride() { }

    public DecisionTypeOverride(Guid decisionTypeId, Guid legalEntityId)
    {
        if (decisionTypeId == Guid.Empty || legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_SCOPE", "Loại quyết định và pháp nhân không được để trống.");
        DecisionTypeId = decisionTypeId;
        LegalEntityId = legalEntityId;
    }

    public void Set(string? legalDocumentMode, string? decisionNumberMode, string? approvalMode)
    {
        legalDocumentMode = string.IsNullOrWhiteSpace(legalDocumentMode) ? null : legalDocumentMode.Trim();
        decisionNumberMode = string.IsNullOrWhiteSpace(decisionNumberMode) ? null : decisionNumberMode.Trim();
        approvalMode = string.IsNullOrWhiteSpace(approvalMode) ? null : approvalMode.Trim();
        DecisionTypeConfig.Validate(legalDocumentMode, decisionNumberMode, approvalMode);
        LegalDocumentMode = legalDocumentMode;
        DecisionNumberMode = decisionNumberMode;
        ApprovalMode = approvalMode;
        MarkUpdated();
    }

    public bool IsEmpty => LegalDocumentMode == null && DecisionNumberMode == null && ApprovalMode == null;
}

/// <summary>Cấu hình HRM theo pháp nhân. DEC-EMP-04: đổi lương / phụ cấp thì tự kèm phụ lục (mặc định bật).</summary>
public class HrmLegalEntitySetting
{
    public Guid LegalEntityId { get; private set; }
    public bool RequireAmendmentOnCompensationChange { get; private set; } = true;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private HrmLegalEntitySetting() { }

    public HrmLegalEntitySetting(Guid legalEntityId, bool requireAmendmentOnCompensationChange = true)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        LegalEntityId = legalEntityId;
        RequireAmendmentOnCompensationChange = requireAmendmentOnCompensationChange;
    }

    public void SetRequireAmendmentOnCompensationChange(bool value)
    {
        RequireAmendmentOnCompensationChange = value;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    /// <summary>Báo "HĐ sắp hết hạn" trước bao nhiêu ngày (E3, mặc định 30).</summary>
    public int ContractExpiryWarningDays { get; private set; } = DefaultContractExpiryWarningDays;
    /// <summary>Báo "Sắp hết thử việc" trước bao nhiêu ngày (E3, mặc định 7).</summary>
    public int ProbationEndWarningDays { get; private set; } = DefaultProbationEndWarningDays;

    public const int DefaultContractExpiryWarningDays = 30;
    public const int DefaultProbationEndWarningDays = 7;

    public void SetWarningDays(int contractExpiryDays, int probationEndDays)
    {
        if (contractExpiryDays is < 1 or > 365 || probationEndDays is < 1 or > 90)
            throw new BusinessRuleViolationException("INVALID_WARNING_DAYS", "Số ngày báo trước: HĐ 1–365 ngày, thử việc 1–90 ngày.");
        ContractExpiryWarningDays = contractExpiryDays;
        ProbationEndWarningDays = probationEndDays;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}

/// <summary>Dãy số văn bản tự sinh khác (E3: số hợp đồng theo mẫu của loại HĐ) — một dãy cho mỗi pháp nhân, mỗi dãy, mỗi năm.</summary>
public class DocumentNumberSequence : BaseEntity
{
    public Guid LegalEntityId { get; private set; }
    /// <summary>Khóa dãy, vd. "CONTRACT:{LE}/{YYYY}/HĐLĐ-{SEQ:0000}" — các loại HĐ cùng mẫu dùng chung dãy.</summary>
    public string Series { get; private set; } = string.Empty;
    public int Year { get; private set; }
    public int LastValue { get; private set; }

    private DocumentNumberSequence() { }

    public DocumentNumberSequence(Guid legalEntityId, string series, int year)
    {
        LegalEntityId = legalEntityId;
        Series = series.Length > 200 ? series[..200] : series;
        Year = year;
    }

    public int Next()
    {
        LastValue++;
        MarkUpdated();
        return LastValue;
    }
}

/// <summary>Dãy số quyết định tự sinh: một dãy cho mỗi pháp nhân mỗi năm (RowVersion chống cấp trùng).</summary>
public class DecisionNumberSequence : BaseEntity
{
    public Guid LegalEntityId { get; private set; }
    public int Year { get; private set; }
    public int LastValue { get; private set; }

    private DecisionNumberSequence() { }

    public DecisionNumberSequence(Guid legalEntityId, int year)
    {
        LegalEntityId = legalEntityId;
        Year = year;
    }

    public int Next()
    {
        LastValue++;
        MarkUpdated();
        return LastValue;
    }
}

/// <summary>Mẫu số quyết định: {SEQ} hoặc {SEQ:n}, {YYYY}, {YY}, {MM}, {LE}. VD "{SEQ:3}/{YYYY}/QĐ-{LE}" → "045/2026/QĐ-SHDHCM".</summary>
public static class DecisionNumberPattern
{
    public const string Default = "{SEQ:3}/{YYYY}/QĐ-{LE}";
    private static readonly Regex TokenRegex = new(@"\{[^}]*\}", RegexOptions.Compiled);
    private static readonly Regex SeqRegex = new(@"\{SEQ(?::([1-9]))?\}", RegexOptions.Compiled);

    public static void Validate(string pattern)
    {
        if (string.IsNullOrWhiteSpace(pattern) || pattern.Length > 100)
            throw new BusinessRuleViolationException("DECISION_NUMBER_PATTERN_INVALID", "Mẫu số quyết định không được để trống và tối đa 100 ký tự.");
        if (SeqRegex.Matches(pattern).Count != 1)
            throw new BusinessRuleViolationException("DECISION_NUMBER_PATTERN_SEQ", "Mẫu số quyết định phải có đúng một {SEQ} hoặc {SEQ:n}.");
        var unknown = TokenRegex.Matches(pattern).Select(m => m.Value)
            .Where(t => !SeqRegex.IsMatch(t) && t is not ("{YYYY}" or "{YY}" or "{MM}" or "{LE}"))
            .ToList();
        if (unknown.Count > 0)
            throw new BusinessRuleViolationException("DECISION_NUMBER_PATTERN_TOKEN", $"Mã thay thế không hợp lệ: {string.Join(", ", unknown)}.");
    }

    public static string Render(string? pattern, int sequence, DateTime date, string legalEntityCode)
    {
        var p = string.IsNullOrWhiteSpace(pattern) ? Default : pattern;
        var result = SeqRegex.Replace(p, m => m.Groups[1].Success ? sequence.ToString().PadLeft(int.Parse(m.Groups[1].Value), '0') : sequence.ToString());
        return result
            .Replace("{YYYY}", date.Year.ToString("0000"))
            .Replace("{YY}", (date.Year % 100).ToString("00"))
            .Replace("{MM}", date.Month.ToString("00"))
            .Replace("{LE}", legalEntityCode.Trim().ToUpperInvariant());
    }
}
