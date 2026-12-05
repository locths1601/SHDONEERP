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
/// T05 — log chấm công: xem <c>ta.log.view</c>, thêm bằng tay <c>ta.log.create</c>, hủy <c>ta.log.delete</c>.
/// T06 — nhập log từ tệp: mọi endpoint nhập cần <c>ta.log.import</c>, độc lập với các quyền log khác (rule 40).
/// </summary>
public class TaLogsApiSecurityTests
{
    private const string ViewPolicy = "Permission:ta.log.view";
    private const string CreatePolicy = "Permission:ta.log.create";
    private const string DeletePolicy = "Permission:ta.log.delete";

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
        new(Mock.Of<ITaLogsReadService>(), new TaLogsProfileWriteService(db, _signedInUser.Object, _permissions.Object),
            new TaLogsWriteService(db, _signedInUser.Object, _permissions.Object),
            new TaLogsImportService(db, _signedInUser.Object, _permissions.Object))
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

    [Theory]
    [InlineData(nameof(TaLogsController.GetLogs), ViewPolicy)]
    [InlineData(nameof(TaLogsController.AddLog), CreatePolicy)]
    [InlineData(nameof(TaLogsController.VoidLog), DeletePolicy)]
    public void LogActions_UseTheExpectedPolicy(string action, string expectedPolicy)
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

    // ------------------------------------------------------------------ T05: log chấm công — policy của endpoint

    [Fact]
    public async Task GetLogs_SignedInWithoutLogView_IsForbiddenByTheEndpointPolicy()
    {
        Grant("ta.log.create");
        Grant("ta.log.delete");

        var result = await EvaluatePolicyOf(nameof(TaLogsController.GetLogs));

        result.Forbidden.Should().BeTrue("thiếu ta.log.view là 403");
        result.Challenged.Should().BeFalse();
    }

    [Fact]
    public async Task AddLog_SignedInWithoutLogCreate_IsForbiddenByTheEndpointPolicy()
    {
        Grant("ta.log.view");
        Grant("ta.log.delete"); // quyền hủy không thay được quyền thêm

        var result = await EvaluatePolicyOf(nameof(TaLogsController.AddLog));

        result.Forbidden.Should().BeTrue("thiếu ta.log.create là 403");
        result.Challenged.Should().BeFalse();
    }

    [Fact]
    public async Task VoidLog_SignedInWithoutLogDelete_IsForbiddenByTheEndpointPolicy()
    {
        Grant("ta.log.view");
        Grant("ta.log.create"); // thêm được log không có nghĩa là hủy được log

        var result = await EvaluatePolicyOf(nameof(TaLogsController.VoidLog));

        result.Forbidden.Should().BeTrue("thiếu ta.log.delete là 403");
        result.Challenged.Should().BeFalse();
    }

    [Theory]
    [InlineData(nameof(TaLogsController.GetLogs), "ta.log.view")]
    [InlineData(nameof(TaLogsController.AddLog), "ta.log.create")]
    [InlineData(nameof(TaLogsController.VoidLog), "ta.log.delete")]
    public async Task LogActions_WithTheirOwnPermission_PassTheEndpointPolicy(string action, string permissionCode)
    {
        Grant(permissionCode);

        (await EvaluatePolicyOf(action)).Succeeded.Should().BeTrue();
    }

    // ------------------------------------------------------------------ T05: qua HTTP — mã trạng thái trình duyệt nhận

    private static AddTaManualLogRequest LogAt(Employee employee)
        => new() { EmployeeId = employee.Id, LogTime = new DateTime(2026, 12, 1, 8, 3, 0) };

    private async Task<TaAttendanceLog> AddLogRowAsync(ShdOneErpDbContext db, Employee employee)
    {
        var log = TaAttendanceLog.CreateManual(employee.Id, employee.LegalEntityId, new DateTime(2026, 12, 1, 8, 3, 0), _userId);
        db.TaAttendanceLogs.Add(log);
        await db.SaveChangesAsync();
        return log;
    }

    [Fact]
    public async Task AddLog_WithoutLogCreateInTheEmployeesLegalEntity_Returns403_AndWritesNothing()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, "NV001");
        Grant("ta.log.view");
        Grant("ta.log.delete");

        var result = await Controller(db).AddLog(LogAt(employee), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task AddLog_WithLogCreate_Returns200_AndStoresAManualLog()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, "NV001");
        Grant("ta.log.create");

        var result = await Controller(db).AddLog(LogAt(employee), CancellationToken.None);

        result.Should().BeOfType<OkObjectResult>();
        (await db.TaAttendanceLogs.SingleAsync()).Source.Should().Be("Manual");
    }

    [Fact]
    public async Task AddLog_SameEmployeeSameMinute_Returns409DuplicateLog()
    {
        await using var db = CreateDb();
        var employee = await AddEmployeeAsync(db, "NV001");
        await AddLogRowAsync(db, employee);
        Grant("ta.log.create");

        var result = await Controller(db).AddLog(LogAt(employee), CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status409Conflict, "DUPLICATE_LOG"));
        (await db.TaAttendanceLogs.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task VoidLog_WithoutLogDeleteInTheLogsLegalEntity_Returns403_AndTheLogStaysActive()
    {
        await using var db = CreateDb();
        var log = await AddLogRowAsync(db, await AddEmployeeAsync(db, "NV001"));
        Grant("ta.log.view");
        Grant("ta.log.create");

        var result = await Controller(db).VoidLog(log.Id, new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm giờ" }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaAttendanceLogs.SingleAsync()).Status.Should().Be("Active");
    }

    [Fact]
    public async Task VoidLog_WithLogDelete_Returns200_AndKeepsTheRowAsVoided()
    {
        await using var db = CreateDb();
        var log = await AddLogRowAsync(db, await AddEmployeeAsync(db, "NV001"));
        Grant("ta.log.delete");

        var result = await Controller(db).VoidLog(log.Id, new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm giờ" }, CancellationToken.None);

        result.Should().BeOfType<OkObjectResult>();
        var stored = await db.TaAttendanceLogs.SingleAsync();
        stored.Status.Should().Be("Voided");
        stored.VoidReason.Should().Be("Nhập nhầm giờ");
    }

    [Fact]
    public async Task VoidLog_AlreadyVoided_Returns409ConcurrencyConflict()
    {
        await using var db = CreateDb();
        var log = await AddLogRowAsync(db, await AddEmployeeAsync(db, "NV001"));
        Grant("ta.log.delete");
        await Controller(db).VoidLog(log.Id, new VoidTaAttendanceLogRequest { Reason = "Lần đầu" }, CancellationToken.None);

        var result = await Controller(db).VoidLog(log.Id, new VoidTaAttendanceLogRequest { Reason = "Lần sau" }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status409Conflict, "CONCURRENCY_CONFLICT"));
    }

    [Fact]
    public async Task VoidLog_UnknownLog_Returns404()
    {
        await using var db = CreateDb();
        Grant("ta.log.delete");

        var result = await Controller(db).VoidLog(Guid.NewGuid(), new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm giờ" }, CancellationToken.None);

        ReadError(result).Should().Be((StatusCodes.Status404NotFound, "NOT_FOUND"));
    }

    // ------------------------------------------------------------------ T06: nhập log từ tệp — ta.log.import độc lập (rule 40)

    private const string ImportPolicy = "Permission:ta.log.import";
    private static readonly string[] OtherLogPermissions = { "ta.log.view", "ta.log.create", "ta.log.delete", "ta.log.export" };

    [Theory]
    [InlineData(nameof(TaLogsController.ImportTemplate))]
    [InlineData(nameof(TaLogsController.ImportPreview))]
    [InlineData(nameof(TaLogsController.ImportCommit))]
    [InlineData(nameof(TaLogsController.GetImportBatches))]
    public void ImportActions_UseTheImportPolicy(string action)
        => PolicyOf(action).Should().Be(ImportPolicy);

    [Theory]
    [InlineData(nameof(TaLogsController.ImportTemplate))]
    [InlineData(nameof(TaLogsController.ImportPreview))]
    [InlineData(nameof(TaLogsController.ImportCommit))]
    [InlineData(nameof(TaLogsController.GetImportBatches))]
    public async Task ImportActions_WithEveryOtherLogPermissionButNoImport_AreForbiddenByTheEndpointPolicy(string action)
    {
        foreach (var other in OtherLogPermissions) Grant(other);

        var result = await EvaluatePolicyOf(action);

        result.Forbidden.Should().BeTrue("thiếu ta.log.import là 403 dù có mọi quyền log khác");
        result.Challenged.Should().BeFalse();
    }

    [Fact]
    public async Task ImportActions_WithOnlyTheImportPermission_PassTheEndpointPolicy()
    {
        Grant("ta.log.import");

        foreach (var action in new[] { nameof(TaLogsController.ImportTemplate), nameof(TaLogsController.ImportPreview), nameof(TaLogsController.ImportCommit), nameof(TaLogsController.GetImportBatches) })
            (await EvaluatePolicyOf(action)).Succeeded.Should().BeTrue($"{action} chỉ cần ta.log.import");
    }

    private static IFormFile LogFile(params (string Code, string Time)[] rows)
    {
        var bytes = ShdOneErp.Application.Modules.StudentDirectory.Common.StudentExcelPackageHelper.BuildXlsx(
            new ShdOneErp.Application.Modules.StudentDirectory.Common.StudentExcelPackageHelper.ExcelSheetInput("Log chấm công",
                new[] { "Mã chấm công *", "Thời gian *" }, rows.Select(r => (IReadOnlyList<string?>)new[] { r.Code, r.Time }).ToList()));
        return new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", "log.xlsx");
    }

    [Fact]
    public async Task ImportPreviewAndCommit_WithOtherLogPermissionsButNoImportInTheLegalEntity_Return403_AndWriteNothing()
    {
        await using var db = CreateDb();
        await AddProfileAsync(db, await AddEmployeeAsync(db, "NV001"), "1001");
        foreach (var other in OtherLogPermissions) Grant(other);

        var preview = await Controller(db).ImportPreview(LogFile(("1001", "01/12/2026 08:03")), _le, CancellationToken.None);
        var commit = await Controller(db).ImportCommit(LogFile(("1001", "01/12/2026 08:03")), _le, CancellationToken.None);

        ReadError(preview).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        ReadError(commit).Should().Be((StatusCodes.Status403Forbidden, "FORBIDDEN"));
        (await db.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
        (await db.TaLogImportBatches.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task ImportCommit_WithOnlyTheImportPermission_Returns200_AndStoresImportedLogs_ThenTheSameFileIs400NothingToImport()
    {
        await using var db = CreateDb();
        db.LegalEntities.Add(LegalEntityWithId(_le));
        await AddProfileAsync(db, await AddEmployeeAsync(db, "NV001"), "1001");
        Grant("ta.log.import");

        var first = await Controller(db).ImportCommit(LogFile(("1001", "01/12/2026 08:03")), _le, CancellationToken.None);
        var again = await Controller(db).ImportCommit(LogFile(("1001", "01/12/2026 08:03")), _le, CancellationToken.None);

        first.Should().BeOfType<OkObjectResult>();
        var log = await db.TaAttendanceLogs.SingleAsync();
        log.Source.Should().Be("Import");
        log.ImportBatchId.Should().Be((await db.TaLogImportBatches.SingleAsync()).Id);
        ReadError(again).Should().Be((StatusCodes.Status400BadRequest, "NOTHING_TO_IMPORT"));
    }

    [Fact]
    public async Task ImportPreview_WithoutAFile_Returns400InvalidFile()
    {
        await using var db = CreateDb();
        Grant("ta.log.import");

        ReadError(await Controller(db).ImportPreview(null, _le, CancellationToken.None)).Should().Be((StatusCodes.Status400BadRequest, "INVALID_FILE"));
    }

    private static ShdOneErp.Domain.Entities.Organization.LegalEntity LegalEntityWithId(Guid id)
    {
        var le = new ShdOneErp.Domain.Entities.Organization.LegalEntity("SHD", "Pháp nhân SHD", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
        typeof(ShdOneErp.Domain.Entities.Organization.LegalEntity).GetProperty("Id")!.SetValue(le, id);
        return le;
    }
}
