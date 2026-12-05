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
/// T36 — bảo mật của tệp Excel tổng hợp công và payroll-feed: cả hai endpoint dùng policy <c>ta.timecard.export</c>, độc lập với
/// xem / sửa / duyệt / tính lại (rule 40); service xét lại quyền xuất tại pháp nhân của kỳ. Có quyền xem mà không có quyền xuất → 403
/// ở cả hai.
/// </summary>
public class TaTimecardExportApiSecurityTests
{
    private const string ExportPolicy = "Permission:ta.timecard.export";
    private static readonly string[] OtherTimecardPermissions = { "ta.timecard.view", "ta.timecard.edit", "ta.timecard.approve", "ta.timecard.manage" };

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _periodId = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaTimecardExportReader> _reader = new();

    public TaTimecardExportApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        _reader.Setup(r => r.ReadAsync(_periodId, It.IsAny<int>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaTimecardSummaryData(
                new TaTimecardSummaryHeaderRow
                {
                    PeriodId = _periodId, PeriodCode = "2026-12", LegalEntityId = _le, LegalEntityName = "PN",
                    FromDate = new DateTime(2026, 12, 1), ToDate = new DateTime(2026, 12, 31), Status = "Locked", CanExport = true,
                },
                Array.Empty<TaTimecardSummaryEmployeeRow>(), Array.Empty<TaTimecardSummaryOtRow>()));
    }

    private void Grant(string permissionCode)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private TaTimecardExportController Controller() =>
        new(new TaTimecardExportService(_reader.Object, _signedInUser.Object, _permissions.Object))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    private static MethodInfo[] Actions() =>
        typeof(TaTimecardExportController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any()).ToArray();

    private static string? PolicyOf(string action) =>
        typeof(TaTimecardExportController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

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

    [Fact]
    public void BothActions_UseTheExportPolicy_OnTheSpecRoutes()
    {
        var actions = Actions();

        actions.Select(a => a.GetCustomAttribute<HttpGetAttribute>()!.Template)
            .Should().BeEquivalentTo("api/v1/ta/timecards/export", "api/v1/ta/payroll-feed");
        actions.Should().OnlyContain(a => PolicyOf(a.Name) == ExportPolicy);
    }

    [Theory]
    [InlineData(nameof(TaTimecardExportController.ExportExcel))]
    [InlineData(nameof(TaTimecardExportController.GetPayrollFeed))]
    public async Task ViewAndEveryOtherTimecardPermissionButNoExport_IsForbiddenByTheEndpointPolicy(string action)
    {
        foreach (var other in OtherTimecardPermissions) Grant(other);

        var result = await EvaluatePolicyOf(action);

        result.Forbidden.Should().BeTrue("thiếu ta.timecard.export là 403 dù xem được bảng công");
        result.Challenged.Should().BeFalse();
    }

    [Theory]
    [InlineData(nameof(TaTimecardExportController.ExportExcel))]
    [InlineData(nameof(TaTimecardExportController.GetPayrollFeed))]
    public async Task OnlyTheExportPermission_PassesTheEndpointPolicy(string action)
    {
        Grant("ta.timecard.export");

        (await EvaluatePolicyOf(action)).Succeeded.Should().BeTrue();
    }

    [Fact]
    public async Task ViewWithoutExportAtTheLegalEntity_Returns403_OnBoth()
    {
        foreach (var other in OtherTimecardPermissions) Grant(other);

        ReadError(await Controller().ExportExcel(_periodId, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(await Controller().GetPayrollFeed(_periodId, CancellationToken.None)).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
    }

    [Fact]
    public async Task WithTheExportPermission_TheDownloadIsAnXlsxFile_AndTheFeedIsJson()
    {
        Grant("ta.timecard.export");

        var file = (await Controller().ExportExcel(_periodId, CancellationToken.None)).Should().BeOfType<FileStreamResult>().Subject;
        file.ContentType.Should().Be("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        file.FileDownloadName.Should().Be("Tong_hop_cong_2026-12.xlsx");

        var feed = (await Controller().GetPayrollFeed(_periodId, CancellationToken.None)).Should().BeOfType<OkObjectResult>().Subject;
        JsonSerializer.Serialize(feed.Value).Should().Contain("\"PeriodCode\":\"2026-12\"");
    }
}
