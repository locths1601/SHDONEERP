using FluentAssertions;
using Moq;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Application.Modules.Identity.Services;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Enums;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Chống leo thang quyền (thiết kế §5.3): chỉ thành viên ADMINISTRATORS mới cấp mã identity.* hoặc thêm người vào nhóm có mã identity.*.</summary>
public class UserGroupEscalationTests
{
    private static (UserAccountServiceTests.Fixture F, User Caller, UserGroup Group, Permission IdentityPerm, Permission BusinessPerm) Setup()
    {
        var f = new UserAccountServiceTests.Fixture();
        var caller = f.AddUser("hr.lead");
        var group = new UserGroup("HR_TEAM", "Nhân sự", null, ScopeType.Global);
        var identityPerm = new Permission("identity.user.manage", "Quản trị tài khoản", "Identity");
        var businessPerm = new Permission("hrm.offboarding.approve", "Duyệt nghỉ việc", "Hrm");
        f.Db.UserGroups.Add(group);
        f.Db.Permissions.AddRange(identityPerm, businessPerm);
        f.Db.SaveChanges();
        f.ActAs(caller.Id, "identity.group.assign", "identity.permission.assign");
        f.Permissions.Setup(p => p.HasPermissionAsync(caller.Id, It.IsAny<string>(), null, null, null, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return (f, caller, group, identityPerm, businessPerm);
    }

    private static UserGroupWriteService Service(UserAccountServiceTests.Fixture f) =>
        new(f.Db, f.Current.Object, f.Permissions.Object, f.Cache.Object, f.Guard);

    [Fact]
    public async Task NonAdmin_AddMemberToGroupWithIdentityPermission_Forbidden()
    {
        var (f, caller, group, identityPerm, _) = Setup();
        f.Db.UserGroupPermissions.Add(new UserGroupPermission(group.Id, identityPerm.Id));
        f.Db.SaveChanges();

        var result = await Service(f).AssignMemberAsync(group.Id, new AssignUserGroupMemberRequest { UserId = caller.Id });

        result.ErrorCode.Should().Be("FORBIDDEN");
        f.Db.UserGroupMembers.Any(m => m.UserGroupId == group.Id).Should().BeFalse();
    }

    [Fact]
    public async Task NonAdmin_AddMemberToBusinessGroup_Allowed()
    {
        var (f, caller, group, _, businessPerm) = Setup();
        f.Db.UserGroupPermissions.Add(new UserGroupPermission(group.Id, businessPerm.Id));
        f.Db.SaveChanges();

        var result = await Service(f).AssignMemberAsync(group.Id, new AssignUserGroupMemberRequest { UserId = caller.Id });

        result.Success.Should().BeTrue(result.Message);
    }

    [Fact]
    public async Task NonAdmin_GrantIdentityPermission_Forbidden()
    {
        var (f, _, group, identityPerm, businessPerm) = Setup();

        var result = await Service(f).UpdatePermissionsAsync(group.Id, new UpdateGroupPermissionsRequest { PermissionIds = new List<Guid> { identityPerm.Id, businessPerm.Id } });

        result.ErrorCode.Should().Be("FORBIDDEN");
        f.Db.UserGroupPermissions.Any(gp => gp.UserGroupId == group.Id).Should().BeFalse();
    }

    [Fact]
    public async Task NonAdmin_RevokeIdentityPermission_Forbidden()
    {
        var (f, _, group, identityPerm, _) = Setup();
        f.Db.UserGroupPermissions.Add(new UserGroupPermission(group.Id, identityPerm.Id));
        f.Db.SaveChanges();

        var result = await Service(f).UpdatePermissionsAsync(group.Id, new UpdateGroupPermissionsRequest { PermissionIds = new List<Guid>() });

        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task NonAdmin_GrantBusinessPermission_Allowed()
    {
        var (f, _, group, _, businessPerm) = Setup();

        var result = await Service(f).UpdatePermissionsAsync(group.Id, new UpdateGroupPermissionsRequest { PermissionIds = new List<Guid> { businessPerm.Id } });

        result.Success.Should().BeTrue(result.Message);
    }

    [Fact]
    public async Task Admin_GrantIdentityPermission_Allowed()
    {
        var (f, _, group, identityPerm, _) = Setup();
        f.ActAs(f.Admin.Id);
        f.Current.Setup(c => c.IsAdmin).Returns(true);

        var result = await Service(f).UpdatePermissionsAsync(group.Id, new UpdateGroupPermissionsRequest { PermissionIds = new List<Guid> { identityPerm.Id } });

        result.Success.Should().BeTrue(result.Message);
    }

    /// <summary>Review đợt 2: cờ isAdmin cũ trong token không được thay cho quyền thật (DB).</summary>
    [Fact]
    public async Task StaleAdminClaim_WithoutGlobalGrant_CannotUpdatePermissions()
    {
        var (f, caller, group, _, businessPerm) = Setup();
        f.ActAs(caller.Id); // không còn quyền Global nào
        f.Current.Setup(c => c.IsAdmin).Returns(true); // token cũ
        f.Permissions.Setup(p => p.HasPermissionAsync(caller.Id, It.IsAny<string>(), null, null, null, It.IsAny<CancellationToken>())).ReturnsAsync(false);

        var result = await Service(f).UpdatePermissionsAsync(group.Id, new UpdateGroupPermissionsRequest { PermissionIds = new List<Guid> { businessPerm.Id } });

        result.Success.Should().BeFalse();
        f.Db.UserGroupPermissions.Any(gp => gp.UserGroupId == group.Id).Should().BeFalse();
    }

    /// <summary>Review đợt 2: sửa quyền qua drawer nhóm phải đổi phiên bản nhóm để ma trận phát hiện xung đột.</summary>
    [Fact]
    public async Task UpdatePermissions_TouchesGroup()
    {
        var (f, _, group, _, businessPerm) = Setup();
        var before = group.UpdatedAtUtc;

        (await Service(f).UpdatePermissionsAsync(group.Id, new UpdateGroupPermissionsRequest { PermissionIds = new List<Guid> { businessPerm.Id } })).Success.Should().BeTrue();

        f.Db.UserGroups.Single(g => g.Id == group.Id).UpdatedAtUtc.Should().NotBe(before);
    }
}
