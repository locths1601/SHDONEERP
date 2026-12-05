using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;

namespace ShdOneErp.Application.Modules.Hrm.Legal;

// =====================================================================================
// HRM-EMP-001 E3 — Tab Pháp lý (mục 6.2), phụ lục trực tiếp (6.1), "Việc cần làm" (9.3).
// =====================================================================================

// ---------------------------------------------------------------- Dòng thô từ SP sp_Hrm_Employee_GetLegal

public class LegalHeaderRow
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string? TaxCode { get; set; }
    public string? SocialInsuranceNumber { get; set; }
    public string? BankName { get; set; }
    public string? BankAccountNumber { get; set; }
    public string? BankAccountHolder { get; set; }
    public int ContractExpiryWarningDays { get; set; }
    public int ProbationEndWarningDays { get; set; }
    public bool RequireAmendmentOnCompensationChange { get; set; }
    public Guid? CurrentEmploymentId { get; set; }
    public string? EmploymentStatus { get; set; }
    public DateTime? ProbationEndDate { get; set; }
    public byte[]? RowVersion { get; set; }
}

public class LegalContractRow
{
    public Guid Id { get; set; }
    public Guid EmploymentId { get; set; }
    public string ContractNumber { get; set; } = string.Empty;
    public string ContractType { get; set; } = string.Empty;
    public DateTime SignDate { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string? SignerRepresentativeName { get; set; }
    public Guid? DocumentId { get; set; }
    public string? DocumentFileName { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public Guid? HrActionId { get; set; }
    public string? HrActionTitle { get; set; }
    public string? DecisionNumber { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
}

public class LegalAmendmentRow
{
    public Guid Id { get; set; }
    public Guid ContractId { get; set; }
    public string AmendmentNumber { get; set; } = string.Empty;
    public DateTime SignDate { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public string ContentSummary { get; set; } = string.Empty;
    public Guid? DocumentId { get; set; }
    public string? DocumentFileName { get; set; }
    public string Status { get; set; } = string.Empty;
    public Guid? AmendmentTypeId { get; set; }
    public string? AmendmentTypeName { get; set; }
    public Guid? HrActionId { get; set; }
    public string? HrActionTitle { get; set; }
    public string? DecisionNumber { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class LegalPackageRow
{
    public Guid Id { get; set; }
    public Guid EmploymentId { get; set; }
    public string PackageName { get; set; } = string.Empty;
    public string Currency { get; set; } = "VND";
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? ChangeReason { get; set; }
    public decimal? InsuranceSalary { get; set; }
    public bool InsuranceSalaryOverridden { get; set; }
    public string? InsuranceSalaryReason { get; set; }
    public Guid? SourceContractId { get; set; }
    public string? SourceContractNumber { get; set; }
    public Guid? SourceAmendmentId { get; set; }
    public string? SourceAmendmentNumber { get; set; }
    public Guid? HrActionId { get; set; }
    public string? HrActionTitle { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class LegalComponentDto
{
    public Guid Id { get; set; }
    public Guid PackageId { get; set; }
    public Guid? PayComponentTypeId { get; set; }
    public string? PayComponentCode { get; set; }
    public string ComponentType { get; set; } = string.Empty;
    public string ComponentName { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string CalculationMethod { get; set; } = "Fixed";
    public decimal? Percent { get; set; }
    public bool IsInsurable { get; set; }
    public bool IsTaxable { get; set; }
    public string Frequency { get; set; } = "Monthly";
}

public class LegalRaw
{
    public LegalHeaderRow? Header { get; set; }
    public IReadOnlyList<LegalContractRow> Contracts { get; set; } = Array.Empty<LegalContractRow>();
    public IReadOnlyList<LegalAmendmentRow> Amendments { get; set; } = Array.Empty<LegalAmendmentRow>();
    public IReadOnlyList<LegalPackageRow> Packages { get; set; } = Array.Empty<LegalPackageRow>();
    public IReadOnlyList<LegalComponentDto> Components { get; set; } = Array.Empty<LegalComponentDto>();
}

// ---------------------------------------------------------------- Kết quả cho màn hình

public class LegalIdentifiersDto
{
    public string? TaxCode { get; set; }
    public string? SocialInsuranceNumber { get; set; }
    public string? BankName { get; set; }
    public string? BankAccountNumber { get; set; }
    public string? BankAccountHolder { get; set; }
}

public class LegalAmendmentDto
{
    public Guid Id { get; set; }
    public Guid ContractId { get; set; }
    public string AmendmentNumber { get; set; } = string.Empty;
    public DateTime SignDate { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public string ContentSummary { get; set; } = string.Empty;
    public Guid? DocumentId { get; set; }
    public string? DocumentFileName { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? AmendmentTypeName { get; set; }
    public Guid? HrActionId { get; set; }
    /// <summary>"Thăng chức · QĐ 012/2026/QĐ-SHDHCM" — phụ lục sinh ra từ lần thay đổi nào.</summary>
    public string? SourceLabel { get; set; }
    /// <summary>Mức lương phụ lục này thỏa thuận (null = phụ lục không đổi lương, hoặc không có quyền xem lương).</summary>
    public LegalPayBriefDto? Pay { get; set; }
}

/// <summary>Mức lương tóm tắt hiện trên thẻ HĐ / phụ lục — chiều ngược của "lương theo văn bản nào".</summary>
public class LegalPayBriefDto
{
    public Guid PackageId { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public decimal BaseSalary { get; set; }
    public decimal MonthlyAllowance { get; set; }
    public decimal? InsuranceSalary { get; set; }
    /// <summary>Số phụ lục khi gói gắn qua phụ lục của HĐ này.</summary>
    public string? AmendmentNumber { get; set; }
}

public class LegalContractDto
{
    public Guid Id { get; set; }
    public Guid EmploymentId { get; set; }
    public string ContractNumber { get; set; } = string.Empty;
    public string ContractType { get; set; } = string.Empty;
    public string ContractTypeName { get; set; } = string.Empty;
    public bool IsProbation { get; set; }
    public DateTime SignDate { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public int? TermMonths { get; set; }
    public string? SignerRepresentativeName { get; set; }
    public Guid? DocumentId { get; set; }
    public string? DocumentFileName { get; set; }
    /// <summary>Trạng thái hệ thống (Draft / Signed / Terminated…).</summary>
    public string Status { get; set; } = string.Empty;
    /// <summary>Trạng thái cho người dùng (mục 6.4): Unsigned / Upcoming / InEffect / Ended / Cancelled.</summary>
    public string DisplayStatus { get; set; } = string.Empty;
    public int? DaysRemaining { get; set; }
    public bool IsExpiringSoon { get; set; }
    public string? Notes { get; set; }
    public Guid? HrActionId { get; set; }
    public string? SourceLabel { get; set; }
    /// <summary>Cảnh báo theo loại HĐ (chỉ cảnh báo, chờ Pháp chế).</summary>
    public List<string> Warnings { get; set; } = new();
    public List<LegalAmendmentDto> Amendments { get; set; } = new();
    /// <summary>Các mức lương lấy HĐ này (hoặc phụ lục của nó) làm căn cứ, mới nhất trước. Rỗng khi không có quyền xem lương.</summary>
    public List<LegalPayBriefDto> Pay { get; set; } = new();
    public string? RowVersionBase64 { get; set; }
}

public class LegalPackageDto
{
    public Guid Id { get; set; }
    public string PackageName { get; set; } = string.Empty;
    public string Currency { get; set; } = "VND";
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? ChangeReason { get; set; }
    public decimal BaseSalary { get; set; }
    /// <summary>Tổng phụ cấp tính theo tháng.</summary>
    public decimal MonthlyAllowance { get; set; }
    public decimal? InsuranceSalary { get; set; }
    public bool InsuranceSalaryOverridden { get; set; }
    public string? InsuranceSalaryReason { get; set; }
    /// <summary>"Phụ lục PL02 · HĐ 0123/2026" / "HĐ 0123/2026" / null = không kèm văn bản.</summary>
    public string? SourceLabel { get; set; }
    public Guid EmploymentId { get; set; }
    public Guid? SourceContractId { get; set; }
    public Guid? SourceAmendmentId { get; set; }
    /// <summary>
    /// Được gắn / đổi căn cứ bằng tay: gói nhập tay (không do quyết định tạo), hoặc gói do quyết định tạo mà chưa có căn cứ.
    /// Căn cứ do quyết định tự gắn thì muốn đổi phải đính chính quyết định.
    /// </summary>
    public bool CanLinkSource { get; set; }
    public string? HrActionTitle { get; set; }
    public List<LegalComponentDto> Components { get; set; } = new();
}

public class LegalAlertDto
{
    /// <summary>ContractExpiring / ContractExpired / ProbationEnding / ContractUnsigned / NoContract.</summary>
    public string Kind { get; set; } = string.Empty;
    public string Text { get; set; } = string.Empty;
    /// <summary>warning / danger / info.</summary>
    public string Severity { get; set; } = "warning";
}

public class EmployeeLegalDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? CurrentEmploymentId { get; set; }
    public string? EmploymentStatus { get; set; }
    public int ContractExpiryWarningDays { get; set; }
    public int ProbationEndWarningDays { get; set; }
    public bool RequireAmendmentOnCompensationChange { get; set; }

    public bool CanManageContract { get; set; }
    public bool CanViewCompensation { get; set; }
    public bool CanCreateAction { get; set; }
    public bool CanViewIdentifiers { get; set; }
    public bool CanEditIdentifiers { get; set; }
    /// <summary>Null khi không có quyền xem thông tin cá nhân nhạy cảm.</summary>
    public LegalIdentifiersDto? Identifiers { get; set; }
    public string? RowVersionBase64 { get; set; }

    public LegalContractDto? CurrentContract { get; set; }
    public List<LegalContractDto> UpcomingContracts { get; set; } = new();
    public List<LegalContractDto> UnsignedContracts { get; set; } = new();
    public List<LegalContractDto> PreviousContracts { get; set; } = new();
    public string? NextAmendmentNumber { get; set; }

    /// <summary>Null khi không có quyền xem lương.</summary>
    public LegalPackageDto? CurrentPackage { get; set; }
    public List<LegalPackageDto> PackageHistory { get; set; } = new();

    public List<LegalAlertDto> Alerts { get; set; } = new();
}

// ---------------------------------------------------------------- Thao tác

public class AddContractAmendmentRequest
{
    public Guid AmendmentTypeId { get; set; }
    /// <summary>Bỏ trống = tự sinh PL01, PL02…</summary>
    public string? AmendmentNumber { get; set; }
    public DateTime SignDate { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public string ContentSummary { get; set; } = string.Empty;
}

public class MarkContractSignedRequest
{
    public DateTime? SignDate { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class UpdateDraftContractRequest
{
    public string ContractNumber { get; set; } = string.Empty;
    public string ContractType { get; set; } = string.Empty;
    public DateTime SignDate { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string? SignerRepresentativeName { get; set; }
    public string? Notes { get; set; }
    public string? RowVersionBase64 { get; set; }
}

/// <summary>Gắn căn cứ (HĐ, có thể kèm phụ lục của HĐ đó) cho gói lương — mục 6.3.</summary>
public class LinkPackageSourceRequest
{
    public Guid ContractId { get; set; }
    public Guid? AmendmentId { get; set; }
}

public class CancelDraftContractRequest
{
    public string? Reason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class UpdateLegalIdentifiersRequest : LegalIdentifiersDto
{
    public string? RowVersionBase64 { get; set; }
}

public interface IUploadedFile
{
    string FileName { get; }
    string ContentType { get; }
    long Length { get; }
    Stream OpenReadStream();
}

public sealed class DownloadedFile
{
    public Stream Content { get; init; } = Stream.Null;
    public string FileName { get; init; } = "file";
    public string ContentType { get; init; } = "application/octet-stream";
}

// ---------------------------------------------------------------- Việc cần làm (mục 9.3)

public class HrmTodoRow
{
    public string Kind { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string? Department { get; set; }
    public Guid EmploymentId { get; set; }
    public DateTime? DueDate { get; set; }
    public Guid? ContractId { get; set; }
    public string? ContractNumber { get; set; }
    public string? ContractType { get; set; }
    public int? DaysLeft { get; set; }
}

public class HrmTodoDto
{
    public List<HrmTodoRow> ContractExpiring { get; set; } = new();
    public List<HrmTodoRow> ProbationEnding { get; set; } = new();
    public List<HrmTodoRow> ContractUnsigned { get; set; } = new();
    public List<HrmTodoRow> NoContract { get; set; } = new();
    /// <summary>Quyết định chờ tôi duyệt (không gồm quyết định tôi lập).</summary>
    public List<HrPendingActionDto> PendingMyApproval { get; set; } = new();
    public int Total => ContractExpiring.Count + ProbationEnding.Count + ContractUnsigned.Count + NoContract.Count + PendingMyApproval.Count;
}

// ---------------------------------------------------------------- Dịch vụ

public interface IHrmLegalReadService
{
    Task<LegalRaw> GetLegalAsync(Guid employeeId, CancellationToken ct = default);
    Task<IReadOnlyList<HrmTodoRow>> GetTodoAsync(Guid? legalEntityId, DateTime today, CancellationToken ct = default);
}

public interface IHrmLegalService
{
    Task<Result<EmployeeLegalDto>> GetLegalAsync(Guid employeeId, CancellationToken ct = default);
    Task<Result<Guid>> AddAmendmentAsync(Guid contractId, AddContractAmendmentRequest request, CancellationToken ct = default);
    Task<Result> MarkContractSignedAsync(Guid contractId, MarkContractSignedRequest request, CancellationToken ct = default);
    Task<Result> UpdateDraftContractAsync(Guid contractId, UpdateDraftContractRequest request, CancellationToken ct = default);
    Task<Result> CancelDraftContractAsync(Guid contractId, CancelDraftContractRequest request, CancellationToken ct = default);
    Task<Result> AttachContractFileAsync(Guid contractId, IUploadedFile file, CancellationToken ct = default);
    Task<Result> AttachAmendmentFileAsync(Guid amendmentId, IUploadedFile file, CancellationToken ct = default);
    Task<Result<DownloadedFile>> GetContractFileAsync(Guid contractId, CancellationToken ct = default);
    Task<Result<DownloadedFile>> GetAmendmentFileAsync(Guid amendmentId, CancellationToken ct = default);
    Task<Result> UpdateIdentifiersAsync(Guid employeeId, UpdateLegalIdentifiersRequest request, CancellationToken ct = default);
    Task<Result> LinkPackageSourceAsync(Guid packageId, LinkPackageSourceRequest request, CancellationToken ct = default);
    Task<HrmTodoDto> GetTodoAsync(Guid? legalEntityId, CancellationToken ct = default);
}
