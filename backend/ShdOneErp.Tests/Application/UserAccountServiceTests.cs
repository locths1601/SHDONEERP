using System.Text.RegularExpressions;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Accounts;
using ShdOneErp.Application.Modules.Identity.Accounts;
using ShdOneErp.Application.Modules.Identity.Interfaces;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Authentication;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Quản trị tài khoản (đợt 1): tạo / sửa / khóa / mở / đặt lại mật khẩu / gắn hồ sơ / tạo hàng loạt / khóa từ HRM.</summary>
public class UserAccountServiceTests
{
    internal sealed class Fixture
    {
        public ShdOneErpDbContext Db { get; }
        public Mock<ICurrentUser> Current { get; } = new();
        public Mock<IPermissionResolver> Permissions { get; } = new();
        public Mock<IPermissionCacheInvalidator> Cache { get; } = new();
        public Mock<IUserGroupWriteService> Groups { get; } = new();
        public PasswordHasher Hasher { get; } = new();
        public UserGroup AdminGroup { get; }
        public UserGroup AllStaff { get; }
        public User Admin { get; }
        public Guid LegalEntityId { get; } = Guid.NewGuid();

        public Fixture()
        {
            Db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
            AdminGroup = new UserGroup("ADMINISTRATORS", "Quản trị", null, ScopeType.Global, true);
            AllStaff = new UserGroup("ALL_STAFF", "Toàn bộ nhân viên", null, ScopeType.Global, true);
            Admin = new User("admin", "admin@test.local", Hasher.HashPassword("Admin@123456!"), "Quản trị");
            Db.UserGroups.AddRange(AdminGroup, AllStaff);
            Db.Users.Add(Admin);
            Db.UserGroupMembers.Add(new UserGroupMember(Admin.Id, AdminGroup.Id));
            Db.SaveChanges();
            ActAs(Admin.Id);
        }

        /// <summary>Người gọi = userId; quyền Global theo danh sách (admin thì guard tự nhận từ DB).</summary>
        public void ActAs(Guid userId, params string[] globalPermissions)
        {
            Current.Setup(c => c.UserId).Returns(userId);
            Permissions.Reset();
            Permissions.Setup(p => p.HasGlobalPermissionAsync(userId, It.IsAny<string>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync((Guid _, string code, CancellationToken _) => globalPermissions.Contains(code));
            Permissions.Setup(p => p.HasAnyScopePermissionAsync(userId, It.IsAny<string>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync((Guid _, string code, CancellationToken _) => globalPermissions.Contains(code));
        }

        public IdentityAdminGuard Guard => new(Db, Current.Object, Permissions.Object);
        public UserAccountLockService LockService => new(Db, Cache.Object);
        public EmployeeAccountLinkService Links => new(Db);

        public UserAccountWriteService Service() =>
            new(Db, Current.Object, Guard, LockService, Links, Hasher, Cache.Object, Groups.Object);

        public User AddUser(string username, bool isAdmin = false, string? password = "Old@Password1!")
        {
            var user = new User(username, $"{username}@test.local", password == null ? string.Empty : Hasher.HashPassword(password), username.ToUpperInvariant());
            Db.Users.Add(user);
            if (isAdmin) Db.UserGroupMembers.Add(new UserGroupMember(user.Id, AdminGroup.Id));
            Db.SaveChanges();
            return user;
        }

        public Employee AddEmployee(string code, string? workEmail = null, Guid? userId = null, string status = "Active")
        {
            var partyId = Guid.NewGuid();
            Db.Persons.Add(new Person(partyId, "Thử", $"Nhân viên {code}"));
            var e = new Employee(code, partyId, userId, LegalEntityId, null, null, "Phòng thử", "Chuyên viên", "Other", "FullTime",
                null, DateTime.UtcNow.Date, status, false, 0, false, null);
            e.SetWorkEmail(workEmail);
            Db.Employees.Add(e);
            Db.SaveChanges();
            return e;
        }

        public bool InAllStaff(Guid userId) => Db.UserGroupMembers.Any(m => m.UserId == userId && m.UserGroupId == AllStaff.Id);
    }

    private static readonly Regex Policy = new(@"^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[\W_]).{12,}$");

    [Fact]
    public async Task Create_WithTemporaryPassword_ReturnsOnce_AndStoresHashOnly()
    {
        var f = new Fixture();
        var result = await f.Service().CreateAsync(new CreateUserAccountRequest
        {
            Username = " Test.NV ", Email = "Test.NV@Company.vn", FullName = "Nhân viên thử", PasswordMode = PasswordModes.Temporary,
        });

        result.Success.Should().BeTrue(result.Message);
        result.Data!.TemporaryPassword.Should().NotBeNullOrEmpty();
        result.Data.TemporaryPassword!.Length.Should().Be(16);
        Policy.IsMatch(result.Data.TemporaryPassword).Should().BeTrue();

        var user = await f.Db.Users.SingleAsync(u => u.Id == result.Data.UserId);
        user.Username.Should().Be("test.nv");
        user.Email.Should().Be("test.nv@company.vn");
        user.PasswordHash.Should().NotContain(result.Data.TemporaryPassword);
        f.Hasher.VerifyPassword(result.Data.TemporaryPassword, user.PasswordHash).Should().BeTrue();
        user.MustChangePassword.Should().BeTrue();
        user.CreatedByUserId.Should().Be(f.Admin.Id);
    }

    [Fact]
    public async Task Create_PasswordModeNone_HasNoPassword()
    {
        var f = new Fixture();
        var result = await f.Service().CreateAsync(new CreateUserAccountRequest { Username = "sso.only", Email = "sso@x.vn", FullName = "SSO", PasswordMode = PasswordModes.None });

        result.Success.Should().BeTrue();
        result.Data!.TemporaryPassword.Should().BeNull();
        (await f.Db.Users.SingleAsync(u => u.Id == result.Data.UserId)).HasPassword.Should().BeFalse();
    }

    [Fact]
    public async Task Create_DuplicateUsername_Conflict()
    {
        var f = new Fixture();
        f.AddUser("trung");
        var result = await f.Service().CreateAsync(new CreateUserAccountRequest { Username = "TRUNG", Email = "khac@x.vn", FullName = "A", PasswordMode = PasswordModes.None });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("DUPLICATE_USER");
    }

    [Fact]
    public async Task Create_WithEmployee_LinksAndAddsAllStaff()
    {
        var f = new Fixture();
        var employee = f.AddEmployee("TST001", "tst001@company.vn");

        var result = await f.Service().CreateAsync(new CreateUserAccountRequest
        { Username = "tst001", Email = "tst001@company.vn", FullName = "Thử", EmployeeId = employee.Id, PasswordMode = PasswordModes.Temporary });

        result.Success.Should().BeTrue(result.Message);
        (await f.Db.Employees.SingleAsync(e => e.Id == employee.Id)).UserId.Should().Be(result.Data!.UserId);
        f.InAllStaff(result.Data.UserId).Should().BeTrue();
    }

    [Fact]
    public async Task Create_WithInitialGroups_AssignsThroughGroupService()
    {
        var f = new Fixture();
        var groupId = Guid.NewGuid();
        f.Groups.Setup(g => g.AssignMemberAsync(groupId, It.IsAny<ShdOneErp.Application.Modules.Identity.DTOs.AssignUserGroupMemberRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(ShdOneErp.Application.Common.Models.Result.Ok());

        var result = await f.Service().CreateAsync(new CreateUserAccountRequest
        {
            Username = "co.nhom", Email = "nhom@x.vn", FullName = "Có nhóm", PasswordMode = PasswordModes.None,
            InitialGroups = { new InitialGroupAssignment { UserGroupId = groupId } },
        });

        result.Success.Should().BeTrue();
        f.Groups.Verify(g => g.AssignMemberAsync(groupId, It.Is<ShdOneErp.Application.Modules.Identity.DTOs.AssignUserGroupMemberRequest>(r => r.UserId == result.Data!.UserId), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ScopedGrantOnly_Forbidden()
    {
        var f = new Fixture();
        var hr = f.AddUser("hr.scoped");
        f.ActAs(hr.Id); // không có quyền Global nào (grant theo pháp nhân không tính)

        var result = await f.Service().CreateAsync(new CreateUserAccountRequest { Username = "x", Email = "x@x.vn", FullName = "X", PasswordMode = PasswordModes.None });

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await f.Db.Users.AnyAsync(u => u.Username == "x")).Should().BeFalse();
    }

    [Fact]
    public async Task Lock_Self_Rejected()
    {
        var f = new Fixture();
        var result = await f.Service().LockAsync(f.Admin.Id, new LockUserRequest { Reason = "Thử" });
        result.ErrorCode.Should().Be("CANNOT_LOCK_SELF");
    }

    [Fact]
    public async Task Lock_Admin_ByNonAdminManager_Forbidden()
    {
        var f = new Fixture();
        var manager = f.AddUser("manager");
        f.ActAs(manager.Id, "identity.user.manage");

        var result = await f.Service().LockAsync(f.Admin.Id, new LockUserRequest { Reason = "Thử" });

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await f.Db.Users.SingleAsync(u => u.Id == f.Admin.Id)).IsActive.Should().BeTrue();
    }

    [Fact]
    public async Task Lock_ByLockedAdminStillHoldingToken_Forbidden()
    {
        var f = new Fixture();
        var caller = f.AddUser("admin.caller", isAdmin: true);
        caller.Lock("Đã khóa", UserLockSources.Admin, DateTime.UtcNow);
        await f.Db.SaveChangesAsync();
        f.ActAs(caller.Id);

        var result = await f.Service().LockAsync(f.Admin.Id, new LockUserRequest { Reason = "Thử" });

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await f.Db.Users.SingleAsync(u => u.Id == f.Admin.Id)).IsActive.Should().BeTrue();
    }

    [Fact]
    public async Task Lock_RevokesRefreshTokens_AndInvalidatesCache()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.khoa");
        f.Db.RefreshTokens.Add(new RefreshToken(user.Id, "h1", DateTime.UtcNow.AddDays(1)));
        await f.Db.SaveChangesAsync();

        var result = await f.Service().LockAsync(user.Id, new LockUserRequest { Reason = "Nghi vấn lộ mật khẩu" });

        result.Success.Should().BeTrue(result.Message);
        var saved = await f.Db.Users.SingleAsync(u => u.Id == user.Id);
        saved.IsActive.Should().BeFalse();
        saved.LockSource.Should().Be(UserLockSources.Admin);
        (await f.Db.RefreshTokens.SingleAsync(t => t.UserId == user.Id)).RevokedAtUtc.Should().NotBeNull();
        f.Cache.Verify(c => c.InvalidateUser(user.Id), Times.AtLeastOnce);
    }

    [Fact]
    public async Task Unlock_ReopensAccount()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.mo");
        await f.Service().LockAsync(user.Id, new LockUserRequest { Reason = "Thử" });

        var result = await f.Service().UnlockAsync(user.Id);

        result.Success.Should().BeTrue();
        (await f.Db.Users.SingleAsync(u => u.Id == user.Id)).IsActive.Should().BeTrue();
    }

    [Fact]
    public async Task ResetPassword_OfAdmin_ByNonAdmin_Forbidden()
    {
        var f = new Fixture();
        var manager = f.AddUser("manager");
        f.ActAs(manager.Id, "identity.user.manage");

        var result = await f.Service().ResetPasswordAsync(f.Admin.Id);

        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task ResetPassword_SetsMustChange_AndRevokesTokens()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.reset");
        f.Db.RefreshTokens.Add(new RefreshToken(user.Id, "h2", DateTime.UtcNow.AddDays(1)));
        await f.Db.SaveChangesAsync();

        var result = await f.Service().ResetPasswordAsync(user.Id);

        result.Success.Should().BeTrue();
        Policy.IsMatch(result.Data!.TemporaryPassword).Should().BeTrue();
        var saved = await f.Db.Users.SingleAsync(u => u.Id == user.Id);
        saved.MustChangePassword.Should().BeTrue();
        f.Hasher.VerifyPassword(result.Data.TemporaryPassword, saved.PasswordHash).Should().BeTrue();
        (await f.Db.RefreshTokens.SingleAsync(t => t.UserId == user.Id)).RevokedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public async Task Link_EmployeeLinkedToOtherUser_Conflict()
    {
        var f = new Fixture();
        var other = f.AddUser("nguoi.khac");
        var user = f.AddUser("nv.gan");
        var employee = f.AddEmployee("TST002", userId: other.Id);

        var result = await f.Service().SetEmployeeLinksAsync(user.Id, new SetEmployeeLinksRequest { EmployeeIds = { employee.Id } });

        result.ErrorCode.Should().Be("EMPLOYEE_ALREADY_LINKED");
        (await f.Db.Employees.SingleAsync(e => e.Id == employee.Id)).UserId.Should().Be(other.Id);
    }

    [Fact]
    public async Task Link_ResignedEmployee_Rejected()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.nghi");
        var employee = f.AddEmployee("TST003", status: "Resigned");

        var result = await f.Service().SetEmployeeLinksAsync(user.Id, new SetEmployeeLinksRequest { EmployeeIds = { employee.Id } });

        result.ErrorCode.Should().Be("EMPLOYEE_RESIGNED");
    }

    [Fact]
    public async Task Link_ThenUnlinkLast_RemovesAllStaff()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.boga");
        var employee = f.AddEmployee("TST004");

        (await f.Service().SetEmployeeLinksAsync(user.Id, new SetEmployeeLinksRequest { EmployeeIds = { employee.Id } })).Success.Should().BeTrue();
        f.InAllStaff(user.Id).Should().BeTrue();

        (await f.Service().SetEmployeeLinksAsync(user.Id, new SetEmployeeLinksRequest())).Success.Should().BeTrue();
        (await f.Db.Employees.SingleAsync(e => e.Id == employee.Id)).UserId.Should().BeNull();
        f.InAllStaff(user.Id).Should().BeFalse();
    }

    [Fact]
    public async Task BulkCreate_SkipsMissingWorkEmail_AndDuplicateEmail()
    {
        var f = new Fixture();
        f.AddUser("da.co");                                       // email da.co@test.local đã dùng
        var ok = f.AddEmployee("BLK001", "blk001@company.vn");
        var noEmail = f.AddEmployee("BLK002");
        var dupEmail = f.AddEmployee("BLK003", "da.co@test.local");
        var linked = f.AddEmployee("BLK004", "blk004@company.vn", userId: f.Admin.Id);

        var result = await f.Service().BulkCreateAsync(new BulkCreateAccountsRequest { EmployeeIds = { ok.Id, noEmail.Id, dupEmail.Id, linked.Id } });

        result.Success.Should().BeTrue();
        var rows = result.Data!.ToDictionary(r => r.EmployeeId);
        rows[ok.Id].Status.Should().Be(BulkCreateRowStatuses.Created);
        rows[noEmail.Id].Status.Should().Be(BulkCreateRowStatuses.Skipped);
        rows[dupEmail.Id].Status.Should().Be(BulkCreateRowStatuses.Skipped);
        rows[linked.Id].Status.Should().Be(BulkCreateRowStatuses.Skipped);

        var created = await f.Db.Users.SingleAsync(u => u.Id == rows[ok.Id].UserId);
        created.Username.Should().Be("blk001");
        created.Email.Should().Be("blk001@company.vn");
        created.HasPassword.Should().BeFalse();
        created.FullName.Should().Be("Nhân viên BLK001 Thử");
        (await f.Db.Employees.SingleAsync(e => e.Id == ok.Id)).UserId.Should().Be(created.Id);
        f.InAllStaff(created.Id).Should().BeTrue();
    }

    [Fact]
    public async Task Update_StaleRowVersion_Conflict()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.sua");

        var result = await f.Service().UpdateAsync(user.Id, new UpdateUserAccountRequest
        { Email = "moi@x.vn", FullName = "Mới", RowVersionBase64 = Convert.ToBase64String(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 }) });

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task LockForHrm_OtherLinkedEmployeeActive_Skips()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.kiemnhiem");
        var leaving = f.AddEmployee("KN001", userId: user.Id);
        f.AddEmployee("KN002", userId: user.Id);

        (await f.LockService.LockForHrmAsync(user.Id, leaving.Id, "Nghỉ việc")).Should().BeFalse();
        await f.Db.SaveChangesAsync();
        (await f.Db.Users.SingleAsync(u => u.Id == user.Id)).IsActive.Should().BeTrue();
    }

    [Fact]
    public async Task LockForHrm_NoOtherActiveEmployee_Locks()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.nghihan");
        var leaving = f.AddEmployee("KN003", userId: user.Id);
        f.AddEmployee("KN004", userId: user.Id, status: "Resigned");

        (await f.LockService.LockForHrmAsync(user.Id, leaving.Id, "Nghỉ việc")).Should().BeTrue();
        await f.Db.SaveChangesAsync();
        var saved = await f.Db.Users.SingleAsync(u => u.Id == user.Id);
        saved.IsActive.Should().BeFalse();
        saved.LockSource.Should().Be(UserLockSources.Hrm);
    }

    [Fact]
    public async Task UnlockForHrm_AdminLock_NotReopened()
    {
        var f = new Fixture();
        var user = f.AddUser("nv.admin.khoa");
        await f.Service().LockAsync(user.Id, new LockUserRequest { Reason = "Admin khóa" });

        (await f.LockService.UnlockForHrmAsync(user.Id)).Should().BeFalse();
        await f.Db.SaveChangesAsync();
        (await f.Db.Users.SingleAsync(u => u.Id == user.Id)).IsActive.Should().BeFalse();
    }

    private static EmployeeAccountService WorkEmailService(Fixture f, bool canEdit)
    {
        f.Permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), "hrm.employee.edit", f.LegalEntityId, null, null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(canEdit);
        var read = new Mock<IUserAccountReadService>();
        read.Setup(r => r.GetEmployeeAccountInfoAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, CancellationToken _) => new EmployeeAccountInfoDto { EmployeeId = id });
        return new EmployeeAccountService(f.Db, f.Current.Object, f.Permissions.Object, read.Object, f.Links);
    }

    [Fact]
    public async Task SetWorkEmail_OutsideScope_Forbidden()
    {
        var f = new Fixture();
        var employee = f.AddEmployee("WE001");

        var result = await WorkEmailService(f, canEdit: false).SetWorkEmailAsync(employee.Id, new SetWorkEmailRequest { WorkEmail = "we001@company.vn" });

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await f.Db.Employees.AsNoTracking().SingleAsync(e => e.Id == employee.Id)).WorkEmail.Should().BeNull();
    }

    [Fact]
    public async Task SetWorkEmail_UsedByAnotherWorkingEmployee_Conflict()
    {
        var f = new Fixture();
        f.AddEmployee("WE002", "trung@company.vn");
        f.AddEmployee("WE003", "trung.cu@company.vn", status: "Resigned");
        var employee = f.AddEmployee("WE004");
        var service = WorkEmailService(f, canEdit: true);

        (await service.SetWorkEmailAsync(employee.Id, new SetWorkEmailRequest { WorkEmail = "TRUNG@company.vn" })).ErrorCode.Should().Be("WORK_EMAIL_IN_USE");
        (await service.SetWorkEmailAsync(employee.Id, new SetWorkEmailRequest { WorkEmail = "trung.cu@company.vn" })).Success.Should().BeTrue("hồ sơ đã nghỉ không giữ email");
    }

    [Fact]
    public async Task SetWorkPhone_OutsideScope_Forbidden()
    {
        var f = new Fixture();
        var employee = f.AddEmployee("WP001");

        var result = await WorkEmailService(f, canEdit: false).SetWorkPhoneAsync(employee.Id, new SetWorkPhoneRequest { WorkPhone = "0912345678" });

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await f.Db.Employees.AsNoTracking().SingleAsync(e => e.Id == employee.Id)).WorkPhone.Should().BeNull();
    }

    [Fact]
    public async Task SetWorkPhone_SavesNormalized_AndRejectsInvalid()
    {
        var f = new Fixture();
        var employee = f.AddEmployee("WP002");
        var service = WorkEmailService(f, canEdit: true);

        (await service.SetWorkPhoneAsync(employee.Id, new SetWorkPhoneRequest { WorkPhone = "abc" })).ErrorCode.Should().Be("INVALID_WORK_PHONE");
        (await service.SetWorkPhoneAsync(employee.Id, new SetWorkPhoneRequest { WorkPhone = "0912 345 678" })).Success.Should().BeTrue();
        (await f.Db.Employees.AsNoTracking().SingleAsync(e => e.Id == employee.Id)).WorkPhone.Should().Be("0912345678");
        (await service.SetWorkPhoneAsync(employee.Id, new SetWorkPhoneRequest { WorkPhone = "" })).Success.Should().BeTrue("xoá SĐT công việc");
        (await f.Db.Employees.AsNoTracking().SingleAsync(e => e.Id == employee.Id)).WorkPhone.Should().BeNull();
    }
}
