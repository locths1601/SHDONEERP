using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.AspNetCore.Routing;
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
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.Architecture;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T08 — bảo mật của thiết bị chấm công:
///  - quản lý thiết bị: policy <c>ta.log.view</c> (xem) / <c>ta.log.create</c> (khai báo, sửa, cấp lại khóa, ngừng — Q-PERM-1) VÀ
///    kiểm tra lại tại pháp nhân của thiết bị ở tầng service; thiếu quyền là 403;
///  - máy đẩy log: endpoint DUY NHẤT của TA không cần đăng nhập; bộ lọc khóa thiết bị chạy trước khi đọc nội dung; khóa thiếu,
///    lạ, đã đổi hay thiết bị ngừng dùng đều nhận cùng một 401 không kèm chi tiết, và khóa không bao giờ bị trả lại.
/// </summary>
public class TaLogsDeviceApiSecurityTests
{
    private const string ViewPolicy = "Permission:ta.log.view";
    private const string CreatePolicy = "Permission:ta.log.create";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly string _databaseName = Guid.NewGuid().ToString();

    public TaLogsDeviceApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
    }

    private void Grant(string permissionCode)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private ShdOneErpDbContext CreateDb()
    {
        var db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(_databaseName).Options);
        if (!db.LegalEntities.Any())
        {
            var le = new LegalEntity("SHD", "Pháp nhân SHD", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, _le);
            db.LegalEntities.Add(le);
            db.SaveChanges();
        }
        return db;
    }

    private static HttpContext Http() => new DefaultHttpContext();

    private TaDevicesController DevicesController(ShdOneErpDbContext db) =>
        new(Mock.Of<ITaLogsReadService>(), new TaLogsDeviceService(db, _signedInUser.Object, _permissions.Object))
        {
            ControllerContext = new ControllerContext { HttpContext = Http() }
        };

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    // ------------------------------------------------------------------ Quản lý thiết bị — policy của endpoint

    private static IEnumerable<MethodInfo> ActionsOf<T>() =>
        typeof(T).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any());

    private static string? PolicyOf(string action) =>
        typeof(TaDevicesController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Fact]
    public void DeviceManagement_EveryAction_DeclaresALogPermissionPolicy_AndNoneIsAnonymous()
    {
        ActionsOf<TaDevicesController>().Should().HaveCount(5);
        foreach (var action in ActionsOf<TaDevicesController>())
        {
            action.GetCustomAttributes<AllowAnonymousAttribute>(inherit: true).Should().BeEmpty();
            action.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy.Should().StartWith("Permission:ta.log.");
        }
    }

    [Theory]
    [InlineData(nameof(TaDevicesController.GetDevices), ViewPolicy)]
    [InlineData(nameof(TaDevicesController.CreateDevice), CreatePolicy)]
    [InlineData(nameof(TaDevicesController.UpdateDevice), CreatePolicy)]
    [InlineData(nameof(TaDevicesController.RegenerateKey), CreatePolicy)]
    [InlineData(nameof(TaDevicesController.SetStatus), CreatePolicy)]
    public void DeviceManagement_UsesTheExpectedPolicy(string action, string expectedPolicy)
        => PolicyOf(action).Should().Be(expectedPolicy);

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
    [InlineData(nameof(TaDevicesController.CreateDevice))]
    [InlineData(nameof(TaDevicesController.RegenerateKey))]
    [InlineData(nameof(TaDevicesController.SetStatus))]
    public async Task DeviceManagement_SignedInWithOnlyLogView_IsForbiddenByTheEndpointPolicy(string action)
    {
        Grant("ta.log.view");

        var result = await EvaluatePolicyOf(action);

        result.Forbidden.Should().BeTrue("xem được không có nghĩa là quản lý được thiết bị");
        result.Challenged.Should().BeFalse();
    }

    [Fact]
    public async Task DeviceManagement_WithLogCreate_PassesTheEndpointPolicy()
    {
        Grant("ta.log.create");

        (await EvaluatePolicyOf(nameof(TaDevicesController.CreateDevice))).Succeeded.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Quản lý thiết bị — qua HTTP

    [Fact]
    public async Task CreateDevice_WithoutLogCreateInTheLegalEntity_Returns403_AndWritesNothing()
    {
        await using var db = CreateDb();
        Grant("ta.log.view");

        var result = await DevicesController(db).CreateDevice(new CreateTaDeviceRequest { LegalEntityId = _le, Serial = "ZK-1", Name = "Máy A" }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaDevices.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task RegenerateKey_WithoutLogCreateInTheDevicesLegalEntity_Returns403()
    {
        await using var db = CreateDb();
        var device = new TaDevice(_le, "ZK-1", "Máy A", null, null);
        db.TaDevices.Add(device);
        await db.SaveChangesAsync();
        Grant("ta.log.view");

        var result = await DevicesController(db).RegenerateKey(device.Id, new ChangeTaDeviceKeyRequest(), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    [Fact]
    public async Task CreateDevice_WithLogCreate_Returns200_WithTheKeyOnce()
    {
        await using var db = CreateDb();
        Grant("ta.log.create");

        var result = await DevicesController(db).CreateDevice(new CreateTaDeviceRequest { LegalEntityId = _le, Serial = "ZK-1", Name = "Máy A" }, CancellationToken.None);

        var ok = result.Should().BeOfType<OkObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(ok.Value));
        doc.RootElement.GetProperty("data").GetProperty("ApiKey").GetString().Should().StartWith(TaDeviceApiKey.Prefix);
    }

    // ------------------------------------------------------------------ Máy đẩy log — endpoint không cần đăng nhập

    [Fact]
    public void Push_IsTheOnlyTaActionReachableWithoutSigningIn()
    {
        var anonymous = ControllerActionPolicyGuardTests.Inventory(typeof(ApiControllerBase).Assembly)
            .Where(a => a.Controller.StartsWith("Ta", StringComparison.Ordinal) || a.Controller.StartsWith("MyTa", StringComparison.Ordinal))
            .Where(a => a.Protection == ControllerActionPolicyGuardTests.Protection.Anonymous)
            .Select(a => a.Key);

        anonymous.Should().Equal("TaDevicePushController.Push");
    }

    [Fact]
    public void Push_IsAnonymousOnlyForUsers_TheDeviceKeyFilterGuardsIt_AndNoUserSessionIsNeeded()
    {
        var push = typeof(TaDevicePushController).GetMethod(nameof(TaDevicePushController.Push))!;

        push.GetCustomAttributes<AllowAnonymousAttribute>().Should().ContainSingle();
        push.GetCustomAttributes<TypeFilterAttribute>().Should().ContainSingle(f => f.ImplementationType == typeof(TaDeviceKeyAuthorizationFilter));
        typeof(TaDevicePushController).GetCustomAttributes<AuthorizeAttribute>().Should().BeEmpty("không có phiên người dùng nào để kiểm");
        ActionsOf<TaDevicePushController>().Should().ContainSingle("controller này không được mở thêm endpoint ẩn danh nào");
    }

    private async Task<(ShdOneErpDbContext Db, TaDevice Device, string Key)> SeedDeviceAsync()
    {
        var db = CreateDb();
        var device = new TaDevice(_le, "ZK-1", "Máy A", null, null);
        var key = TaDeviceApiKey.Generate();
        device.SetKeyHash(TaDeviceApiKey.Hash(key), null);
        db.TaDevices.Add(device);
        await db.SaveChangesAsync();
        return (db, device, key);
    }

    private static async Task<AuthorizationFilterContext> RunFilterAsync(ShdOneErpDbContext db, string? headerValue)
    {
        var http = new DefaultHttpContext();
        if (headerValue != null) http.Request.Headers[TaDeviceApiKey.HeaderName] = headerValue;
        var context = new AuthorizationFilterContext(new ActionContext(http, new RouteData(), new ActionDescriptor()), new List<IFilterMetadata>());
        var filter = new TaDeviceKeyAuthorizationFilter(new TaLogsDevicePushService(db, TimeProvider.System));
        await filter.OnAuthorizationAsync(context);
        return context;
    }

    private static string Body(IActionResult result) => JsonSerializer.Serialize(((ObjectResult)result).Value);

    [Fact]
    public async Task Push_IsRefusedWith401_ForAMissingUnknownRotatedOrInactiveKey_WithTheSameBodyAndNoDetail()
    {
        var (db, device, key) = await SeedDeviceAsync();
        await using var _ = db;
        var (inactive, inactiveKey) = (new TaDevice(_le, "ZK-2", "Máy B", null, null), TaDeviceApiKey.Generate());
        inactive.SetKeyHash(TaDeviceApiKey.Hash(inactiveKey), null);
        inactive.SetActive(false, null);
        db.TaDevices.Add(inactive);
        device.SetKeyHash(TaDeviceApiKey.Hash(TaDeviceApiKey.Generate()), null); // khóa `key` vừa bị thay
        await db.SaveChangesAsync();

        var refusals = new List<IActionResult>();
        foreach (var presented in new[] { null, "", TaDeviceApiKey.Generate(), key, inactiveKey })
        {
            var context = await RunFilterAsync(db, presented);
            context.Result.Should().NotBeNull($"khóa '{(presented == null ? "(không có)" : "…")}' phải bị từ chối");
            ((ObjectResult)context.Result!).StatusCode.Should().Be(StatusCodes.Status401Unauthorized);
            TaDeviceKeyAuthorizationFilter.DeviceOf(context.HttpContext).Should().BeNull();
            refusals.Add(context.Result);
        }

        // Cùng một nội dung cho mọi lý do (không cho biết thiết bị có tồn tại, đã đổi khóa hay bị ngừng) — trừ mã truy vết.
        var bodies = refusals.Select(r => JsonDocument.Parse(Body(r)).RootElement.GetProperty("error").GetRawText()).Distinct().ToList();
        bodies.Should().ContainSingle();
        bodies[0].Should().Contain("UNAUTHORIZED");
        refusals.Select(Body).Should().AllSatisfy(b => b.Should().NotContain(key[TaDeviceApiKey.Prefix.Length..]).And.NotContain(inactiveKey[TaDeviceApiKey.Prefix.Length..]));
    }

    [Fact]
    public async Task Push_WithTheCurrentKey_PassesTheFilter_AndTheActionWritesTheLogs()
    {
        var (db, device, key) = await SeedDeviceAsync();
        await using var _ = db;
        var employee = new Employee("NV001", Guid.NewGuid(), null, _le, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        db.Employees.Add(employee);
        db.TaEmployeeTimeProfiles.Add(new TaEmployeeTimeProfile(employee.Id, _le, "1001", false, false, false, null));
        await db.SaveChangesAsync();

        var context = await RunFilterAsync(db, key);
        context.Result.Should().BeNull();
        TaDeviceKeyAuthorizationFilter.DeviceOf(context.HttpContext).Should().Be(new TaAuthenticatedDevice(device.Id, _le));

        var controller = new TaDevicePushController(new TaLogsDevicePushService(db, TimeProvider.System))
        {
            ControllerContext = new ControllerContext { HttpContext = context.HttpContext }
        };
        var result = await controller.Push(new TaDevicePushRequest
        {
            Logs = new() { new TaDevicePushLogDto { AttendanceCode = "1001", Time = "2026-12-01T08:00" } }
        }, CancellationToken.None);

        var ok = result.Should().BeOfType<OkObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(ok.Value));
        doc.RootElement.GetProperty("data").GetProperty("AcceptedRows").GetInt32().Should().Be(1);
        (await db.TaAttendanceLogs.SingleAsync()).DeviceId.Should().Be(device.Id);
    }

    [Fact]
    public async Task Push_ReachedWithoutTheFilter_IsStillRefused()
    {
        await using var db = CreateDb();
        var controller = new TaDevicePushController(new TaLogsDevicePushService(db, TimeProvider.System))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        var result = await controller.Push(new TaDevicePushRequest(), CancellationToken.None);

        ((ObjectResult)result).StatusCode.Should().Be(StatusCodes.Status401Unauthorized);
    }
}
