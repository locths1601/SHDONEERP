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
/// T09 — bảo mật của xuất log chấm công: endpoint dùng policy <c>ta.log.export</c>, độc lập với xem / thêm / nhập / hủy log
/// (rule 40); service xét lại quyền xuất tại pháp nhân đã chọn. Có quyền xem mà không có quyền xuất → 403.
/// </summary>
public class TaLogsExportApiSecurityTests
{
    private const string ExportPolicy = "Permission:ta.log.export";
    private static readonly string[] OtherLogPermissions = { "ta.log.view", "ta.log.create", "ta.log.import", "ta.log.delete" };

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaLogsExportReader> _reader = new();

    public TaLogsExportApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        _reader.Setup(r => r.ReadAsync(It.IsAny<TaAttendanceLogExportQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaAttendanceLogExportData(0, Array.Empty<TaAttendanceLogRowDto>()));
    }

    private void Grant(string permissionCode)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private TaLogsExportController Controller() =>
        new(new TaLogsExportService(_reader.Object, _signedInUser.Object, _permissions.Object))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

    private TaAttendanceLogExportQuery December() => new()
    {
        LegalEntityId = _le,
        FromDate = new DateOnly(2026, 12, 1),
        ToDate = new DateOnly(2026, 12, 31),
    };

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    private static string? PolicyOf(string action) =>
        typeof(TaLogsExportController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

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
    public void EveryAction_UsesTheExportPolicy_OnGetLogsExport()
    {
        var actions = typeof(TaLogsExportController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any()).ToList();

        actions.Should().ContainSingle();
        PolicyOf(actions[0].Name).Should().Be(ExportPolicy);
        actions[0].GetCustomAttribute<HttpGetAttribute>()!.Template.Should().Be("export");
        typeof(TaLogsExportController).GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/ta/logs");
    }

    [Fact]
    public async Task Export_WithViewAndEveryOtherLogPermissionButNoExport_IsForbiddenByTheEndpointPolicy()
    {
        foreach (var other in OtherLogPermissions) Grant(other);

        var result = await EvaluatePolicyOf(nameof(TaLogsExportController.Export));

        result.Forbidden.Should().BeTrue("thiếu ta.log.export là 403 dù xem được log");
        result.Challenged.Should().BeFalse();
    }

    [Fact]
    public async Task Export_WithOnlyTheExportPermission_PassesTheEndpointPolicy()
    {
        Grant("ta.log.export");

        (await EvaluatePolicyOf(nameof(TaLogsExportController.Export))).Succeeded.Should().BeTrue();
    }

    [Fact]
    public async Task Export_WithViewButNoExportInTheLegalEntity_Returns403_AndReadsNothing()
    {
        foreach (var other in OtherLogPermissions) Grant(other);

        var result = await Controller().Export(December(), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        _reader.Verify(r => r.ReadAsync(It.IsAny<TaAttendanceLogExportQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Export_WithTheExportPermission_ReturnsTheXlsxFile_NamedAfterTheDateRange()
    {
        Grant("ta.log.export");

        var result = await Controller().Export(December(), CancellationToken.None);

        var file = result.Should().BeOfType<FileStreamResult>().Subject;
        file.ContentType.Should().Be("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        file.FileDownloadName.Should().Be("Log_cham_cong_20261201_20261231.xlsx");
    }

    [Fact]
    public async Task Export_OverTheRowCap_Returns400ExportTooLarge()
    {
        Grant("ta.log.export");
        _reader.Setup(r => r.ReadAsync(It.IsAny<TaAttendanceLogExportQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaAttendanceLogExportData(TaLogsExportService.MaxRows + 1, Array.Empty<TaAttendanceLogRowDto>()));

        var result = await Controller().Export(December(), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status400BadRequest, "EXPORT_TOO_LARGE"));
    }
}
