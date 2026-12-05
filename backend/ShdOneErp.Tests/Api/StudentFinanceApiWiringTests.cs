using System.Reflection;
using System.Security.Claims;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Common.Interfaces;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// BE-FIN-1: policy phân quyền endpoint tài chính / invoice học viên (deny-by-default).
/// Đổi trạng thái & đính kèm tệp invoice không còn chỉ yêu cầu quyền xem: cần thêm
/// student.invoice.manage HOẶC student.invoice.confirm_payment ở tầng endpoint.
/// </summary>
public class StudentFinanceApiWiringTests
{
    private const string View = "Permission:student.invoice.view";
    private const string Manage = "Permission:student.invoice.manage";
    private const string StudentView = "Permission:student.directory.view";
    private const string StudentManage = "Permission:student.directory.manage";

    private static MethodInfo Action(string name) =>
        typeof(StudentFinanceController).GetMethod(name, BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)!;

    private static string? PolicyOf(string name) =>
        Action(name).GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Fact]
    public void AllActions_DeclareExplicitPermissionPolicy()
    {
        var actions = typeof(StudentFinanceController)
            .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute), inherit: true).Any())
            .ToList();

        actions.Should().NotBeEmpty();
        foreach (var action in actions)
        {
            var authorize = action.GetCustomAttributes<AuthorizeAttribute>(inherit: true).SingleOrDefault();
            authorize.Should().NotBeNull(because: $"endpoint '{action.Name}' phải khai báo [Authorize] rõ ràng (deny-by-default)");
            authorize!.Policy.Should().StartWith("Permission:student.");
        }
    }

    [Theory]
    [InlineData("GetSponsorships", StudentView)]
    [InlineData("SaveSponsorship", StudentManage)]
    [InlineData("DeleteSponsorship", StudentManage)]
    [InlineData("AttachSponsorshipDocument", StudentManage)]
    [InlineData("GetInvoices", View)]
    [InlineData("GetStudentInvoices", View)]
    [InlineData("CreateInvoice", Manage)]
    [InlineData("UpdateInvoice", Manage)]
    [InlineData("DeleteInvoice", Manage)]
    [InlineData("ChangeInvoiceStatus", View)]
    [InlineData("AttachInvoiceDocument", View)]
    [InlineData("DownloadItemDocument", StudentView)]
    [InlineData("ExportChecklistZip", "Permission:student.directory.export")]
    public void Actions_UseExpectedPolicy(string methodName, string expectedPolicy)
    {
        PolicyOf(methodName).Should().Be(expectedPolicy);
    }

    [Theory]
    [InlineData("ChangeInvoiceStatus")]
    [InlineData("AttachInvoiceDocument")]
    public void InvoiceMutations_WithViewPolicy_AlsoRequireManageOrConfirmPayment(string methodName)
    {
        var gate = Action(methodName).GetCustomAttribute<RequireAnyPermissionAttribute>();

        gate.Should().NotBeNull(because: "endpoint ghi không được chỉ dựa vào quyền xem");
        gate!.PermissionCodes.Should().BeEquivalentTo("student.invoice.manage", "student.invoice.confirm_payment");
    }

    [Fact]
    public void EveryMutatingAction_WithViewPolicy_HasAdditionalGate()
    {
        var mutating = typeof(StudentFinanceController)
            .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute), inherit: true)
                .Cast<Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute>()
                .Any(a => a.HttpMethods.Any(h => h is "POST" or "PUT" or "DELETE" or "PATCH")));

        foreach (var action in mutating)
        {
            var policy = action.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy!;
            if (policy.EndsWith(".view", StringComparison.Ordinal))
                action.GetCustomAttribute<RequireAnyPermissionAttribute>().Should()
                    .NotBeNull(because: $"'{action.Name}' là endpoint ghi nhưng policy chỉ là quyền xem");
        }
    }

    // ---------------- RequireAnyPermissionAttribute (hành vi) ----------------

    private static readonly Guid UserId = Guid.Parse("C0C0C0C0-0000-0000-0000-0000000000F1");

    private static AuthorizationFilterContext BuildContext(Func<string, bool> has, bool authenticated = true, Guid? userId = null)
    {
        var currentUser = new Mock<ICurrentUser>();
        currentUser.SetupGet(u => u.UserId).Returns(userId ?? UserId);
        var resolver = new Mock<IPermissionResolver>();
        resolver.Setup(r => r.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => has(code));

        var services = new ServiceCollection()
            .AddSingleton(currentUser.Object)
            .AddSingleton(resolver.Object)
            .BuildServiceProvider();

        var identity = authenticated ? new ClaimsIdentity(new[] { new Claim("sub", UserId.ToString()) }, "Test") : new ClaimsIdentity();
        var http = new DefaultHttpContext { RequestServices = services, User = new ClaimsPrincipal(identity) };
        var actionContext = new ActionContext(http, new RouteData(), new ActionDescriptor());
        return new AuthorizationFilterContext(actionContext, new List<IFilterMetadata>());
    }

    private static RequireAnyPermissionAttribute InvoiceGate() =>
        new("student.invoice.manage", "student.invoice.confirm_payment");

    [Theory]
    [InlineData("student.invoice.manage")]
    [InlineData("student.invoice.confirm_payment")]
    public async Task Gate_AllowsUserHoldingAnyListedPermission(string granted)
    {
        var ctx = BuildContext(code => code == granted);
        await InvoiceGate().OnAuthorizationAsync(ctx);
        ctx.Result.Should().BeNull();
    }

    [Fact]
    public async Task Gate_ForbidsViewOnlyUser()
    {
        var ctx = BuildContext(code => code == "student.invoice.view");
        await InvoiceGate().OnAuthorizationAsync(ctx);
        ctx.Result.Should().BeOfType<ObjectResult>().Which.StatusCode.Should().Be(StatusCodes.Status403Forbidden);
    }

    [Fact]
    public async Task Gate_ChallengesAnonymousUser()
    {
        var ctx = BuildContext(_ => true, authenticated: false);
        await InvoiceGate().OnAuthorizationAsync(ctx);
        ctx.Result.Should().BeOfType<ChallengeResult>();
    }

    [Fact]
    public void Gate_RequiresAtLeastOneCode()
    {
        var act = () => new RequireAnyPermissionAttribute();
        act.Should().Throw<ArgumentException>();
    }
}
