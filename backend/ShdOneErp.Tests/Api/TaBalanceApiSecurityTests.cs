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
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T21 — bảo mật của API quỹ phép: ba quyền <c>ta.leave_balance.view</c> / <c>.edit</c> / <c>.import</c> độc lập, mỗi quyền
/// được kiểm ở policy của endpoint VÀ ở tầng service theo pháp nhân; đường tự phục vụ chỉ cần đăng nhập và không nhận mã nhân viên.
/// </summary>
public class TaBalanceApiSecurityTests
{
    private const string View = "ta.leave_balance.view";
    private const string Edit = "ta.leave_balance.edit";
    private const string Import = "ta.leave_balance.import";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();

    public TaBalanceApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        // Moq mặc định trả false cho mọi câu hỏi "có quyền không".
    }

    /// <summary>Cấp một mã quyền tại pháp nhân <see cref="_le"/> (không cấp ở <see cref="_otherLe"/>).</summary>
    private void Grant(string permissionCode)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private static ShdOneErpDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaLeaveBalancesController Controller(ShdOneErpDbContext db)
    {
        var read = Mock.Of<ITaLeaveBalanceReadService>();
        return new TaLeaveBalancesController(read,
            new TaLeaveEntitlementWriteService(db, _signedInUser.Object, _permissions.Object),
            new TaLeaveEntitlementImportService(db, _signedInUser.Object, _permissions.Object, read))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
    }

    private static async Task<Employee> AddEmployeeAsync(ShdOneErpDbContext db, Guid legalEntityId, string code)
    {
        var employee = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        db.Employees.Add(employee);
        await db.SaveChangesAsync();
        return employee;
    }

    private static async Task<TaLeaveType> AddLeaveTypeAsync(ShdOneErpDbContext db, string code, bool deduct = true)
    {
        var type = new TaLeaveType(null, code, $"Loại {code}", new TaLeaveTypeValues(TaLeavePayTypes.Paid, deduct, true, true, false, false, null, 0), null);
        db.TaLeaveTypes.Add(type);
        await db.SaveChangesAsync();
        return type;
    }

    private static async Task<TaLeaveEntitlement> AddEntitlementAsync(ShdOneErpDbContext db, Employee employee, TaLeaveType type, decimal days)
    {
        var entitlement = new TaLeaveEntitlement(employee.Id, employee.LegalEntityId, type.Id, 2099, null, days, null, null)
        {
            RowVersion = Guid.NewGuid().ToByteArray()[..8]
        };
        db.TaLeaveEntitlements.Add(entitlement);
        await db.SaveChangesAsync();
        return entitlement;
    }

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    private static IFormFile AnyFile()
    {
        var bytes = new byte[] { 1, 2, 3 };
        return new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", "quy-phep.xlsx");
    }

    // ------------------------------------------------------------------ Policy của endpoint

    private static IEnumerable<MethodInfo> Actions(Type controller) =>
        controller.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any());

    private static string? PolicyOf(string action) =>
        typeof(TaLeaveBalancesController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Theory]
    [InlineData(nameof(TaLeaveBalancesController.GetPaged), View)]
    [InlineData(nameof(TaLeaveBalancesController.GetLeaveTypes), View)]
    [InlineData(nameof(TaLeaveBalancesController.GetEntitlements), View)]
    [InlineData(nameof(TaLeaveBalancesController.CreateEntitlement), Edit)]
    [InlineData(nameof(TaLeaveBalancesController.UpdateEntitlement), Edit)]
    [InlineData(nameof(TaLeaveBalancesController.ImportTemplate), Import)]
    [InlineData(nameof(TaLeaveBalancesController.ImportPreview), Import)]
    [InlineData(nameof(TaLeaveBalancesController.ImportCommit), Import)]
    public void EachAction_UsesItsOwnPermissionPolicy(string action, string permission)
        => PolicyOf(action).Should().Be($"Permission:{permission}");

    [Fact]
    public void NoActionIsLeftWithoutAPolicy()
        => Actions(typeof(TaLeaveBalancesController)).Should().HaveCount(8)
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

    /// <summary>Mỗi quyền chỉ mở đúng nhóm endpoint của nó: có hai quyền kia vẫn bị 403 ở nhóm còn lại.</summary>
    [Theory]
    [InlineData(nameof(TaLeaveBalancesController.GetPaged), View)]
    [InlineData(nameof(TaLeaveBalancesController.GetEntitlements), View)]
    [InlineData(nameof(TaLeaveBalancesController.CreateEntitlement), Edit)]
    [InlineData(nameof(TaLeaveBalancesController.UpdateEntitlement), Edit)]
    [InlineData(nameof(TaLeaveBalancesController.ImportPreview), Import)]
    [InlineData(nameof(TaLeaveBalancesController.ImportCommit), Import)]
    public async Task EndpointPolicy_IsPassedOnlyByItsOwnPermission(string action, string permission)
    {
        foreach (var other in new[] { View, Edit, Import }.Where(p => p != permission)) Grant(other);

        var denied = await EvaluatePolicyOf(action);
        denied.Forbidden.Should().BeTrue($"{action} cần đúng quyền {permission}");
        denied.Challenged.Should().BeFalse();

        Grant(permission);
        (await EvaluatePolicyOf(action)).Succeeded.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Tầng service: khai báo / sửa theo pháp nhân

    [Fact]
    public async Task CreateEntitlement_WithEdit_CreatesTheRow()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, _le, "NV001");
        var type = await AddLeaveTypeAsync(db, "PN");
        Grant(Edit);

        var result = await Controller(db).CreateEntitlement(
            new CreateTaLeaveEntitlementRequest { EmployeeId = employee.Id, LeaveTypeId = type.Id, Year = 2099, Month = 3, Days = 1.5m, Note = " Vào tháng 3 " }, CancellationToken.None);

        result.Should().BeOfType<OkObjectResult>();
        var row = await db.TaLeaveEntitlements.SingleAsync();
        row.Should().Match<TaLeaveEntitlement>(r => r.EmployeeId == employee.Id && r.LegalEntityId == _le && r.Year == 2099 && r.Month == 3 && r.Days == 1.5m && r.Note == "Vào tháng 3");
        row.CreatedByUserId.Should().Be(_userId);
    }

    [Theory]
    [InlineData(View)]
    [InlineData(Import)]
    public async Task CreateEntitlement_WithoutEditInTheEmployeesLegalEntity_Returns403_AndWritesNothing(string onlyPermission)
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, _le, "NV001");
        var type = await AddLeaveTypeAsync(db, "PN");
        Grant(onlyPermission);

        var result = await Controller(db).CreateEntitlement(
            new CreateTaLeaveEntitlementRequest { EmployeeId = employee.Id, LeaveTypeId = type.Id, Year = 2099, Days = 12m }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaLeaveEntitlements.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task CreateEntitlement_ForAnEmployeeOfAnotherLegalEntity_Returns403()
    {
        await using var db = CreateDb();
        var outsider = await AddEmployeeAsync(db, _otherLe, "NV900");
        var type = await AddLeaveTypeAsync(db, "PN");
        Grant(Edit); // chỉ có quyền tại _le

        var result = await Controller(db).CreateEntitlement(
            new CreateTaLeaveEntitlementRequest { EmployeeId = outsider.Id, LeaveTypeId = type.Id, Year = 2099, Days = 12m }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaLeaveEntitlements.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task CreateEntitlement_Twice_ForTheSameKey_IsRejected()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, _le, "NV001");
        var type = await AddLeaveTypeAsync(db, "PN");
        await AddEntitlementAsync(db, employee, type, 12m);
        Grant(Edit);

        var result = await Controller(db).CreateEntitlement(
            new CreateTaLeaveEntitlementRequest { EmployeeId = employee.Id, LeaveTypeId = type.Id, Year = 2099, Days = 5m }, CancellationToken.None);

        ReadError(result).Code.Should().Be("DUPLICATE_ENTITLEMENT");
        (await db.TaLeaveEntitlements.SingleAsync()).Days.Should().Be(12m);
    }

    [Fact]
    public async Task CreateEntitlement_ForALeaveTypeThatDoesNotDeduct_IsRejected()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, _le, "NV001");
        var type = await AddLeaveTypeAsync(db, "KL", deduct: false);
        Grant(Edit);

        var result = await Controller(db).CreateEntitlement(
            new CreateTaLeaveEntitlementRequest { EmployeeId = employee.Id, LeaveTypeId = type.Id, Year = 2099, Days = 5m }, CancellationToken.None);

        ReadError(result).Code.Should().Be("LEAVE_TYPE_NOT_DEDUCTING");
    }

    [Fact]
    public async Task UpdateEntitlement_WithTheCurrentRowVersion_ChangesDaysAndNote()
    {
        await using var db = CreateDb();
        var entitlement = await AddEntitlementAsync(db, await AddEmployeeAsync(db, _le, "NV001"), await AddLeaveTypeAsync(db, "PN"), 12m);
        Grant(Edit);

        var result = await Controller(db).UpdateEntitlement(entitlement.Id,
            new UpdateTaLeaveEntitlementRequest { Days = 14m, Note = "Thâm niên", RowVersionBase64 = Convert.ToBase64String(entitlement.RowVersion) }, CancellationToken.None);

        result.Should().BeOfType<OkObjectResult>();
        (await db.TaLeaveEntitlements.SingleAsync()).Should().Match<TaLeaveEntitlement>(r => r.Days == 14m && r.Note == "Thâm niên" && r.UpdatedByUserId == _userId);
    }

    [Fact]
    public async Task UpdateEntitlement_StaleRowVersion_Returns409ConcurrencyConflict()
    {
        await using var db = CreateDb();
        var entitlement = await AddEntitlementAsync(db, await AddEmployeeAsync(db, _le, "NV001"), await AddLeaveTypeAsync(db, "PN"), 12m);
        Grant(Edit);

        var result = await Controller(db).UpdateEntitlement(entitlement.Id,
            new UpdateTaLeaveEntitlementRequest { Days = 14m, RowVersionBase64 = Convert.ToBase64String(new byte[8]) }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status409Conflict, "CONCURRENCY_CONFLICT"));
        (await db.TaLeaveEntitlements.SingleAsync()).Days.Should().Be(12m);
    }

    [Fact]
    public async Task UpdateEntitlement_WithoutEditInTheRowsLegalEntity_Returns403_AndChangesNothing()
    {
        await using var db = CreateDb();
        var entitlement = await AddEntitlementAsync(db, await AddEmployeeAsync(db, _otherLe, "NV900"), await AddLeaveTypeAsync(db, "PN"), 12m);
        Grant(Edit); // chỉ có quyền tại _le
        Grant(View);
        Grant(Import);

        var result = await Controller(db).UpdateEntitlement(entitlement.Id,
            new UpdateTaLeaveEntitlementRequest { Days = 99m, RowVersionBase64 = Convert.ToBase64String(entitlement.RowVersion) }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaLeaveEntitlements.SingleAsync()).Days.Should().Be(12m);
    }

    // ------------------------------------------------------------------ Tầng service: nhập

    [Fact]
    public async Task Import_WithEditAndViewButNoImport_Returns403FromTheService()
    {
        await using var db = CreateDb();
        Grant(Edit);
        Grant(View);

        ReadError(await Controller(db).ImportPreview(AnyFile(), CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(await Controller(db).ImportCommit(AnyFile(), CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(await Controller(db).ImportTemplate(CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    // ------------------------------------------------------------------ Tự phục vụ

    [Fact]
    public void SelfServiceBalance_RequiresSignIn_AndNeverAcceptsAnEmployeeId()
    {
        var controller = typeof(MyTaLeaveBalanceController);
        controller.GetCustomAttribute<AuthorizeAttribute>().Should().NotBeNull("endpoint tự phục vụ phải yêu cầu đăng nhập");
        controller.GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/me/ta");

        var actions = Actions(controller).ToList();
        actions.Should().ContainSingle();
        foreach (var action in actions)
        {
            action.GetCustomAttribute<AllowAnonymousAttribute>().Should().BeNull();
            foreach (var parameter in action.GetParameters())
            {
                parameter.Name.Should().NotContainEquivalentOf("employee");
                var properties = parameter.ParameterType.Namespace?.StartsWith("ShdOneErp", StringComparison.Ordinal) == true
                    ? parameter.ParameterType.GetProperties().Select(p => p.Name)
                    : Enumerable.Empty<string>();
                properties.Should().NotContain(p => p.Contains("Employee", StringComparison.OrdinalIgnoreCase),
                    "quỹ của tôi không được nhận mã nhân viên từ trình duyệt");
            }
        }
    }

    [Fact]
    public async Task SelfServiceBalance_AsksTheReadServiceForTheSignedInUserOnly()
    {
        var read = new Mock<ITaLeaveBalanceReadService>();
        read.Setup(r => r.GetMineAsync(It.IsAny<MyTaLeaveBalanceQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<TaLeaveBalanceRowDto> { new() { LeaveTypeCode = "PN", RemainingDays = 3m } });
        var controller = new MyTaLeaveBalanceController(read.Object) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

        var result = await controller.GetMyLeaveBalance(new MyTaLeaveBalanceQuery { Year = 2099 }, CancellationToken.None);

        result.Should().BeOfType<OkObjectResult>();
        read.Verify(r => r.GetMineAsync(It.Is<MyTaLeaveBalanceQuery>(q => q.Year == 2099), It.IsAny<CancellationToken>()), Times.Once);
        read.VerifyNoOtherCalls();
    }
}
