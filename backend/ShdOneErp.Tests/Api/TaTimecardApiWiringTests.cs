using System.Reflection;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Infrastructure.Extensions;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T11 — cổng quyền ở tầng endpoint của bảng công: đọc cần <c>ta.timecard.view</c>, tính lại cần <c>ta.timecard.manage</c>.
/// (Kiểm tra lại theo pháp nhân ở tầng service / SP: TaTimecardCalculationServiceTests, Integration/TaEngine.)
/// </summary>
public class TaTimecardApiWiringTests
{
    private static string? PolicyOf(string action)
        => typeof(TaTimecardController).GetMethod(action)!.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Fact]
    public void Controller_IsUnderTheTaTimecardsRoute_AndRequiresAuthentication()
    {
        typeof(TaTimecardController).GetCustomAttribute<RouteAttribute>()!.Template.Should().Be("api/v1/ta/timecards");
        typeof(TaTimecardController).GetCustomAttributes<AuthorizeAttribute>(inherit: true).Should().NotBeEmpty();
    }

    [Fact]
    public void Recalculate_RequiresTheTimecardManagePermission()
    {
        PolicyOf(nameof(TaTimecardController.Recalculate)).Should().Be("Permission:ta.timecard.manage");
        typeof(TaTimecardController).GetMethod(nameof(TaTimecardController.Recalculate))!.GetCustomAttribute<HttpPostAttribute>()!.Template
            .Should().Be("recalculate");
    }

    [Fact]
    public void GetDays_RequiresTheTimecardViewPermission()
    {
        PolicyOf(nameof(TaTimecardController.GetDays)).Should().Be("Permission:ta.timecard.view");
        typeof(TaTimecardController).GetMethod(nameof(TaTimecardController.GetDays))!.GetCustomAttribute<HttpGetAttribute>()!.Template
            .Should().Be("days");
    }

    [Fact]
    public void GetGrid_IsTheRootOfTheRoute_AndRequiresTheTimecardViewPermission()
    {
        PolicyOf(nameof(TaTimecardController.GetGrid)).Should().Be("Permission:ta.timecard.view");
        typeof(TaTimecardController).GetMethod(nameof(TaTimecardController.GetGrid))!.GetCustomAttribute<HttpGetAttribute>()!.Template
            .Should().BeNull();
    }

    [Fact]
    public void GetDay_RequiresTheTimecardViewPermission_TheDebugPartIsCheckedInTheService()
    {
        // Cổng ngoài là quyền xem; debug=true cần thêm ta.timecard.manage tại pháp nhân của ngày — TaTimecardViewServiceTests.
        PolicyOf(nameof(TaTimecardController.GetDay)).Should().Be("Permission:ta.timecard.view");
        typeof(TaTimecardController).GetMethod(nameof(TaTimecardController.GetDay))!.GetCustomAttribute<HttpGetAttribute>()!.Template
            .Should().Be("{employeeId:guid}/{date:datetime}");
    }

    [Theory]
    [InlineData(0, 25, true)]
    [InlineData(61, 100, true)]    // 62 ngày, trang lớn nhất
    [InlineData(62, 25, false)]    // 63 ngày
    [InlineData(-1, 25, false)]
    [InlineData(30, 0, false)]
    [InlineData(30, 101, false)]
    public void GridQueryValidator_AllowsAtMost62Days_And100RowsPerPage(int extraDays, int pageSize, bool valid)
    {
        var from = new DateTime(2099, 3, 1);
        var query = new TaTimecardGridQuery { FromDate = from, ToDate = from.AddDays(extraDays), PageSize = pageSize };

        new TaTimecardGridQueryValidator().Validate(query).IsValid.Should().Be(valid);
    }

    [Fact]
    public void EveryAction_DeclaresExactlyOneTimecardPermissionPolicy()
    {
        var actions = typeof(TaTimecardController)
            .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>(inherit: true).Any())
            .ToList();

        actions.Should().NotBeEmpty();
        foreach (var action in actions)
            action.GetCustomAttributes<AuthorizeAttribute>(inherit: true).Should().ContainSingle($"{action.Name} phải khai báo policy quyền")
                .Which.Policy.Should().StartWith("Permission:ta.timecard.");
    }

    [Fact]
    public void AddTaModule_RegistersTheTimecardServices_Scoped()
    {
        var services = new ServiceCollection().AddTaModule(new ConfigurationBuilder().Build());

        foreach (var contract in new[] { typeof(ITaTimecardEngine), typeof(ITaTimecardReadService), typeof(ITaTimecardCalculationService), typeof(ITaTimecardViewService),
                     typeof(ITaTimecardOverrideService) })
            services.Should().ContainSingle(d => d.ServiceType == contract).Which.Lifetime.Should().Be(ServiceLifetime.Scoped);
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(61, true)]    // 62 ngày
    [InlineData(62, false)]   // 63 ngày
    [InlineData(-1, false)]
    public void DayQueryValidator_AllowsAtMost62Days(int extraDays, bool valid)
    {
        var from = new DateTime(2099, 3, 2);
        var query = new TaTimecardDayQuery { EmployeeId = Guid.NewGuid(), FromDate = from, ToDate = from.AddDays(extraDays) };

        new TaTimecardDayQueryValidator().Validate(query).IsValid.Should().Be(valid);
    }

    [Fact]
    public void DayQueryValidator_RequiresAnEmployee()
    {
        var query = new TaTimecardDayQuery { FromDate = new DateTime(2099, 3, 2), ToDate = new DateTime(2099, 3, 2) };

        new TaTimecardDayQueryValidator().Validate(query).IsValid.Should().BeFalse();
    }
}
