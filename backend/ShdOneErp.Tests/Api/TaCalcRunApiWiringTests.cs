using System.Reflection;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Infrastructure.Extensions;
using ShdOneErp.Infrastructure.Services.Ta;
using Xunit;

namespace ShdOneErp.Tests.Api;

/// <summary>
/// T17 — cổng quyền ở tầng endpoint của tính lại nền (bắt đầu một lần chạy và danh sách lần chạy cần <c>ta.timecard.manage</c>),
/// kiểm tra đầu vào, và cờ cấu hình tắt worker nền. Kiểm tra lại theo pháp nhân ở tầng service: TaCalcRunServiceTests;
/// ở tầng SP: Integration/TaEngine/TaCalcRunSqlIntegrationTests.
/// </summary>
public class TaCalcRunApiWiringTests
{
    private static MethodInfo Action(string name) => typeof(TaTimecardController).GetMethod(name)!;
    private static string? PolicyOf(string action) => Action(action).GetCustomAttributes<AuthorizeAttribute>(inherit: true).Single().Policy;

    [Fact]
    public void StartRun_IsAPostOnRuns_AndRequiresTheTimecardManagePermission()
    {
        PolicyOf(nameof(TaTimecardController.StartRun)).Should().Be("Permission:ta.timecard.manage");
        Action(nameof(TaTimecardController.StartRun)).GetCustomAttribute<HttpPostAttribute>()!.Template.Should().Be("runs");
    }

    [Fact]
    public void GetRuns_IsAGetOnRuns_AndRequiresTheTimecardManagePermission()
    {
        PolicyOf(nameof(TaTimecardController.GetRuns)).Should().Be("Permission:ta.timecard.manage");
        Action(nameof(TaTimecardController.GetRuns)).GetCustomAttribute<HttpGetAttribute>()!.Template.Should().Be("runs");
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(61, true)]     // 62 ngày
    [InlineData(62, false)]    // 63 ngày
    [InlineData(-1, false)]
    public void StartRunValidator_AllowsAtMost62Days(int extraDays, bool valid)
    {
        var from = new DateTime(2099, 3, 1);
        var request = new StartTaCalcRunRequest { LegalEntityId = Guid.NewGuid(), FromDate = from, ToDate = from.AddDays(extraDays) };

        new StartTaCalcRunRequestValidator().Validate(request).IsValid.Should().Be(valid);
    }

    [Fact]
    public void StartRunValidator_NeedsALegalEntity_AndOneScopeOnly()
    {
        var from = new DateTime(2099, 3, 1);
        new StartTaCalcRunRequestValidator().Validate(new StartTaCalcRunRequest { FromDate = from, ToDate = from }).IsValid.Should().BeFalse();
        new StartTaCalcRunRequestValidator().Validate(new StartTaCalcRunRequest
        {
            LegalEntityId = Guid.NewGuid(), FromDate = from, ToDate = from, EmployeeIds = new List<Guid> { Guid.NewGuid() }, OrgUnitId = Guid.NewGuid()
        }).IsValid.Should().BeFalse();
    }

    [Theory]
    [InlineData(1, 25, null, null, true)]
    [InlineData(1, 100, "Failed", "Nightly", true)]
    [InlineData(0, 25, null, null, false)]
    [InlineData(1, 101, null, null, false)]
    [InlineData(1, 25, "Done", null, false)]
    [InlineData(1, 25, null, "Cron", false)]
    public void RunQueryValidator_AcceptsKnownStatusesAndTriggers_AndAtMost100Rows(int page, int size, string? status, string? trigger, bool valid)
        => new TaCalcRunQueryValidator().Validate(new TaCalcRunQuery { PageNumber = page, PageSize = size, Status = status, Trigger = trigger })
            .IsValid.Should().Be(valid);

    // ------------------------------------------------------------------ Worker nền

    private static IServiceCollection Register(params (string Key, string Value)[] settings)
        => new ServiceCollection().AddTaModule(new ConfigurationBuilder()
            .AddInMemoryCollection(settings.ToDictionary(s => s.Key, s => (string?)s.Value)).Build());

    private static bool HasWorker(IServiceCollection services)
        => services.Any(d => d.ServiceType == typeof(IHostedService) && d.ImplementationType == typeof(TaCalcRunHostedService));

    [Fact]
    public void TheWorker_RunsByDefault()
        => HasWorker(Register()).Should().BeTrue();

    [Fact]
    public void TheWorker_CanBeDisabledByConfiguration_WhileRunsCanStillBeQueued()
    {
        var services = Register(("Ta:CalcRunWorker:Enabled", "false"));

        HasWorker(services).Should().BeFalse();
        services.Should().Contain(d => d.ServiceType == typeof(ITaCalcRunService), "HR vẫn xếp hàng được; instance khác có bật worker sẽ xử lý");
        services.Should().Contain(d => d.ServiceType == typeof(ITaCalcRunQueue));
        services.Should().Contain(d => d.ServiceType == typeof(ITaCalcRunProcessor));
    }
}
