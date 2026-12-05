using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm.Setup;

/// <summary>
/// Cơ sở chung cho các danh mục thiết lập nhân sự (HRM-SETUP-001).
/// Phạm vi (DEC-ORG-01): <see cref="LegalEntityId"/> = null là mục dùng chung tập đoàn;
/// có giá trị là mục riêng do pháp nhân bổ sung. Mã bất biến sau khi tạo.
/// </summary>
public abstract class HrmSetupCatalogItem : BaseEntity
{
    public Guid? LegalEntityId { get; protected set; }
    public string Code { get; protected set; } = string.Empty;
    public string Name { get; protected set; } = string.Empty;
    public string? Description { get; protected set; }
    public int SortOrder { get; protected set; } = 100;
    public bool IsActive { get; protected set; } = true;

    /// <summary>Mục do hệ thống seed mà nghiệp vụ phụ thuộc — không được ngừng sử dụng.</summary>
    public bool IsSystem { get; protected set; }

    protected HrmSetupCatalogItem() { }

    protected HrmSetupCatalogItem(Guid? legalEntityId, string code, string name, string? description, int sortOrder, bool isSystem)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        LegalEntityId = legalEntityId;
        Code = NormalizeCode(code);
        IsSystem = isSystem;
        SetBasics(name, description, sortOrder);
    }

    public static string NormalizeCode(string code)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_CODE", "Mã danh mục không được để trống.");
        var normalized = code.Trim().ToUpperInvariant();
        if (normalized.Length > 50)
            throw new BusinessRuleViolationException("HRM_SETUP_CODE_TOO_LONG", "Mã danh mục tối đa 50 ký tự.");
        if (!normalized.All(c => char.IsAsciiLetterOrDigit(c) || c == '_' || c == '-'))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_CODE", "Mã chỉ được chứa chữ cái không dấu, số, dấu gạch dưới hoặc gạch ngang.");
        return normalized;
    }

    protected void SetBasics(string name, string? description, int sortOrder)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_NAME", "Tên danh mục không được để trống.");
        if (name.Trim().Length > 200)
            throw new BusinessRuleViolationException("HRM_SETUP_NAME_TOO_LONG", "Tên danh mục tối đa 200 ký tự.");
        if (description != null && description.Trim().Length > 500)
            throw new BusinessRuleViolationException("HRM_SETUP_DESCRIPTION_TOO_LONG", "Mô tả tối đa 500 ký tự.");
        if (sortOrder < 0)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_SORT", "Thứ tự hiển thị không được âm.");

        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        SortOrder = sortOrder;
    }

    public void UpdateBasics(string name, string? description, int sortOrder)
    {
        SetBasics(name, description, sortOrder);
        MarkUpdated();
    }

    public void Activate()
    {
        if (IsActive) return;
        IsActive = true;
        MarkUpdated();
    }

    public void Deactivate()
    {
        if (IsSystem)
            throw new BusinessRuleViolationException("HRM_SETUP_SYSTEM_ITEM", $"Mục '{Code}' là mục hệ thống, không được ngừng sử dụng.");
        if (!IsActive) return;
        IsActive = false;
        MarkUpdated();
    }

    protected static int? NonNegative(int? value, string label)
    {
        if (value.HasValue && value.Value < 0)
            throw new BusinessRuleViolationException("HRM_SETUP_NEGATIVE_VALUE", $"{label} không được âm.");
        return value;
    }
}

/// <summary>Loại hình lao động (mục 6). Thử việc KHÔNG phải loại hình (DEC-ORG-11).</summary>
public class EmploymentType : HrmSetupCatalogItem
{
    public bool RequiresLaborContract { get; private set; } = true;
    public bool SocialInsuranceApplicable { get; private set; } = true;
    public bool CountsInHeadcount { get; private set; } = true;

    private EmploymentType() { }

    public EmploymentType(Guid? legalEntityId, string code, string name, string? description, int sortOrder,
        bool requiresLaborContract, bool socialInsuranceApplicable, bool countsInHeadcount, bool isSystem = false)
        : base(legalEntityId, code, name, description, sortOrder, isSystem)
    {
        SetAttributes(requiresLaborContract, socialInsuranceApplicable, countsInHeadcount);
    }

    public void SetAttributes(bool requiresLaborContract, bool socialInsuranceApplicable, bool countsInHeadcount)
    {
        RequiresLaborContract = requiresLaborContract;
        SocialInsuranceApplicable = socialInsuranceApplicable;
        CountsInHeadcount = countsInHeadcount;
    }
}

public static class ContractLegalCategories
{
    public const string LaborContract = "LaborContract";
    public const string ProbationAgreement = "ProbationAgreement";
    public const string ServiceContract = "ServiceContract";
    public const string InternshipAgreement = "InternshipAgreement";
    public const string Other = "Other";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        LaborContract, ProbationAgreement, ServiceContract, InternshipAgreement, Other
    };
}

/// <summary>
/// Loại hợp đồng (mục 7.1). <see cref="IsProbation"/> xác định nhân sự đang thử việc (DEC-ORG-11).
/// Các tham số thời hạn chưa được Pháp chế xác nhận nên chỉ dùng để cảnh báo.
/// </summary>
public class ContractType : HrmSetupCatalogItem
{
    public string LegalCategory { get; private set; } = ContractLegalCategories.LaborContract;
    public bool IsProbation { get; private set; }
    public bool HasFixedTerm { get; private set; } = true;
    public int? MinMonths { get; private set; }
    public int? MaxMonths { get; private set; }
    public int? MaxRenewals { get; private set; }
    public int? MaxProbationDays { get; private set; }
    public bool SocialInsuranceApplicable { get; private set; } = true;
    public string? NumberingPattern { get; private set; }

    private ContractType() { }

    public ContractType(Guid? legalEntityId, string code, string name, string? description, int sortOrder,
        string legalCategory, bool isProbation, bool hasFixedTerm, int? minMonths, int? maxMonths, int? maxRenewals,
        int? maxProbationDays, bool socialInsuranceApplicable, string? numberingPattern, bool isSystem = false)
        : base(legalEntityId, code, name, description, sortOrder, isSystem)
    {
        SetAttributes(legalCategory, isProbation, hasFixedTerm, minMonths, maxMonths, maxRenewals,
            maxProbationDays, socialInsuranceApplicable, numberingPattern);
    }

    public void SetAttributes(string legalCategory, bool isProbation, bool hasFixedTerm, int? minMonths, int? maxMonths,
        int? maxRenewals, int? maxProbationDays, bool socialInsuranceApplicable, string? numberingPattern)
    {
        var category = legalCategory?.Trim() ?? string.Empty;
        if (!ContractLegalCategories.All.Contains(category))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_LEGAL_CATEGORY",
                $"Nhóm pháp lý '{legalCategory}' không hợp lệ. Hỗ trợ: {string.Join(", ", ContractLegalCategories.All)}.");

        minMonths = NonNegative(minMonths, "Thời hạn tối thiểu");
        maxMonths = NonNegative(maxMonths, "Thời hạn tối đa");
        maxRenewals = NonNegative(maxRenewals, "Số lần ký tiếp tối đa");
        maxProbationDays = NonNegative(maxProbationDays, "Số ngày thử việc tối đa");

        if (!hasFixedTerm && (minMonths.HasValue || maxMonths.HasValue || maxRenewals.HasValue))
            throw new BusinessRuleViolationException("HRM_SETUP_TERM_NOT_APPLICABLE",
                "Loại hợp đồng không xác định thời hạn không được khai báo thời hạn hoặc số lần ký tiếp.");
        if (minMonths.HasValue && maxMonths.HasValue && minMonths.Value > maxMonths.Value)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_TERM_RANGE", "Thời hạn tối thiểu không được lớn hơn thời hạn tối đa.");
        if (isProbation && !hasFixedTerm)
            throw new BusinessRuleViolationException("HRM_SETUP_PROBATION_REQUIRES_TERM",
                "Loại hợp đồng thử việc phải có thời hạn (ngày kết thúc là ngày hết thử việc).");
        if (!isProbation && maxProbationDays.HasValue)
            throw new BusinessRuleViolationException("HRM_SETUP_PROBATION_DAYS_NOT_APPLICABLE",
                "Chỉ loại hợp đồng thử việc mới khai báo số ngày thử việc tối đa.");
        if (numberingPattern != null && numberingPattern.Trim().Length > 100)
            throw new BusinessRuleViolationException("HRM_SETUP_PATTERN_TOO_LONG", "Mẫu đánh số tối đa 100 ký tự.");

        LegalCategory = category;
        IsProbation = isProbation;
        HasFixedTerm = hasFixedTerm;
        MinMonths = minMonths;
        MaxMonths = maxMonths;
        MaxRenewals = maxRenewals;
        MaxProbationDays = maxProbationDays;
        SocialInsuranceApplicable = socialInsuranceApplicable;
        NumberingPattern = string.IsNullOrWhiteSpace(numberingPattern) ? null : numberingPattern.Trim();
    }
}

/// <summary>Loại phụ lục hợp đồng (mục 7.2).</summary>
public class ContractAmendmentType : HrmSetupCatalogItem
{
    public bool RequiresCompensationPackage { get; private set; }
    public bool RequiresDecision { get; private set; }

    private ContractAmendmentType() { }

    public ContractAmendmentType(Guid? legalEntityId, string code, string name, string? description, int sortOrder,
        bool requiresCompensationPackage, bool requiresDecision, bool isSystem = false)
        : base(legalEntityId, code, name, description, sortOrder, isSystem)
    {
        SetAttributes(requiresCompensationPackage, requiresDecision);
    }

    public void SetAttributes(bool requiresCompensationPackage, bool requiresDecision)
    {
        RequiresCompensationPackage = requiresCompensationPackage;
        RequiresDecision = requiresDecision;
    }
}

public static class TerminationNatures
{
    public const string Voluntary = "Voluntary";
    public const string Involuntary = "Involuntary";
    public const string Neutral = "Neutral";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Voluntary, Involuntary, Neutral
    };
}

/// <summary>Nhóm lý do nghỉ việc (mục 9).</summary>
public class TerminationReasonGroup : HrmSetupCatalogItem
{
    public string Nature { get; private set; } = TerminationNatures.Voluntary;

    private TerminationReasonGroup() { }

    public TerminationReasonGroup(Guid? legalEntityId, string code, string name, string? description, int sortOrder,
        string nature, bool isSystem = false)
        : base(legalEntityId, code, name, description, sortOrder, isSystem)
    {
        SetNature(nature);
    }

    public void SetNature(string nature)
    {
        var value = nature?.Trim() ?? string.Empty;
        if (!TerminationNatures.All.Contains(value))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_NATURE",
                $"Tính chất '{nature}' không hợp lệ. Hỗ trợ: {string.Join(", ", TerminationNatures.All)}.");
        Nature = value;
    }
}

/// <summary>Lý do nghỉ việc (mục 9) — thuộc một nhóm lý do.</summary>
public class TerminationReason : HrmSetupCatalogItem
{
    public Guid GroupId { get; private set; }
    public bool IsRegrettable { get; private set; }
    public bool DefaultRehireEligible { get; private set; } = true;
    public bool CountsInTurnover { get; private set; } = true;
    public bool RequiresExitInterview { get; private set; }
    public string? LegalBasisNote { get; private set; }

    private TerminationReason() { }

    public TerminationReason(Guid? legalEntityId, Guid groupId, string code, string name, string? description, int sortOrder,
        bool isRegrettable, bool defaultRehireEligible, bool countsInTurnover, bool requiresExitInterview,
        string? legalBasisNote, bool isSystem = false)
        : base(legalEntityId, code, name, description, sortOrder, isSystem)
    {
        SetGroup(groupId);
        SetAttributes(isRegrettable, defaultRehireEligible, countsInTurnover, requiresExitInterview, legalBasisNote);
    }

    public void SetGroup(Guid groupId)
    {
        if (groupId == Guid.Empty)
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_GROUP", "Nhóm lý do nghỉ việc không được để trống.");
        GroupId = groupId;
    }

    public void SetAttributes(bool isRegrettable, bool defaultRehireEligible, bool countsInTurnover,
        bool requiresExitInterview, string? legalBasisNote)
    {
        if (legalBasisNote != null && legalBasisNote.Trim().Length > 500)
            throw new BusinessRuleViolationException("HRM_SETUP_NOTE_TOO_LONG", "Căn cứ pháp lý tối đa 500 ký tự.");
        IsRegrettable = isRegrettable;
        DefaultRehireEligible = defaultRehireEligible;
        CountsInTurnover = countsInTurnover;
        RequiresExitInterview = requiresExitInterview;
        LegalBasisNote = string.IsNullOrWhiteSpace(legalBasisNote) ? null : legalBasisNote.Trim();
    }
}

/// <summary>
/// Khoảng giá trị nguyên [From, To] (To = null là không giới hạn trên) — dùng chung cho Thế hệ và Nhóm tuổi.
/// </summary>
public readonly record struct IntRange(int From, int? To)
{
    public bool Overlaps(IntRange other)
    {
        var thisTo = To ?? int.MaxValue;
        var otherTo = other.To ?? int.MaxValue;
        return From <= otherTo && other.From <= thisTo;
    }

    public bool Contains(int value) => value >= From && (!To.HasValue || value <= To.Value);
}

/// <summary>Thế hệ theo năm sinh (mục 10, DEC-ORG-08). Danh mục dùng chung tập đoàn.</summary>
public class Generation : HrmSetupCatalogItem
{
    public int BirthYearFrom { get; private set; }
    public int? BirthYearTo { get; private set; }

    public IntRange Range => new(BirthYearFrom, BirthYearTo);

    private Generation() { }

    public Generation(string code, string name, string? description, int sortOrder, int birthYearFrom, int? birthYearTo, bool isSystem = false)
        : base(null, code, name, description, sortOrder, isSystem)
    {
        SetRange(birthYearFrom, birthYearTo);
    }

    public void SetRange(int birthYearFrom, int? birthYearTo)
    {
        if (birthYearFrom < 1900 || birthYearFrom > 2200 || (birthYearTo.HasValue && (birthYearTo.Value < 1900 || birthYearTo.Value > 2200)))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_YEAR", "Năm sinh phải nằm trong khoảng 1900 – 2200.");
        if (birthYearTo.HasValue && birthYearTo.Value < birthYearFrom)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_RANGE", "Năm sinh đến không được nhỏ hơn năm sinh từ.");
        BirthYearFrom = birthYearFrom;
        BirthYearTo = birthYearTo;
    }

    public bool Includes(DateTime dateOfBirth) => Range.Contains(dateOfBirth.Year);
}

/// <summary>Nhóm tuổi theo tuổi tại ngày báo cáo (mục 10, DEC-ORG-08). Danh mục dùng chung tập đoàn.</summary>
public class AgeBand : HrmSetupCatalogItem
{
    public int AgeFrom { get; private set; }
    public int? AgeTo { get; private set; }

    public IntRange Range => new(AgeFrom, AgeTo);

    private AgeBand() { }

    public AgeBand(string code, string name, string? description, int sortOrder, int ageFrom, int? ageTo, bool isSystem = false)
        : base(null, code, name, description, sortOrder, isSystem)
    {
        SetRange(ageFrom, ageTo);
    }

    public void SetRange(int ageFrom, int? ageTo)
    {
        if (ageFrom < 0 || ageFrom > 150 || (ageTo.HasValue && (ageTo.Value < 0 || ageTo.Value > 150)))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_AGE", "Tuổi phải nằm trong khoảng 0 – 150.");
        if (ageTo.HasValue && ageTo.Value < ageFrom)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_RANGE", "Tuổi đến không được nhỏ hơn tuổi từ.");
        AgeFrom = ageFrom;
        AgeTo = ageTo;
    }

    /// <summary>Tuổi tròn tại ngày tham chiếu.</summary>
    public static int AgeAt(DateTime dateOfBirth, DateTime asOfDate)
    {
        var age = asOfDate.Year - dateOfBirth.Year;
        if (dateOfBirth.Date > asOfDate.Date.AddYears(-age)) age--;
        return age;
    }

    public bool Includes(DateTime dateOfBirth, DateTime asOfDate) => Range.Contains(AgeAt(dateOfBirth, asOfDate));
}
