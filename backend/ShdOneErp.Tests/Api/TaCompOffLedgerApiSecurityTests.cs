using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using ShdOneErp.Api.Authorization;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T26 — bảo mật của API sổ nghỉ bù: xem (<c>ta.leave_balance.view</c>) và điều chỉnh (<c>ta.leave_balance.edit</c>) mỗi quyền được kiểm
/// ở policy của endpoint VÀ ở tầng service theo pháp nhân của nhân viên; đường tự phục vụ chỉ cần đăng nhập và không nhận mã nhân viên.
/// </summary>
public class TaCompOffLedgerApiSecurityTests
{
    private const string View = "ta.leave_balance.view";
    private const string Edit = "ta.leave_balance.edit";
    private const string Import = "ta.leave_balance.import";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaCompOffLedgerReadService> _read = new();

    public TaCompOffLedgerApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        _read.Setup(r => r.GetLedgerAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(new TaCompOffLedgerDto());
    }

    private void Grant(string permissionCode)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private static ShdOneErpDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaCompOffLedgerController Controller(ShdOneErpDbContext db)
        => new(new TaCompOffLedgerService(db, _signedInUser.Object, _permissions.Object, _read.Object))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

    private static async Task<Employee> AddEmployeeAsync(ShdOneErpDbContext db, Guid legalEntityId, string code)
    {
        var employee = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        db.Employees.Add(employee);
        await db.SaveChangesAsync();
        return employee;
    }

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    private static CreateTaCompOffAdjustmentRequest Adjust(Guid employeeId) => new() { EmployeeId = employeeId, Minutes = 120, Note = "Bù OT nhập tay" };

    // ------------------------------------------------------------------ Policy của endpoint

    private static IEnumerable<MethodInfo> Actions(Type controller) =>
        controller.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any());

    private static string? PolicyOf(string action) =>
        typeof(TaCompOffLedgerController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Theory]
    [InlineData(nameof(TaCompOffLedgerController.GetPaged), View)]
    [InlineData(nameof(TaCompOffLedgerController.GetLedger), View)]
    [InlineData(nameof(TaCompOffLedgerController.Adjust), Edit)]
    public void EachAction_UsesItsOwnPermissionPolicy(string action, string permission)
        => PolicyOf(action).Should().Be($"Permission:{permission}");

    [Fact]
    public void NoActionIsLeftWithoutAPolicy()
        => Actions(typeof(TaCompOffLedgerController)).Should().HaveCount(3)
            .And.OnlyContain(a => a.GetCustomAttributes<AuthorizeAttribute>(true).Single().Policy!.StartsWith("Permission:ta.leave_balance."));

    private async Task<PolicyAuthorizationResult> EvaluatePolicyOf(string action)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthorization();
        services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
        services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddSingleton(_signedInUser.Object);
        services.AddSingleton(_permissions.Object);
        await using var provider = services.BuildServiceProvider();

        var policy = await provider.GetRequiredService<IAuthorizationPolicyProvider>().GetPolicyAsync(PolicyOf(action)!);
        var principal = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim("sub", _userId.ToString()) }, "Bearer"));
        var authentication = AuthenticateResult.Success(new AuthenticationTicket(principal, "Bearer"));
        var context = new DefaultHttpContext { RequestServices = provider, User = principal };

        return await provider.GetRequiredService<IPolicyEvaluator>().AuthorizeAsync(policy!, authentication, context, resource: null);
    }

    [Theory]
    [InlineData(nameof(TaCompOffLedgerController.GetPaged), View)]
    [InlineData(nameof(TaCompOffLedgerController.GetLedger), View)]
    [InlineData(nameof(TaCompOffLedgerController.Adjust), Edit)]
    public async Task EndpointPolicy_IsPassedOnlyByItsOwnPermission(string action, string permission)
    {
        foreach (var other in new[] { View, Edit, Import }.Where(p => p != permission)) Grant(other);

        var denied = await EvaluatePolicyOf(action);
        denied.Forbidden.Should().BeTrue($"{action} cần đúng quyền {permission}");

        Grant(permission);
        (await EvaluatePolicyOf(action)).Succeeded.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Tầng service theo pháp nhân

    [Fact]
    public async Task GetLedger_ForAnEmployeeOfAnotherLegalEntity_Returns403_AndReadsNothing()
    {
        await using var db = CreateDb();
        var outsider = await AddEmployeeAsync(db, _otherLe, "NV900");
        Grant(View); // chỉ có quyền tại _le

        ReadError(await Controller(db).GetLedger(outsider.Id, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        _read.Verify(r => r.GetLedgerAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task GetLedger_WithViewAtTheEmployeesLegalEntity_Returns200()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, _le, "NV001");
        Grant(View);

        (await Controller(db).GetLedger(employee.Id, CancellationToken.None)).Should().BeOfType<OkObjectResult>();
    }

    [Theory]
    [InlineData(View)]
    [InlineData(Import)]
    public async Task Adjust_WithoutEditAtTheEmployeesLegalEntity_Returns403_AndWritesNothing(string onlyPermission)
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, _le, "NV001");
        Grant(onlyPermission);

        ReadError(await Controller(db).Adjust(Adjust(employee.Id), CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaCompOffLedger.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Adjust_ForAnEmployeeOfAnotherLegalEntity_Returns403()
    {
        await using var db = CreateDb();
        var outsider = await AddEmployeeAsync(db, _otherLe, "NV900");
        Grant(Edit);

        ReadError(await Controller(db).Adjust(Adjust(outsider.Id), CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaCompOffLedger.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Adjust_WithEdit_AppendsTheRow()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, _le, "NV001");
        Grant(Edit);

        (await Controller(db).Adjust(Adjust(employee.Id), CancellationToken.None)).Should().BeOfType<OkObjectResult>();
        (await db.TaCompOffLedger.SingleAsync()).Minutes.Should().Be(120);
    }

    // ------------------------------------------------------------------ Tự phục vụ

    [Fact]
    public void SelfServiceLedger_RequiresSignIn_AndNeverAcceptsAnEmployeeId()
    {
        var controller = typeof(MyTaCompOffLedgerController);
        controller.GetCustomAttribute<AuthorizeAttribute>().Should().NotBeNull("endpoint tự phục vụ phải yêu cầu đăng nhập");
        controller.GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/me/ta");

        var action = Actions(controller).Should().ContainSingle().Subject;
        action.GetCustomAttribute<AllowAnonymousAttribute>().Should().BeNull();
        action.GetParameters().Select(p => p.ParameterType).Should().Equal(typeof(CancellationToken));
    }

    [Fact]
    public async Task SelfServiceLedger_AsksTheReadServiceForTheSignedInUserOnly()
    {
        var read = new Mock<ITaCompOffLedgerReadService>();
        read.Setup(r => r.GetMineAsync(It.IsAny<CancellationToken>())).ReturnsAsync(new TaCompOffLedgerDto());
        var controller = new MyTaCompOffLedgerController(read.Object) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

        (await controller.GetMyCompOffLedger(CancellationToken.None)).Should().BeOfType<OkObjectResult>();
        read.Verify(r => r.GetMineAsync(It.IsAny<CancellationToken>()), Times.Once);
        read.VerifyNoOtherCalls();
    }
}
