using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Party360.Duplicates;

namespace ShdOneErp.Application.Modules.Hrm.Profile;

// =====================================================================================
// HRM-EMP-001 E4 — tab Lý lịch của trang hồ sơ (sửa từng thẻ), lịch sử từng ô, bản nháp tiếp nhận.
// =====================================================================================

// ---------------------------------------------------------------- dữ liệu thô từ SP

public class ProfileHeaderRow
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public Guid PartyId { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public DateTime? DateOfBirth { get; set; }
    public string? Gender { get; set; }
    public string? Nationality { get; set; }
    public Guid? ReligionItemId { get; set; }
    public string? ReligionName { get; set; }
    public Guid? MaritalStatusItemId { get; set; }
    public string? MaritalStatusName { get; set; }
    public string? CitizenId { get; set; }
    public DateTime? CitizenIdIssueDate { get; set; }
    public string? CitizenIdIssuingAuthority { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Email { get; set; }
    public bool IsSalesman { get; set; }
    public int MaxActiveLeads { get; set; }
    public bool IsAutoLeadAssigned { get; set; }
    public string? Notes { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
}

public class ProfileIdentificationRow
{
    public Guid Id { get; set; }
    public string Number { get; set; } = string.Empty;
    public DateTime? IssueDate { get; set; }
    public string? IssuingAuthority { get; set; }
    public bool IsActive { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class ProfileAddressDto
{
    public Guid Id { get; set; }
    public string AddressType { get; set; } = string.Empty;
    public string AddressTypeLabel { get; set; } = string.Empty;
    public Guid? ProvinceUnitId { get; set; }
    public string? ProvinceName { get; set; }
    public Guid? WardUnitId { get; set; }
    public string? WardName { get; set; }
    public string AddressLine { get; set; } = string.Empty;
    public string? ContactPersonName { get; set; }
    public string? ContactPhoneNumber { get; set; }
    public string? Relationship { get; set; }
    public bool IsPrimary { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class ProfileDependentDto
{
    public Guid Id { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Relationship { get; set; } = string.Empty;
    public string RelationshipLabel { get; set; } = string.Empty;
    public DateTime? DateOfBirth { get; set; }
    public string? CitizenId { get; set; }
    public string? PhoneNumber { get; set; }
    public bool IsTaxDependent { get; set; }
    public DateTime? TaxDependentFrom { get; set; }
    public DateTime? TaxDependentTo { get; set; }
    public string? Notes { get; set; }
}

public class ProfileEducationDto
{
    public Guid Id { get; set; }
    public string Level { get; set; } = string.Empty;
    public string LevelLabel { get; set; } = string.Empty;
    public string? Title { get; set; }
    public string? Major { get; set; }
    public string? School { get; set; }
    public int? GraduationYear { get; set; }
    public string? Classification { get; set; }
    public bool IsHighest { get; set; }
    public string? Notes { get; set; }
}

public class FieldHistoryMarkerDto
{
    public string FieldKey { get; set; } = string.Empty;
    public int ChangeCount { get; set; }
    public DateTime LastChangedAtUtc { get; set; }
}

public class ProfileRaw
{
    public ProfileHeaderRow? Header { get; set; }
    public IReadOnlyList<ProfileIdentificationRow> Identifications { get; set; } = Array.Empty<ProfileIdentificationRow>();
    public IReadOnlyList<ProfileAddressDto> Addresses { get; set; } = Array.Empty<ProfileAddressDto>();
    public IReadOnlyList<ProfileDependentDto> Dependents { get; set; } = Array.Empty<ProfileDependentDto>();
    public IReadOnlyList<ProfileEducationDto> Educations { get; set; } = Array.Empty<ProfileEducationDto>();
    public IReadOnlyList<FieldHistoryMarkerDto> HistoryMarkers { get; set; } = Array.Empty<FieldHistoryMarkerDto>();
}

public class FieldChangeRow
{
    public Guid Id { get; set; }
    public string FieldKey { get; set; } = string.Empty;
    public string FieldLabel { get; set; } = string.Empty;
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
    public string? ReasonCode { get; set; }
    public string? ReasonNote { get; set; }
    public bool IsSensitive { get; set; }
    public Guid? ChangedByUserId { get; set; }
    public string? ChangedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

// ---------------------------------------------------------------- DTO trả về

public class FormerCitizenIdDto
{
    public string Number { get; set; } = string.Empty;
    public DateTime? IssueDate { get; set; }
    public string? IssuingAuthority { get; set; }
    /// <summary>Ngày hệ thống ghi nhận số này.</summary>
    public DateTime RecordedAtUtc { get; set; }
}

public class EmployeeProfileDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    /// <summary>Người (Party) của hồ sơ — để kiểm tra trùng bỏ qua chính người này.</summary>
    public Guid PartyId { get; set; }
    /// <summary>Phiên bản hồ sơ — gửi kèm khi lưu một thẻ để chống hai người sửa cùng lúc.</summary>
    public string RowVersionBase64 { get; set; } = string.Empty;

    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public DateTime? DateOfBirth { get; set; }
    public string? Gender { get; set; }
    public string? Nationality { get; set; }
    public Guid? ReligionItemId { get; set; }
    public string? ReligionName { get; set; }
    public Guid? MaritalStatusItemId { get; set; }
    public string? MaritalStatusName { get; set; }
    /// <summary>Che bớt khi không có quyền xem thông tin nhạy cảm (vd. "•••••••••123").</summary>
    public string? CitizenId { get; set; }
    public DateTime? CitizenIdIssueDate { get; set; }
    public string? CitizenIdIssuingAuthority { get; set; }
    public List<FormerCitizenIdDto> FormerCitizenIds { get; set; } = new();

    public string? PhoneNumber { get; set; }
    public string? Email { get; set; }

    public List<ProfileAddressDto> Addresses { get; set; } = new();
    public List<ProfileDependentDto> Dependents { get; set; } = new();
    public List<ProfileEducationDto> Educations { get; set; } = new();

    public bool IsSalesman { get; set; }
    public int MaxActiveLeads { get; set; }
    public bool IsAutoLeadAssigned { get; set; }
    public string? Notes { get; set; }

    /// <summary>Các ô có lịch sử sửa (hiện biểu tượng 🕘).</summary>
    public List<FieldHistoryMarkerDto> History { get; set; } = new();

    public bool CanEdit { get; set; }
    public bool CanViewPii { get; set; }
    public bool CanEditPii { get; set; }
}

public class FieldChangeDto
{
    public Guid Id { get; set; }
    public string FieldKey { get; set; } = string.Empty;
    public string FieldLabel { get; set; } = string.Empty;
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
    public string? ReasonLabel { get; set; }
    public string? ReasonNote { get; set; }
    public string? ChangedByName { get; set; }
    public DateTime ChangedAtUtc { get; set; }
}

// ---------------------------------------------------------------- yêu cầu

public abstract record ProfileCardRequest
{
    /// <summary>Phiên bản hồ sơ lúc mở thẻ; khác phiên bản hiện tại thì báo "vừa được người khác cập nhật".</summary>
    public string? RowVersionBase64 { get; init; }
}

public record UpdatePersonalInfoRequest : ProfileCardRequest
{
    public string FirstName { get; init; } = string.Empty;
    public string LastName { get; init; } = string.Empty;
    public DateTime? DateOfBirth { get; init; }
    public string? Gender { get; init; }
    public string? Nationality { get; init; }
    public Guid? ReligionItemId { get; init; }
    public Guid? MaritalStatusItemId { get; init; }
    /// <summary>null = không đổi CCCD (người không có quyền thông tin nhạy cảm không gửi các ô CCCD).</summary>
    public string? CitizenId { get; init; }
    public DateTime? CitizenIdIssueDate { get; init; }
    public string? CitizenIdIssuingAuthority { get; init; }
    /// <summary>Bắt buộc khi đổi CCCD / họ tên / ngày sinh: TYPO | NEW_ID | OTHER.</summary>
    public string? ReasonCode { get; init; }
    public string? ReasonNote { get; init; }
    public DuplicateResolution? DuplicateResolution { get; init; }
}

public record UpdateContactInfoRequest : ProfileCardRequest
{
    public string? PhoneNumber { get; init; }
    public string? Email { get; init; }
    public DuplicateResolution? DuplicateResolution { get; init; }
}

public record SaveAddressRequest : ProfileCardRequest
{
    public string AddressType { get; init; } = "PermanentResidence";
    public Guid? ProvinceUnitId { get; init; }
    public Guid? WardUnitId { get; init; }
    public string AddressLine { get; init; } = string.Empty;
    public string? ContactPersonName { get; init; }
    public string? ContactPhoneNumber { get; init; }
    public string? Relationship { get; init; }
    public bool IsPrimary { get; init; }
}

public record SaveDependentRequest : ProfileCardRequest
{
    public string FullName { get; init; } = string.Empty;
    public string Relationship { get; init; } = "CHILD";
    public DateTime? DateOfBirth { get; init; }
    /// <summary>null = giữ nguyên (khi sửa) — chỉ người có quyền thông tin nhạy cảm mới gửi.</summary>
    public string? CitizenId { get; init; }
    public string? PhoneNumber { get; init; }
    public bool IsTaxDependent { get; init; }
    public DateTime? TaxDependentFrom { get; init; }
    public DateTime? TaxDependentTo { get; init; }
    public string? Notes { get; init; }
}

public record SaveEducationRequest : ProfileCardRequest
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

public record UpdateSalesSettingsRequest : ProfileCardRequest
{
    public bool IsSalesman { get; init; }
    public int MaxActiveLeads { get; init; }
    public bool IsAutoLeadAssigned { get; init; }
    public string? Notes { get; init; }
}

// ---------------------------------------------------------------- bản nháp tiếp nhận

public class OnboardingDraftSummaryDto
{
    public Guid Id { get; set; }
    public string DisplayName { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
}

public class OnboardingDraftDto : OnboardingDraftSummaryDto
{
    public string PayloadJson { get; set; } = "{}";
}

public record SaveOnboardingDraftRequest
{
    public Guid? LegalEntityId { get; init; }
    public string DisplayName { get; init; } = string.Empty;
    public string PayloadJson { get; init; } = "{}";
}

// ---------------------------------------------------------------- dịch vụ

public interface IHrmProfileReadService
{
    Task<ProfileRaw> GetProfileAsync(Guid employeeId, CancellationToken ct = default);
    Task<IReadOnlyList<FieldChangeRow>> GetFieldHistoryAsync(Guid employeeId, string? fieldKey, CancellationToken ct = default);
}

public interface IHrmProfileService
{
    Task<Result<EmployeeProfileDto>> GetProfileAsync(Guid employeeId, CancellationToken ct = default);
    Task<Result<IReadOnlyList<FieldChangeDto>>> GetFieldHistoryAsync(Guid employeeId, string? fieldKey, CancellationToken ct = default);

    Task<Result> UpdatePersonalAsync(Guid employeeId, UpdatePersonalInfoRequest request, CancellationToken ct = default);
    Task<Result> UpdateContactAsync(Guid employeeId, UpdateContactInfoRequest request, CancellationToken ct = default);
    Task<Result<Guid>> SaveAddressAsync(Guid employeeId, Guid? addressId, SaveAddressRequest request, CancellationToken ct = default);
    Task<Result> DeleteAddressAsync(Guid employeeId, Guid addressId, string? rowVersionBase64, CancellationToken ct = default);
    Task<Result<Guid>> SaveDependentAsync(Guid employeeId, Guid? dependentId, SaveDependentRequest request, CancellationToken ct = default);
    Task<Result> DeleteDependentAsync(Guid employeeId, Guid dependentId, string? rowVersionBase64, CancellationToken ct = default);
    Task<Result<Guid>> SaveEducationAsync(Guid employeeId, Guid? educationId, SaveEducationRequest request, CancellationToken ct = default);
    Task<Result> DeleteEducationAsync(Guid employeeId, Guid educationId, string? rowVersionBase64, CancellationToken ct = default);
    Task<Result> UpdateSalesSettingsAsync(Guid employeeId, UpdateSalesSettingsRequest request, CancellationToken ct = default);

    Task<IReadOnlyList<OnboardingDraftSummaryDto>> ListDraftsAsync(CancellationToken ct = default);
    Task<Result<OnboardingDraftDto>> GetDraftAsync(Guid draftId, CancellationToken ct = default);
    Task<Result<Guid>> SaveDraftAsync(Guid? draftId, SaveOnboardingDraftRequest request, CancellationToken ct = default);
    Task<Result> DeleteDraftAsync(Guid draftId, CancellationToken ct = default);
}
