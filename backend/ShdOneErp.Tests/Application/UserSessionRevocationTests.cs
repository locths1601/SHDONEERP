using System.IdentityModel.Tokens.Jwt;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Identity.Accounts;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Infrastructure.Authentication;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Review 27/11 (Critical #1): token của tài khoản đã khóa / đã đặt lại mật khẩu phải bị từ chối ngay,
/// kể cả ở endpoint chỉ có [Authorize] (không qua policy quyền).
/// </summary>
public class UserSessionRevocationTests
{
    private static ShdOneErpDbContext Db() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static User AddUser(ShdOneErpDbContext db)
    {
        var user = new User("nv.phien", "nv.phien@test.local", "hash", "Phiên");
        db.Users.Add(user);
        db.SaveChanges();
        return user;
    }

    [Fact]
    public async Task ActiveUser_TokenValid()
    {
        using var db = Db();
        var user = AddUser(db);
        var validator = new UserSessionValidator(db, new MemoryCache(new MemoryCacheOptions()));

        (await validator.IsValidAsync(user.Id, DateTime.UtcNow)).Should().BeTrue();
    }

    [Fact]
    public async Task LockedUser_TokenRejected_AfterInvalidate()
    {
        using var db = Db();
        var user = AddUser(db);
        var cache = new MemoryCache(new MemoryCacheOptions());
        var validator = new UserSessionValidator(db, cache);
        (await validator.IsValidAsync(user.Id, DateTime.UtcNow)).Should().BeTrue(); // đã nằm trong cache

        user.Lock("Thử", UserLockSources.Admin, DateTime.UtcNow);
        await db.SaveChangesAsync();
        new PermissionResolver(Mock.Of<ISpExecutor>(), cache).InvalidateUser(user.Id);

        (await validator.IsValidAsync(user.Id, DateTime.UtcNow)).Should().BeFalse();
    }

    [Fact]
    public async Task TokenIssuedBeforePasswordReset_Rejected_TokenAfter_Accepted()
    {
        using var db = Db();
        var user = AddUser(db);
        var issuedBefore = DateTime.UtcNow.AddMinutes(-5);
        user.SetTemporaryPassword("new-hash", DateTime.UtcNow.AddMinutes(-1));
        await db.SaveChangesAsync();
        var validator = new UserSessionValidator(db, new MemoryCache(new MemoryCacheOptions()));

        (await validator.IsValidAsync(user.Id, issuedBefore)).Should().BeFalse();
        (await validator.IsValidAsync(user.Id, DateTime.UtcNow)).Should().BeTrue();
        (await validator.IsValidAsync(user.Id, null)).Should().BeFalse("token không có iat thì không chứng minh được phát hành sau lần đổi mật khẩu");
    }

    [Fact]
    public async Task TokenIssuedInSameSecondAsPasswordChange_Accepted()
    {
        using var db = Db();
        var user = AddUser(db);
        var changedAt = new DateTime(2026, 11, 27, 9, 0, 0, 750, DateTimeKind.Utc);
        user.SetTemporaryPassword("h", changedAt);
        await db.SaveChangesAsync();

        // iat của JWT làm tròn xuống giây
        (await new UserSessionValidator(db, new MemoryCache(new MemoryCacheOptions()))
            .IsValidAsync(user.Id, new DateTime(2026, 11, 27, 9, 0, 0, DateTimeKind.Utc))).Should().BeTrue();
    }

    [Fact]
    public async Task UnknownUser_TokenRejected()
    {
        using var db = Db();
        (await new UserSessionValidator(db, new MemoryCache(new MemoryCacheOptions())).IsValidAsync(Guid.NewGuid(), DateTime.UtcNow)).Should().BeFalse();
    }

    [Fact]
    public void AccessToken_CarriesIssuedAt()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Jwt:Secret"] = new string('k', 64) }).Build();
        var raw = new TokenService(config).GenerateAccessToken(Guid.NewGuid(), "u", "u@x.vn", Array.Empty<string>(), false);

        var token = new JwtSecurityTokenHandler().ReadJwtToken(raw);
        token.Claims.Should().Contain(c => c.Type == JwtRegisteredClaimNames.Iat);
    }

    // ---- Important #2/#3: gỡ / thêm admin dựa trên DB, không tin cờ isAdmin trong token ----

    [Fact]
    public async Task NonAdmin_RemoveAdministratorMember_Forbidden()
    {
        var f = new UserAccountServiceTests.Fixture();
        var second = f.AddUser("admin2", isAdmin: true);
        var hr = f.AddUser("hr.assign");
        f.ActAs(hr.Id, "identity.group.assign");
        f.Permissions.Setup(p => p.HasPermissionAsync(hr.Id, "identity.group.assign", null, null, null, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var membership = await f.Db.UserGroupMembers.SingleAsync(m => m.UserId == second.Id);

        var result = await new ShdOneErp.Application.Modules.Identity.Services.UserGroupWriteService(f.Db, f.Current.Object, f.Permissions.Object, f.Cache.Object, f.Guard)
            .RemoveMemberAsync(f.AdminGroup.Id, membership.Id);

        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task RemoveLastActiveAdmin_Rejected_EvenIfLockedAdminExists()
    {
        var f = new UserAccountServiceTests.Fixture();
        var locked = f.AddUser("admin.khoa", isAdmin: true);
        locked.Lock("Khóa", UserLockSources.Admin, DateTime.UtcNow);
        await f.Db.SaveChangesAsync();
        f.Current.Setup(c => c.IsAdmin).Returns(true);
        var membership = await f.Db.UserGroupMembers.SingleAsync(m => m.UserId == f.Admin.Id && m.UserGroupId == f.AdminGroup.Id);

        var result = await new ShdOneErp.Application.Modules.Identity.Services.UserGroupWriteService(f.Db, f.Current.Object, f.Permissions.Object, f.Cache.Object, f.Guard)
            .RemoveMemberAsync(f.AdminGroup.Id, membership.Id);

        result.ErrorCode.Should().Be("CANNOT_REMOVE_LAST_ADMIN");
    }

    [Fact]
    public async Task StaleAdminClaim_AssignToAdministrators_Forbidden()
    {
        var f = new UserAccountServiceTests.Fixture();
        var former = f.AddUser("cuu.admin");
        f.ActAs(former.Id, "identity.group.assign");
        f.Current.Setup(c => c.IsAdmin).Returns(true); // token cũ còn isAdmin=true, DB đã không còn là admin
        f.Permissions.Setup(p => p.HasPermissionAsync(former.Id, "identity.group.assign", null, null, null, It.IsAny<CancellationToken>())).ReturnsAsync(true);

        var result = await new ShdOneErp.Application.Modules.Identity.Services.UserGroupWriteService(f.Db, f.Current.Object, f.Permissions.Object, f.Cache.Object, f.Guard)
            .AssignMemberAsync(f.AdminGroup.Id, new AssignUserGroupMemberRequest { UserId = former.Id });

        result.Success.Should().BeFalse();
        f.Db.UserGroupMembers.Any(m => m.UserId == former.Id && m.UserGroupId == f.AdminGroup.Id).Should().BeFalse();
    }

    // ---- Re-graded Important (#8): admin khóa phải "chiếm" nguồn khóa để HRM không mở lại ----

    [Fact]
    public async Task AdminLock_OnHrmLockedAccount_TakesOverSource()
    {
        var f = new UserAccountServiceTests.Fixture();
        var user = f.AddUser("nv.hrm.khoa");
        user.Lock("Nghỉ việc", UserLockSources.Hrm, DateTime.UtcNow);
        await f.Db.SaveChangesAsync();

        (await f.Service().LockAsync(user.Id, new LockUserRequest { Reason = "Nghi lộ mật khẩu" })).Success.Should().BeTrue();

        (await f.Db.Users.SingleAsync(u => u.Id == user.Id)).LockSource.Should().Be(UserLockSources.Admin);
        (await f.LockService.UnlockForHrmAsync(user.Id)).Should().BeFalse();
    }
}
