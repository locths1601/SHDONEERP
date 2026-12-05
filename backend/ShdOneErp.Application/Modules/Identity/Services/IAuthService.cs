using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Application.Modules.Identity.Services;

public interface IAuthService
{
    Task<Result<LoginResponse>> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default);
    Task<Result<LoginResponse>> RefreshTokenAsync(RefreshTokenRequest request, CancellationToken cancellationToken = default);
    Task<Result> RevokeTokenAsync(RevokeTokenRequest request, CancellationToken cancellationToken = default);
    Task<Result<UserDto>> BootstrapAdminAsync(BootstrapAdminRequest request, CancellationToken cancellationToken = default);
    Task<Result<UserDto>> GetCurrentUserProfileAsync(CancellationToken cancellationToken = default);
    /// <summary>Người dùng tự đổi mật khẩu; cấp token mới, thu hồi mọi refresh token cũ.</summary>
    /// <summary>Cấp phiên cho tài khoản đã khớp SSO (không buộc đổi mật khẩu).</summary>
    Task<Result<LoginResponse>> IssueSsoSessionAsync(Guid userId, CancellationToken cancellationToken = default);
    Task<Result<LoginResponse>> ChangePasswordAsync(ChangePasswordRequest request, CancellationToken cancellationToken = default);
}
