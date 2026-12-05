using System.Reflection;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.Architecture;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T07 — "Công của tôi" ở tầng API: không cần quyền ta.* nhưng bắt buộc đăng nhập; không endpoint nào nhận được mã nhân viên
/// (chấm công không có thân request); lỗi của tầng service ra đúng mã HTTP. Luật "chỉ nhân viên của chính mình" + công tắc
/// hồ sơ ở tầng service được thử trong <c>TaLogsCheckInServiceTests</c>, ở thủ tục đọc trong <c>TaLogsMineSqlIntegrationTests</c>.
/// </summary>
public class TaLogsMyAttendanceApiSecurityTests
{
    private static IEnumerable<MethodInfo> Actions(Type controller) =>
        controller.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any());

    private static (int? Status, string? Code) ReadError(IActionResult result)
    {
        var objectResult = result.Should().BeAssignableTo<ObjectResult>().Subject;
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(objectResult.Value));
        return (objectResult.StatusCode, doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    [Fact]
    public void SelfServiceEndpoints_RequireSignIn_NeedNoTaPermission_AndNeverAcceptAnEmployeeId()
    {
        var controller = typeof(MyTaAttendanceController);
        controller.GetCustomAttribute<AuthorizeAttribute>().Should().NotBeNull("endpoint tự phục vụ phải yêu cầu đăng nhập");
        controller.GetCustomAttribute<AuthorizeAttribute>()!.Policy.Should().BeNull("spec §6: tự phục vụ không cần quyền ta.*");
        controller.GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/me/ta");

        var actions = Actions(controller).ToList();
        actions.Select(a => a.Name).Should().BeEquivalentTo(nameof(MyTaAttendanceController.GetMyAttendance), nameof(MyTaAttendanceController.CheckIn));
        foreach (var action in actions)
        {
            action.GetCustomAttribute<AllowAnonymousAttribute>().Should().BeNull();
            action.GetCustomAttributes<AuthorizeAttribute>().Should().BeEmpty("không thêm policy quyền ta.* trên action tự phục vụ");
            foreach (var parameter in action.GetParameters())
            {
                parameter.Name.Should().NotContainEquivalentOf("employee");
                var properties = parameter.ParameterType.Namespace?.StartsWith("ShdOneErp", StringComparison.Ordinal) == true
                    ? parameter.ParameterType.GetProperties().Select(p => p.Name)
                    : Enumerable.Empty<string>();
                properties.Should().NotContain(p => p.Contains("Employee", StringComparison.OrdinalIgnoreCase) || p.Contains("User", StringComparison.OrdinalIgnoreCase),
                    "nhân viên luôn suy ra từ tài khoản đăng nhập, không nhận từ trình duyệt");
            }
        }

        typeof(MyTaAttendanceController).GetMethod(nameof(MyTaAttendanceController.CheckIn))!.GetParameters()
            .Should().OnlyContain(p => p.ParameterType == typeof(CancellationToken), "chấm công không có thân request: không trường nào chỉ tới nhân viên khác hay giờ khác");
        ControllerActionPolicyGuardTests.Classify(controller, controller.GetMethod(nameof(MyTaAttendanceController.CheckIn))!)
            .Should().Be(ControllerActionPolicyGuardTests.Protection.SignedInOnly);
    }

    [Theory]
    [InlineData("DUPLICATE_LOG", StatusCodes.Status409Conflict)]
    [InlineData("WEB_CHECK_IN_NOT_ALLOWED", StatusCodes.Status400BadRequest)]
    [InlineData("NO_EMPLOYEE_PROFILE", StatusCodes.Status400BadRequest)]
    [InlineData("UNAUTHORIZED", StatusCodes.Status401Unauthorized)]
    public async Task CheckIn_MapsServiceRefusals_ToTheirHttpStatus(string code, int status)
    {
        var checkIn = new Mock<ITaLogsCheckInService>();
        checkIn.Setup(s => s.CheckInAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(ShdOneErp.Application.Common.Models.Result<TaWebCheckInResultDto>.Fail(code, "lỗi thử"));
        var controller = new MyTaAttendanceController(Mock.Of<ITaLogsReadService>(), checkIn.Object)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        var result = await controller.CheckIn(CancellationToken.None);

        ReadError(result).Should().Be((status, code));
    }

    [Fact]
    public async Task CheckIn_ThroughTheRealService_WritesOnlyForTheCaller_AndRefusesWhenTheCallersOwnSwitchIsOff()
    {
        // Hai tầng cùng lúc: controller → service thật → DB. Đồng nghiệp được bật chấm web; người gọi thì không.
        await using var db = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var callerUserId = Guid.NewGuid();
        var le = Guid.NewGuid();
        Employee Add(string code, Guid? userId, bool web)
        {
            var e = new Employee(code, Guid.NewGuid(), userId, le, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
                new DateTime(2024, 1, 1), "Active", false, 0, false, null);
            db.Employees.Add(e);
            db.TaEmployeeTimeProfiles.Add(new TaEmployeeTimeProfile(e.Id, le, null, false, web, false, null));
            return e;
        }
        Add("NV001", Guid.NewGuid(), web: true);
        var caller = Add("NV002", callerUserId, web: false);
        await db.SaveChangesAsync();

        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(callerUserId);
        MyTaAttendanceController Controller() => new(Mock.Of<ITaLogsReadService>(),
            new TaLogsCheckInService(db, new TaCurrentEmployeeResolver(db, currentUser.Object), TimeProvider.System))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        ReadError(await Controller().CheckIn(CancellationToken.None)).Should().Be((StatusCodes.Status400BadRequest, "WEB_CHECK_IN_NOT_ALLOWED"));
        (await db.TaAttendanceLogs.AnyAsync()).Should().BeFalse();

        (await db.TaEmployeeTimeProfiles.SingleAsync(p => p.EmployeeId == caller.Id)).Update(le, null, false, true, false, callerUserId);
        await db.SaveChangesAsync();

        (await Controller().CheckIn(CancellationToken.None)).Should().BeOfType<OkObjectResult>();
        (await db.TaAttendanceLogs.SingleAsync()).EmployeeId.Should().Be(caller.Id);
    }

    [Fact]
    public async Task GetMyAttendance_AsksTheReadServiceWithoutAnyEmployee()
    {
        var read = new Mock<ITaLogsReadService>();
        read.Setup(r => r.GetMineAsync(It.IsAny<MyTaAttendanceQuery>(), It.IsAny<CancellationToken>())).ReturnsAsync(new MyTaAttendanceDto());
        var controller = new MyTaAttendanceController(read.Object, Mock.Of<ITaLogsCheckInService>())
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
        var query = new MyTaAttendanceQuery { FromDate = new DateOnly(2099, 3, 1), ToDate = new DateOnly(2099, 3, 31) };

        (await controller.GetMyAttendance(query, CancellationToken.None)).Should().BeOfType<OkObjectResult>();

        read.Verify(r => r.GetMineAsync(query, It.IsAny<CancellationToken>()), Times.Once);
        read.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData("2099-03-01", "2099-03-31", true)]
    [InlineData(null, null, true)]
    [InlineData("2099-03-01", "2099-05-01", true)]   // 62 ngày
    [InlineData("2099-03-01", "2099-05-02", false)]  // 63 ngày
    [InlineData("2099-03-31", "2099-03-01", false)]
    [InlineData("2099-03-01", null, false)]
    [InlineData(null, "2099-03-01", false)]
    public void Query_AllowsAtMost62DaysAndBothEndsOrNeither(string? from, string? to, bool valid)
    {
        var query = new MyTaAttendanceQuery
        {
            FromDate = from is null ? null : DateOnly.Parse(from, System.Globalization.CultureInfo.InvariantCulture),
            ToDate = to is null ? null : DateOnly.Parse(to, System.Globalization.CultureInfo.InvariantCulture)
        };

        new MyTaAttendanceQueryValidator().Validate(query).IsValid.Should().Be(valid);
    }
}
