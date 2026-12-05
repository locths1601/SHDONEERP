using System.Security.Claims;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using ShdOneErp.Api.Authorization;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>Phiên có claim pwd_change_required chỉ được gọi các API đổi mật khẩu / hồ sơ / đăng xuất.</summary>
public class PasswordChangeRequiredMiddlewareTests
{
    private static async Task<(int Status, bool NextCalled, string Body)> Run(string path, bool withClaim)
    {
        var nextCalled = false;
        var middleware = new PasswordChangeRequiredMiddleware(_ => { nextCalled = true; return Task.CompletedTask; });
        var context = new DefaultHttpContext();
        context.Request.Path = path;
        context.Response.Body = new MemoryStream();
        var claims = new List<Claim> { new("sub", Guid.NewGuid().ToString()) };
        if (withClaim) claims.Add(new Claim(PasswordChangeRequiredMiddleware.ClaimType, "true"));
        context.User = new ClaimsPrincipal(new ClaimsIdentity(claims, "Bearer"));

        await middleware.InvokeAsync(context);

        context.Response.Body.Position = 0;
        var body = await new StreamReader(context.Response.Body).ReadToEndAsync();
        return (context.Response.StatusCode, nextCalled, body);
    }

    [Fact]
    public async Task Blocked_WhenClaimPresent_OnBusinessPath()
    {
        var (status, next, body) = await Run("/api/v1/hrm/employees", withClaim: true);

        status.Should().Be(StatusCodes.Status403Forbidden);
        next.Should().BeFalse();
        JsonDocument.Parse(body).RootElement.GetProperty("error").GetProperty("code").GetString().Should().Be("PASSWORD_CHANGE_REQUIRED");
    }

    [Theory]
    [InlineData("/api/v1/auth/change-password")]
    [InlineData("/api/v1/auth/me")]
    [InlineData("/api/v1/auth/logout")]
    [InlineData("/api/v1/auth/refresh-token")]
    [InlineData("/api/v1/auth/login")]      // token cũ còn trong trình duyệt không được chặn đăng nhập lại
    [InlineData("/api/v1/auth/bootstrap")]
    [InlineData("/api/v1/auth/sso/exchange")] // token cũ không chặn đổi mã SSO
    [InlineData("/api/v1/auth/sso/providers")]
    public async Task Allowed_OnAllowlistedPath(string path)
    {
        var (_, next, _) = await Run(path, withClaim: true);
        next.Should().BeTrue();
    }

    [Fact]
    public async Task Allowed_WhenNoClaim()
    {
        var (_, next, _) = await Run("/api/v1/hrm/employees", withClaim: false);
        next.Should().BeTrue();
    }
}
