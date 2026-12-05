using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Modules.Identity.Sso;
using ShdOneErp.Domain.Entities.Identity;
using Xunit;
using Fixture = ShdOneErp.Tests.Application.UserAccountServiceTests.Fixture;

namespace ShdOneErp.Tests.Application;

/// <summary>Đợt 3 SSO — luật khớp tài khoản (thiết kế §5.6; Review Focus 1, 4).</summary>
public class SsoAccountMatcherTests
{
    private static SsoAccountMatcher Matcher(Fixture f) => new(f.Db, f.Links, f.Cache.Object);

    private static SsoIdentity Ms(string email, string subject = "tid:oid-1") => new(SsoProviders.Microsoft, subject, email);

    private static void Link(Fixture f, Guid userId, string subject = "tid:oid-1", string provider = SsoProviders.Microsoft)
    {
        f.Db.UserExternalLogins.Add(new UserExternalLogin(userId, provider, subject, null, DateTime.UtcNow));
        f.Db.SaveChanges();
    }

    [Fact]
    public async Task LinkedSubject_ReturnsThatUser_AndMarksUsed()
    {
        var f = new Fixture();
        var user = f.AddUser("an");
        Link(f, user.Id);

        var result = await Matcher(f).MatchAsync(Ms("khac@shd.vn"), null);

        result.Success.Should().BeTrue(result.Message);
        result.Data!.UserId.Should().Be(user.Id);
        result.Data.Created.Should().BeFalse();
        result.Data.Linked.Should().BeFalse();
        f.Db.UserExternalLogins.Single().LastUsedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public async Task LinkedSubject_LockedUser_RejectedAndStaysLocked()
    {
        var f = new Fixture();
        var user = f.AddUser("an");
        user.Lock("Nghỉ việc", UserLockSources.Hrm, DateTime.UtcNow);
        f.Db.SaveChanges();
        Link(f, user.Id);

        var result = await Matcher(f).MatchAsync(Ms("an@shd.vn"), null);

        result.ErrorCode.Should().Be(SsoErrorCodes.UserInactive);
        f.Db.Users.Single(u => u.Id == user.Id).IsActive.Should().BeFalse();
    }

    [Fact]
    public async Task WorkEmail_ProfileLinkedToRegularUser_AutoLinksSubject()
    {
        var f = new Fixture();
        var user = f.AddUser("an");
        f.AddEmployee("SHD9001", "an@shd.vn", user.Id);

        var result = await Matcher(f).MatchAsync(Ms("AN@shd.vn"), null);

        result.Success.Should().BeTrue(result.Message);
        result.Data!.UserId.Should().Be(user.Id);
        result.Data.Linked.Should().BeTrue();
        var link = f.Db.UserExternalLogins.Single();
        (link.UserId, link.Provider, link.ProviderSubject, link.EmailAtLink).Should().Be((user.Id, SsoProviders.Microsoft, "tid:oid-1", "an@shd.vn"));
    }

    [Fact]
    public async Task WorkEmail_ProfileWithoutAccount_CreatesPasswordlessAccount_LinksProfile_JoinsAllStaff()
    {
        var f = new Fixture();
        var employee = f.AddEmployee("SHD9002", "binh@shd.vn");

        var result = await Matcher(f).MatchAsync(Ms("binh@shd.vn"), null);

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Created.Should().BeTrue();
        result.Data.Linked.Should().BeTrue();
        var user = f.Db.Users.Single(u => u.Id == result.Data.UserId);
        user.Username.Should().Be("shd9002");
        user.Email.Should().Be("binh@shd.vn");
        user.FullName.Should().Be("Nhân viên SHD9002 Thử");
        user.HasPassword.Should().BeFalse();
        user.MustChangePassword.Should().BeFalse();
        f.Db.Employees.Single(e => e.Id == employee.Id).UserId.Should().Be(user.Id);
        f.InAllStaff(user.Id).Should().BeTrue();
        f.Db.UserExternalLogins.Single().UserId.Should().Be(user.Id);
    }

    [Fact]
    public async Task WorkEmail_ProfileLinkedToAdmin_RejectedWithoutLinking()
    {
        var f = new Fixture();
        f.AddEmployee("SHD9003", "admin.work@shd.vn", f.Admin.Id);

        var result = await Matcher(f).MatchAsync(Ms("admin.work@shd.vn"), null);

        result.ErrorCode.Should().Be(SsoErrorCodes.AdminMustLink);
        f.Db.UserExternalLogins.Should().BeEmpty();
    }

    [Fact]
    public async Task WorkEmail_ProfileLinkedToLockedUser_Rejected_NoNewAccount()
    {
        var f = new Fixture();
        var user = f.AddUser("cuong");
        user.Lock("Tạm khóa", UserLockSources.Admin, DateTime.UtcNow);
        f.Db.SaveChanges();
        f.AddEmployee("SHD9004", "cuong@shd.vn", user.Id);
        var usersBefore = f.Db.Users.Count();

        var result = await Matcher(f).MatchAsync(Ms("cuong@shd.vn"), null);

        result.ErrorCode.Should().Be(SsoErrorCodes.UserInactive);
        f.Db.Users.Count().Should().Be(usersBefore);
        f.Db.UserExternalLogins.Should().BeEmpty();
        f.Db.Users.Single(u => u.Id == user.Id).IsActive.Should().BeFalse();
    }

    [Fact]
    public async Task ResignedOrDeletedProfile_NotMatched()
    {
        var f = new Fixture();
        f.AddEmployee("SHD9005", "dung@shd.vn", status: "Resigned");
        var deleted = f.AddEmployee("SHD9006", "em@shd.vn");
        deleted.SoftDelete();
        f.Db.SaveChanges();

        (await Matcher(f).MatchAsync(Ms("dung@shd.vn"), null)).ErrorCode.Should().Be(SsoErrorCodes.NoMatch);
        (await Matcher(f).MatchAsync(Ms("em@shd.vn"), null)).ErrorCode.Should().Be(SsoErrorCodes.NoMatch);
        f.Db.Users.Should().ContainSingle(); // chỉ admin
    }

    [Fact]
    public async Task OnlyAccountEmailMatches_NoProfile_NotLinked()
    {
        var f = new Fixture();
        f.AddUser("giang"); // email giang@test.local do admin gõ tay — không dùng để khớp

        var result = await Matcher(f).MatchAsync(Ms("giang@test.local"), null);

        result.ErrorCode.Should().Be(SsoErrorCodes.NoMatch);
        f.Db.UserExternalLogins.Should().BeEmpty();
    }

    [Fact]
    public async Task NoEmail_OrMultipleProfiles_NotMatched()
    {
        var f = new Fixture();
        f.AddEmployee("SHD9007", "trung@shd.vn");
        f.AddEmployee("SHD9008", "trung@shd.vn");

        (await Matcher(f).MatchAsync(new SsoIdentity(SsoProviders.Google, "sub-1", null), null)).ErrorCode.Should().Be(SsoErrorCodes.NoMatch);
        (await Matcher(f).MatchAsync(Ms("trung@shd.vn"), null)).ErrorCode.Should().Be(SsoErrorCodes.NoMatch);
        f.Db.Users.Should().ContainSingle();
    }

    [Fact]
    public async Task CreateBlocked_WhenUsernameAlreadyTaken()
    {
        var f = new Fixture();
        f.AddUser("shd9009");
        f.AddEmployee("SHD9009", "hoa@shd.vn");

        var result = await Matcher(f).MatchAsync(Ms("hoa@shd.vn"), null);

        result.ErrorCode.Should().Be(SsoErrorCodes.NoMatch);
        f.Db.Users.Count().Should().Be(2);
    }

    [Fact]
    public async Task ProfileUserAlreadyLinkedToAnotherSubject_SameProvider_Rejected()
    {
        var f = new Fixture();
        var user = f.AddUser("khanh");
        f.AddEmployee("SHD9010", "khanh@shd.vn", user.Id);
        Link(f, user.Id, "tid:oid-old");

        var result = await Matcher(f).MatchAsync(Ms("khanh@shd.vn", "tid:oid-new"), null);

        result.ErrorCode.Should().Be(SsoErrorCodes.ProviderAlreadyLinked);
        f.Db.UserExternalLogins.Should().ContainSingle();
    }

    [Fact]
    public async Task LinkMode_LinksSubjectToCurrentUser_EvenAdmin()
    {
        var f = new Fixture();

        var result = await Matcher(f).MatchAsync(Ms("someone@shd.vn"), f.Admin.Id);

        result.Success.Should().BeTrue(result.Message);
        result.Data!.UserId.Should().Be(f.Admin.Id);
        result.Data.Linked.Should().BeTrue();
        f.Db.UserExternalLogins.Single().UserId.Should().Be(f.Admin.Id);

        // Lặp lại cùng subject → không tạo trùng
        var again = await Matcher(f).MatchAsync(Ms("someone@shd.vn"), f.Admin.Id);
        again.Success.Should().BeTrue();
        again.Data!.Linked.Should().BeFalse();
        f.Db.UserExternalLogins.Should().ContainSingle();
    }

    [Fact]
    public async Task LinkMode_SubjectOwnedByOtherUser_OrProviderAlreadyLinked_OrInactive_Rejected()
    {
        var f = new Fixture();
        var owner = f.AddUser("owner");
        Link(f, owner.Id, "tid:oid-owned");
        var me = f.AddUser("me");
        Link(f, me.Id, "tid:oid-mine");
        var locked = f.AddUser("locked");
        locked.Lock("x", UserLockSources.Admin, DateTime.UtcNow);
        f.Db.SaveChanges();

        (await Matcher(f).MatchAsync(Ms("x@shd.vn", "tid:oid-owned"), me.Id)).ErrorCode.Should().Be(SsoErrorCodes.LinkedToOther);
        (await Matcher(f).MatchAsync(Ms("x@shd.vn", "tid:oid-other"), me.Id)).ErrorCode.Should().Be(SsoErrorCodes.ProviderAlreadyLinked);
        (await Matcher(f).MatchAsync(Ms("x@shd.vn", "tid:oid-free"), locked.Id)).ErrorCode.Should().Be(SsoErrorCodes.UserInactive);
        (await f.Db.UserExternalLogins.CountAsync()).Should().Be(2);
    }
}
