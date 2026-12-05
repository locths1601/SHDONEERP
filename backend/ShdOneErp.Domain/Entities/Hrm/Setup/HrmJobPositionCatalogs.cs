using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm.Setup;

/// <summary>Năng lực nghiệp vụ mặc định suy ra từ chức danh (thay cho EmployeeRoleType nhập tay — HRM-SETUP-001 mục 3).</summary>
public static class EmployeeRoleTypes
{
    public const string Salesman = "Salesman";
    public const string ProcessingOfficer = "ProcessingOfficer";
    public const string Teacher = "Teacher";
    public const string Accountant = "Accountant";
    public const string Manager = "Manager";
    public const string Other = "Other";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Salesman, ProcessingOfficer, Teacher, Accountant, Manager, Other
    };
}

/// <summary>Nhóm chức danh (mục 3): Kinh doanh, Học thuật, Vận hành hồ sơ…</summary>
public class JobFamily : HrmSetupCatalogItem
{
    private JobFamily() { }

    public JobFamily(Guid? legalEntityId, string code, string name, string? description, int sortOrder, bool isSystem = false)
        : base(legalEntityId, code, name, description, sortOrder, isSystem)
    {
    }
}

/// <summary>Chức danh — làm nghề / chuyên môn gì (mục 3). Khác chức vụ (vai trò quản lý trong đơn vị).</summary>
public class Job : HrmSetupCatalogItem
{
    public Guid? JobFamilyId { get; private set; }
    public string? DefaultEmployeeRoleType { get; private set; }

    private Job() { }

    public Job(Guid? legalEntityId, string code, string name, string? description, int sortOrder,
        Guid? jobFamilyId, string? defaultEmployeeRoleType, bool isSystem = false)
        : base(legalEntityId, code, name, description, sortOrder, isSystem)
    {
        SetAttributes(jobFamilyId, defaultEmployeeRoleType);
    }

    public void SetAttributes(Guid? jobFamilyId, string? defaultEmployeeRoleType)
    {
        if (jobFamilyId == Guid.Empty) jobFamilyId = null;
        var role = string.IsNullOrWhiteSpace(defaultEmployeeRoleType) ? null : defaultEmployeeRoleType.Trim();
        if (role != null && !EmployeeRoleTypes.All.Contains(role))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_ROLE_TYPE",
                $"Năng lực nghiệp vụ '{defaultEmployeeRoleType}' không hợp lệ. Hỗ trợ: {string.Join(", ", EmployeeRoleTypes.All)}.");
        JobFamilyId = jobFamilyId;
        DefaultEmployeeRoleType = role;
    }
}

/// <summary>Chức vụ chuẩn — tầng 1, dùng chung tập đoàn (mục 4.1).</summary>
public class PositionType : HrmSetupCatalogItem
{
    /// <summary>1 = cao nhất. Dùng so sánh thẩm quyền giữa các phòng và quy tắc duyệt chung.</summary>
    public int AuthorityLevel { get; private set; } = 9;
    public bool IsManagerial { get; private set; }
    public bool IsHeadOfUnit { get; private set; }

    private PositionType() { }

    public PositionType(string code, string name, string? description, int sortOrder,
        int authorityLevel, bool isManagerial, bool isHeadOfUnit, bool isSystem = false)
        : base(null, code, name, description, sortOrder, isSystem)
    {
        SetAttributes(authorityLevel, isManagerial, isHeadOfUnit);
    }

    public void SetAttributes(int authorityLevel, bool isManagerial, bool isHeadOfUnit)
    {
        if (authorityLevel < 1 || authorityLevel > 99)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_AUTHORITY", "Cấp thẩm quyền phải nằm trong khoảng 1 – 99 (1 là cao nhất).");
        if (isHeadOfUnit && !isManagerial)
            throw new BusinessRuleViolationException("HRM_SETUP_HEAD_MUST_BE_MANAGERIAL", "Chức vụ trưởng đơn vị phải là chức vụ quản lý.");
        AuthorityLevel = authorityLevel;
        IsManagerial = isManagerial;
        IsHeadOfUnit = isHeadOfUnit;
    }
}

/// <summary>Kiểm tra dùng chung cho định biên và tên mặc định.</summary>
internal static class PositionRules
{
    public static int? Quota(int? headcountQuota)
    {
        if (headcountQuota.HasValue && headcountQuota.Value < 0)
            throw new BusinessRuleViolationException("HRM_SETUP_NEGATIVE_VALUE", "Định biên không được âm.");
        if (headcountQuota.HasValue && headcountQuota.Value > 10000)
            throw new BusinessRuleViolationException("HRM_SETUP_QUOTA_TOO_LARGE", "Định biên tối đa 10.000.");
        return headcountQuota;
    }
}

/// <summary>
/// Bộ chức vụ mẫu theo loại đơn vị (DEC-ORG-03). Khi tạo đơn vị mới hệ thống tự sinh bộ chức vụ theo mẫu;
/// sửa mẫu không ảnh hưởng các đơn vị đã tạo. <c>{UNIT}</c> trong tên mặc định được thay bằng tên đơn vị.
/// </summary>
public class PositionTemplate : BaseEntity
{
    public const string UnitPlaceholder = "{UNIT}";

    public string OrgUnitType { get; private set; } = string.Empty;
    public Guid PositionTypeId { get; private set; }
    public string PositionCode { get; private set; } = string.Empty;
    public string DefaultName { get; private set; } = string.Empty;
    public bool IsHead { get; private set; }
    public int? HeadcountQuota { get; private set; }
    public int SortOrder { get; private set; } = 100;
    public bool IsActive { get; private set; } = true;

    private PositionTemplate() { }

    public PositionTemplate(string orgUnitType, Guid positionTypeId, string positionCode, string defaultName,
        bool isHead, int? headcountQuota, int sortOrder)
    {
        if (string.IsNullOrWhiteSpace(orgUnitType))
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_UNIT_TYPE", "Loại đơn vị không được để trống.");
        if (positionTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_POSITION_TYPE", "Chức vụ chuẩn không được để trống.");
        OrgUnitType = orgUnitType.Trim();
        PositionTypeId = positionTypeId;
        PositionCode = HrmSetupCatalogItem.NormalizeCode(positionCode);
        Update(defaultName, isHead, headcountQuota, sortOrder);
    }

    public void Update(string defaultName, bool isHead, int? headcountQuota, int sortOrder)
    {
        if (string.IsNullOrWhiteSpace(defaultName))
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_NAME", "Tên mặc định không được để trống.");
        if (defaultName.Trim().Length > 200)
            throw new BusinessRuleViolationException("HRM_SETUP_NAME_TOO_LONG", "Tên mặc định tối đa 200 ký tự.");
        if (sortOrder < 0)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_SORT", "Thứ tự hiển thị không được âm.");
        DefaultName = defaultName.Trim();
        IsHead = isHead;
        HeadcountQuota = PositionRules.Quota(headcountQuota);
        SortOrder = sortOrder;
        MarkUpdated();
    }

    public void SetActive(bool active)
    {
        IsActive = active;
        MarkUpdated();
    }

    /// <summary>Tên chức vụ khi sinh cho một đơn vị cụ thể (cắt còn 200 ký tự).</summary>
    public string RenderName(string orgUnitName)
    {
        var name = DefaultName.Replace(UnitPlaceholder, orgUnitName.Trim(), StringComparison.Ordinal).Trim();
        return name.Length > 200 ? name[..200] : name;
    }
}

/// <summary>
/// Chức vụ theo bộ phận — tầng 2 (mục 4.2). Mỗi đơn vị một bộ; tối đa một chức vụ trưởng đơn vị (<see cref="IsHead"/>).
/// Mã duy nhất trong đơn vị. <see cref="LegalEntityId"/> luôn là pháp nhân của đơn vị.
/// </summary>
public class OrgUnitPosition : HrmSetupCatalogItem
{
    public Guid OrgUnitId { get; private set; }
    public Guid PositionTypeId { get; private set; }
    public bool IsHead { get; private set; }
    /// <summary>NULL = mặc định: trưởng cùng đơn vị (chức vụ thường) hoặc trưởng đơn vị cha gần nhất (chức vụ trưởng).</summary>
    public Guid? ReportsToOrgUnitPositionId { get; private set; }
    /// <summary>Định biên. Vượt định biên chỉ cảnh báo và bắt buộc ghi lý do (DEC-ORG-04).</summary>
    public int? HeadcountQuota { get; private set; }
    public Guid? DefaultJobId { get; private set; }
    public Guid? MinGradeId { get; private set; }
    public Guid? MaxGradeId { get; private set; }
    /// <summary>Cho phép kiêm nhiệm chức vụ này (DEC-ORG-10: không giới hạn số lượng, chỉ cùng pháp nhân).</summary>
    public bool AllowConcurrent { get; private set; } = true;

    private OrgUnitPosition() { }

    public OrgUnitPosition(Guid legalEntityId, Guid orgUnitId, Guid positionTypeId, string code, string name, string? description,
        int sortOrder, bool isHead, int? headcountQuota, bool allowConcurrent = true)
        : base(legalEntityId, code, name, description, sortOrder, isSystem: false)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_SCOPE", "Pháp nhân của đơn vị không hợp lệ.");
        if (orgUnitId == Guid.Empty)
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_ORG_UNIT", "Đơn vị không được để trống.");
        OrgUnitId = orgUnitId;
        SetPositionType(positionTypeId);
        SetAttributes(isHead, null, headcountQuota, null, null, null, allowConcurrent);
    }

    public static OrgUnitPosition FromTemplate(PositionTemplate template, Guid legalEntityId, Guid orgUnitId, string orgUnitName)
        => new(legalEntityId, orgUnitId, template.PositionTypeId, template.PositionCode, template.RenderName(orgUnitName), null,
            template.SortOrder, template.IsHead, template.HeadcountQuota);

    public void SetPositionType(Guid positionTypeId)
    {
        if (positionTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_POSITION_TYPE", "Chức vụ chuẩn không được để trống.");
        PositionTypeId = positionTypeId;
    }

    public void SetAttributes(bool isHead, Guid? reportsToOrgUnitPositionId, int? headcountQuota, Guid? defaultJobId,
        Guid? minGradeId, Guid? maxGradeId, bool allowConcurrent)
    {
        if (reportsToOrgUnitPositionId.HasValue && reportsToOrgUnitPositionId.Value == Id)
            throw new BusinessRuleViolationException("HRM_SETUP_REPORTS_TO_SELF", "Chức vụ không thể báo cáo cho chính nó.");
        IsHead = isHead;
        ReportsToOrgUnitPositionId = reportsToOrgUnitPositionId == Guid.Empty ? null : reportsToOrgUnitPositionId;
        HeadcountQuota = PositionRules.Quota(headcountQuota);
        DefaultJobId = defaultJobId == Guid.Empty ? null : defaultJobId;
        MinGradeId = minGradeId == Guid.Empty ? null : minGradeId;
        MaxGradeId = maxGradeId == Guid.Empty ? null : maxGradeId;
        AllowConcurrent = allowConcurrent;
    }

    /// <summary>True nếu thêm một người giữ chức vụ (phân công chính) sẽ vượt định biên.</summary>
    public bool WouldExceedQuota(int currentPrimaryHolders)
        => HeadcountQuota.HasValue && currentPrimaryHolders + 1 > HeadcountQuota.Value;
}

public static class GradeScaleScopes
{
    public const string Group = "Group";
    public const string LegalEntity = "LegalEntity";
    public const string OrgUnit = "OrgUnit";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal) { Group, LegalEntity, OrgUnit };
}

/// <summary>
/// Thang cấp bậc (mục 5). Phạm vi Tập đoàn / Pháp nhân / Bộ phận (áp dụng cho đơn vị đó và đơn vị con).
/// Mỗi phạm vi chỉ có một thang đang dùng. Phạm vi bất biến sau khi tạo.
/// </summary>
public class GradeScale : HrmSetupCatalogItem
{
    public string ScopeType { get; private set; } = GradeScaleScopes.Group;
    public Guid? OrgUnitId { get; private set; }

    private GradeScale() { }

    public GradeScale(string code, string name, string? description, int sortOrder, string scopeType,
        Guid? legalEntityId, Guid? orgUnitId, bool isSystem = false)
        : base(NormalizeScope(scopeType, legalEntityId, orgUnitId).legalEntityId, code, name, description, sortOrder, isSystem)
    {
        var scope = NormalizeScope(scopeType, legalEntityId, orgUnitId);
        ScopeType = scope.scopeType;
        OrgUnitId = scope.orgUnitId;
    }

    private static (string scopeType, Guid? legalEntityId, Guid? orgUnitId) NormalizeScope(string scopeType, Guid? legalEntityId, Guid? orgUnitId)
    {
        var scope = scopeType?.Trim() ?? string.Empty;
        if (!GradeScaleScopes.All.Contains(scope))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_SCALE_SCOPE",
                $"Phạm vi thang '{scopeType}' không hợp lệ. Hỗ trợ: {string.Join(", ", GradeScaleScopes.All)}.");
        if (legalEntityId == Guid.Empty) legalEntityId = null;
        if (orgUnitId == Guid.Empty) orgUnitId = null;

        return scope switch
        {
            GradeScaleScopes.Group => (scope, null, null),
            GradeScaleScopes.LegalEntity when legalEntityId.HasValue => (scope, legalEntityId, null),
            GradeScaleScopes.OrgUnit when legalEntityId.HasValue && orgUnitId.HasValue => (scope, legalEntityId, orgUnitId),
            GradeScaleScopes.LegalEntity => throw new BusinessRuleViolationException("HRM_SETUP_SCALE_SCOPE_REQUIRED", "Thang theo pháp nhân phải chọn pháp nhân."),
            _ => throw new BusinessRuleViolationException("HRM_SETUP_SCALE_SCOPE_REQUIRED", "Thang theo bộ phận phải chọn bộ phận.")
        };
    }
}

/// <summary>Một bậc trong thang. Khung lương tham chiếu không bắt buộc, chỉ người có quyền lương được xem (DEC-ORG-06).</summary>
public class Grade : BaseEntity
{
    public Guid GradeScaleId { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public int Rank { get; private set; }
    public bool IsActive { get; private set; } = true;
    public decimal? SalaryMin { get; private set; }
    public decimal? SalaryMid { get; private set; }
    public decimal? SalaryMax { get; private set; }

    private Grade() { }

    public Grade(Guid gradeScaleId, string code, string name, string? description, int rank)
    {
        if (gradeScaleId == Guid.Empty)
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_SCALE", "Thang cấp bậc không được để trống.");
        GradeScaleId = gradeScaleId;
        Code = HrmSetupCatalogItem.NormalizeCode(code);
        Update(name, description, rank);
    }

    public void Update(string name, string? description, int rank)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("HRM_SETUP_EMPTY_NAME", "Tên bậc không được để trống.");
        if (name.Trim().Length > 200)
            throw new BusinessRuleViolationException("HRM_SETUP_NAME_TOO_LONG", "Tên bậc tối đa 200 ký tự.");
        if (description != null && description.Trim().Length > 500)
            throw new BusinessRuleViolationException("HRM_SETUP_DESCRIPTION_TOO_LONG", "Mô tả tối đa 500 ký tự.");
        if (rank < 1 || rank > 999)
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_RANK", "Thứ hạng bậc phải nằm trong khoảng 1 – 999.");
        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        Rank = rank;
        MarkUpdated();
    }

    public void SetSalaryBand(decimal? min, decimal? mid, decimal? max)
    {
        if ((min.HasValue && min.Value < 0) || (mid.HasValue && mid.Value < 0) || (max.HasValue && max.Value < 0))
            throw new BusinessRuleViolationException("HRM_SETUP_NEGATIVE_VALUE", "Khung lương không được âm.");
        if ((min.HasValue && mid.HasValue && min.Value > mid.Value)
            || (mid.HasValue && max.HasValue && mid.Value > max.Value)
            || (min.HasValue && max.HasValue && min.Value > max.Value))
            throw new BusinessRuleViolationException("HRM_SETUP_INVALID_SALARY_BAND", "Khung lương phải theo thứ tự Tối thiểu ≤ Giữa ≤ Tối đa.");
        SalaryMin = min;
        SalaryMid = mid;
        SalaryMax = max;
        MarkUpdated();
    }

    public void SetActive(bool active)
    {
        IsActive = active;
        MarkUpdated();
    }
}
