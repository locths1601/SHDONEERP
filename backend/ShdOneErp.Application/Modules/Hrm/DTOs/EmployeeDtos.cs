using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Hrm.DTOs;

public record EmployeeItemDto
{
    public Guid Id { get; init; }
    public string EmployeeCode { get; init; } = string.Empty;
    public Guid PartyId { get; init; }
    public Guid? UserId { get; init; }
    public string? Username { get; init; }
    public bool? IsUserActive { get; init; }
    public string FirstName { get; init; } = string.Empty;
    public string LastName { get; init; } = string.Empty;
    public string FullName { get; init; } = string.Empty;
    public DateTime? DateOfBirth { get; init; }
    public string? Gender { get; init; }
    public string? Nationality { get; init; }
    public Guid LegalEntityId { get; init; }
    public string LegalEntityName { get; init; } = string.Empty;
    public string? LegalEntityCode { get; init; }
    public Guid? BusinessUnitId { get; init; }
    public string? BusinessUnitName { get; init; }
    public Guid? BranchId { get; init; }
    public string? BranchName { get; init; }
    public string? BranchCode { get; init; }
    public string Department { get; init; } = string.Empty;
    public Guid? PositionId { get; init; }
    public string JobTitle { get; init; } = string.Empty;
    public Guid? JobGradeId { get; init; }
    public string? JobGrade { get; init; }
    public string EmployeeRoleType { get; init; } = "Salesman";
    public string EmploymentType { get; init; } = "FullTime";
    public string? EmploymentTypeName { get; init; }
    public Guid? DirectManagerEmployeeId { get; init; }
    public string? DirectManagerFullName { get; init; }
    public DateTime? JoinedDate { get; init; }
    public string Status { get; init; } = "Active";
    public string? StatusName { get; init; }
    public string? StatusTone { get; init; }
    public bool IsSalesman { get; init; }
    public int MaxActiveLeads { get; init; } = 50;
    public bool IsAutoLeadAssigned { get; init; } = true;
    public string? Notes { get; init; }
    public string? Email { get; init; }
    public string? PhoneNumber { get; init; }
    public string? CitizenId { get; init; }
    public DateTime CreatedAtUtc { get; init; }
    public DateTime? UpdatedAtUtc { get; init; }
    /// <summary>E4: nhãn nhắc việc trên dòng (ContractExpiring, ProbationEnding, ContractUnsigned, NoContract), cách nhau dấu phẩy.</summary>
    public string? AlertKinds { get; init; }
    /// <summary>Số ngày còn lại gần nhất của HĐ / thử việc (âm = đã quá hạn).</summary>
    public int? AlertDaysLeft { get; init; }
    /// <summary>Lưới danh sách (18/11/2026): MST, số sổ BHXH — che khi người xem không có quyền thông tin nhạy cảm.</summary>
    public string? TaxCode { get; init; }
    public string? SocialInsuranceNumber { get; init; }
    /// <summary>Vị trí theo phân công chính hôm nay và ngày bắt đầu phân công đó.</summary>
    public string? PositionName { get; init; }
    public DateTime? AssignmentFrom { get; init; }
    /// <summary>HĐ đang hiệu lực hôm nay.</summary>
    public string? CurrentContractNumber { get; init; }
    public string? CurrentContractTypeName { get; init; }
    public DateTime? CurrentContractFrom { get; init; }
    public DateTime? CurrentContractTo { get; init; }
    /// <summary>Số thay đổi đang chờ duyệt.</summary>
    public int PendingActionCount { get; init; }
    /// <summary>E5 — "Sắp nghỉ": ngày làm việc cuối đã ghi nhận nhưng chưa qua (migration 20261126_0064).</summary>
    public DateTime? ScheduledLastDay { get; init; }
    /// <summary>P0 0080: phiên bản dữ liệu (base64 khi serialize) — gửi lại khi xóa để chống ghi đè (409).</summary>
    public byte[]? RowVersion { get; init; }
}

public record EmployeeLookupDto
{
    public Guid Id { get; init; }
    public string EmployeeCode { get; init; } = string.Empty;
    public string FullName { get; init; } = string.Empty;
    public string JobTitle { get; init; } = string.Empty;
    public string Department { get; init; } = string.Empty;
    public string EmployeeRoleType { get; init; } = "Salesman";
    public bool IsSalesman { get; init; }
    public int MaxActiveLeads { get; init; } = 50;
    public bool IsAutoLeadAssigned { get; init; } = true;
    public Guid? UserId { get; init; }
    public string? BranchName { get; init; }
    public string? LegalEntityName { get; init; }
    public string? Email { get; init; }
    public string? PhoneNumber { get; init; }
}

public record EmployeeFilterQuery
{
    public int Page { get; init; } = 1;
    public int PageSize { get; init; } = 20;
    public string? SearchTerm { get; init; }
    public Guid? LegalEntityId { get; init; }
    public Guid? BranchId { get; init; }
    public string? Department { get; init; }
    public string? EmployeeRoleType { get; init; }
    public string? Status { get; init; }
    public bool? IsSalesman { get; init; }
    /// <summary>E4 — chip lọc nhanh: ContractExpiring | ProbationEnding | ContractIssue | PendingAction | LeavingSoon (E5).</summary>
    public string? QuickFilter { get; init; }
    public string SortBy { get; init; } = "CreatedAtUtc";
    public string SortOrder { get; init; } = "DESC";
}

public record CreateEmployeeRequest
{
    public string EmployeeCode { get; init; } = string.Empty;
    public string FirstName { get; init; } = string.Empty;
    public string LastName { get; init; } = string.Empty;
    public string? Email { get; init; }
    public string? PhoneNumber { get; init; }
    public string? CitizenId { get; init; }
    public DateTime? CitizenIdIssueDate { get; init; }
    public string? CitizenIdIssuingAuthority { get; init; }
    public string? Nationality { get; init; }
    public Guid? ReligionItemId { get; init; }
    public Guid? MaritalStatusItemId { get; init; }
    public DateTime? DateOfBirth { get; init; }
    public string? Gender { get; init; }
    public Guid LegalEntityId { get; init; }
    public Guid? BusinessUnitId { get; init; }
    public Guid? BranchId { get; init; }
    public Guid? UserId { get; init; }
    public Guid? OrgUnitId { get; init; }
    public string Department { get; init; } = string.Empty;
    public Guid? PositionId { get; init; }
    public string JobTitle { get; init; } = string.Empty;
    public Guid? JobGradeId { get; init; }
    public string? JobGrade { get; init; }
    /// <summary>Chức vụ theo bộ phận (S3). Có giá trị thì đơn vị bắt buộc; tên phòng ban / chức danh / bậc lấy từ danh mục.</summary>
    public Guid? OrgUnitPositionId { get; init; }
    /// <summary>Chức danh (S3). Bỏ trống = chức danh mặc định của chức vụ.</summary>
    public Guid? JobId { get; init; }
    /// <summary>Bậc trong thang áp dụng cho đơn vị (S3).</summary>
    public Guid? GradeId { get; init; }
    /// <summary>Lý do khi phân công vượt định biên (DEC-ORG-04).</summary>
    public string? OverQuotaReason { get; init; }
    public string EmployeeRoleType { get; init; } = "Salesman";
    public string EmploymentType { get; init; } = "FullTime";
    public Guid? DirectManagerEmployeeId { get; init; }
    public DateTime? JoinedDate { get; init; }
    public string Status { get; init; } = "Active";
    public bool IsSalesman { get; init; } = false;
    public int MaxActiveLeads { get; init; } = 50;
    public bool IsAutoLeadAssigned { get; init; } = true;
    public string? Notes { get; init; }
}

public record UpdateEmployeeRequest
{
    /// <summary>P0: phiên bản hồ sơ client đang sửa (base64). Có giá trị thì lệch phiên bản => 409 CONCURRENCY_CONFLICT.</summary>
    public string? RowVersionBase64 { get; init; }

    /// <summary>Xử lý kết quả trùng khi đổi CCCD / SĐT / email / họ tên / ngày sinh (ngữ cảnh HRM_EDIT).</summary>
    public ShdOneErp.Application.Modules.Party360.Duplicates.DuplicateResolution? DuplicateResolution { get; init; }

    public string FirstName { get; init; } = string.Empty;
    public string LastName { get; init; } = string.Empty;
    public string? Email { get; init; }
    public string? PhoneNumber { get; init; }
    public string? CitizenId { get; init; }
    public DateTime? DateOfBirth { get; init; }
    public string? Gender { get; init; }
    public Guid LegalEntityId { get; init; }
    public Guid? BusinessUnitId { get; init; }
    public Guid? BranchId { get; init; }
    public Guid? UserId { get; init; }
    public Guid? OrgUnitId { get; init; }
    public string Department { get; init; } = string.Empty;
    public Guid? PositionId { get; init; }
    public string JobTitle { get; init; } = string.Empty;
    public Guid? JobGradeId { get; init; }
    public string? JobGrade { get; init; }
    public string EmployeeRoleType { get; init; } = "Salesman";
    public string EmploymentType { get; init; } = "FullTime";
    public Guid? DirectManagerEmployeeId { get; init; }
    public DateTime? JoinedDate { get; init; }
    public string Status { get; init; } = "Active";
    public bool IsSalesman { get; init; } = false;
    public int MaxActiveLeads { get; init; } = 50;
    public bool IsAutoLeadAssigned { get; init; } = true;
    public string? Notes { get; init; }
}
