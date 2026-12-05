using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Events;
using ShdOneErp.Infrastructure.Extensions;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T18 — log thay đổi ⇒ bảng công tự tính lại. Seam: handler outbox <see cref="TaLogChangeRecalcService.HandleAsync"/> (ghi nhận
/// thay đổi, idempotent theo EventId) + <see cref="ITaLogChangeRecalc.QueuePendingRunsAsync"/> (worker gộp thay đổi đang chờ thành
/// lần chạy LogChanged). Quan sát qua lần chạy được xếp hàng (<c>Ta_CalcRuns</c>) và, ở phép thử cuối, qua engine được gọi.
/// </summary>
public class TaLogChangeRecalcTests
{
    private readonly Guid _le = Guid.NewGuid();
    private static readonly DateOnly D = new(2099, 3, 10);

    private static ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static TaLogChangeRecalcService Recalc(ShdOneErpDbContext c) => new(c, NullLogger<TaLogChangeRecalcService>.Instance);

    private TaAttendanceLogChangedEvent Changed(Guid employeeId, DateOnly logDate, Guid? legalEntityId = null, string change = TaAttendanceLogChangedEvent.Added)
        => new()
        {
            LogId = Guid.NewGuid(),
            EmployeeId = employeeId,
            LegalEntityId = legalEntityId ?? _le,
            LogDate = logDate,
            LogTime = logDate.ToDateTime(new TimeOnly(8, 0)),
            Change = change,
            ActorUserId = Guid.NewGuid(),
        };

    private static List<Guid> ListedEmployees(TaCalcRun run) => TaCalcRunParameters.TryParse(run.ParametersJson)!.EmployeeIds!;

    // ------------------------------------------------------------------ Phạm vi: đúng nhân viên, ngày log và ngày liền trước

    [Fact]
    public async Task ALogChange_QueuesALogChangedRun_ForThatEmployee_FromThePreviousDayToTheLogDate()
    {
        await using var c = CreateContext();
        var employee = Guid.NewGuid();

        await Recalc(c).HandleAsync(Changed(employee, D));
        var queued = await Recalc(c).QueuePendingRunsAsync();

        queued.Should().Be(1);
        var run = c.TaCalcRuns.Single();
        run.Trigger.Should().Be(TaCalcTriggers.LogChanged);
        run.Status.Should().Be(TaCalcRunStatuses.Queued);
        run.LegalEntityId.Should().Be(_le);
        run.FromDate.Should().Be(new DateOnly(2099, 3, 9), "ca qua đêm: log có thể thuộc ngày công liền trước (A26)");
        run.ToDate.Should().Be(new DateOnly(2099, 3, 10));
        ListedEmployees(run).Should().Equal(employee);
        run.RequestedByUserId.Should().BeNull("lần chạy hệ thống, xử lý dưới tài khoản dịch vụ (A19)");
    }

    [Fact]
    public async Task AVoidedLog_TriggersTheSameRecalculation()
    {
        await using var c = CreateContext();
        var employee = Guid.NewGuid();

        await Recalc(c).HandleAsync(Changed(employee, D, change: TaAttendanceLogChangedEvent.Voided));
        await Recalc(c).QueuePendingRunsAsync();

        var run = c.TaCalcRuns.Single();
        (run.FromDate, run.ToDate).Should().Be((new DateOnly(2099, 3, 9), D));
        ListedEmployees(run).Should().Equal(employee);
    }

    [Fact]
    public async Task HandlingAnEvent_DoesNotQueueARunByItself_UntilTheWorkerGroupsThePendingChanges()
    {
        await using var c = CreateContext();

        await Recalc(c).HandleAsync(Changed(Guid.NewGuid(), D));

        c.TaCalcRuns.Should().BeEmpty();
        (await Recalc(c).QueuePendingRunsAsync()).Should().Be(1);
        (await Recalc(c).QueuePendingRunsAsync()).Should().Be(0, "thay đổi đã được xếp vào một lần chạy thì không xếp lại");
        c.TaCalcRuns.Should().HaveCount(1);
    }

    // ------------------------------------------------------------------ Idempotent: outbox gửi lại cùng message

    [Fact]
    public async Task ReprocessingTheSameOutboxMessage_CreatesNoSecondRun()
    {
        await using var c = CreateContext();
        var e = Changed(Guid.NewGuid(), D);

        await Recalc(c).HandleAsync(e);
        await Recalc(c).HandleAsync(e);                 // gửi lại trước khi worker gộp
        await Recalc(c).QueuePendingRunsAsync();
        await Recalc(c).HandleAsync(e);                 // gửi lại sau khi đã có lần chạy
        await Recalc(c).QueuePendingRunsAsync();

        c.TaCalcRuns.Should().HaveCount(1);
    }

    [Fact]
    public async Task ReprocessingInAFreshScope_WithTheEventDeserialisedAgain_IsStillRecognised()
    {
        var db = Guid.NewGuid().ToString();
        ShdOneErpDbContext Ctx() => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(db).Options);
        var e = Changed(Guid.NewGuid(), D);
        var copy = e with { };                          // outbox đọc lại payload: cùng EventId, đối tượng khác

        await using (var c1 = Ctx()) await Recalc(c1).HandleAsync(e);
        await using (var c2 = Ctx()) await Recalc(c2).HandleAsync(copy);
        await using (var c3 = Ctx()) await Recalc(c3).QueuePendingRunsAsync();

        await using var check = Ctx();
        check.TaCalcRuns.Should().HaveCount(1);
    }

    // ------------------------------------------------------------------ Gộp: import N dòng ⇒ ít lần chạy, không phải N

    [Fact]
    public async Task AnImportOfManyRows_ResultsInOneGroupedRun_NotOneRunPerRow()
    {
        await using var c = CreateContext();
        var employees = Enumerable.Range(0, 40).Select(_ => Guid.NewGuid()).ToList();
        var events = (from employee in employees
                      from day in Enumerable.Range(1, 25)
                      select Changed(employee, new DateOnly(2099, 3, day))).ToList();   // 1.000 dòng, 40 NV × 25 ngày

        foreach (var e in events) await Recalc(c).HandleAsync(e);
        var queued = await Recalc(c).QueuePendingRunsAsync();

        queued.Should().Be(1);
        var run = c.TaCalcRuns.Single();
        (run.FromDate, run.ToDate).Should().Be((new DateOnly(2099, 2, 28), new DateOnly(2099, 3, 25)));
        ListedEmployees(run).Should().BeEquivalentTo(employees);
    }

    [Fact]
    public async Task ChangesOfDifferentLegalEntities_AreQueuedAsSeparateRuns()
    {
        await using var c = CreateContext();
        var otherLe = Guid.NewGuid();
        var a = Guid.NewGuid();
        var b = Guid.NewGuid();

        await Recalc(c).HandleAsync(Changed(a, D));
        await Recalc(c).HandleAsync(Changed(b, D.AddDays(2), otherLe));
        (await Recalc(c).QueuePendingRunsAsync()).Should().Be(2);

        c.TaCalcRuns.Single(r => r.LegalEntityId == _le).Should().Match<TaCalcRun>(r => ListedEmployees(r).Single() == a);
        var other = c.TaCalcRuns.Single(r => r.LegalEntityId == otherLe);
        ListedEmployees(other).Should().Equal(b);
        (other.FromDate, other.ToDate).Should().Be((D.AddDays(1), D.AddDays(2)));
    }

    [Fact]
    public async Task ChangesSpreadOverMoreThan62Days_AreSplitIntoRunsTheEngineAccepts()
    {
        await using var c = CreateContext();
        var a = Guid.NewGuid();
        var b = Guid.NewGuid();

        await Recalc(c).HandleAsync(Changed(a, new DateOnly(2099, 1, 2)));
        await Recalc(c).HandleAsync(Changed(b, new DateOnly(2099, 1, 20)));
        await Recalc(c).HandleAsync(Changed(a, new DateOnly(2099, 4, 15)));
        (await Recalc(c).QueuePendingRunsAsync()).Should().Be(2);

        var runs = c.TaCalcRuns.OrderBy(r => r.FromDate).ToList();
        (runs[0].FromDate, runs[0].ToDate).Should().Be((new DateOnly(2099, 1, 1), new DateOnly(2099, 1, 20)));
        ListedEmployees(runs[0]).Should().BeEquivalentTo(new[] { a, b });
        (runs[1].FromDate, runs[1].ToDate).Should().Be((new DateOnly(2099, 4, 14), new DateOnly(2099, 4, 15)));
        ListedEmployees(runs[1]).Should().Equal(a);
        runs.Should().OnlyContain(r => r.ToDate.DayNumber - r.FromDate.DayNumber + 1 <= TaCalcRunService.MaxDays);
    }

    [Fact]
    public async Task MoreEmployeesThanAListedRunTakes_AreSplitByTheListLimit()
    {
        await using var c = CreateContext();
        var count = TaCalcRunService.MaxListedEmployees + 1;
        for (var i = 0; i < count; i++) await Recalc(c).HandleAsync(Changed(Guid.NewGuid(), D));

        (await Recalc(c).QueuePendingRunsAsync()).Should().Be(2);

        c.TaCalcRuns.AsEnumerable().Select(r => ListedEmployees(r).Count).Should().BeEquivalentTo(new[] { TaCalcRunService.MaxListedEmployees, 1 });
    }

    // ------------------------------------------------------------------ Qua outbox thật: log ghi bằng EF ⇒ message ⇒ handler

    /// <summary>Mỗi đường ghi log của khu vực log (tay T05, import T06, web check-in T07) — cùng sự kiện, cùng kết quả.</summary>
    [Theory]
    [InlineData("Manual")]
    [InlineData("Import")]
    [InlineData("Web")]
    public async Task ALogSavedThroughEf_ReachesTheHandlerThroughTheOutbox_AndReprocessingTheMessageQueuesNoSecondRun(string writer)
    {
        var db = Guid.NewGuid().ToString();
        var hrUser = new Mock<ICurrentUser>();
        hrUser.Setup(u => u.UserId).Returns(Guid.NewGuid());
        var writeOptions = new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(db)
            .AddInterceptors(new AuditSaveChangesInterceptor(hrUser.Object)).Options;
        var employee = Guid.NewGuid();

        // Ghi log như khu vực log làm (factory của entity phát sự kiện; interceptor ghi outbox trong cùng lần lưu).
        await using (var write = new ShdOneErpDbContext(writeOptions))
        {
            var at = new DateTime(2099, 3, 10, 1, 30, 0);
            write.TaAttendanceLogs.Add(writer switch
            {
                "Manual" => TaAttendanceLog.CreateManual(employee, _le, at, Guid.NewGuid()),
                "Import" => TaAttendanceLog.CreateImported(employee, _le, at, Guid.NewGuid(), Guid.NewGuid()),
                "Web" => TaAttendanceLog.CreateWeb(employee, _le, at, Guid.NewGuid()),
                _ => throw new ArgumentOutOfRangeException(nameof(writer)),
            });
            await write.SaveChangesAsync();
        }

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDbContext<ShdOneErpDbContext>(o => o.UseInMemoryDatabase(db));
        services.AddScoped<IShdOneErpDbContext>(sp => sp.GetRequiredService<ShdOneErpDbContext>());
        services.AddTaModule(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Ta:CalcRunWorker:Enabled"] = "false" }).Build());
        await using var provider = services.BuildServiceProvider();

        async Task DispatchOutboxAsync()
        {
            await using var scope = provider.CreateAsyncScope();
            var c = scope.ServiceProvider.GetRequiredService<ShdOneErpDbContext>();
            await new OutboxProcessor(c, provider.GetRequiredService<IServiceScopeFactory>(), NullLogger<OutboxProcessor>.Instance)
                .ProcessPendingMessagesAsync();
        }

        await DispatchOutboxAsync();
        // Outbox xử lý lại cùng message (vd. instance chết trước khi kịp ghi consumer log): message về Pending, consumer log mất.
        await using (var reset = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(db).Options))
        {
            reset.OutboxConsumerLogs.RemoveRange(reset.OutboxConsumerLogs);
            reset.OutboxMessages.Single().ResetForRetry();
            await reset.SaveChangesAsync();
        }
        await DispatchOutboxAsync();
        await using (var scope = provider.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<ITaLogChangeRecalc>().QueuePendingRunsAsync();

        await using var check = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(db).Options);
        check.OutboxMessages.Single().Status.Should().Be(OutboxMessageStatus.Processed);
        var run = check.TaCalcRuns.Single();
        (run.Trigger, run.FromDate, run.ToDate).Should().Be((TaCalcTriggers.LogChanged, new DateOnly(2099, 3, 9), new DateOnly(2099, 3, 10)));
        ListedEmployees(run).Should().Equal(employee);
    }

    // ------------------------------------------------------------------ Không có người đăng nhập: chạy dưới tài khoản dịch vụ

    [Fact]
    public async Task TheQueuedRun_IsProcessedAsTheServiceUser_ThroughTheSamePermissionChecksAsAManualRun()
    {
        await using var c = CreateContext();
        var serviceUserId = Guid.NewGuid();
        var employee = Guid.NewGuid();
        var permissions = new Mock<IPermissionResolver>();
        foreach (var code in new[] { TaCalcRunService.ManagePermission, TaCalcRunService.ViewPermission })
            permissions.Setup(p => p.HasPermissionAsync(serviceUserId, code, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
        var serviceUser = new Mock<ITaServiceUser>();
        serviceUser.Setup(s => s.GetUserIdAsync(It.IsAny<CancellationToken>())).ReturnsAsync(serviceUserId);
        var engine = new Mock<ITaTimecardEngine>();
        var calls = new List<TaTimecardEngineRequest>();
        engine.Setup(e => e.CalculateAsync(It.IsAny<TaTimecardEngineRequest>(), It.IsAny<CancellationToken>()))
            .Callback((TaTimecardEngineRequest r, CancellationToken _) => calls.Add(r))
            .ReturnsAsync(new TaTimecardEngineResult(Array.Empty<TaTimecardEngineDayRow>(), Array.Empty<TaTimecardEngineOtRow>()));

        await Recalc(c).HandleAsync(Changed(employee, D));
        await Recalc(c).QueuePendingRunsAsync();
        var processor = new TaCalcRunProcessor(c, permissions.Object, engine.Object, Mock.Of<ITaCalcRunReadService>(), serviceUser.Object,
            NullLogger<TaCalcRunProcessor>.Instance);
        (await processor.ProcessNextAsync()).Should().BeTrue();

        c.TaCalcRuns.Single().Status.Should().Be(TaCalcRunStatuses.Succeeded);
        calls.Should().ContainSingle().Which.Should().Be(
            new TaTimecardEngineRequest(serviceUserId, _le, calls[0].EmployeeIds, new DateOnly(2099, 3, 9), D));
        calls[0].EmployeeIds.Should().Equal(employee);
    }
}
