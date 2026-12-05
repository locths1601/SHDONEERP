namespace ShdOneErp.Application.Modules.Identity.Accounts;

/// <summary>Mã nhóm hệ thống (Rule 40: nhận diện bằng Code, không dùng Id).</summary>
public static class IdentityGroupCodes
{
    public const string Administrators = "ADMINISTRATORS";
    public const string AllStaff = "ALL_STAFF";
}

public static class PasswordModes
{
    /// <summary>Sinh mật khẩu tạm (trả về 1 lần, bắt buộc đổi ở lần đăng nhập đầu).</summary>
    public const string Temporary = "Temporary";
    /// <summary>Không mật khẩu — chỉ đăng nhập SSO.</summary>
    public const string None = "None";
}

public static class BulkCreateRowStatuses
{
    public const string Created = "Created";
    public const string Skipped = "Skipped";
}

public class UserAccountFilterQuery
{
    public string? SearchTerm { get; set; }
    /// <summary>Active | Locked | MustChangePassword</summary>
    public string? Status { get; set; }
    public bool? HasEmployee { get; set; }
    public Guid? UserGroupId { get; set; }
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class UserAccountListItemDto
{
    public Guid Id { get; set; }
    public string Username { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public bool IsActive { get; set; }
    public bool MustChangePassword { get; set; }
    public bool HasPassword { get; set; }
    public bool HasSso { get; set; }
    public DateTime? LastLoginAtUtc { get; set; }
    public DateTime? LockedAtUtc { get; set; }
    public string? LockReason { get; set; }
    public string? LockSource { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public int EmployeeCount { get; set; }
    public Guid? PrimaryEmployeeId { get; set; }
    public string? PrimaryEmployeeCode { get; set; }
    public string? PrimaryEmployeeName { get; set; }
    public string? GroupNames { get; set; }
}

public class UserAccountDetailDto
{
    public Guid Id { get; set; }
    public string Username { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public bool IsActive { get; set; }
    public bool MustChangePassword { get; set; }
    public bool HasPassword { get; set; }
    public bool IsAdministrator { get; set; }
    public DateTime? LastLoginAtUtc { get; set; }
    public DateTime? LockedAtUtc { get; set; }
    public string? LockReason { get; set; }
    public string? LockSource { get; set; }
    public DateTime? PasswordChangedAtUtc { get; set; }
    public DateTime? LockoutEndUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion is { Length: > 0 } ? Convert.ToBase64String(RowVersion) : null;
    public IReadOnlyList<UserLinkedEmployeeDto> Employees { get; set; } = Array.Empty<UserLinkedEmployeeDto>();
    public IReadOnlyList<UserMembershipDto> Memberships { get; set; } = Array.Empty<UserMembershipDto>();
    public IReadOnlyList<UserExternalLoginDto> ExternalLogins { get; set; } = Array.Empty<UserExternalLoginDto>();
}

/// <summary>Liên kết SSO của tài khoản (không trả subject của nhà cung cấp ra giao diện).</summary>
public class UserExternalLoginDto
{
    public Guid Id { get; set; }
    public string Provider { get; set; } = string.Empty;
    public string? EmailAtLink { get; set; }
    public DateTime LinkedAtUtc { get; set; }
    public DateTime? LastUsedAtUtc { get; set; }
}

public class UserLinkedEmployeeDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? LegalEntityName { get; set; }
    public string? JobTitle { get; set; }
    public string? Status { get; set; }
    public string? WorkEmail { get; set; }
}

public class UserMembershipDto
{
    public Guid MembershipId { get; set; }
    public Guid UserGroupId { get; set; }
    public string GroupCode { get; set; } = string.Empty;
    public string GroupName { get; set; } = string.Empty;
    public string ScopeType { get; set; } = "Global";
    public Guid? ScopeLegalEntityId { get; set; }
    public string? ScopeLegalEntityName { get; set; }
    public Guid? ScopeBusinessUnitId { get; set; }
    public string? ScopeBusinessUnitName { get; set; }
    public Guid? ScopeBranchId { get; set; }
    public string? ScopeBranchName { get; set; }
    public DateTime AssignedAtUtc { get; set; }
}

public class UserLookupItemDto
{
    public Guid Id { get; set; }
    public string Username { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
}

public class BulkCandidateQuery
{
    public string? SearchTerm { get; set; }
    public Guid? LegalEntityId { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 50;
}

public class BulkCandidateDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? LegalEntityName { get; set; }
    public string? JobTitle { get; set; }
    public string? Status { get; set; }
    public string? WorkEmail { get; set; }
    public bool EmailInUse { get; set; }
    public bool UsernameInUse { get; set; }
}

public class InitialGroupAssignment
{
    public Guid UserGroupId { get; set; }
    public Guid? ScopeLegalEntityId { get; set; }
    public Guid? ScopeBusinessUnitId { get; set; }
    public Guid? ScopeBranchId { get; set; }
}

public class CreateUserAccountRequest
{
    public string Username { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public Guid? EmployeeId { get; set; }
    public string PasswordMode { get; set; } = PasswordModes.Temporary;
    public List<InitialGroupAssignment> InitialGroups { get; set; } = new();
}

public class CreateUserAccountResult
{
    public Guid UserId { get; set; }
    /// <summary>Chỉ có khi PasswordMode = Temporary. Không lưu ở đâu khác — hiển thị 1 lần.</summary>
    public string? TemporaryPassword { get; set; }
    /// <summary>Nhóm ban đầu không gán được (tài khoản vẫn được tạo).</summary>
    public List<string> Warnings { get; set; } = new();
}

public class UpdateUserAccountRequest
{
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class LockUserRequest
{
    public string Reason { get; set; } = string.Empty;
}

public class ResetPasswordResult
{
    public string TemporaryPassword { get; set; } = string.Empty;
}

public class SetEmployeeLinksRequest
{
    public List<Guid> EmployeeIds { get; set; } = new();
}

public class BulkCreateAccountsRequest
{
    public List<Guid> EmployeeIds { get; set; } = new();
}

public class BulkCreateRowResult
{
    public Guid EmployeeId { get; set; }
    public string? EmployeeCode { get; set; }
    public string Status { get; set; } = BulkCreateRowStatuses.Skipped;
    public Guid? UserId { get; set; }
    public string? Username { get; set; }
    public string? Reason { get; set; }
}

public class EmployeeAccountInfoDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string? EmployeeStatus { get; set; }
    public string? WorkEmail { get; set; }
    public string? WorkPhone { get; set; }
    public Guid? UserId { get; set; }
    public string? Username { get; set; }
    public string? UserEmail { get; set; }
    public bool? IsUserActive { get; set; }
    public string? LockSource { get; set; }
}

public class SetWorkEmailRequest
{
    public string? WorkEmail { get; set; }
}

public class SetWorkPhoneRequest
{
    public string? WorkPhone { get; set; }
}
