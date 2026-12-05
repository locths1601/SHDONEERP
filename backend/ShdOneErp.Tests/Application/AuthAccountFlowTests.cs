using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Application.Modules.Identity.Validators;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Infrastructure.Authentication;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Đăng nhập (khóa tạm, tài khoản chỉ SSO, cờ bắt buộc đổi mật khẩu) và đổi mật khẩu.</summary>
public class AuthAccountFlowTests
{
    private const string OldPassword = "Old@Password1!";
    private const string NewPassword = "New@Password2#";

    private sealed class Fixture
    {
        public ShdOneErpDbContext Db { get; } = new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        public PasswordHasher Hasher { get; } = new();
        public Mock<ITokenService> Tokens { get; } = new();
        public Mock<IPermissionResolver> Permissions { get; } = new();
        public Mock<ICurrentUser> Current { get; } = new();
        public bool? LastPasswordChangeClaim { get; private set; }

        public Fixture()
        {
            Tokens.Setup(t => t.GenerateAccessToken(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<IEnumerable<string>>(), It.IsAny<bool>(), It.IsAny<bool>()))
                .Callback((Guid _, string _, string _, IEnumerable<string> _, bool _, bool pwd) => LastPasswordChangeClaim = pwd)
                .Returns("access");
            Tokens.Setup(t => t.GenerateRefreshToken()).Returns(() => Guid.NewGuid().ToString());
            Tokens.Setup(t => t.HashToken(It.IsAny<string>())).Returns((string s) => "h:" + s);
            Permissions.Setup(p => p.GetUserPermissionsAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(new List<EffectivePermissionDto>());
        }

        public AuthService Service() => new(Db, Hasher, Tokens.Object, Permissions.Object, Current.Object, new ConfigurationBuilder().Build());

        public User AddUser(string username, string? password = OldPassword, bool mustChange = false)
        {
            var user = new User(username, $"{username}@test.local", password is null ? string.Empty : Hasher.HashPassword(password), username, mustChangePassword: mustChange);
            Db.Users.Add(user);
            Db.SaveChanges();
            Current.Setup(c => c.UserId).Returns(user.Id);
            Current.Setup(c => c.IsAuthenticated).Returns(true);
            return user;
        }
    }

    [Fact]
    public async Task Login_FiveWrongPasswords_TemporarilyLocked()
    {
        var f = new Fixture();
        f.AddUser("nv.sai");
        for (var i = 0; i < User.MaxFailedLogins - 1; i++)
            (await f.Service().LoginAsync(new LoginRequest { UsernameOrEmail = "nv.sai", Password = "Sai@Password9!" })).ErrorCode.Should().Be("INVALID_CREDENTIALS");
        (await f.Service().LoginAsync(new LoginRequest { UsernameOrEmail = "nv.sai", Password = "Sai@Password9!" })).ErrorCode.Should().Be("ACCOUNT_TEMPORARILY_LOCKED");

        var result = await f.Service().LoginAsync(new LoginRequest { UsernameOrEmail = "nv.sai", Password = OldPassword });

        result.ErrorCode.Should().Be("ACCOUNT_TEMPORARILY_LOCKED");
    }

    [Fact]
    public async Task Login_Success_ResetsFailedCount()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.dung");
        await f.Service().LoginAsync(new LoginRequest { UsernameOrEmail = "nv.dung", Password = "Sai@Password9!" });

        (await f.Service().LoginAsync(new LoginRequest { UsernameOrEmail = "nv.dung", Password = OldPassword })).Success.Should().BeTrue();

        (await f.Db.Users.SingleAsync(u => u.Id == user.Id)).FailedLoginCount.Should().Be(0);
    }

    [Fact]
    public async Task Login_UserWithoutPassword_Refused()
    {
        var f = new Fixture();
        f.AddUser("nv.sso", password: null);

        var result = await f.Service().LoginAsync(new LoginRequest { UsernameOrEmail = "nv.sso", Password = "Bat@KyMatKhau1" });

        result.ErrorCode.Should().Be("PASSWORD_LOGIN_NOT_AVAILABLE");
    }

    [Fact]
    public async Task Login_MustChange_TokenHasClaim()
    {
        var f = new Fixture();
        f.AddUser("nv.moi", mustChange: true);

        var result = await f.Service().LoginAsync(new LoginRequest { UsernameOrEmail = "nv.moi", Password = OldPassword });

        result.Success.Should().BeTrue();
        result.Data!.User.MustChangePassword.Should().BeTrue();
        f.LastPasswordChangeClaim.Should().BeTrue();
    }

    [Fact]
    public async Task ChangePassword_WrongCurrent_Fails()
    {
        var f = new Fixture();
        f.AddUser("nv.doi");

        var result = await f.Service().ChangePasswordAsync(new ChangePasswordRequest { CurrentPassword = "Sai@Password9!", NewPassword = NewPassword });

        result.ErrorCode.Should().Be("INVALID_CURRENT_PASSWORD");
    }

    [Fact]
    public void ChangePassword_Weak_FailsValidation()
    {
        var validator = new ChangePasswordRequestValidator();
        validator.Validate(new ChangePasswordRequest { CurrentPassword = OldPassword, NewPassword = "yeu" }).IsValid.Should().BeFalse();
        validator.Validate(new ChangePasswordRequest { CurrentPassword = OldPassword, NewPassword = OldPassword }).IsValid.Should().BeFalse();
        validator.Validate(new ChangePasswordRequest { CurrentPassword = OldPassword, NewPassword = NewPassword }).IsValid.Should().BeTrue();
    }

    [Fact]
    public async Task ChangePassword_ClearsFlag_RevokesOtherTokens()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.batbuoc", mustChange: true);
        f.Db.RefreshTokens.Add(new RefreshToken(user.Id, "h:cu", DateTime.UtcNow.AddDays(1)));
        await f.Db.SaveChangesAsync();

        var result = await f.Service().ChangePasswordAsync(new ChangePasswordRequest { CurrentPassword = OldPassword, NewPassword = NewPassword });

        result.Success.Should().BeTrue(result.Message);
        result.Data!.User.MustChangePassword.Should().BeFalse();
        f.LastPasswordChangeClaim.Should().BeFalse();
        var saved = await f.Db.Users.SingleAsync(u => u.Id == user.Id);
        saved.MustChangePassword.Should().BeFalse();
        f.Hasher.VerifyPassword(NewPassword, saved.PasswordHash).Should().BeTrue();
        (await f.Db.RefreshTokens.SingleAsync(t => t.TokenHash == "h:cu")).RevokedAtUtc.Should().NotBeNull();
        (await f.Db.RefreshTokens.CountAsync(t => t.UserId == user.Id && t.RevokedAtUtc == null)).Should().Be(1);
    }

    [Fact]
    public async Task ChangePassword_SsoOnlyAccount_SetsFirstPassword()
    {
        var f = new Fixture();
        f.AddUser("nv.sso2", password: null);

        var result = await f.Service().ChangePasswordAsync(new ChangePasswordRequest { CurrentPassword = "", NewPassword = NewPassword });

        result.Success.Should().BeTrue(result.Message);
    }

    // ===== Đợt 3 SSO: phiên SSO không bị buộc đổi mật khẩu (thiết kế §5.6, Review Focus 5) =====

    [Fact]
    public async Task SsoSession_UserMustChangePassword_NoClaim_EvenAfterRefresh()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.sso.moi", mustChange: true);

        var result = await f.Service().IssueSsoSessionAsync(user.Id);

        result.Success.Should().BeTrue(result.Message);
        result.Data!.User.MustChangePassword.Should().BeFalse();
        f.LastPasswordChangeClaim.Should().BeFalse();
        (await f.Db.RefreshTokens.SingleAsync()).LoginMethod.Should().Be(LoginMethods.Sso);

        var refreshed = await f.Service().RefreshTokenAsync(new RefreshTokenRequest { RefreshToken = result.Data.RefreshToken });
        refreshed.Success.Should().BeTrue(refreshed.Message);
        f.LastPasswordChangeClaim.Should().BeFalse();
        refreshed.Data!.User.MustChangePassword.Should().BeFalse();
        (await f.Db.RefreshTokens.CountAsync(t => t.LoginMethod == LoginMethods.Sso)).Should().Be(2);
    }

    [Fact]
    public async Task PasswordSession_Refresh_KeepsPasswordChangeClaim()
    {
        var f = new Fixture();
        f.AddUser("nv.mk.moi", mustChange: true);
        var login = await f.Service().LoginAsync(new LoginRequest { UsernameOrEmail = "nv.mk.moi", Password = OldPassword });

        await f.Service().RefreshTokenAsync(new RefreshTokenRequest { RefreshToken = login.Data!.RefreshToken });

        f.LastPasswordChangeClaim.Should().BeTrue();
    }

    [Fact]
    public async Task SsoSession_LockedUser_Refused_AndFailedCountUntouched()
    {
        var f = new Fixture();
        var locked = f.AddUser("nv.khoa");
        locked.Lock("Nghỉ việc", UserLockSources.Hrm, DateTime.UtcNow);
        var counted = f.AddUser("nv.dem");
        counted.RegisterFailedLogin(DateTime.UtcNow);
        f.Db.SaveChanges();

        (await f.Service().IssueSsoSessionAsync(locked.Id)).ErrorCode.Should().Be("USER_INACTIVE");
        (await f.Service().IssueSsoSessionAsync(counted.Id)).Success.Should().BeTrue();
        (await f.Db.Users.SingleAsync(u => u.Id == counted.Id)).FailedLoginCount.Should().Be(1);
    }
}
