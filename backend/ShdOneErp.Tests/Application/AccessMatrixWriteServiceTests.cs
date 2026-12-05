using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Modules.Identity.AccessMatrix;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Enums;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Lưu ma trận nhóm × quyền (đợt 2): theo lô, tất cả hoặc không gì, kiểm version từng nhóm, chống leo thang identity.*.</summary>
public class AccessMatrixWriteServiceTests
{
    private sealed class World
    {
        public UserAccountServiceTests.Fixture F { get; } = new();
        public UserGroup Sales { get; }
        public UserGroup Hr { get; }
        public Permission Approve { get; }
        public Permission Export { get; }
        public Permission IdentityView { get; }
        public User Member { get; }

        public World()
        {
            Sales = new UserGroup("SALES", "Kinh doanh", null, ScopeType.Global);
            Hr = new UserGroup("HR", "Nhân sự", null, ScopeType.LegalEntity);
            Approve = new Permission("hrm.offboarding.approve", "Duyệt nghỉ việc", "HRM");
            Export = new Permission("hrm.employee.export", "Xuất nhân sự", "HRM");
            IdentityView = new Permission("identity.user.view", "Xem tài khoản", "Identity");
            F.Db.UserGroups.AddRange(Sales, Hr);
            F.Db.Permissions.AddRange(Approve, Export, IdentityView);
            F.Db.UserGroupPermissions.Add(new UserGroupPermission(Hr.Id, Export.Id));
            F.Db.SaveChanges();
            Member = F.AddUser("nv.sales");
            F.Db.UserGroupMembers.Add(new UserGroupMember(Member.Id, Sales.Id));
            F.Db.SaveChanges();
        }

        public AccessMatrixWriteService Service() => new(F.Db, F.Current.Object, F.Cache.Object, F.Guard);

        public static string V(UserGroup g) => Convert.ToBase64String(g.RowVersion);

        public SaveAccessMatrixRequest Request(params (UserGroup g, Permission p, bool granted)[] changes)
        {
            var req = new SaveAccessMatrixRequest();
            foreach (var (g, p, granted) in changes) req.Changes.Add(new AccessMatrixChange { UserGroupId = g.Id, PermissionId = p.Id, Granted = granted });
            foreach (var g in changes.Select(c => c.g).Distinct()) req.GroupVersions.Add(new AccessMatrixGroupVersion { UserGroupId = g.Id, RowVersionBase64 = V(g) });
            return req;
        }

        public bool Has(UserGroup g, Permission p) => F.Db.UserGroupPermissions.AsNoTracking().Any(x => x.UserGroupId == g.Id && x.PermissionId == p.Id);
    }

    [Fact]
    public async Task Save_AddsAndRemoves_InvalidatesMembers()
    {
        var w = new World();

        var result = await w.Service().SaveAsync(w.Request((w.Sales, w.Approve, true), (w.Hr, w.Export, false)));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Added.Should().Be(1);
        result.Data.Removed.Should().Be(1);
        w.Has(w.Sales, w.Approve).Should().BeTrue();
        w.Has(w.Hr, w.Export).Should().BeFalse();
        w.F.Cache.Verify(c => c.InvalidateUser(w.Member.Id), Times.AtLeastOnce);
    }

    [Fact]
    public async Task Save_StaleVersion_Conflict_NothingSaved()
    {
        var w = new World();
        var req = w.Request((w.Sales, w.Approve, true), (w.Hr, w.Export, false));
        req.GroupVersions.Single(v => v.UserGroupId == w.Hr.Id).RowVersionBase64 = Convert.ToBase64String(new byte[] { 9, 9, 9, 9, 9, 9, 9, 9 });

        var result = await w.Service().SaveAsync(req);

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        w.Has(w.Sales, w.Approve).Should().BeFalse();
        w.Has(w.Hr, w.Export).Should().BeTrue();
    }

    [Fact]
    public async Task Save_MissingVersion_Conflict()
    {
        var w = new World();
        var req = w.Request((w.Sales, w.Approve, true));
        req.GroupVersions.Clear();

        (await w.Service().SaveAsync(req)).ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task Save_IdentityChange_ByNonAdmin_Forbidden_NothingSaved()
    {
        var w = new World();
        var hr = w.F.AddUser("hr.matrix");
        w.F.ActAs(hr.Id, "identity.permission.assign");

        var result = await w.Service().SaveAsync(w.Request((w.Sales, w.Approve, true), (w.Sales, w.IdentityView, true)));

        result.ErrorCode.Should().Be("FORBIDDEN");
        w.Has(w.Sales, w.Approve).Should().BeFalse();
    }

    [Fact]
    public async Task Save_BusinessChange_ByNonAdminWithAssign_Allowed()
    {
        var w = new World();
        var hr = w.F.AddUser("hr.matrix2");
        w.F.ActAs(hr.Id, "identity.permission.assign");

        (await w.Service().SaveAsync(w.Request((w.Sales, w.Approve, true)))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task Save_WithoutAssignPermission_Forbidden()
    {
        var w = new World();
        var viewer = w.F.AddUser("viewer");
        w.F.ActAs(viewer.Id, "identity.permission.view");

        (await w.Service().SaveAsync(w.Request((w.Sales, w.Approve, true)))).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task Save_AdministratorsGroup_Rejected()
    {
        var w = new World();

        var result = await w.Service().SaveAsync(w.Request((w.F.AdminGroup, w.Approve, true)));

        result.ErrorCode.Should().Be("CANNOT_MODIFY_ADMIN_PERMISSIONS");
    }

    [Fact]
    public async Task Save_UnknownPermission_NotFound_NothingSaved()
    {
        var w = new World();
        var req = w.Request((w.Sales, w.Approve, true));
        req.Changes.Add(new AccessMatrixChange { UserGroupId = w.Sales.Id, PermissionId = Guid.NewGuid(), Granted = true });

        (await w.Service().SaveAsync(req)).ErrorCode.Should().Be("NOT_FOUND");
        w.Has(w.Sales, w.Approve).Should().BeFalse();
    }

    [Fact]
    public async Task Save_Empty_ValidationError()
    {
        var w = new World();
        (await w.Service().SaveAsync(new SaveAccessMatrixRequest())).ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task Save_Idempotent_NoOpChanges()
    {
        var w = new World();

        var result = await w.Service().SaveAsync(w.Request((w.Hr, w.Export, true), (w.Sales, w.Approve, false)));

        result.Success.Should().BeTrue();
        result.Data!.Added.Should().Be(0);
        result.Data.Removed.Should().Be(0);
    }

    [Fact]
    public async Task Save_TouchesGroup_SoUpdatedAtChanges()
    {
        var w = new World();
        var before = w.Sales.UpdatedAtUtc;

        await w.Service().SaveAsync(w.Request((w.Sales, w.Approve, true)));

        (await w.F.Db.UserGroups.AsNoTracking().SingleAsync(g => g.Id == w.Sales.Id)).UpdatedAtUtc.Should().NotBe(before);
    }
}
