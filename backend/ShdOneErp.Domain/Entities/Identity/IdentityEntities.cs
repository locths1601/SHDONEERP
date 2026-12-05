using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Domain.Entities.Identity;

/// <summary>Nguồn khóa tài khoản: admin khóa tay, hoặc HRM khóa khi nghỉ việc.</summary>
public static class UserLockSources
{
    public const string Admin = "Admin";
    public const string Hrm = "Hrm";
}

/// <summary>Nhà cung cấp SSO được hỗ trợ (thiết kế §5.6).</summary>
public static class SsoProviders
{
    public const string Microsoft = "Microsoft";
    public const string Google = "Google";
    public static readonly IReadOnlyList<string> All = new[] { Microsoft, Google };
    public static bool IsKnown(string? provider) => provider is Microsoft or Google;
    /// <summary>Chuẩn hóa tên trên URL (không phân biệt hoa thường) → tên chuẩn, null nếu không hỗ trợ.</summary>
    public static string? Normalize(string? provider) =>
        All.FirstOrDefault(p => string.Equals(p, provider, StringComparison.OrdinalIgnoreCase));
}

/// <summary>Cách phiên đăng nhập được tạo — phiên SSO không bị buộc đổi mật khẩu.</summary>
public static class LoginMethods
{
    public const string Password = "Password";
    public const string Sso = "Sso";
}

public class User : BaseEntity
{
    /// <summary>Số lần đăng nhập sai liên tiếp trước khi khóa tạm.</summary>
    public const int MaxFailedLogins = 5;
    /// <summary>Thời gian khóa tạm sau khi sai quá số lần cho phép.</summary>
    public const int LockoutMinutes = 15;

    public string Username { get; private set; } = string.Empty;
    public string Email { get; private set; } = string.Empty;
    public string PasswordHash { get; private set; } = string.Empty;
    public string FullName { get; private set; } = string.Empty;
    public string? PhoneNumber { get; private set; }
    public bool IsActive { get; private set; } = true;
    public bool MustChangePassword { get; private set; } = false;
    public DateTime? LastLoginAtUtc { get; private set; }
    public DateTime? LockedAtUtc { get; private set; }
    public string? LockReason { get; private set; }
    public string? LockSource { get; private set; }
    public DateTime? PasswordChangedAtUtc { get; private set; }
    public int FailedLoginCount { get; private set; }
    public DateTime? LockoutEndUtc { get; private set; }
    public Guid? CreatedByUserId { get; private set; }

    /// <summary>Tài khoản có mật khẩu (rỗng = chỉ đăng nhập SSO).</summary>
    public bool HasPassword => !string.IsNullOrEmpty(PasswordHash);

    // Navigation collections
    public ICollection<UserGroupMember> GroupMemberships { get; private set; } = new List<UserGroupMember>();
    public ICollection<RefreshToken> RefreshTokens { get; private set; } = new List<RefreshToken>();

    private User() { } // For EF Core

    public User(string username, string email, string passwordHash, string fullName, string? phoneNumber = null, bool mustChangePassword = false)
    {
        if (string.IsNullOrWhiteSpace(username))
            throw new BusinessRuleViolationException("INVALID_USERNAME", "Tên đăng nhập không được để trống.");
        if (string.IsNullOrWhiteSpace(email))
            throw new BusinessRuleViolationException("INVALID_EMAIL", "Email không được để trống.");

        Username = username.Trim().ToLowerInvariant();
        Email = email.Trim().ToLowerInvariant();
        PasswordHash = passwordHash;
        FullName = fullName.Trim();
        PhoneNumber = phoneNumber?.Trim();
        MustChangePassword = mustChangePassword;
    }

    public void UpdateProfile(string fullName, string? phoneNumber)
    {
        FullName = fullName.Trim();
        PhoneNumber = phoneNumber?.Trim();
        MarkUpdated();
    }

    public void SetPassword(string newPasswordHash)
    {
        PasswordHash = newPasswordHash;
        MustChangePassword = false;
        PasswordChangedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    /// <summary>Mật khẩu tạm do admin đặt lại — bắt buộc đổi ở lần đăng nhập kế tiếp.</summary>
    public void SetTemporaryPassword(string passwordHash, DateTime nowUtc)
    {
        PasswordHash = passwordHash;
        MustChangePassword = true;
        PasswordChangedAtUtc = nowUtc;
        FailedLoginCount = 0;
        LockoutEndUtc = null;
        MarkUpdated();
    }

    public void UpdateAccount(string email, string fullName, string? phoneNumber)
    {
        if (string.IsNullOrWhiteSpace(email))
            throw new BusinessRuleViolationException("INVALID_EMAIL", "Email không được để trống.");
        Email = email.Trim().ToLowerInvariant();
        FullName = fullName.Trim();
        PhoneNumber = string.IsNullOrWhiteSpace(phoneNumber) ? null : phoneNumber.Trim();
        MarkUpdated();
    }

    public void SetCreatedBy(Guid? userId) => CreatedByUserId = userId;

    public void RecordLogin()
    {
        LastLoginAtUtc = DateTime.UtcNow;
    }

    public bool IsTemporarilyLockedOut(DateTime nowUtc) => LockoutEndUtc.HasValue && LockoutEndUtc.Value > nowUtc;

    public void RegisterFailedLogin(DateTime nowUtc)
    {
        FailedLoginCount++;
        if (FailedLoginCount >= MaxFailedLogins)
        {
            LockoutEndUtc = nowUtc.AddMinutes(LockoutMinutes);
            FailedLoginCount = 0;
        }
    }

    public void RegisterSuccessfulLogin(DateTime nowUtc)
    {
        FailedLoginCount = 0;
        LockoutEndUtc = null;
        LastLoginAtUtc = nowUtc;
    }

    /// <summary>Khóa tài khoản (IsActive = 0) kèm nguồn / lý do để hiển thị và để HRM không mở nhầm khóa của admin.</summary>
    public void Lock(string reason, string source, DateTime nowUtc)
    {
        IsActive = false;
        LockedAtUtc = nowUtc;
        LockReason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
        LockSource = source;
        MarkUpdated();
    }

    /// <summary>Mở khóa. Nguồn HRM không được mở tài khoản do admin khóa → trả false, không đổi gì.</summary>
    public bool Unlock(string source)
    {
        if (source == UserLockSources.Hrm && LockSource == UserLockSources.Admin)
            return false;
        IsActive = true;
        LockedAtUtc = null;
        LockReason = null;
        LockSource = null;
        FailedLoginCount = 0;
        LockoutEndUtc = null;
        MarkUpdated();
        return true;
    }

    public void SetActive(bool isActive)
    {
        IsActive = isActive;
        MarkUpdated();
    }
}

public class UserGroup : BaseEntity
{
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public ScopeType ScopeType { get; private set; } = ScopeType.Global;
    public bool IsSystem { get; private set; } = false;
    public bool IsActive { get; private set; } = true;

    public ICollection<UserGroupPermission> GroupPermissions { get; private set; } = new List<UserGroupPermission>();
    public ICollection<UserGroupMember> Members { get; private set; } = new List<UserGroupMember>();

    private UserGroup() { }

    public UserGroup(string code, string name, string? description, ScopeType scopeType, bool isSystem = false)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("INVALID_GROUP_CODE", "Mã nhóm không được để trống.");
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_GROUP_NAME", "Tên nhóm không được để trống.");

        Code = code.Trim().ToUpperInvariant();
        Name = name.Trim();
        Description = description?.Trim();
        ScopeType = scopeType;
        IsSystem = isSystem;
    }

    public void UpdateDetails(string name, string? description, bool isActive)
    {
        if (IsSystem && !isActive)
            throw new BusinessRuleViolationException("CANNOT_DEACTIVATE_SYSTEM_GROUP", "Không thể vô hiệu hóa nhóm người dùng thuộc hệ thống.");

        Name = name.Trim();
        Description = description?.Trim();
        IsActive = isActive;
        MarkUpdated();
    }
}

public class Permission
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string Module { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    public ICollection<UserGroupPermission> GroupPermissions { get; private set; } = new List<UserGroupPermission>();

    private Permission() { }

    public Permission(string code, string name, string module, string? description = null)
    {
        Code = code.Trim().ToLowerInvariant();
        Name = name.Trim();
        Module = module.Trim();
        Description = description?.Trim();
    }
}

public class UserGroupPermission
{
    public Guid UserGroupId { get; private set; }
    public UserGroup? UserGroup { get; private set; }

    public Guid PermissionId { get; private set; }
    public Permission? Permission { get; private set; }

    public DateTime GrantedAtUtc { get; private set; } = DateTime.UtcNow;

    private UserGroupPermission() { }

    public UserGroupPermission(Guid userGroupId, Guid permissionId)
    {
        UserGroupId = userGroupId;
        PermissionId = permissionId;
    }
}

public class UserGroupMember
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid UserId { get; private set; }
    public User? User { get; private set; }

    public Guid UserGroupId { get; private set; }
    public UserGroup? UserGroup { get; private set; }

    public Guid? ScopeLegalEntityId { get; private set; }
    public Guid? ScopeBusinessUnitId { get; private set; }
    public Guid? ScopeBranchId { get; private set; }

    public DateTime AssignedAtUtc { get; private set; } = DateTime.UtcNow;

    private UserGroupMember() { }

    public UserGroupMember(Guid userId, Guid userGroupId, Guid? scopeLegalEntityId = null, Guid? scopeBusinessUnitId = null, Guid? scopeBranchId = null)
    {
        UserId = userId;
        UserGroupId = userGroupId;
        ScopeLegalEntityId = scopeLegalEntityId;
        ScopeBusinessUnitId = scopeBusinessUnitId;
        ScopeBranchId = scopeBranchId;
    }
}

public class RefreshToken
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid UserId { get; private set; }
    public User? User { get; private set; }
    public string TokenHash { get; private set; } = string.Empty;
    public DateTime ExpiresAtUtc { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? RevokedAtUtc { get; private set; }
    public string? ReplacedByTokenHash { get; private set; }
    /// <summary>Password | Sso. Null (token cũ trước đợt 3) coi như Password.</summary>
    public string? LoginMethod { get; private set; }

    public bool IsActive => RevokedAtUtc == null && DateTime.UtcNow < ExpiresAtUtc;
    public bool IsSsoSession => LoginMethod == LoginMethods.Sso;

    private RefreshToken() { }

    public RefreshToken(Guid userId, string tokenHash, DateTime expiresAtUtc, string loginMethod = LoginMethods.Password)
    {
        UserId = userId;
        TokenHash = tokenHash;
        ExpiresAtUtc = expiresAtUtc;
        LoginMethod = loginMethod;
    }

    public void Revoke(string? replacedByTokenHash = null)
    {
        RevokedAtUtc = DateTime.UtcNow;
        ReplacedByTokenHash = replacedByTokenHash;
    }
}

/// <summary>
/// Liên kết tài khoản với định danh của nhà cung cấp SSO. Subject: Microsoft "tid:oid", Google "sub".
/// Unique (Provider, ProviderSubject).
/// </summary>
public class UserExternalLogin
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid UserId { get; private set; }
    public User? User { get; private set; }
    public string Provider { get; private set; } = string.Empty;
    public string ProviderSubject { get; private set; } = string.Empty;
    public string? EmailAtLink { get; private set; }
    public DateTime LinkedAtUtc { get; private set; }
    public DateTime? LastUsedAtUtc { get; private set; }

    private UserExternalLogin() { }

    public UserExternalLogin(Guid userId, string provider, string providerSubject, string? emailAtLink, DateTime nowUtc)
    {
        if (!SsoProviders.IsKnown(provider) || string.IsNullOrWhiteSpace(providerSubject))
            throw new BusinessRuleViolationException("INVALID_SSO_PROVIDER", "Nhà cung cấp SSO hoặc định danh không hợp lệ.");
        UserId = userId;
        Provider = provider;
        ProviderSubject = providerSubject.Trim();
        EmailAtLink = string.IsNullOrWhiteSpace(emailAtLink) ? null : emailAtLink.Trim().ToLowerInvariant();
        LinkedAtUtc = nowUtc;
    }

    public void MarkUsed(DateTime nowUtc) => LastUsedAtUtc = nowUtc;
}
