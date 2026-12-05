using FluentAssertions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Identity;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>Đợt 3 SSO — liên kết tài khoản với Microsoft / Google (thiết kế §5.1, §5.6).</summary>
public class UserExternalLoginTests
{
    private static readonly DateTime Now = new(2026, 11, 27, 8, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Create_KeepsSubjectAndLowercasesEmail()
    {
        var userId = Guid.NewGuid();
        var link = new UserExternalLogin(userId, SsoProviders.Microsoft, "tid-1:oid-1", "An.Nguyen@SHD.vn", Now);

        link.UserId.Should().Be(userId);
        link.Provider.Should().Be(SsoProviders.Microsoft);
        link.ProviderSubject.Should().Be("tid-1:oid-1");
        link.EmailAtLink.Should().Be("an.nguyen@shd.vn");
        link.LinkedAtUtc.Should().Be(Now);
        link.LastUsedAtUtc.Should().BeNull();
    }

    [Theory]
    [InlineData("Facebook", "sub")]
    [InlineData("", "sub")]
    [InlineData(SsoProviders.Google, " ")]
    public void Create_RejectsUnknownProviderOrEmptySubject(string provider, string subject)
    {
        var act = () => new UserExternalLogin(Guid.NewGuid(), provider, subject, null, Now);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVALID_SSO_PROVIDER");
    }

    [Fact]
    public void MarkUsed_SetsLastUsed()
    {
        var link = new UserExternalLogin(Guid.NewGuid(), SsoProviders.Google, "1234", null, Now);
        link.MarkUsed(Now.AddHours(1));
        link.LastUsedAtUtc.Should().Be(Now.AddHours(1));
    }

    [Fact]
    public void RefreshToken_DefaultsToPasswordLoginMethod()
    {
        new RefreshToken(Guid.NewGuid(), "h", Now.AddDays(7)).LoginMethod.Should().Be(LoginMethods.Password);
        new RefreshToken(Guid.NewGuid(), "h", Now.AddDays(7), LoginMethods.Sso).LoginMethod.Should().Be(LoginMethods.Sso);
    }
}
