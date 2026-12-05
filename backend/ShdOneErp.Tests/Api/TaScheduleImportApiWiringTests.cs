using System.Reflection;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T10 / T39 — cổng ngoài của nhập đổi ca (tệp Excel và lưới trên màn hình): mọi endpoint nhập chỉ mở bằng policy <c>ta.schedule.import</c> (rule 40:
/// quyền .import độc lập, không gộp vào .edit) và không endpoint nào khác của lịch làm việc mượn policy này.
/// Cổng trong (kiểm tra theo pháp nhân ở service) nằm ở <c>TaDailyOverrideImportTests</c>.
/// </summary>
public class TaScheduleImportApiWiringTests
{
    private const string ImportPolicy = "Permission:ta.schedule.import";

    private static IEnumerable<MethodInfo> Actions() => typeof(TaScheduleController)
        .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
        .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any());

    private static string RouteOf(MethodInfo action)
    {
        var http = action.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Single();
        return $"{http.HttpMethods.Single()} {http.Template}";
    }

    private static string? PolicyOf(MethodInfo action) => action.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Theory]
    [InlineData("GET daily-overrides/import/template")]
    [InlineData("POST daily-overrides/import/preview")]
    [InlineData("POST daily-overrides/import/commit")]
    [InlineData("GET daily-overrides/import/patterns")]
    [InlineData("POST daily-overrides/import/rows/preview")]
    [InlineData("POST daily-overrides/import/rows/commit")]
    public void ImportEndpoint_RequiresTheImportPermission_AndNothingElse(string route)
    {
        var action = Actions().Should().ContainSingle(a => RouteOf(a) == route).Subject;

        PolicyOf(action).Should().Be(ImportPolicy);
    }

    [Fact]
    public void OnlyTheImportEndpoints_UseTheImportPolicy_AndEveryScheduleEndpointDeclaresOne()
    {
        var byPolicy = Actions().ToLookup(PolicyOf, RouteOf);

        byPolicy[ImportPolicy].Should().BeEquivalentTo(
            "GET daily-overrides/import/template", "POST daily-overrides/import/preview", "POST daily-overrides/import/commit",
            "GET daily-overrides/import/patterns", "POST daily-overrides/import/rows/preview", "POST daily-overrides/import/rows/commit");
        byPolicy.Select(g => g.Key).Should().BeEquivalentTo(ImportPolicy, "Permission:ta.schedule.view", "Permission:ta.schedule.edit");
        // Đổi ca bằng tay / hàng loạt vẫn là quyền sửa — quyền nhập không mở được chúng.
        byPolicy["Permission:ta.schedule.edit"].Should().Contain("POST daily-overrides/bulk");
    }

    [Fact]
    public void AddInfrastructure_RegistersTheImportService_OnceAndScoped()
    {
        var services = new ServiceCollection().AddInfrastructure(new ConfigurationBuilder().Build());

        var descriptor = services.Should().ContainSingle(d => d.ServiceType == typeof(ITaDailyOverrideImportService)).Subject;
        descriptor.Lifetime.Should().Be(ServiceLifetime.Scoped);
        descriptor.ImplementationType.Should().Be(typeof(TaDailyOverrideImportService));
    }
}
