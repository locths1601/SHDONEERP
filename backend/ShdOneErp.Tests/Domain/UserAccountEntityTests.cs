using FluentAssertions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using Xunit;

namespace ShdOneErp.Tests.Domain;

public class UserAccountEntityTests
{
    private static readonly DateTime Now = new(2026, 11, 27, 8, 0, 0, DateTimeKind.Utc);

    private static User NewUser(string hash = "hash") => new("test.user", "Test.User@Example.com", hash, "Người Thử");

    [Fact]
    public void Lock_ThenHrmUnlock_DoesNotReopenAdminLock()
    {
        var user = NewUser();
        user.Lock("Vi phạm", UserLockSources.Admin, Now);

        user.Unlock(UserLockSources.Hrm).Should().BeFalse();

        user.IsActive.Should().BeFalse();
        user.LockSource.Should().Be(UserLockSources.Admin);
        user.LockReason.Should().Be("Vi phạm");
        user.LockedAtUtc.Should().Be(Now);
    }

    [Fact]
    public void HrmLock_ThenHrmUnlock_Reopens()
    {
        var user = NewUser();
        user.Lock("Nghỉ việc", UserLockSources.Hrm, Now);

        user.Unlock(UserLockSources.Hrm).Should().BeTrue();

        user.IsActive.Should().BeTrue();
        user.LockSource.Should().BeNull();
        user.LockReason.Should().BeNull();
        user.LockedAtUtc.Should().BeNull();
    }

    [Fact]
    public void AdminUnlock_ReopensAnyLock_AndClearsLoginLockout()
    {
        var user = NewUser();
        for (var i = 0; i < User.MaxFailedLogins; i++) user.RegisterFailedLogin(Now);
        user.Lock("Nghỉ việc", UserLockSources.Hrm, Now);

        user.Unlock(UserLockSources.Admin).Should().BeTrue();

        user.IsActive.Should().BeTrue();
        user.FailedLoginCount.Should().Be(0);
        user.IsTemporarilyLockedOut(Now).Should().BeFalse();
    }

    [Fact]
    public void FifthFailedLogin_LocksOutFor15Minutes()
    {
        var user = NewUser();
        for (var i = 0; i < User.MaxFailedLogins - 1; i++) user.RegisterFailedLogin(Now);
        user.IsTemporarilyLockedOut(Now).Should().BeFalse();

        user.RegisterFailedLogin(Now);

        User.MaxFailedLogins.Should().Be(5);
        user.LockoutEndUtc.Should().Be(Now.AddMinutes(User.LockoutMinutes));
        User.LockoutMinutes.Should().Be(15);
        user.IsTemporarilyLockedOut(Now.AddMinutes(14)).Should().BeTrue();
        user.IsTemporarilyLockedOut(Now.AddMinutes(15)).Should().BeFalse();
        user.IsActive.Should().BeTrue();
    }

    [Fact]
    public void SuccessfulLogin_ResetsFailedCount()
    {
        var user = NewUser();
        user.RegisterFailedLogin(Now);
        user.RegisterFailedLogin(Now);

        user.RegisterSuccessfulLogin(Now);

        user.FailedLoginCount.Should().Be(0);
        user.LockoutEndUtc.Should().BeNull();
        user.LastLoginAtUtc.Should().Be(Now);
    }

    [Fact]
    public void SetTemporaryPassword_SetsMustChange()
    {
        var user = NewUser();
        user.SetTemporaryPassword("temp-hash", Now);

        user.PasswordHash.Should().Be("temp-hash");
        user.MustChangePassword.Should().BeTrue();
        user.PasswordChangedAtUtc.Should().Be(Now);
    }

    [Fact]
    public void SetPassword_ClearsMustChange()
    {
        var user = NewUser();
        user.SetTemporaryPassword("temp-hash", Now);

        user.SetPassword("new-hash");

        user.MustChangePassword.Should().BeFalse();
        user.PasswordHash.Should().Be("new-hash");
        user.PasswordChangedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public void EmptyHash_HasPasswordFalse()
    {
        NewUser(string.Empty).HasPassword.Should().BeFalse();
        NewUser().HasPassword.Should().BeTrue();
    }

    [Fact]
    public void UpdateAccount_NormalizesEmail()
    {
        var user = NewUser();
        user.UpdateAccount(" New@Example.COM ", " Tên Mới ", " 0900 ");

        user.Email.Should().Be("new@example.com");
        user.FullName.Should().Be("Tên Mới");
        user.PhoneNumber.Should().Be("0900");
    }

    [Theory]
    [InlineData(" A.B@Company.VN ", "a.b@company.vn")]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void SetWorkEmail_Normalizes(string? input, string? expected)
    {
        var employee = (Employee)Activator.CreateInstance(typeof(Employee), nonPublic: true)!;
        employee.SetWorkEmail(input);
        employee.WorkEmail.Should().Be(expected);
    }

    [Theory]
    [InlineData("khong-co-a-cong")]
    [InlineData("a@")]
    public void SetWorkEmail_RejectsInvalid(string input)
    {
        var employee = (Employee)Activator.CreateInstance(typeof(Employee), nonPublic: true)!;
        var act = () => employee.SetWorkEmail(input);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVALID_WORK_EMAIL");
    }

    [Theory]
    [InlineData(" 0912 345 678 ", "0912345678")]
    [InlineData("+84 912.345.678", "+84912345678")]
    [InlineData("(028) 3823-4567", "02838234567")]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void SetWorkPhone_Normalizes(string? input, string? expected)
    {
        var employee = (Employee)Activator.CreateInstance(typeof(Employee), nonPublic: true)!;
        employee.SetWorkPhone(input);
        employee.WorkPhone.Should().Be(expected);
    }

    [Theory]
    [InlineData("khong-phai-so")]
    [InlineData("12345")]
    [InlineData("0912345678901234567")]
    [InlineData("0912-345-67x")]
    [InlineData("09+12345678")]
    public void SetWorkPhone_RejectsInvalid(string input)
    {
        var employee = (Employee)Activator.CreateInstance(typeof(Employee), nonPublic: true)!;
        var act = () => employee.SetWorkPhone(input);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVALID_WORK_PHONE");
    }
}
