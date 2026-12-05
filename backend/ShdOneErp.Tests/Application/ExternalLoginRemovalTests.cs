using FluentAssertions;
using ShdOneErp.Domain.Entities.Identity;
using Xunit;
using Fixture = ShdOneErp.Tests.Application.UserAccountServiceTests.Fixture;

namespace ShdOneErp.Tests.Application;

/// <summary>Đợt 3 SSO — gỡ liên kết đăng nhập (identity.user.manage; liên kết của admin chỉ admin gỡ).</summary>
public class ExternalLoginRemovalTests
{
    private static UserExternalLogin Link(Fixture f, Guid userId)
    {
        var link = new UserExternalLogin(userId, SsoProviders.Google, "sub-" + userId, null, DateTime.UtcNow);
        f.Db.UserExternalLogins.Add(link);
        f.Db.SaveChanges();
        return link;
    }

    [Fact]
    public async Task Manager_RemovesRegularUsersLink()
    {
        var f = new Fixture();
        var user = f.AddUser("nv");
        var link = Link(f, user.Id);
        var manager = f.AddUser("quanly");
        f.ActAs(manager.Id, "identity.user.manage");

        var result = await f.Service().RemoveExternalLoginAsync(user.Id, link.Id);

        result.Success.Should().BeTrue(result.Message);
        f.Db.UserExternalLogins.Should().BeEmpty();
    }

    /// <summary>Review đợt 3 Important 2: gỡ liên kết phải cắt các phiên SSO đã mở bằng liên kết đó.</summary>
    [Fact]
    public async Task Remove_RevokesSsoRefreshTokens_KeepsPasswordSessions()
    {
        var f = new Fixture();
        var user = f.AddUser("nv");
        var link = Link(f, user.Id);
        f.Db.RefreshTokens.AddRange(
            new RefreshToken(user.Id, "sso", DateTime.UtcNow.AddDays(7), LoginMethods.Sso),
            new RefreshToken(user.Id, "pwd", DateTime.UtcNow.AddDays(7), LoginMethods.Password));
        f.Db.SaveChanges();

        (await f.Service().RemoveExternalLoginAsync(user.Id, link.Id)).Success.Should().BeTrue();

        f.Db.RefreshTokens.Single(t => t.TokenHash == "sso").RevokedAtUtc.Should().NotBeNull();
        f.Db.RefreshTokens.Single(t => t.TokenHash == "pwd").RevokedAtUtc.Should().BeNull();
        f.Cache.Verify(c => c.InvalidateUser(user.Id), Moq.Times.AtLeastOnce());
    }

    [Fact]
    public async Task NonAdminManager_CannotRemoveAdminsLink_AndWithoutManage_Forbidden()
    {
        var f = new Fixture();
        var adminLink = Link(f, f.Admin.Id);
        var user = f.AddUser("nv");
        var userLink = Link(f, user.Id);
        var manager = f.AddUser("quanly");

        f.ActAs(manager.Id, "identity.user.manage");
        (await f.Service().RemoveExternalLoginAsync(f.Admin.Id, adminLink.Id)).ErrorCode.Should().Be("FORBIDDEN");

        f.ActAs(manager.Id, "identity.user.view");
        (await f.Service().RemoveExternalLoginAsync(user.Id, userLink.Id)).ErrorCode.Should().Be("FORBIDDEN");

        // Liên kết phải thuộc đúng tài khoản trên URL
        f.ActAs(f.Admin.Id);
        (await f.Service().RemoveExternalLoginAsync(user.Id, adminLink.Id)).ErrorCode.Should().Be("NOT_FOUND");
        f.Db.UserExternalLogins.Should().HaveCount(2);

        (await f.Service().RemoveExternalLoginAsync(f.Admin.Id, adminLink.Id)).Success.Should().BeTrue();
    }
}
