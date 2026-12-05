namespace ShdOneErp.Application.Modules.Hrm.DTOs;

public record EmployeeDetail360Response
{
    public EmployeeMaster360Dto Master { get; init; } = new();
    public IReadOnlyList<EmployeeAddressDto> Addresses { get; init; } = Array.Empty<EmployeeAddressDto>();
    public IReadOnlyList<EmploymentContractDto> Contracts { get; init; } = Array.Empty<EmploymentContractDto>();
    public IReadOnlyList<CompensationPackageDto> CompensationPackages { get; init; } = Array.Empty<CompensationPackageDto>();
    public IReadOnlyList<EmploymentEventDto> Events { get; init; } = Array.Empty<EmploymentEventDto>();
}

public record EmployeeMaster360Dto
{
    public Guid Id { get; init; }
    public string EmployeeCode { get; init; } = string.Empty;
    public Guid PartyId { get; init; }
    public Guid? UserId { get; init; }
    public string? Username { get; init; }
    public bool? IsUserActive { get; init; }
    public string PartyCode { get; init; } = string.Empty;
    public string FirstName { get; init; } = string.Empty;
    public string LastName { get; init; } = string.Empty;
    public string FullName { get; init; } = string.Empty;
    public DateTime? DateOfBirth { get; init; }
    public string? Gender { get; init; }
    public string? Nationality { get; init; }
    public Guid? ReligionItemId { get; init; }
    public string? ReligionName { get; init; }
    public Guid? MaritalStatusItemId { get; init; }
    public string? MaritalStatusName { get; init; }
    public string? CitizenId { get; init; }
    public DateTime? CitizenIdIssueDate { get; init; }
    public string? CitizenIdIssuingAuthority { get; init; }

    public Guid? CurrentEmploymentId { get; init; }
    public Guid LegalEntityId { get; init; }
    public string LegalEntityName { get; init; } = string.Empty;
    public string? LegalEntityCode { get; init; }

    public Guid? CurrentAssignmentId { get; init; }
    public Guid? BusinessUnitId { get; init; }
    public string? BusinessUnitName { get; init; }
    public Guid? BranchId { get; init; }
    public string? BranchName { get; init; }
    public string DepartmentName { get; init; } = string.Empty;
    public string? TeamName { get; init; }
    public Guid? PositionId { get; init; }
    public string PositionTitle { get; init; } = string.Empty;
    public Guid? JobGradeId { get; init; }
    public string? JobGrade { get; init; }
    public Guid? ReportingManagerEmployeeId { get; init; }
    public string? DirectManagerFullName { get; init; }

    public string EmploymentType { get; init; } = "FullTime";
    public string? EmploymentTypeName { get; init; }
    public string EmploymentStatus { get; init; } = "Active";
    public DateTime? HireDate { get; init; }
    public string EmployeeStatus { get; init; } = "Active";
    public string? EmployeeStatusName { get; init; }
    public string? EmployeeStatusTone { get; init; }
    public bool IsSalesman { get; init; }
    public int MaxActiveLeads { get; init; } = 50;
    public bool IsAutoLeadAssigned { get; init; } = true;
    public string? Notes { get; init; }
    public string? Email { get; init; }
    public string? PhoneNumber { get; init; }
    public DateTime CreatedAtUtc { get; init; }
    public DateTime? UpdatedAtUtc { get; init; }
}

public record EmployeeAddressDto
{
    public Guid Id { get; init; }
    public Guid EmployeeId { get; init; }
    public string AddressType { get; init; } = "PermanentResidence";
    public Guid? ProvinceUnitId { get; init; }
    public string? ProvinceName { get; init; }
    public Guid? WardUnitId { get; init; }
    public string? WardName { get; init; }
    public string AddressLine { get; init; } = string.Empty;
    public string? ContactPersonName { get; init; }
    public string? ContactPhoneNumber { get; init; }
    public string? Relationship { get; init; }
    public bool IsPrimary { get; init; } = true;
    public DateTime CreatedAtUtc { get; init; }
}

public record CreateEmployeeAddressRequest
{
    public string AddressType { get; init; } = "PermanentResidence";
    public Guid? ProvinceUnitId { get; init; }
    public Guid? WardUnitId { get; init; }
    public string AddressLine { get; init; } = string.Empty;
    public string? ContactPersonName { get; init; }
    public string? ContactPhoneNumber { get; init; }
    public string? Relationship { get; init; }
    public bool IsPrimary { get; init; } = true;
}

public record WorkAssignmentDto
{
    public Guid Id { get; init; }
    public Guid EmploymentId { get; init; }
    public Guid EmployeeId { get; init; }
    public Guid? OrgUnitId { get; init; }
    public string? OrgUnitName { get; init; }
    public Guid? BusinessUnitId { get; init; }
    public string? BusinessUnitName { get; init; }
    public Guid? BranchId { get; init; }
    public string? BranchName { get; init; }
    public string DepartmentName { get; init; } = string.Empty;
    public string? TeamName { get; init; }
    public Guid? PositionId { get; init; }
    public string PositionTitle { get; init; } = string.Empty;
    public Guid? JobGradeId { get; init; }
    public string? JobGrade { get; init; }
    public Guid? ReportingManagerEmployeeId { get; init; }
    public string? ReportingManagerFullName { get; init; }
    public bool IsPrimary { get; init; }
    public DateTime EffectiveFrom { get; init; }
    public DateTime? EffectiveTo { get; init; }
    public string? ChangeReason { get; init; }
    public DateTime CreatedAtUtc { get; init; }
}

public record CreateWorkAssignmentRequest
{
    public Guid? EmploymentId { get; init; }
    public Guid? OrgUnitId { get; init; }
    public Guid? BusinessUnitId { get; init; }
    public Guid? BranchId { get; init; }
    public string DepartmentName { get; init; } = string.Empty;
    public string? TeamName { get; init; }
    public Guid? PositionId { get; init; }
    public string PositionTitle { get; init; } = string.Empty;
    public Guid? JobGradeId { get; init; }
    public string? JobGrade { get; init; }
    public Guid? ReportingManagerEmployeeId { get; init; }
    public bool IsPrimary { get; init; } = true;
    public DateTime EffectiveFrom { get; init; }
    public string? ChangeReason { get; init; }
    /// <summary>Chức vụ theo bộ phận (S3). Có giá trị thì đơn vị bắt buộc; tên phòng ban / chức danh / bậc lấy từ danh mục.</summary>
    public Guid? OrgUnitPositionId { get; init; }
    /// <summary>Chức danh (S3). Bỏ trống = chức danh mặc định của chức vụ.</summary>
    public Guid? JobId { get; init; }
    /// <summary>Bậc trong thang áp dụng cho đơn vị (S3).</summary>
    public Guid? GradeId { get; init; }
    /// <summary>Lý do khi phân công vượt định biên (DEC-ORG-04).</summary>
    public string? OverQuotaReason { get; init; }
}

public record EmploymentContractDto
{
    public Guid Id { get; init; }
    public Guid EmploymentId { get; init; }
    public string ContractNumber { get; init; } = string.Empty;
    public string ContractType { get; init; } = "DefinitePeriod";
    public DateTime SignDate { get; init; }
    public DateTime EffectiveFrom { get; init; }
    public DateTime? EffectiveTo { get; init; }
    public string? SignerRepresentativeName { get; init; }
    public Guid? DocumentId { get; init; }
    public string? DocumentFileName { get; init; }
    public string Status { get; init; } = "Signed";
    public string? Notes { get; init; }
    public int AmendmentCount { get; init; }
    public DateTime CreatedAtUtc { get; init; }
}

public record CreateEmploymentContractRequest
{
    public Guid? EmploymentId { get; init; }
    public string ContractNumber { get; init; } = string.Empty;
    public string ContractType { get; init; } = "DefinitePeriod";
    public DateTime SignDate { get; init; }
    public DateTime EffectiveFrom { get; init; }
    public DateTime? EffectiveTo { get; init; }
    public string? SignerRepresentativeName { get; init; }
    public Guid? DocumentId { get; init; }
    public string Status { get; init; } = "Signed";
    public string? Notes { get; init; }
}

public record ContractAmendmentDto
{
    public Guid Id { get; init; }
    public Guid ContractId { get; init; }
    public string AmendmentNumber { get; init; } = string.Empty;
    public DateTime SignDate { get; init; }
    public DateTime EffectiveFrom { get; init; }
    public string ContentSummary { get; init; } = string.Empty;
    public Guid? DocumentId { get; init; }
    public string Status { get; init; } = "Signed";
    public DateTime CreatedAtUtc { get; init; }
}

public record CreateContractAmendmentRequest
{
    public string AmendmentNumber { get; init; } = string.Empty;
    public DateTime SignDate { get; init; }
    public DateTime EffectiveFrom { get; init; }
    public string ContentSummary { get; init; } = string.Empty;
    public Guid? DocumentId { get; init; }
}

public record CompensationPackageDto
{
    public Guid Id { get; init; }
    public Guid EmploymentId { get; init; }
    public string PackageName { get; init; } = string.Empty;
    public string Currency { get; init; } = "VND";
    public DateTime EffectiveFrom { get; init; }
    public DateTime? EffectiveTo { get; init; }
    public string Status { get; init; } = "Approved";
    public DateTime? ApprovalDate { get; init; }
    public string? ChangeReason { get; init; }
    public decimal TotalGrossAmount { get; init; }
    public IReadOnlyList<CompensationComponentDto> Components { get; init; } = Array.Empty<CompensationComponentDto>();
}

public record CompensationComponentDto
{
    public Guid Id { get; init; }
    public Guid PackageId { get; init; }
    public string ComponentType { get; init; } = "BaseSalary";
    public string ComponentName { get; init; } = string.Empty;
    public decimal Amount { get; init; }
    public string Frequency { get; init; } = "Monthly";
    public bool IsTaxable { get; init; } = true;
    public string? Notes { get; init; }
}

public record CreateCompensationPackageRequest
{
    public Guid? EmploymentId { get; init; }
    public string PackageName { get; init; } = string.Empty;
    public string Currency { get; init; } = "VND";
    public DateTime EffectiveFrom { get; init; }
    public DateTime? EffectiveTo { get; init; }
    public string? ChangeReason { get; init; }
    public List<CreateCompensationComponentItem> Components { get; init; } = new();
    /// <summary>Lương đóng BHXH do HR sửa (E3). Bỏ trống = tự tính từ các khoản có cờ BHXH.</summary>
    public decimal? InsuranceSalary { get; init; }
    public string? InsuranceSalaryReason { get; init; }
    /// <summary>Văn bản nguồn (HĐ / phụ lục) đã thỏa thuận mức lương (mục 6.3).</summary>
    public Guid? SourceContractId { get; init; }
    public Guid? SourceAmendmentId { get; init; }
}

public record CreateCompensationComponentItem
{
    /// <summary>Khoản trong danh mục khoản lương / phụ cấp (E3). Có giá trị thì tên, cách tính, cờ BHXH lấy từ danh mục.</summary>
    public Guid? PayComponentTypeId { get; init; }
    /// <summary>% lương cơ bản (khoản tính theo %).</summary>
    public decimal? Percent { get; init; }
    public string ComponentType { get; init; } = "BaseSalary";
    public string ComponentName { get; init; } = string.Empty;
    public decimal Amount { get; init; }
    public string Frequency { get; init; } = "Monthly";
    public bool IsTaxable { get; init; } = true;
    public string? Notes { get; init; }
}

public record EmploymentEventDto
{
    public Guid Id { get; init; }
    public string EventCode { get; init; } = string.Empty;
    public DateTime EffectiveDate { get; init; }
    public string? DecisionNumber { get; init; }
    public string? Reason { get; init; }
    public DateTime CreatedAtUtc { get; init; }
    public string? ActorUsername { get; init; }
}

public record TerminateEmploymentRequest
{
    /// <summary>Quan hệ lao động cần chấm dứt. Bắt buộc khi nhân sự có nhiều hơn một quan hệ lao động đang hiệu lực.</summary>
    public Guid? EmploymentId { get; init; }
    public DateTime EndDate { get; init; }
    public string Reason { get; init; } = string.Empty;
    public bool RevokeUserAccessImmediately { get; init; } = true;
    /// <summary>E5: lý do theo danh mục, được tái tuyển dụng, hồ sơ nghỉ việc nguồn.</summary>
    public Guid? TerminationReasonId { get; init; }
    public bool? RehireEligible { get; init; }
    public Guid? OffboardingCaseId { get; init; }
}

public record EmployeeAsOfDateDto
{
    public Guid EmployeeId { get; init; }
    public string EmployeeCode { get; init; } = string.Empty;
    public string FullName { get; init; } = string.Empty;
    public Guid EmploymentId { get; init; }
    public Guid LegalEntityId { get; init; }
    public string LegalEntityName { get; init; } = string.Empty;
    public Guid WorkAssignmentId { get; init; }
    public string DepartmentName { get; init; } = string.Empty;
    public string? TeamName { get; init; }
    public string PositionTitle { get; init; } = string.Empty;
    public string? JobGrade { get; init; }
    public Guid? ReportingManagerEmployeeId { get; init; }
    public string? ReportingManagerFullName { get; init; }
    public DateTime EffectiveFrom { get; init; }
    public DateTime? EffectiveTo { get; init; }
    /// <summary>Loại HĐ có hiệu lực tại ngày tra cứu (null = không có HĐ).</summary>
    public string? ContractTypeName { get; init; }
    /// <summary>Trạng thái tại ngày tra cứu (Probation khi HĐ ngày đó là HĐ thử việc).</summary>
    public string EmploymentStatus { get; init; } = "Active";
}

public record EnterpriseContractDto
{
    public Guid Id { get; init; }
    public Guid EmploymentId { get; init; }
    public Guid EmployeeId { get; init; }
    public string EmployeeCode { get; init; } = string.Empty;
    public string EmployeeFullName { get; init; } = string.Empty;
    public string LegalEntityName { get; init; } = string.Empty;
    public string Department { get; init; } = string.Empty;
    public string ContractNumber { get; init; } = string.Empty;
    public string ContractType { get; init; } = string.Empty;
    /// <summary>Tên loại HĐ theo danh mục (mã cũ được dịch sang tên tương ứng).</summary>
    public string? ContractTypeName { get; init; }
    /// <summary>Nhóm để thống kê: Probation | FixedTerm | Indefinite | Other.</summary>
    public string ContractCategory { get; init; } = "Other";
    public DateTime SignDate { get; init; }
    public DateTime EffectiveFrom { get; init; }
    public DateTime? EffectiveTo { get; init; }
    public string? SignerRepresentativeName { get; init; }
    public string Status { get; init; } = "Signed";
    public string? Notes { get; init; }
    public int AmendmentCount { get; init; }
    public DateTime CreatedAtUtc { get; init; }
    // Lưới Hợp đồng & Phụ lục (18/11/2026)
    public string? JobTitle { get; init; }
    public string? BranchName { get; init; }
    public bool HasSignedFile { get; init; }
    public string? DecisionNumber { get; init; }
    public string? DecisionTypeName { get; init; }
    public string? LatestAmendmentNumber { get; init; }
    public DateTime? LatestAmendmentFrom { get; init; }
    public DateTime? UpdatedAtUtc { get; init; }
}

public record EnterpriseCompensationDto
{
    public Guid Id { get; init; }
    public Guid EmploymentId { get; init; }
    public Guid EmployeeId { get; init; }
    public string EmployeeCode { get; init; } = string.Empty;
    public string EmployeeFullName { get; init; } = string.Empty;
    public string LegalEntityName { get; init; } = string.Empty;
    public string Department { get; init; } = string.Empty;
    public string PackageName { get; init; } = string.Empty;
    public string Currency { get; init; } = "VND";
    public DateTime EffectiveFrom { get; init; }
    public DateTime? EffectiveTo { get; init; }
    public string Status { get; init; } = "Approved";
    public DateTime? ApprovalDate { get; init; }
    public string? ChangeReason { get; init; }
    public decimal TotalGrossAmount { get; init; }
    public DateTime CreatedAtUtc { get; init; }
    // Lưới Lương & Đãi ngộ (18/11/2026)
    public string? JobTitle { get; init; }
    public decimal? BaseSalary { get; init; }
    public decimal? MonthlyAllowance { get; init; }
    public decimal? InsuranceSalary { get; init; }
    public bool? InsuranceSalaryOverridden { get; init; }
    public int? ComponentCount { get; init; }
    public string? SourceContractNumber { get; init; }
    public string? SourceAmendmentNumber { get; init; }
    public string? DecisionNumber { get; init; }
    public string? DecisionTypeName { get; init; }
    public string? ApprovedByName { get; init; }
}

public record EnterpriseLifecycleEventDto
{
    public Guid Id { get; init; }
    public Guid EmploymentId { get; init; }
    public Guid EmployeeId { get; init; }
    public string EmployeeCode { get; init; } = string.Empty;
    public string EmployeeFullName { get; init; } = string.Empty;
    public string LegalEntityName { get; init; } = string.Empty;
    public string EventCode { get; init; } = string.Empty;
    public DateTime EffectiveDate { get; init; }
    public string? DecisionNumber { get; init; }
    public string? Reason { get; init; }
    public string? ActorUsername { get; init; }
    public DateTime CreatedAtUtc { get; init; }
    // Lưới Sổ cái biến động (18/11/2026)
    public string? Department { get; init; }
    public string? JobTitle { get; init; }
    public string? ActorFullName { get; init; }
    public string? DecisionTypeName { get; init; }
    public string? ActionStatus { get; init; }
    public string? ActionSummary { get; init; }
}


/// <summary>
/// Tiếp nhận nhân sự mới trong một lần lưu (HRM-EMP-001 E0/E2): hồ sơ + quan hệ lao động + phân công
/// + địa chỉ + hợp đồng + gói lương. Lỗi ở bất kỳ phần nào thì không lưu gì.
/// </summary>
public record OnboardLegalIdentifiersRequest
{
    public string? TaxCode { get; init; }
    public string? SocialInsuranceNumber { get; init; }
    public string? BankName { get; init; }
    public string? BankAccountNumber { get; init; }
    public string? BankAccountHolder { get; init; }
}

public record OnboardDependentRequest
{
    public string FullName { get; init; } = string.Empty;
    public string Relationship { get; init; } = "CHILD";
    public DateTime? DateOfBirth { get; init; }
    public string? CitizenId { get; init; }
    public string? PhoneNumber { get; init; }
    public bool IsTaxDependent { get; init; }
    public DateTime? TaxDependentFrom { get; init; }
    public DateTime? TaxDependentTo { get; init; }
    public string? Notes { get; init; }
}

public record OnboardEducationRequest
{
    public string Level { get; init; } = "BACHELOR";
    public string? Title { get; init; }
    public string? Major { get; init; }
    public string? School { get; init; }
    public int? GraduationYear { get; init; }
    public string? Classification { get; init; }
    public bool IsHighest { get; init; }
    public string? Notes { get; init; }
}

public record OnboardEmployeeRequest
{
    public CreateEmployeeRequest Employee { get; init; } = new();
    public List<CreateEmployeeAddressRequest> Addresses { get; init; } = new();
    public string? WorkEmail { get; init; }
    public string? WorkPhone { get; init; }
    public OnboardLegalIdentifiersRequest? LegalIdentifiers { get; init; }
    public List<OnboardDependentRequest> Dependents { get; init; } = new();
    public List<OnboardEducationRequest> Educations { get; init; } = new();
    public CreateEmploymentContractRequest? Contract { get; init; }
    public CreateCompensationPackageRequest? Compensation { get; init; }

    /// <summary>"Dùng thông tin người này": người đã có trong hệ thống (học viên, người thân...) — dùng lại Party, không tạo người mới.</summary>
    public Guid? ExistingPartyId { get; init; }
    /// <summary>"Tái tuyển dụng": nhân sự cũ đã nghỉ — giữ hồ sơ và mã nhân viên cũ, mở quan hệ lao động mới.</summary>
    public Guid? RehireEmployeeId { get; init; }
    /// <summary>Cách người dùng xử lý các kết quả trùng (HRM-EMP-001 mục 3). Backend kiểm tra lại khi lưu.</summary>
    public ShdOneErp.Application.Modules.Party360.Duplicates.DuplicateResolution? DuplicateResolution { get; init; }
}
