using System.Reflection;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using ShdOneErp.Api.Controllers;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T19 — cổng ngoài của đơn nghỉ: mỗi endpoint HR khai đúng policy quyền (xem / lập thay / duyệt thay) và đường tự phục vụ
/// chỉ cần đăng nhập nhưng không có tham số / trường nào nhận mã nhân viên. Tầng service kiểm lại theo pháp nhân
/// (<c>TaRequestsLeaveServiceTests</c>).
/// </summary>
public class TaRequestsApiWiringTests
{
    private static IEnumerable<MethodInfo> Actions(Type controller)
        => controller.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>().Any());

    private static string Endpoint(MethodInfo action)
    {
        var http = action.GetCustomAttributes<HttpMethodAttribute>().Single();
        return $"{http.HttpMethods.Single()} {http.Template}".TrimEnd();
    }

    [Fact]
    public void HrLeaveRequestEndpoints_EachDeclareThePermissionPolicyOfTheirAction()
    {
        var policies = Actions(typeof(TaLeaveRequestsController))
            .ToDictionary(Endpoint, a => a.GetCustomAttributes<AuthorizeAttribute>().Select(x => x.Policy).SingleOrDefault());

        policies.Should().BeEquivalentTo(new Dictionary<string, string?>
        {
            ["GET"] = "Permission:ta.leave_request.view",
            ["GET {id:guid}"] = "Permission:ta.leave_request.view",
            ["GET {id:guid}/attachments"] = "Permission:ta.leave_request.view",
            ["GET {id:guid}/attachments/{documentId:guid}"] = "Permission:ta.leave_request.view",
            ["GET leave-type-options"] = "Permission:ta.leave_request.create",
            ["POST"] = "Permission:ta.leave_request.create",
            ["POST attachments"] = "Permission:ta.leave_request.create",
            ["POST {id:guid}/submit"] = "Permission:ta.leave_request.create",
            ["POST {id:guid}/approve"] = "Permission:ta.leave_request.approve",
            ["POST {id:guid}/reject"] = "Permission:ta.leave_request.approve",
            ["POST {id:guid}/cancel"] = "Permission:ta.leave_request.approve",
        });
    }

    [Fact]
    public void HrMissionRequestEndpoints_EachDeclareThePermissionPolicyOfTheirAction()
    {
        typeof(TaMissionRequestsController).GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/ta/mission-requests");
        var policies = Actions(typeof(TaMissionRequestsController))
            .ToDictionary(Endpoint, a => a.GetCustomAttributes<AuthorizeAttribute>().Select(x => x.Policy).SingleOrDefault());

        policies.Should().BeEquivalentTo(new Dictionary<string, string?>
        {
            ["GET"] = "Permission:ta.mission_request.view",
            ["GET {id:guid}"] = "Permission:ta.mission_request.view",
            ["GET {id:guid}/attachments"] = "Permission:ta.mission_request.view",
            ["GET {id:guid}/attachments/{documentId:guid}"] = "Permission:ta.mission_request.view",
            ["POST"] = "Permission:ta.mission_request.create",
            ["POST attachments"] = "Permission:ta.mission_request.create",
            ["POST {id:guid}/submit"] = "Permission:ta.mission_request.create",
            ["POST {id:guid}/approve"] = "Permission:ta.mission_request.approve",
            ["POST {id:guid}/reject"] = "Permission:ta.mission_request.approve",
            ["POST {id:guid}/cancel"] = "Permission:ta.mission_request.approve",
        });
    }

    [Fact]
    public void HrOtRequestEndpoints_EachDeclareThePermissionPolicyOfTheirAction()
    {
        typeof(TaOtRequestsController).GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/ta/ot-requests");
        var policies = Actions(typeof(TaOtRequestsController))
            .ToDictionary(Endpoint, a => a.GetCustomAttributes<AuthorizeAttribute>().Select(x => x.Policy).SingleOrDefault());

        policies.Should().BeEquivalentTo(new Dictionary<string, string?>
        {
            ["GET"] = "Permission:ta.ot_request.view",
            ["GET {id:guid}"] = "Permission:ta.ot_request.view",
            ["GET options"] = "Permission:ta.ot_request.create",
            ["POST"] = "Permission:ta.ot_request.create",
            ["POST {id:guid}/submit"] = "Permission:ta.ot_request.create",
            ["POST {id:guid}/approve"] = "Permission:ta.ot_request.approve",
            ["POST {id:guid}/reject"] = "Permission:ta.ot_request.approve",
            ["POST {id:guid}/cancel"] = "Permission:ta.ot_request.approve",
        });
    }

    [Fact]
    public void HrExplanationEndpoints_EachDeclareThePermissionPolicyOfTheirAction()
    {
        typeof(TaExplanationsController).GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/ta/explanations");
        var policies = Actions(typeof(TaExplanationsController))
            .ToDictionary(Endpoint, a => a.GetCustomAttributes<AuthorizeAttribute>().Select(x => x.Policy).SingleOrDefault());

        policies.Should().BeEquivalentTo(new Dictionary<string, string?>
        {
            ["GET"] = "Permission:ta.explanation.view",
            ["GET {id:guid}"] = "Permission:ta.explanation.view",
            ["POST"] = "Permission:ta.explanation.create",
            ["POST {id:guid}/submit"] = "Permission:ta.explanation.create",
            ["POST {id:guid}/approve"] = "Permission:ta.explanation.approve",
            ["POST {id:guid}/reject"] = "Permission:ta.explanation.approve",
            ["POST {id:guid}/cancel"] = "Permission:ta.explanation.approve",
        });
    }

    [Fact]
    public void HrLateEarlyEndpoints_EachDeclareThePermissionPolicyOfTheirAction()
    {
        typeof(TaLateEarlyRequestsController).GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/ta/late-early-requests");
        var policies = Actions(typeof(TaLateEarlyRequestsController))
            .ToDictionary(Endpoint, a => a.GetCustomAttributes<AuthorizeAttribute>().Select(x => x.Policy).SingleOrDefault());

        policies.Should().BeEquivalentTo(new Dictionary<string, string?>
        {
            ["GET"] = "Permission:ta.late_early_request.view",
            ["GET {id:guid}"] = "Permission:ta.late_early_request.view",
            ["POST"] = "Permission:ta.late_early_request.create",
            ["POST {id:guid}/submit"] = "Permission:ta.late_early_request.create",
            ["POST {id:guid}/approve"] = "Permission:ta.late_early_request.approve",
            ["POST {id:guid}/reject"] = "Permission:ta.late_early_request.approve",
            ["POST {id:guid}/cancel"] = "Permission:ta.late_early_request.approve",
        });
    }

    [Fact]
    public void SelfServiceEndpoints_CoverLateEarlyRequests()
    {
        Actions(typeof(MyTaRequestsController)).Select(Endpoint).Should().Contain(new[]
        {
            "GET late-early-requests/{id:guid}",
            "POST late-early-requests",
            "POST late-early-requests/{id:guid}/submit",
            "POST late-early-requests/{id:guid}/cancel",
            "POST approvals/late-early-requests/{id:guid}/approve",
            "POST approvals/late-early-requests/{id:guid}/reject",
        });
    }

    [Fact]
    public void SelfServiceEndpoints_CoverExplanations()
    {
        Actions(typeof(MyTaRequestsController)).Select(Endpoint).Should().Contain(new[]
        {
            "GET explanations/{id:guid}",
            "POST explanations",
            "POST explanations/{id:guid}/submit",
            "POST explanations/{id:guid}/cancel",
            "POST approvals/explanations/{id:guid}/approve",
            "POST approvals/explanations/{id:guid}/reject",
        });
    }

    [Fact]
    public void SelfServiceEndpoints_CoverOtRequests()
    {
        Actions(typeof(MyTaRequestsController)).Select(Endpoint).Should().Contain(new[]
        {
            "GET ot-request-options",
            "GET ot-requests/{id:guid}",
            "POST ot-requests",
            "POST ot-requests/{id:guid}/submit",
            "POST ot-requests/{id:guid}/cancel",
            "POST approvals/ot-requests/{id:guid}/approve",
            "POST approvals/ot-requests/{id:guid}/reject",
        });
    }

    [Fact]
    public void SelfServiceEndpoints_CoverMissionsAndTheSharedRequestList()
    {
        Actions(typeof(MyTaRequestsController)).Select(Endpoint).Should().Contain(new[]
        {
            "GET requests",
            "GET requests/{requestType}/{id:guid}/attachments",
            "GET requests/{requestType}/{id:guid}/attachments/{documentId:guid}",
            "GET mission-requests/{id:guid}",
            "POST mission-requests",
            "POST mission-requests/{id:guid}/submit",
            "POST mission-requests/{id:guid}/cancel",
            "POST approvals/mission-requests/{id:guid}/approve",
            "POST approvals/mission-requests/{id:guid}/reject",
        });
    }

    [Fact]
    public void SelfServiceEndpoints_RequireSignIn_AndNeverAcceptAnEmployeeId()
    {
        var controller = typeof(MyTaRequestsController);
        controller.GetCustomAttribute<AuthorizeAttribute>().Should().NotBeNull("mọi endpoint tự phục vụ phải yêu cầu đăng nhập");
        controller.GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/me/ta");

        var actions = Actions(controller).ToList();
        actions.Should().NotBeEmpty();
        foreach (var action in actions)
        {
            action.GetCustomAttribute<AllowAnonymousAttribute>().Should().BeNull($"{action.Name} không được mở cho người chưa đăng nhập");
            foreach (var parameter in action.GetParameters())
            {
                parameter.Name.Should().NotContainEquivalentOf("employee", $"{action.Name} không được nhận mã nhân viên");
                var bodyProperties = parameter.ParameterType.Namespace?.StartsWith("ShdOneErp", StringComparison.Ordinal) == true
                    ? parameter.ParameterType.GetProperties().Select(p => p.Name)
                    : Enumerable.Empty<string>();
                bodyProperties.Should().NotContain(p => p.Contains("EmployeeId", StringComparison.OrdinalIgnoreCase),
                    $"{action.Name}: {parameter.ParameterType.Name} không được có trường mã nhân viên");
            }
        }
    }
}
