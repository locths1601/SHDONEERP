using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Application.Modules.Identity.Services;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Infrastructure.Services;

public class AuthService : IAuthService
{
    private readonly IShdOneErpDbContext _context;
    private readonly IPasswordHasher _passwordHasher;
    private readonly ITokenService _tokenService;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ICurrentUser _currentUser;
    private readonly IConfiguration _configuration;
    private readonly IHttpContextAccessor? _http;

    public AuthService(
        IShdOneErpDbContext context,
        IPasswordHasher passwordHasher,
        ITokenService tokenService,
        IPermissionResolver permissionResolver,
        ICurrentUser currentUser,
        IConfiguration configuration,
        IHttpContextAccessor? http = null)
    {
        _http = http;
        _context = context;
        _passwordHasher = passwordHasher;
        _tokenService = tokenService;
        _permissionResolver = permissionResolver;
        _currentUser = currentUser;
        _configuration = configuration;
    }

    public async Task<Result<LoginResponse>> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default)
    {
        var identifier = request.UsernameOrEmail.Trim().ToLowerInvariant();

        var user = await _context.Users
            .Include(u => u.GroupMemberships)
                .ThenInclude(m => m.UserGroup)
            .FirstOrDefaultAsync(u => u.Username == identifier || u.Email == identifier, cancellationToken);

        if (user == null)
        {
            return Result<LoginResponse>.Fail("INVALID_CREDENTIALS", "Tài khoản hoặc mật khẩu không chính xác.");
        }

        if (!user.IsActive)
        {
            return Result<LoginResponse>.Fail("USER_INACTIVE", "Tài khoản người dùng đã bị khóa hoặc tạm ngưng.");
        }

        var now = DateTime.UtcNow;
        if (user.IsTemporarilyLockedOut(now))
        {
            return Result<LoginResponse>.Fail("ACCOUNT_TEMPORARILY_LOCKED", LockoutMessage(user.LockoutEndUtc!.Value, now));
        }

        if (!user.HasPassword)
        {
            return Result<LoginResponse>.Fail("PASSWORD_LOGIN_NOT_AVAILABLE", "Tài khoản này đăng nhập bằng SSO (Microsoft / Google), chưa có mật khẩu.");
        }

        var isPasswordValid = _passwordHasher.VerifyPassword(request.Password, user.PasswordHash);
        if (!isPasswordValid)
        {
            var lockedUntil = await RegisterFailedLoginAsync(user, now, cancellationToken);
            return lockedUntil is { } until
                ? Result<LoginResponse>.Fail("ACCOUNT_TEMPORARILY_LOCKED", LockoutMessage(until, now))
                : Result<LoginResponse>.Fail("INVALID_CREDENTIALS", "Tài khoản hoặc mật khẩu không chính xác.");
        }

        user.RegisterSuccessfulLogin(now);
        var response = await IssueTokensAsync(user, LoginMethods.Password, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);
        return Result<LoginResponse>.Ok(response, "Đăng nhập thành công.");
    }

    /// <summary>
    /// Đếm lần sai mật khẩu; trả thời điểm hết khóa tạm nếu vừa bị khóa. Trên SQL Server cập nhật nguyên tử
    /// (review 27/11 Important #4: nhiều request sai song song không được lách giới hạn do xung đột RowVersion);
    /// provider khác (test InMemory) dùng phương thức domain.
    /// </summary>
    private async Task<DateTime?> RegisterFailedLoginAsync(User user, DateTime now, CancellationToken cancellationToken)
    {
        if (!_context.Database.IsRelational())
        {
            user.RegisterFailedLogin(now);
            await _context.SaveChangesAsync(cancellationToken);
            return user.IsTemporarilyLockedOut(now) ? user.LockoutEndUtc : null;
        }

        var lockoutEnd = now.AddMinutes(User.LockoutMinutes);
        await _context.Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(s => s
            .SetProperty(u => u.LockoutEndUtc, u => u.FailedLoginCount + 1 >= User.MaxFailedLogins ? lockoutEnd : u.LockoutEndUtc)
            .SetProperty(u => u.FailedLoginCount, u => u.FailedLoginCount + 1 >= User.MaxFailedLogins ? 0 : u.FailedLoginCount + 1),
            cancellationToken);
        var end = await _context.Users.AsNoTracking().Where(u => u.Id == user.Id).Select(u => u.LockoutEndUtc).FirstOrDefaultAsync(cancellationToken);
        return end > now ? end : null;
    }

    private static string LockoutMessage(DateTime lockoutEndUtc, DateTime now)
    {
        var minutes = Math.Max(1, (int)Math.Ceiling((lockoutEndUtc - now).TotalMinutes));
        return $"Đăng nhập sai quá {User.MaxFailedLogins} lần. Vui lòng thử lại sau khoảng {minutes} phút.";
    }

    /// <summary>
    /// Phiên đăng nhập SSO cho tài khoản đã khớp (thiết kế §5.6): token như đăng nhập mật khẩu nhưng không mang
    /// pwd_change_required; không đụng bộ đếm sai mật khẩu.
    /// </summary>
    public async Task<Result<LoginResponse>> IssueSsoSessionAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
        if (user is null || !user.IsActive)
            return Result<LoginResponse>.Fail("USER_INACTIVE", "Tài khoản người dùng đã bị khóa hoặc tạm ngưng.");
        user.RecordLogin();
        var response = await IssueTokensAsync(user, LoginMethods.Sso, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);
        return Result<LoginResponse>.Ok(response, "Đăng nhập thành công.");
    }

    /// <summary>Cấp access token + refresh token mới (chưa SaveChanges). Phiên SSO không bị buộc đổi mật khẩu.</summary>
    private async Task<LoginResponse> IssueTokensAsync(User user, string loginMethod, CancellationToken cancellationToken)
    {
        var passwordChangeRequired = user.MustChangePassword && loginMethod != LoginMethods.Sso;
        var isAdmin = await _context.UserGroupMembers.AnyAsync(m => m.UserId == user.Id
            && m.UserGroup!.Code == "ADMINISTRATORS" && m.UserGroup.IsActive, cancellationToken);
        var effectiveGrants = await _permissionResolver.GetUserPermissionsAsync(user.Id, cancellationToken);
        var permissionCodes = effectiveGrants.Select(g => g.PermissionCode).Distinct().ToList();

        var accessToken = _tokenService.GenerateAccessToken(user.Id, user.Username, user.Email, permissionCodes, isAdmin, passwordChangeRequired);
        var rawRefreshToken = _tokenService.GenerateRefreshToken();
        _context.RefreshTokens.Add(new RefreshToken(user.Id, _tokenService.HashToken(rawRefreshToken), DateTime.UtcNow.AddDays(7), loginMethod));

        return new LoginResponse
        {
            AccessToken = accessToken,
            RefreshToken = rawRefreshToken,
            ExpiresInSeconds = 3600,
            User = new UserDto
            {
                Id = user.Id,
                Username = user.Username,
                Email = user.Email,
                FullName = user.FullName,
                MustChangePassword = passwordChangeRequired,
                IsAdmin = isAdmin,
                Permissions = permissionCodes
            }
        };
    }

    public async Task<Result<LoginResponse>> ChangePasswordAsync(ChangePasswordRequest request, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<LoginResponse>.Fail("UNAUTHORIZED", "Người dùng chưa đăng nhập.");

        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == _currentUser.UserId.Value, cancellationToken);
        if (user is null || !user.IsActive)
            return Result<LoginResponse>.Fail("UNAUTHORIZED", "Tài khoản không hợp lệ hoặc đã bị khóa.");

        if (user.HasPassword)
        {
            if (!_passwordHasher.VerifyPassword(request.CurrentPassword ?? string.Empty, user.PasswordHash))
                return Result<LoginResponse>.Fail("INVALID_CURRENT_PASSWORD", "Mật khẩu hiện tại không đúng.");
            if (_passwordHasher.VerifyPassword(request.NewPassword, user.PasswordHash))
                return Result<LoginResponse>.Fail("SAME_PASSWORD", "Mật khẩu mới phải khác mật khẩu hiện tại.");
        }

        user.SetPassword(_passwordHasher.HashPassword(request.NewPassword));
        await ShdOneErp.Application.Modules.Identity.Accounts.UserAccountLockService.RevokeAllAsync(_context, user.Id, cancellationToken);
        var response = await IssueTokensAsync(user, LoginMethods.Password, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);
        return Result<LoginResponse>.Ok(response, "Đã đổi mật khẩu.");
    }

    public async Task<Result<LoginResponse>> RefreshTokenAsync(RefreshTokenRequest request, CancellationToken cancellationToken = default)
    {
        var tokenHash = _tokenService.HashToken(request.RefreshToken);

        var existingToken = await _context.RefreshTokens
            .Include(t => t.User)
                .ThenInclude(u => u!.GroupMemberships)
                    .ThenInclude(m => m.UserGroup)
            .FirstOrDefaultAsync(t => t.TokenHash == tokenHash, cancellationToken);

        if (existingToken == null || !existingToken.IsActive || existingToken.User == null || !existingToken.User.IsActive)
        {
            return Result<LoginResponse>.Fail("INVALID_REFRESH_TOKEN", "Phiên làm việc không hợp lệ hoặc đã hết hạn.");
        }

        var user = existingToken.User;
        var isAdmin = user.GroupMemberships.Any(m => m.UserGroup != null && m.UserGroup.Code == "ADMINISTRATORS" && m.UserGroup.IsActive);

        var effectiveGrants = await _permissionResolver.GetUserPermissionsAsync(user.Id, cancellationToken);
        var permissionCodes = effectiveGrants.Select(g => g.PermissionCode).Distinct().ToList();

        // Phiên SSO giữ nguyên loại khi làm mới — không gắn pwd_change_required (thiết kế §5.6)
        var loginMethod = existingToken.IsSsoSession ? LoginMethods.Sso : LoginMethods.Password;
        var passwordChangeRequired = user.MustChangePassword && loginMethod != LoginMethods.Sso;
        var newAccessToken = _tokenService.GenerateAccessToken(user.Id, user.Username, user.Email, permissionCodes, isAdmin, passwordChangeRequired);
        var newRawRefreshToken = _tokenService.GenerateRefreshToken();
        var newRefreshTokenHash = _tokenService.HashToken(newRawRefreshToken);

        existingToken.Revoke(newRefreshTokenHash);

        var newRefreshTokenEntity = new RefreshToken(
            user.Id,
            newRefreshTokenHash,
            DateTime.UtcNow.AddDays(7),
            loginMethod);

        _context.RefreshTokens.Add(newRefreshTokenEntity);
        await _context.SaveChangesAsync(cancellationToken);

        var response = new LoginResponse
        {
            AccessToken = newAccessToken,
            RefreshToken = newRawRefreshToken,
            ExpiresInSeconds = 3600,
            User = new UserDto
            {
                Id = user.Id,
                Username = user.Username,
                Email = user.Email,
                FullName = user.FullName,
                MustChangePassword = passwordChangeRequired,
                IsAdmin = isAdmin,
                Permissions = permissionCodes
            }
        };

        return Result<LoginResponse>.Ok(response, "Làm mới phiên làm việc thành công.");
    }

    public async Task<Result> RevokeTokenAsync(RevokeTokenRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken))
        {
            return Result.Ok("Không có token cần thu hồi.");
        }

        var tokenHash = _tokenService.HashToken(request.RefreshToken);
        var existingToken = await _context.RefreshTokens
            .FirstOrDefaultAsync(t => t.TokenHash == tokenHash, cancellationToken);

        if (existingToken != null && existingToken.IsActive)
        {
            existingToken.Revoke();
            await _context.SaveChangesAsync(cancellationToken);
        }

        return Result.Ok("Đã thu hồi phiên làm việc và đăng xuất an toàn.");
    }

    public async Task<Result<UserDto>> BootstrapAdminAsync(BootstrapAdminRequest request, CancellationToken cancellationToken = default)
    {
        var configuredSecret = _configuration["Bootstrap:Secret"] 
            ?? Environment.GetEnvironmentVariable("BOOTSTRAP_SECRET");

        var adminGroup = await _context.UserGroups
            .FirstOrDefaultAsync(g => g.Code == "ADMINISTRATORS" && g.IsActive, cancellationToken);

        var hasAdmin = adminGroup != null && await _context.UserGroupMembers
            .AnyAsync(m => m.UserGroupId == adminGroup.Id, cancellationToken);

        if (hasAdmin)
        {
            var isSecretValid = !string.IsNullOrWhiteSpace(configuredSecret) 
                && string.Equals(request.BootstrapSecret, configuredSecret, StringComparison.Ordinal);

            if (!isSecretValid)
            {
                return Result<UserDto>.Fail(
                    "BOOTSTRAP_FORBIDDEN",
                    "Hệ thống đã có quản trị viên. Khởi tạo lại yêu cầu cấu hình Bootstrap Secret hợp lệ.");
            }
        }

        var normalizedUsername = request.AdminUsername.Trim().ToLowerInvariant();
        var normalizedEmail = request.AdminEmail.Trim().ToLowerInvariant();

        var userExists = await _context.Users
            .AnyAsync(u => u.Username == normalizedUsername || u.Email == normalizedEmail, cancellationToken);

        if (userExists)
        {
            return Result<UserDto>.Fail(
                "DUPLICATE_USER",
                $"Tài khoản với tên đăng nhập '{normalizedUsername}' hoặc email '{normalizedEmail}' đã tồn tại.");
        }

        if (adminGroup == null)
        {
            adminGroup = new UserGroup("ADMINISTRATORS", "Quản trị viên toàn hệ thống", "Nhóm quản trị tối cao", ScopeType.Global, isSystem: true);
            _context.UserGroups.Add(adminGroup);
            await _context.SaveChangesAsync(cancellationToken);
        }

        var passwordHash = _passwordHasher.HashPassword(request.Password);
        var adminUser = new User(
            normalizedUsername,
            normalizedEmail,
            passwordHash,
            request.FullName,
            mustChangePassword: true);

        _context.Users.Add(adminUser);

        var membership = new UserGroupMember(adminUser.Id, adminGroup.Id);
        _context.UserGroupMembers.Add(membership);

        await _context.SaveChangesAsync(cancellationToken);

        var dto = new UserDto
        {
            Id = adminUser.Id,
            Username = adminUser.Username,
            Email = adminUser.Email,
            FullName = adminUser.FullName,
            MustChangePassword = adminUser.MustChangePassword,
            IsAdmin = true,
            Permissions = new List<string> { "*" }
        };

        return Result<UserDto>.Ok(dto, "Khởi tạo tài khoản quản trị hệ thống thành công (Bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên).");
    }

    public async Task<Result<UserDto>> GetCurrentUserProfileAsync(CancellationToken cancellationToken = default)
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.UserId.HasValue)
        {
            return Result<UserDto>.Fail("UNAUTHORIZED", "Người dùng chưa đăng nhập.");
        }

        var userId = _currentUser.UserId.Value;
        var user = await _context.Users
            .Include(u => u.GroupMemberships)
                .ThenInclude(m => m.UserGroup)
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user == null)
        {
            return Result<UserDto>.Fail("USER_NOT_FOUND", "Không tìm thấy thông tin người dùng.");
        }

        var isAdmin = user.GroupMemberships.Any(m => m.UserGroup != null && m.UserGroup.Code == "ADMINISTRATORS" && m.UserGroup.IsActive);
        var effectiveGrants = await _permissionResolver.GetUserPermissionsAsync(userId, cancellationToken);

        var dto = new UserDto
        {
            Id = user.Id,
            Username = user.Username,
            Email = user.Email,
            FullName = user.FullName,
            MustChangePassword = user.MustChangePassword && SessionRequiresPasswordChange(),
            IsAdmin = isAdmin,
            Permissions = effectiveGrants.Select(g => g.PermissionCode).Distinct().ToList()
        };

        return Result<UserDto>.Ok(dto);
    }

    /// <summary>Phiên hiện tại (theo claim của access token) có bị buộc đổi mật khẩu không. Không có HTTP context → theo cờ DB.</summary>
    private bool SessionRequiresPasswordChange()
    {
        var principal = _http?.HttpContext?.User;
        if (principal?.Identity?.IsAuthenticated != true) return true;
        return string.Equals(principal.FindFirst("pwd_change_required")?.Value, "true", StringComparison.OrdinalIgnoreCase);
    }
}
