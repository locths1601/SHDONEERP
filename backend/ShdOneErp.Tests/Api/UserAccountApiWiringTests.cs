using System.Reflection;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Modules.Hrm.Accounts;
using ShdOneErp.Application.Modules.Identity.Accounts;
using ShdOneErp.Infrastructure;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>Quản trị tài khoản: mọi endpoint có policy đúng mã quyền; DI resolve được các dịch vụ mới.</summary>
public class UserAccountApiWiringTests
{
    private static IEnumerable<MethodInfo> Actions(Type controller) => controller
        .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
        .Where(m => m.GetCustomAttributes(typeof(HttpMethodAttribute), true).Any());

    private static string? Policy(MethodInfo m) => m.GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>().SingleOrDefault()?.Policy;

    [Fact]
    public void UsersController_EveryActionGatedByIdentityUserPolicy_ExceptLookup()
    {
        var expected = new Dictionary<string, string>
        {
            ["GetPaged"] = "Permission:identity.user.view",
            ["GetById"] = "Permission:identity.user.view",
            ["GetBulkCandidates"] = "Permission:identity.user.create",
            ["Create"] = "Permission:identity.user.create",
            ["BulkCreate"] = "Permission:identity.user.create",
            ["Update"] = "Permission:identity.user.edit",
            ["SetEmployeeLinks"] = "Permission:identity.user.edit",
            ["Lock"] = "Permission:identity.user.manage",
            ["Unlock"] = "Permission:identity.user.manage",
            ["ResetPassword"] = "Permission:identity.user.manage",
            ["RemoveExternalLogin"] = "Permission:identity.user.manage",
        };
        var actions = Actions(typeof(UsersController)).ToList();
        actions.Select(a => a.Name).Should().BeEquivalentTo(expected.Keys.Append("Lookup"));
        foreach (var action in actions.Where(a => a.Name != "Lookup"))
            Policy(action).Should().Be(expected[action.Name], action.Name);
        // Lookup: chỉ [Authorize] ở controller; SP tự fail-closed (cần identity.user.view hoặc identity.group.assign)
        typeof(UsersController).GetCustomAttributes(typeof(AuthorizeAttribute), true).Should().NotBeEmpty();
    }

    [Fact]
    public void EmployeeAccountController_GatedByHrmEmployeePolicies()
    {
        var actions = Actions(typeof(EmployeeAccountController)).ToDictionary(a => a.Name);
        Policy(actions["Get"]).Should().Be("Permission:hrm.employee.view");
        Policy(actions["SetWorkEmail"]).Should().Be("Permission:hrm.employee.edit");
        Policy(actions["SetWorkPhone"]).Should().Be("Permission:hrm.employee.edit");
    }

    [Fact]
    public void EmployeeContactCardController_AnySignedInUser_NoPermissionPolicy()
    {
        // Thẻ liên hệ nhanh: mọi người trong SHD đã đăng nhập (SP fail-closed khi tài khoản không hoạt động)
        typeof(EmployeeContactCardController).GetCustomAttributes(typeof(AuthorizeAttribute), true).Should().NotBeEmpty();
        foreach (var action in Actions(typeof(EmployeeContactCardController)))
            Policy(action).Should().BeNull(action.Name);
    }

    [Fact]
    public void AccessMatrixController_GatedByIdentityPolicies()
    {
        var actions = Actions(typeof(AccessMatrixController)).ToDictionary(a => a.Name);
        Policy(actions["Get"]).Should().Be("Permission:identity.permission.view");
        Policy(actions["GetMemberships"]).Should().Be("Permission:identity.group.view");
        Policy(actions["GetHolders"]).Should().Be("Permission:identity.permission.view");
        Policy(actions["Save"]).Should().Be("Permission:identity.permission.assign");
    }

    [Fact]
    public void AddInfrastructure_ResolvesAccountServices()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DefaultConnection"] = "Server=.;Database=WiringOnly;Trusted_Connection=True;TrustServerCertificate=True",
            ["Jwt:Secret"] = new string('x', 64),
        }).Build();
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<IConfiguration>(config);
        services.AddInfrastructure(config);
        services.AddScoped<ShdOneErp.Application.Modules.Identity.Interfaces.IUserGroupWriteService,
            ShdOneErp.Application.Modules.Identity.Services.UserGroupWriteService>();

        using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();
        scope.ServiceProvider.GetRequiredService<IUserAccountWriteService>().Should().NotBeNull();
        scope.ServiceProvider.GetRequiredService<IUserAccountReadService>().Should().NotBeNull();
        scope.ServiceProvider.GetRequiredService<IUserAccountLockService>().Should().NotBeNull();
        scope.ServiceProvider.GetRequiredService<IEmployeeAccountService>().Should().NotBeNull();
        scope.ServiceProvider.GetRequiredService<ShdOneErp.Application.Modules.Identity.AccessMatrix.IAccessMatrixReadService>().Should().NotBeNull();
        scope.ServiceProvider.GetRequiredService<ShdOneErp.Application.Modules.Identity.AccessMatrix.IAccessMatrixWriteService>().Should().NotBeNull();
        scope.ServiceProvider.GetRequiredService<ShdOneErp.Application.Modules.Identity.Sso.ISsoService>().Should().NotBeNull();
        // SSO tắt mặc định: không có cấu hình → không nhà cung cấp nào hiện trên trang đăng nhập
        scope.ServiceProvider.GetRequiredService<ShdOneErp.Application.Modules.Identity.Sso.ISsoService>().GetProviders().Should().BeEmpty();
    }

    /// <summary>Đợt 3 SSO: start / callback / exchange / providers ẩn danh; link cần đăng nhập.</summary>
    [Fact]
    public void SsoController_AnonymousOnlyWhereTheBrowserNavigates()
    {
        var actions = Actions(typeof(SsoController)).ToDictionary(a => a.Name);
        actions.Keys.Should().BeEquivalentTo(new[] { "Providers", "Start", "Link", "Callback", "Exchange", "MyLinks", "ConfirmLink" });
        foreach (var name in new[] { "Providers", "Start", "Callback", "Exchange" })
            actions[name].GetCustomAttributes(typeof(AllowAnonymousAttribute), true).Should().NotBeEmpty(name);
        foreach (var name in new[] { "Link", "MyLinks", "ConfirmLink" })
        {
            actions[name].GetCustomAttributes(typeof(AllowAnonymousAttribute), true).Should().BeEmpty(name);
            actions[name].GetCustomAttributes(typeof(AuthorizeAttribute), true).Should().NotBeEmpty(name);
        }
        typeof(SsoController).GetCustomAttributes(typeof(AllowAnonymousAttribute), true).Should().BeEmpty();
    }
}
