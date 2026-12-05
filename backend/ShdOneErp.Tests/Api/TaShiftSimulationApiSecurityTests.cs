using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using ShdOneErp.Api.Authorization;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// S3 — <c>POST api/v1/ta/setup/shifts/{id}/simulate</c>: policy <c>ta.setup.view</c> (giả lập chỉ đọc, không cần quyền sửa cấu hình).
/// Chưa đăng nhập → 401; đăng nhập không có <c>ta.setup.view</c> → 403; chỉ có <c>ta.setup.view</c> → tới được service (200).
/// Lỗi của service: <c>TA_SIMULATION_NOT_FOUND</c> → 404, <c>TA_SIMULATION_INVALID_INPUT</c> → 400.
/// </summary>
public class TaShiftSimulationApiSecurityTests
{
    private const string Action = nameof(TaSetupController.SimulateShift);

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _shiftId = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaShiftSimulator> _simulator = new();

    public TaShiftSimulationApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        _simulator.Setup(s => s.SimulateAsync(_userId, _shiftId, It.IsAny<TaShiftSimulationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaShiftSimulationResult(new TaTimecardEngineDayRow { DailyPatternId = Guid.NewGuid(), RecognizedCardCount = 1m },
                Array.Empty<TaTimecardEngineOtRow>(), 0, Array.Empty<TaSimPeriodRow>(), Array.Empty<TaSimSegmentRow>()));
    }

    private void Grant(string permissionCode)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private TaSetupController Controller() =>
        new(Mock.Of<ITaSetupReadService>(), Mock.Of<ITaSetupWriteService>(),
            new TaShiftSimulationService(_simulator.Object, _signedInUser.Object, _permissions.Object))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

    private TaShiftSimulationRequest Request() => new() { LegalEntityId = _le, DayKind = "Required", Punches = [new TaSimPunch { Minute = 475 }] };

    private static (int? Status, JsonElement Body) Read(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        return (objectResult.StatusCode, JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value)).RootElement.Clone());
    }

    private async Task<PolicyAuthorizationResult> EvaluatePolicy(bool signedIn)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthorization();
        services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
        services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddSingleton(_signedInUser.Object);
        services.AddSingleton(_permissions.Object);
        await using var provider = services.BuildServiceProvider();

        var policyName = typeof(TaSetupController).GetMethod(Action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy!;
        var policy = await provider.GetRequiredService<IAuthorizationPolicyProvider>().GetPolicyAsync(policyName);
        var principal = signedIn
            ? new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim("sub", _userId.ToString()) }, "Bearer"))
            : new ClaimsPrincipal(new ClaimsIdentity());
        var authentication = signedIn
            ? AuthenticateResult.Success(new AuthenticationTicket(principal, "Bearer"))
            : AuthenticateResult.NoResult();
        var context = new DefaultHttpContext { RequestServices = provider, User = principal };

        return await provider.GetRequiredService<IPolicyEvaluator>().AuthorizeAsync(policy!, authentication, context, resource: null);
    }

    [Fact]
    public void Simulate_IsAPost_OnTheShiftRoute_WithTheSetupViewPolicy()
    {
        var method = typeof(TaSetupController).GetMethod(Action)!;

        method.GetCustomAttribute<HttpPostAttribute>()!.Template.Should().Be("shifts/{id:guid}/simulate");
        method.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy.Should().Be("Permission:ta.setup.view");
    }

    [Fact]
    public async Task NotSignedIn_Is401()
    {
        var result = await EvaluatePolicy(signedIn: false);

        result.Challenged.Should().BeTrue("chưa đăng nhập là 401");
    }

    [Fact]
    public async Task SignedInWithoutSetupView_Is403_EvenWithOtherTaPermissions()
    {
        Grant("ta.timecard.view");
        Grant("ta.timecard.manage");

        var result = await EvaluatePolicy(signedIn: true);

        result.Forbidden.Should().BeTrue("thiếu ta.setup.view là 403");
        result.Challenged.Should().BeFalse();
    }

    [Fact]
    public async Task SetupViewOnly_WithoutManage_PassesThePolicy_AndGets200()
    {
        Grant("ta.setup.view");

        (await EvaluatePolicy(signedIn: true)).Succeeded.Should().BeTrue();

        var (status, body) = Read(await Controller().SimulateShift(_shiftId, Request(), CancellationToken.None));
        status.Should().Be(StatusCodes.Status200OK);
        body.GetProperty("success").GetBoolean().Should().BeTrue();
    }

    [Fact]
    public async Task ServiceNotFound_Is404_WithTheSimulationCode()
    {
        Grant("ta.setup.view");
        _simulator.Setup(s => s.SimulateAsync(_userId, _shiftId, It.IsAny<TaShiftSimulationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((TaShiftSimulationResult?)null);

        var (status, body) = Read(await Controller().SimulateShift(_shiftId, Request(), CancellationToken.None));

        status.Should().Be(StatusCodes.Status404NotFound);
        body.GetProperty("error").GetProperty("code").GetString().Should().Be("TA_SIMULATION_NOT_FOUND");
    }

    [Fact]
    public async Task InvalidInput_Is400_WithErrorsKeyedByFieldPath()
    {
        Grant("ta.setup.view");
        var request = Request();
        request.Punches.Add(new TaSimPunch { Minute = 3000 });

        var (status, body) = Read(await Controller().SimulateShift(_shiftId, request, CancellationToken.None));

        status.Should().Be(StatusCodes.Status400BadRequest);
        var error = body.GetProperty("error");
        error.GetProperty("code").GetString().Should().Be("TA_SIMULATION_INVALID_INPUT");
        error.GetProperty("details").EnumerateArray().Select(d => d.GetProperty("Field").GetString()).Should().Contain("punches[1].minute");
    }
}
