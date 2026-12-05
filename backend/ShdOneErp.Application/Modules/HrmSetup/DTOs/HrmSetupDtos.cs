namespace ShdOneErp.Application.Modules.HrmSetup.DTOs;

/// <summary>Khóa định danh các danh mục thiết lập nhân sự — dùng trên route API.</summary>
public static class HrmSetupCatalogKeys
{
    public const string EmployeeStatuses = "employee-statuses";
    public const string EmploymentTypes = "employment-types";
    public const string ContractTypes = "contract-types";
    public const string ContractAmendmentTypes = "contract-amendment-types";
    public const string TerminationReasonGroups = "termination-reason-groups";
    public const string TerminationReasons = "termination-reasons";
    public const string Generations = "generations";
    public const string AgeBands = "age-bands";
    public const string JobFamilies = "job-families";
    public const string Jobs = "jobs";
    public const string PositionTypes = "position-types";
    public const string DecisionTypes = "decision-types";
    public const string PayComponents = "pay-components";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        EmployeeStatuses, EmploymentTypes, ContractTypes, ContractAmendmentTypes, TerminationReasonGroups, TerminationReasons, Generations, AgeBands,
        JobFamilies, Jobs, PositionTypes, DecisionTypes, PayComponents
    };
}

// ---------------------------------------------------------------- Query

public class HrmSetupListQuery
{
    /// <summary>NULL = toàn bộ (mục chung + mọi mục riêng); có giá trị = mục chung + mục riêng của pháp nhân đó.</summary>
    public Guid? LegalEntityId { get; set; }
    public bool IncludeInactive { get; set; }
    public string? SearchTerm { get; set; }
}

public abstract class HrmSetupItemDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public bool IsSystem { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public abstract class HrmScopedSetupItemDto : HrmSetupItemDto
{
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public bool IsGroupWide => LegalEntityId == null;
}

public class EmploymentTypeDto : HrmScopedSetupItemDto
{
    public bool RequiresLaborContract { get; set; }
    public bool SocialInsuranceApplicable { get; set; }
    public bool CountsInHeadcount { get; set; }
}

public class ContractTypeDto : HrmScopedSetupItemDto
{
    public string LegalCategory { get; set; } = string.Empty;
    public bool IsProbation { get; set; }
    public bool HasFixedTerm { get; set; }
    public int? MinMonths { get; set; }
    public int? MaxMonths { get; set; }
    public int? MaxRenewals { get; set; }
    public int? MaxProbationDays { get; set; }
    public bool SocialInsuranceApplicable { get; set; }
    public string? NumberingPattern { get; set; }
}

/// <summary>Khoản lương / phụ cấp (HRM-EMP-001 E3, mục 6.3).</summary>
public class PayComponentTypeDto : HrmScopedSetupItemDto
{
    public string Category { get; set; } = string.Empty;
    public string CalculationMethod { get; set; } = string.Empty;
    public decimal? DefaultAmount { get; set; }
    public decimal? DefaultPercent { get; set; }
    public bool IsInsurable { get; set; }
    public bool IsTaxable { get; set; }
    public decimal? TaxExemptAmount { get; set; }
    public string Frequency { get; set; } = string.Empty;
    public Guid? MinPositionTypeId { get; set; }
    public string? MinPositionTypeName { get; set; }
    /// <summary>Cấp thẩm quyền của chức vụ tối thiểu (số nhỏ = cấp cao) — để màn nhập lương cảnh báo.</summary>
    public int? MinAuthorityLevel { get; set; }
    public int UsageCount { get; set; }
}

public interface IPayComponentTypeAttributes
{
    string Category { get; }
    string CalculationMethod { get; }
    decimal? DefaultAmount { get; }
    decimal? DefaultPercent { get; }
    bool IsInsurable { get; }
    bool IsTaxable { get; }
    decimal? TaxExemptAmount { get; }
    string Frequency { get; }
    Guid? MinPositionTypeId { get; }
}

public class CreatePayComponentTypeRequest : CreateScopedHrmSetupItemRequest, IPayComponentTypeAttributes
{
    public string Category { get; set; } = "Allowance";
    public string CalculationMethod { get; set; } = "Fixed";
    public decimal? DefaultAmount { get; set; }
    public decimal? DefaultPercent { get; set; }
    public bool IsInsurable { get; set; }
    public bool IsTaxable { get; set; } = true;
    public decimal? TaxExemptAmount { get; set; }
    public string Frequency { get; set; } = "Monthly";
    public Guid? MinPositionTypeId { get; set; }
}

public class UpdatePayComponentTypeRequest : UpdateHrmSetupItemRequest, IPayComponentTypeAttributes
{
    public string Category { get; set; } = "Allowance";
    public string CalculationMethod { get; set; } = "Fixed";
    public decimal? DefaultAmount { get; set; }
    public decimal? DefaultPercent { get; set; }
    public bool IsInsurable { get; set; }
    public bool IsTaxable { get; set; } = true;
    public decimal? TaxExemptAmount { get; set; }
    public string Frequency { get; set; } = "Monthly";
    public Guid? MinPositionTypeId { get; set; }
}

public class ContractAmendmentTypeDto : HrmScopedSetupItemDto
{
    public bool RequiresCompensationPackage { get; set; }
    public bool RequiresDecision { get; set; }
}

public class TerminationReasonGroupDto : HrmScopedSetupItemDto
{
    public string Nature { get; set; } = string.Empty;
    public int ActiveReasonCount { get; set; }
}

public class TerminationReasonDto : HrmScopedSetupItemDto
{
    public Guid GroupId { get; set; }
    public string GroupCode { get; set; } = string.Empty;
    public string GroupName { get; set; } = string.Empty;
    public string Nature { get; set; } = string.Empty;
    public bool IsRegrettable { get; set; }
    public bool DefaultRehireEligible { get; set; }
    public bool CountsInTurnover { get; set; }
    public bool RequiresExitInterview { get; set; }
    public string? LegalBasisNote { get; set; }
}

public class GenerationDto : HrmSetupItemDto
{
    public int BirthYearFrom { get; set; }
    public int? BirthYearTo { get; set; }
}

public class AgeBandDto : HrmSetupItemDto
{
    public int AgeFrom { get; set; }
    public int? AgeTo { get; set; }
}

public class EmployeeStatusDto : HrmSetupItemDto
{
    public string BadgeTone { get; set; } = "info";
    public bool AllowedOnOnboarding { get; set; }
    public bool CountsAsWorking { get; set; } = true;
}

// ---------------------------------------------------------------- Commands

/// <summary>Trường chung khi tạo mới. Mã bất biến sau khi tạo.</summary>
public abstract class CreateHrmSetupItemRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; } = 100;
}

public abstract class CreateScopedHrmSetupItemRequest : CreateHrmSetupItemRequest
{
    /// <summary>NULL = mục dùng chung tập đoàn (cần quyền Global); có giá trị = mục riêng của pháp nhân.</summary>
    public Guid? LegalEntityId { get; set; }
}

/// <summary>Trường chung khi cập nhật (không đổi mã, không đổi phạm vi).</summary>
public abstract class UpdateHrmSetupItemRequest
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; } = 100;
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class ChangeHrmSetupItemStatusRequest
{
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public interface IEmploymentTypeAttributes
{
    bool RequiresLaborContract { get; }
    bool SocialInsuranceApplicable { get; }
    bool CountsInHeadcount { get; }
}

public class CreateEmploymentTypeRequest : CreateScopedHrmSetupItemRequest, IEmploymentTypeAttributes
{
    public bool RequiresLaborContract { get; set; } = true;
    public bool SocialInsuranceApplicable { get; set; } = true;
    public bool CountsInHeadcount { get; set; } = true;
}

public class UpdateEmploymentTypeRequest : UpdateHrmSetupItemRequest, IEmploymentTypeAttributes
{
    public bool RequiresLaborContract { get; set; } = true;
    public bool SocialInsuranceApplicable { get; set; } = true;
    public bool CountsInHeadcount { get; set; } = true;
}

public interface IContractTypeAttributes
{
    string LegalCategory { get; }
    bool IsProbation { get; }
    bool HasFixedTerm { get; }
    int? MinMonths { get; }
    int? MaxMonths { get; }
    int? MaxRenewals { get; }
    int? MaxProbationDays { get; }
    bool SocialInsuranceApplicable { get; }
    string? NumberingPattern { get; }
}

public class CreateContractTypeRequest : CreateScopedHrmSetupItemRequest, IContractTypeAttributes
{
    public string LegalCategory { get; set; } = "LaborContract";
    public bool IsProbation { get; set; }
    public bool HasFixedTerm { get; set; } = true;
    public int? MinMonths { get; set; }
    public int? MaxMonths { get; set; }
    public int? MaxRenewals { get; set; }
    public int? MaxProbationDays { get; set; }
    public bool SocialInsuranceApplicable { get; set; } = true;
    public string? NumberingPattern { get; set; }
}

public class UpdateContractTypeRequest : UpdateHrmSetupItemRequest, IContractTypeAttributes
{
    public string LegalCategory { get; set; } = "LaborContract";
    public bool IsProbation { get; set; }
    public bool HasFixedTerm { get; set; } = true;
    public int? MinMonths { get; set; }
    public int? MaxMonths { get; set; }
    public int? MaxRenewals { get; set; }
    public int? MaxProbationDays { get; set; }
    public bool SocialInsuranceApplicable { get; set; } = true;
    public string? NumberingPattern { get; set; }
}

public interface IContractAmendmentTypeAttributes
{
    bool RequiresCompensationPackage { get; }
    bool RequiresDecision { get; }
}

public class CreateContractAmendmentTypeRequest : CreateScopedHrmSetupItemRequest, IContractAmendmentTypeAttributes
{
    public bool RequiresCompensationPackage { get; set; }
    public bool RequiresDecision { get; set; }
}

public class UpdateContractAmendmentTypeRequest : UpdateHrmSetupItemRequest, IContractAmendmentTypeAttributes
{
    public bool RequiresCompensationPackage { get; set; }
    public bool RequiresDecision { get; set; }
}

public class CreateTerminationReasonGroupRequest : CreateScopedHrmSetupItemRequest
{
    public string Nature { get; set; } = "Voluntary";
}

public class UpdateTerminationReasonGroupRequest : UpdateHrmSetupItemRequest
{
    public string Nature { get; set; } = "Voluntary";
}

public interface ITerminationReasonAttributes
{
    Guid GroupId { get; }
    bool IsRegrettable { get; }
    bool DefaultRehireEligible { get; }
    bool CountsInTurnover { get; }
    bool RequiresExitInterview { get; }
    string? LegalBasisNote { get; }
}

public class CreateTerminationReasonRequest : CreateScopedHrmSetupItemRequest, ITerminationReasonAttributes
{
    public Guid GroupId { get; set; }
    public bool IsRegrettable { get; set; }
    public bool DefaultRehireEligible { get; set; } = true;
    public bool CountsInTurnover { get; set; } = true;
    public bool RequiresExitInterview { get; set; }
    public string? LegalBasisNote { get; set; }
}

public class UpdateTerminationReasonRequest : UpdateHrmSetupItemRequest, ITerminationReasonAttributes
{
    public Guid GroupId { get; set; }
    public bool IsRegrettable { get; set; }
    public bool DefaultRehireEligible { get; set; } = true;
    public bool CountsInTurnover { get; set; } = true;
    public bool RequiresExitInterview { get; set; }
    public string? LegalBasisNote { get; set; }
}

public class CreateGenerationRequest : CreateHrmSetupItemRequest
{
    public int BirthYearFrom { get; set; }
    public int? BirthYearTo { get; set; }
}

public class UpdateGenerationRequest : UpdateHrmSetupItemRequest
{
    public int BirthYearFrom { get; set; }
    public int? BirthYearTo { get; set; }
}

public class CreateAgeBandRequest : CreateHrmSetupItemRequest
{
    public int AgeFrom { get; set; }
    public int? AgeTo { get; set; }
}

public class UpdateAgeBandRequest : UpdateHrmSetupItemRequest
{
    public int AgeFrom { get; set; }
    public int? AgeTo { get; set; }
}

public class CreateEmployeeStatusRequest : CreateHrmSetupItemRequest
{
    public string BadgeTone { get; set; } = "info";
    public bool AllowedOnOnboarding { get; set; } = true;
    public bool CountsAsWorking { get; set; } = true;
}

public class UpdateEmployeeStatusRequest : UpdateHrmSetupItemRequest
{
    public string BadgeTone { get; set; } = "info";
    public bool AllowedOnOnboarding { get; set; } = true;
    public bool CountsAsWorking { get; set; } = true;
}
