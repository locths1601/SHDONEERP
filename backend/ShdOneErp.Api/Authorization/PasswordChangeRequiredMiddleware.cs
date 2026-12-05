using System.Diagnostics;

namespace ShdOneErp.Api.Authorization;

/// <summary>
/// Thực thi "bắt buộc đổi mật khẩu" ở backend (thiết kế 2026-11-27 §5.3): token mang claim
/// <c>pwd_change_required=true</c> chỉ được gọi các API đổi mật khẩu / hồ sơ / đăng xuất / làm mới phiên.
/// Mọi API khác trả 403 <c>PASSWORD_CHANGE_REQUIRED</c>.
/// </summary>
public class PasswordChangeRequiredMiddleware
{
    public const string ClaimType = "pwd_change_required";

    private static readonly string[] AllowedPaths =
    {
        "/api/v1/auth/me",
        "/api/v1/auth/change-password",
        "/api/v1/auth/logout",
        "/api/v1/auth/refresh-token",
        // Endpoint ẩn danh: token cũ còn trong trình duyệt không được chặn đăng nhập lại
        "/api/v1/auth/login",
        "/api/v1/auth/bootstrap",
        "/api/v1/auth/sso/providers",
        "/api/v1/auth/sso/exchange",
    };

    private readonly RequestDelegate _next;

    public PasswordChangeRequiredMiddleware(RequestDelegate next) => _next = next;

    public async Task InvokeAsync(HttpContext context)
    {
        var mustChange = context.User.Identity?.IsAuthenticated == true
            && string.Equals(context.User.FindFirst(ClaimType)?.Value, "true", StringComparison.OrdinalIgnoreCase);

        if (mustChange && !AllowedPaths.Any(p => context.Request.Path.Equals(p, StringComparison.OrdinalIgnoreCase)))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(new
            {
                success = false,
                error = new { code = "PASSWORD_CHANGE_REQUIRED", message = "Bạn cần đổi mật khẩu trước khi tiếp tục sử dụng hệ thống." },
                traceId = Activity.Current?.Id ?? context.TraceIdentifier,
            });
            return;
        }

        await _next(context);
    }
}
