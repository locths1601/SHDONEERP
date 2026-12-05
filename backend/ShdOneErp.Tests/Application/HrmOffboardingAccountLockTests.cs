using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Party;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Khóa tài khoản từ HRM đi qua IUserAccountLockService (thiết kế 2026-11-27 §6):
/// tài khoản còn gắn hồ sơ khác đang làm việc thì không khóa; hủy nghỉ việc không mở tài khoản do admin khóa.
/// </summary>
public partial class HrmOffboardingE5Tests
{
    [Fact]
    public async Task ImmediateLock_AccountLinkedToAnotherActiveEmployee_StaysActive()
    {
        var w = await CreateWorldAsync();
        var partyId = Guid.NewGuid();
        w.Context.Persons.Add(new Person(partyId, "An", "Nguyễn Văn"));
        w.Context.Employees.Add(new Employee("KN-0002", partyId, w.EmployeeUser.Id, LegalEntityA, null, null, "Kiêm nhiệm", "Cộng tác",
            "Other", "PartTime", null, Today.AddYears(-1), "Active", false, 0, false, null));
        await w.Context.SaveChangesAsync();
        _currentUserId = w.HrUser.Id;

        var created = await Offboarding(w.Context).CreateDirectAsync(Direct(w));

        created.Success.Should().BeTrue(created.Message);
        w.Context.ChangeTracker.Clear();
        w.Context.Users.AsNoTracking().Single(u => u.Id == w.EmployeeUser.Id).IsActive.Should().BeTrue("còn hồ sơ kiêm nhiệm đang làm việc");
    }

    [Fact]
    public async Task ImmediateLock_RecordsHrmSource()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.HrUser.Id;

        (await Offboarding(w.Context).CreateDirectAsync(Direct(w))).Success.Should().BeTrue();

        w.Context.ChangeTracker.Clear();
        var user = w.Context.Users.AsNoTracking().Single(u => u.Id == w.EmployeeUser.Id);
        user.IsActive.Should().BeFalse();
        user.LockSource.Should().Be(UserLockSources.Hrm);
    }

    [Fact]
    public async Task OffboardingCancel_DoesNotReopenAdminLockedAccount()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.HrUser.Id;
        var created = await Offboarding(w.Context).CreateDirectAsync(Direct(w));
        created.Success.Should().BeTrue(created.Message);

        // Sau khi HRM khóa, admin cũng khóa tài khoản (vd nghi lộ mật khẩu) → nguồn khóa = Admin
        var user = await w.Context.Users.SingleAsync(u => u.Id == w.EmployeeUser.Id);
        user.Lock("Admin khóa", UserLockSources.Admin, DateTime.UtcNow);
        await w.Context.SaveChangesAsync();

        var cancelled = await Offboarding(w.Context).CancelRecordedAsync(created.Data!.Id, new ShdOneErp.Application.Modules.Hrm.Offboarding.CancelOffboardingRequest { Reason = "Ở lại" });

        cancelled.Success.Should().BeTrue(cancelled.Message);
        w.Context.ChangeTracker.Clear();
        w.Context.Users.AsNoTracking().Single(u => u.Id == w.EmployeeUser.Id).IsActive.Should().BeFalse("admin khóa thì HRM không mở");
    }
}
