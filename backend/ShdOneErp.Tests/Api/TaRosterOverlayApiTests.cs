using System.Reflection;
using System.Security.Claims;
using FluentAssertions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using ShdOneErp.Api.Authorization;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// Roster tổng hợp, Task 4 — hai endpoint đọc mới (<c>roster/requests</c>, <c>roster/summary</c>) chỉ mở bằng
/// <c>ta.schedule.view</c>; không có endpoint ghi mới. Chưa đăng nhập → 401; thiếu quyền → 403.
/// </summary>
public class TaRosterOverlayApiTests
{
    private const string ViewPolicy = "Permission:ta.schedule.view";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();

    public TaRosterOverlayApiTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
    }

    private static IEnumerable<MethodInfo> Actions() => typeof(TaScheduleController)
        .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
        .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any());

    private static string RouteOf(MethodInfo action)
    {
        var http = action.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Single();
        return $"{http.HttpMethods.Single()} {http.Template}";
    }

    [Theory]
    [InlineData("GET roster/requests")]
    [InlineData("GET roster/summary")]
    public void RosterRequests_And_Summary_AreGetWithViewPolicy(string route)
    {
        var action = Actions().Should().ContainSingle(a => RouteOf(a) == route).Subject;

        action.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy.Should().Be(ViewPolicy);
    }

    [Fact]
    public void NoNewWriteEndpoint()
    {
        Actions().Select(RouteOf).Where(r => !r.StartsWith("GET ")).Should().BeEquivalentTo(
            "POST assignments", "PUT assignments/{id:guid}", "DELETE assignments/{id:guid}",
            "POST daily-overrides/bulk", "PUT daily-overrides/{id:guid}", "DELETE daily-overrides/{id:guid}",
            "POST daily-overrides/import/preview", "POST daily-overrides/import/commit",
            "POST daily-overrides/import/rows/preview", "POST daily-overrides/import/rows/commit",
            "POST daily-overrides/grid/preview", "POST daily-overrides/grid/commit");
    }

    private void Grant(string permissionCode)
        => _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);

    private async Task<PolicyAuthorizationResult> EvaluatePolicy(string action, bool signedIn)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthorization();
        services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
        services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddSingleton(_signedInUser.Object);
        services.AddSingleton(_permissions.Object);
        await using var provider = services.BuildServiceProvider();

        var policyName = typeof(TaScheduleController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy!;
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

    [Theory]
    [InlineData(nameof(TaScheduleController.GetRosterRequests))]
    [InlineData(nameof(TaScheduleController.GetRosterSummary))]
    public async Task NotSignedIn_Is401(string action)
        => (await EvaluatePolicy(action, signedIn: false)).Challenged.Should().BeTrue();

    [Theory]
    [InlineData(nameof(TaScheduleController.GetRosterRequests))]
    [InlineData(nameof(TaScheduleController.GetRosterSummary))]
    public async Task SignedInWithoutScheduleView_Is403_EvenWithEditAndImport(string action)
    {
        Grant("ta.schedule.edit");
        Grant("ta.schedule.import");

        var result = await EvaluatePolicy(action, signedIn: true);

        result.Forbidden.Should().BeTrue();
        result.Challenged.Should().BeFalse();
    }

    [Theory]
    [InlineData(nameof(TaScheduleController.GetRosterRequests))]
    [InlineData(nameof(TaScheduleController.GetRosterSummary))]
    public async Task ScheduleViewOnly_PassesThePolicy(string action)
    {
        Grant("ta.schedule.view");

        (await EvaluatePolicy(action, signedIn: true)).Succeeded.Should().BeTrue();
    }

    [Fact]
    public async Task Actions_DelegateToTheReadService_And_Return200()
    {
        var read = new Mock<ITaScheduleReadService>();
        read.Setup(r => r.GetRosterRequestsAsync(It.IsAny<TaRosterRequestsQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<TaRosterRequestDto> { new() { RequestType = "Leave" } });
        read.Setup(r => r.GetRosterSummaryAsync(It.IsAny<TaRosterSummaryQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaRosterSummaryDto { EmployeeCount = 3 });
        var controller = new TaScheduleController(read.Object, Mock.Of<ITaScheduleWriteService>(), Mock.Of<ITaDailyOverrideImportService>())
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        (await controller.GetRosterRequests(new TaRosterRequestsQuery(), CancellationToken.None)).Should().BeAssignableTo<ObjectResult>()
            .Which.StatusCode.Should().Be(StatusCodes.Status200OK);
        (await controller.GetRosterSummary(new TaRosterSummaryQuery(), CancellationToken.None)).Should().BeAssignableTo<ObjectResult>()
            .Which.StatusCode.Should().Be(StatusCodes.Status200OK);
        read.Verify(r => r.GetRosterRequestsAsync(It.IsAny<TaRosterRequestsQuery>(), It.IsAny<CancellationToken>()), Times.Once);
        read.Verify(r => r.GetRosterSummaryAsync(It.IsAny<TaRosterSummaryQuery>(), It.IsAny<CancellationToken>()), Times.Once);
    }
}
