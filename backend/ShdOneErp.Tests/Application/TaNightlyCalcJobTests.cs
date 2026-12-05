using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Extensions;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Services.Ta;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T33 — job tính công hằng đêm (spec §5.2): mỗi đêm xếp hàng một lần chạy hệ thống (trigger Nightly, không người yêu cầu → worker
/// T17 chạy dưới tài khoản dịch vụ, theo lô 200) cho D-3 … hôm qua, mỗi pháp nhân, bỏ ngày thuộc kỳ đã khóa; ngày không thuộc kỳ
/// nào coi như chưa khóa (Q-PERIOD-1). Chạy lại trong cùng đêm không tạo lần chạy thứ hai.
/// </summary>
public class TaNightlyCalcJobTests
{
    private static readonly DateOnly Night = new(2099, 3, 10);

    private static ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static TaNightlyCalcJob Job(ShdOneErpDbContext c)
        => new(c, new TaCalcRunService(c, Mock.Of<ICurrentUser>(), Mock.Of<IPermissionResolver>(), Mock.Of<ITaCalcRunReadService>()));

    private static Guid AddLegalEntity(ShdOneErpDbContext c, string code, bool withEmployee = true,
        EntityStatus status = EntityStatus.Active, bool deleted = false)
    {
        var le = new LegalEntity(code, "Pháp nhân " + code, status: status);
        if (deleted) le.SoftDelete();
        c.LegalEntities.Add(le);
        if (withEmployee)
            c.Employees.Add(new Employee(code + "-E1", Guid.NewGuid(), null, le.Id, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
                new DateTime(2024, 1, 1), "Active", false, 0, false, null));
        c.SaveChanges();
        return le.Id;
    }

    private static void AddPeriod(ShdOneErpDbContext c, Guid legalEntityId, DateOnly from, DateOnly to, bool locked)
    {
        var period = new TaTimecardPeriod(legalEntityId, $"K{from:MMdd}", from, to, null);
        if (locked)
        {
            period.TransitionTo(TaPeriodStatuses.EmployeeConfirming, null, null, DateTime.UtcNow);
            period.TransitionTo(TaPeriodStatuses.ManagerApproving, null, null, DateTime.UtcNow);
            period.TransitionTo(TaPeriodStatuses.Locked, null, null, DateTime.UtcNow);
        }
        c.TaTimecardPeriods.Add(period);
        c.SaveChanges();
    }

    // ------------------------------------------------------------------ Khoảng ngày

    [Fact]
    public void TheWindow_IsTheLastThreeDaysUpToYesterday()
        => TaNightlyCalcJob.WindowFor(Night).Should().Be((new DateOnly(2099, 3, 7), new DateOnly(2099, 3, 9)));

    [Fact]
    public async Task RunNow_QueuesOneNightlySystemRun_PerLegalEntity_ForTheWindow_ForTheWholeLegalEntity()
    {
        await using var c = CreateContext();
        var le = AddLegalEntity(c, "LE1");

        var result = await Job(c).RunAsync(Night);

        var run = c.TaCalcRuns.AsNoTracking().Single();
        result.RunIds.Should().Equal(run.Id);
        (run.Trigger, run.LegalEntityId, run.FromDate, run.ToDate, run.Status, run.RequestedByUserId)
            .Should().Be((TaCalcTriggers.Nightly, le, new DateOnly(2099, 3, 7), new DateOnly(2099, 3, 9), TaCalcRunStatuses.Queued, (Guid?)null),
                "không có người yêu cầu → worker T17 chạy dưới tài khoản dịch vụ tính công, theo lô 200 nhân viên");
        TaCalcRunParameters.TryParse(run.ParametersJson)!.EmployeeIds.Should().BeNull("cả pháp nhân — nhân viên xác định lúc xử lý");
    }

    // ------------------------------------------------------------------ Idempotent theo đêm

    [Fact]
    public async Task RunningTwiceInOneNight_CreatesNoSecondRun_ForTheSameLegalEntityAndDay()
    {
        await using var c = CreateContext();
        AddLegalEntity(c, "LE1");
        AddLegalEntity(c, "LE2");

        var first = await Job(c).RunAsync(Night);
        c.ChangeTracker.Clear();
        var second = await Job(c).RunAsync(Night);

        c.TaCalcRuns.Count().Should().Be(2, "một lần chạy cho mỗi pháp nhân, dù job chạy hai lần trong đêm");
        second.RunIds.Should().BeEquivalentTo(first.RunIds);
    }

    [Fact]
    public async Task TheNextNight_QueuesANewRun()
    {
        await using var c = CreateContext();
        AddLegalEntity(c, "LE1");

        var first = await Job(c).RunAsync(Night);
        var next = await Job(c).RunAsync(Night.AddDays(1));

        next.RunIds.Should().ContainSingle().Which.Should().NotBe(first.RunIds.Single());
        c.TaCalcRuns.AsNoTracking().Single(r => r.Id == next.RunIds[0]).ToDate.Should().Be(Night);
    }

    // ------------------------------------------------------------------ Pháp nhân nào

    [Fact]
    public async Task OnlyActiveLegalEntitiesWithEmployees_GetARun()
    {
        await using var c = CreateContext();
        var active = AddLegalEntity(c, "LE1");
        var liquidating = AddLegalEntity(c, "LE2", status: EntityStatus.UnderLiquidation);
        AddLegalEntity(c, "LE3", withEmployee: false);
        AddLegalEntity(c, "LE4", status: EntityStatus.Inactive);
        AddLegalEntity(c, "LE5", deleted: true);

        await Job(c).RunAsync(Night);

        c.TaCalcRuns.Select(r => r.LegalEntityId).Should().BeEquivalentTo(new[] { active, liquidating });
    }

    // ------------------------------------------------------------------ Kỳ công đã khóa

    [Fact]
    public async Task DaysInNoPeriod_AndInAnOpenPeriod_AreCalculated()
    {
        await using var c = CreateContext();
        var le = AddLegalEntity(c, "LE1");
        AddPeriod(c, le, new DateOnly(2099, 2, 1), new DateOnly(2099, 3, 8), locked: false);   // 9/3 thuộc không kỳ nào (Q-PERIOD-1)

        await Job(c).RunAsync(Night);

        var run = c.TaCalcRuns.Single();
        (run.FromDate, run.ToDate).Should().Be((new DateOnly(2099, 3, 7), new DateOnly(2099, 3, 9)));
    }

    [Fact]
    public async Task DaysInALockedPeriod_GetTheirOwnRuns_SoTheWorkerMarksThemSkipped()
    {
        // T31: ngày đã khóa không nằm chung lần chạy với ngày chưa khóa; đoạn đã khóa vẫn có lần chạy để worker ghi nhận Skipped (G16).
        await using var c = CreateContext();
        var le = AddLegalEntity(c, "LE1");
        AddPeriod(c, le, new DateOnly(2099, 2, 8), new DateOnly(2099, 3, 7), locked: true);
        var otherLe = AddLegalEntity(c, "LE2");
        AddPeriod(c, otherLe, new DateOnly(2099, 3, 8), new DateOnly(2099, 3, 8), locked: true);   // khóa đúng ngày giữa
        var fullyLocked = AddLegalEntity(c, "LE3");
        AddPeriod(c, fullyLocked, new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 31), locked: true);

        await Job(c).RunAsync(Night);

        c.TaCalcRuns.AsNoTracking().Where(r => r.LegalEntityId == le).Select(r => new { r.FromDate, r.ToDate }).ToList()
            .Should().BeEquivalentTo(new[]
            {
                new { FromDate = new DateOnly(2099, 3, 7), ToDate = new DateOnly(2099, 3, 7) },
                new { FromDate = new DateOnly(2099, 3, 8), ToDate = new DateOnly(2099, 3, 9) },
            });
        c.TaCalcRuns.AsNoTracking().Where(r => r.LegalEntityId == otherLe).Select(r => new { r.FromDate, r.ToDate }).ToList()
            .Should().BeEquivalentTo(new[]
            {
                new { FromDate = new DateOnly(2099, 3, 7), ToDate = new DateOnly(2099, 3, 7) },
                new { FromDate = new DateOnly(2099, 3, 8), ToDate = new DateOnly(2099, 3, 8) },
                new { FromDate = new DateOnly(2099, 3, 9), ToDate = new DateOnly(2099, 3, 9) },
            });
        c.TaCalcRuns.AsNoTracking().Where(r => r.LegalEntityId == fullyLocked).Select(r => new { r.FromDate, r.ToDate }).ToList()
            .Should().BeEquivalentTo(new[] { new { FromDate = new DateOnly(2099, 3, 7), ToDate = new DateOnly(2099, 3, 9) } },
                "cả khoảng nằm trong kỳ đã khóa: một lần chạy, worker đánh dấu Skipped");
    }

    [Fact]
    public async Task APeriodLockedLaterTheSameNight_AddsOnlyTheRunThatRecordsTheLockedDays()
    {
        await using var c = CreateContext();
        var le = AddLegalEntity(c, "LE1");
        await Job(c).RunAsync(Night);
        AddPeriod(c, le, new DateOnly(2099, 3, 9), new DateOnly(2099, 3, 9), locked: true);

        await Job(c).RunAsync(Night);
        await Job(c).RunAsync(Night);

        c.TaCalcRuns.AsNoTracking().OrderBy(r => r.FromDate).Select(r => r.FromDate).ToList()
            .Should().Equal(new DateOnly(2099, 3, 7), new DateOnly(2099, 3, 9));
    }

    // ------------------------------------------------------------------ Lịch 02:00 giờ pháp nhân (Việt Nam, UTC+7 — S15)

    private static readonly TimeOnly TwoAm = new(2, 0);

    [Theory]
    [InlineData("2099-03-09T18:59:00", null, null)]                 // 01:59 ngày 10/3 giờ VN: chưa tới giờ
    [InlineData("2099-03-09T19:00:00", null, "2099-03-10")]         // 02:00 giờ VN: tới giờ đêm 10/3
    [InlineData("2099-03-10T08:00:00", null, "2099-03-10")]         // 15:00 giờ VN, máy chủ vừa khởi động lại: chạy bù đêm nay
    [InlineData("2099-03-09T20:00:00", "2099-03-10", null)]         // 03:00 giờ VN, đêm nay đã chạy
    [InlineData("2099-03-10T19:00:00", "2099-03-10", "2099-03-11")] // 02:00 đêm sau
    public void TheJobIsDue_At2AmVietnamTime_OncePerNight(string nowUtc, string? lastNight, string? expectedNight)
        => TaNightlyCalcJob.DueNight(DateTime.SpecifyKind(DateTime.Parse(nowUtc), DateTimeKind.Utc), TwoAm,
                lastNight is null ? null : DateOnly.Parse(lastNight))
            .Should().Be(expectedNight is null ? null : DateOnly.Parse(expectedNight));

    // ------------------------------------------------------------------ Bật / tắt bằng cấu hình

    private static IServiceCollection Register(params (string Key, string Value)[] settings)
        => new ServiceCollection().AddTaModule(new ConfigurationBuilder()
            .AddInMemoryCollection(settings.ToDictionary(s => s.Key, s => (string?)s.Value)).Build());

    private static bool HasNightlyJob(IServiceCollection services)
        => services.Any(d => d.ServiceType == typeof(IHostedService) && d.ImplementationType == typeof(TaNightlyCalcHostedService));

    [Fact]
    public void TheNightlyJob_RunsByDefault()
        => HasNightlyJob(Register()).Should().BeTrue();

    [Fact]
    public void TheNightlyJob_CanBeDisabledByConfiguration_AndStillBeRunByHand()
    {
        var services = Register(("Ta:NightlyCalc:Enabled", "false"));

        HasNightlyJob(services).Should().BeFalse();
        services.Should().Contain(d => d.ServiceType == typeof(ITaNightlyCalcJob), "\"chạy ngay\" cho test vẫn có");
    }

    [Fact]
    public void RunNow_IsNotReachableOverHttp()
        => typeof(ShdOneErp.Api.Controllers.TaTimecardController).Assembly.GetTypes()
            .Where(t => typeof(Microsoft.AspNetCore.Mvc.ControllerBase).IsAssignableFrom(t))
            .SelectMany(t => t.GetConstructors().SelectMany(ctor => ctor.GetParameters()))
            .Should().NotContain(p => p.ParameterType == typeof(ITaNightlyCalcJob) || p.ParameterType == typeof(TaNightlyCalcJob),
                "job không có endpoint; lần chạy của nó đi qua cùng kiểm tra quyền của worker và engine như lần chạy tay");
}
