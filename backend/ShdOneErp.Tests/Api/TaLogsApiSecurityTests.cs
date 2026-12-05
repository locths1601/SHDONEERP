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
/// T04 — bảo mật của API log chấm công (hồ sơ chấm công): xem cần <c>ta.log.view</c>, sửa cần <c>ta.log.create</c>
/// (Q-PERM-1), cả ở policy của endpoint lẫn ở tầng service theo pháp nhân; thiếu quyền là 403; xung đột là 409.
/// </summary>
public class TaLogsApiSecurityTests
{
    private const string ViewPolicy = "Permission:ta.log.view";
    private const string CreatePolicy = "Permission:ta.log.create";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _signedInUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();

    public TaLogsApiSecurityTests()
    {
        _signedInUser.Setup(u => u.UserId).Returns(_userId);
        _signedInUser.Setup(u => u.IsAuthenticated).Returns(true);
        // Moq mặc định trả false cho mọi câu hỏi "có quyền không".
    }

    private void Grant(string permissionCode)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private static ShdOneErpDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaLogsController Controller(ShdOneErpDbContext db) =>
        new(Mock.Of<ITaLogsReadService>(), new TaLogsProfileWriteService(db, _signedInUser.Object, _permissions.Object))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

    private async Task<Employee> AddEmployeeAsync(ShdOneErpDbContext db, string code)
    {
        var employee = new Employee(code, Guid.NewGuid(), null, _le, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        db.Employees.Add(employee);
        await db.SaveChangesAsync();
        return employee;
    }

    private static async Task<TaEmployeeTimeProfile> AddProfileAsync(ShdOneErpDbContext db, Employee employee, string code)
    {
        var profile = new TaEmployeeTimeProfile(employee.Id, employee.LegalEntityId, code, false, false, false, null)
        {
            RowVersion = Guid.NewGuid().ToByteArray()[..8]
        };
        db.TaEmployeeTimeProfiles.Add(profile);
        await db.SaveChangesAsync();
        return profile;
    }

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    // ------------------------------------------------------------------ Policy của endpoint

    private static IEnumerable<MethodInfo> Actions() =>
        typeof(TaLogsController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any());

    private static string? PolicyOf(string action) =>
        typeof(TaLogsController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Fact]
    public void EveryAction_DeclaresALogPermissionPolicy()
    {
        Actions().Should().NotBeEmpty();
        foreach (var action in Actions())
        {
            var authorize = action.GetCustomAttributes<AuthorizeAttribute>(inherit: true).SingleOrDefault();
            authorize.Should().NotBeNull($"endpoint '{action.Name}' phải khai báo policy phân quyền (deny-by-default)");
            authorize!.Policy.Should().StartWith("Permission:ta.log.");
        }
    }

    [Theory]
    [InlineData(nameof(TaLogsController.GetProfiles), ViewPolicy)]
    [InlineData(nameof(TaLogsController.SaveProfile), CreatePolicy)]
    public void ProfileActions_UseTheExpectedPolicy(string action, string expectedPolicy)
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

    [Fact]
    public async Task GetProfiles_SignedInWithoutLogView_IsForbiddenByTheEndpointPolicy()
    {
        Grant("ta.log.create"); // quyền sửa không thay được quyền xem

        var result = await EvaluatePolicyOf(nameof(TaLogsController.GetProfiles));

        result.Forbidden.Should().BeTrue("thiếu ta.log.view là 403");
        result.Challenged.Should().BeFalse();
    }

    [Fact]
    public async Task GetProfiles_WithLogView_PassesTheEndpointPolicy()
    {
        Grant("ta.log.view");

        (await EvaluatePolicyOf(nameof(TaLogsController.GetProfiles))).Succeeded.Should().BeTrue();
    }

    [Fact]
    public async Task SaveProfile_SignedInWithOnlyLogView_IsForbiddenByTheEndpointPolicy()
    {
        Grant("ta.log.view");

        var result = await EvaluatePolicyOf(nameof(TaLogsController.SaveProfile));

        result.Forbidden.Should().BeTrue("xem được không có nghĩa là sửa được");
        result.Challenged.Should().BeFalse();
    }

    // ------------------------------------------------------------------ Qua HTTP: mã trạng thái trình duyệt nhận

    [Fact]
    public async Task SaveProfile_WithoutLogCreateInTheEmployeesLegalEntity_Returns403_AndWritesNothing()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, "NV001");
        Grant("ta.log.view");

        var result = await Controller(db).SaveProfile(employee.Id, new SaveTaEmployeeTimeProfileRequest { AttendanceCode = "1001" }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaEmployeeTimeProfiles.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task SaveProfile_WithLogCreate_Returns200_AndCreatesTheProfile()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, "NV001");
        Grant("ta.log.create");

        var result = await Controller(db).SaveProfile(employee.Id, new SaveTaEmployeeTimeProfileRequest { AttendanceCode = "1001" }, CancellationToken.None);

        result.Should().BeOfType<OkObjectResult>();
        (await db.TaEmployeeTimeProfiles.SingleAsync()).AttendanceCode.Should().Be("1001");
    }

    [Fact]
    public async Task SaveProfile_DuplicateAttendanceCode_Returns409DuplicateCode()
    {
        await using var db = CreateDb();
        await AddProfileAsync(db, await AddEmployeeAsync(db, "NV001"), "1001");
        var other = await AddEmployeeAsync(db, "NV002");
        Grant("ta.log.create");

        var result = await Controller(db).SaveProfile(other.Id, new SaveTaEmployeeTimeProfileRequest { AttendanceCode = "1001" }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status409Conflict, "DUPLICATE_CODE"));
    }

    [Fact]
    public async Task SaveProfile_StaleRowVersion_Returns409ConcurrencyConflict()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, "NV001");
        await AddProfileAsync(db, employee, "1001");
        Grant("ta.log.create");

        var result = await Controller(db).SaveProfile(employee.Id,
            new SaveTaEmployeeTimeProfileRequest { AttendanceCode = "2002", RowVersionBase64 = Convert.ToBase64String(new byte[8]) }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status409Conflict, "CONCURRENCY_CONFLICT"));
    }
}
