using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T17 — worker tính lại nền: nhận lần chạy đang chờ đúng một lần, xử lý theo lô 200 nhân viên, lô lỗi làm lần chạy thất bại
/// nhưng giữ các lô trước, lần chạy hệ thống chạy dưới tài khoản dịch vụ và fail-closed khi thiếu tài khoản / quyền.
/// Engine là mock; nhận lần chạy trên SQL Server thật (hai instance cùng lúc): <c>Integration/TaEngine/TaCalcRunSqlIntegrationTests</c>.
/// </summary>
public class TaCalcRunProcessorTests
{
    private const string Manage = "ta.timecard.manage";
    private const string View = "ta.timecard.view";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaTimecardEngine> _engine = new();
    private readonly Mock<ITaCalcRunReadService> _read = new();
    private readonly Mock<ITaServiceUser> _serviceUser = new();
    private readonly List<TaTimecardEngineRequest> _engineCalls = new();
    private readonly Guid _hrUserId = Guid.NewGuid();
    private readonly Guid _serviceUserId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private static readonly DateTime D0 = new(2099, 3, 2);

    public TaCalcRunProcessorTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_hrUserId);
        _serviceUser.Setup(s => s.GetUserIdAsync(It.IsAny<CancellationToken>())).ReturnsAsync(_serviceUserId);
        // Engine giả: một ngày công cho mỗi nhân viên được hỏi (đủ để đếm lô, nhân viên và ngày đã lưu).
        _engine.Setup(e => e.CalculateAsync(It.IsAny<TaTimecardEngineRequest>(), It.IsAny<CancellationToken>()))
            .Callback((TaTimecardEngineRequest r, CancellationToken _) => _engineCalls.Add(r))
            .ReturnsAsync((TaTimecardEngineRequest r, CancellationToken _) => OneDayEach(r));
    }

    private static TaTimecardEngineResult OneDayEach(TaTimecardEngineRequest r)
        => new(r.EmployeeIds.Select(id => new TaTimecardEngineDayRow
        {
            EmployeeId = id, WorkDate = r.FromDate.ToDateTime(TimeOnly.MinValue), LegalEntityId = r.LegalEntityId, DayType = "Workday",
            RequiredMinutes = 480, WorkingMinutes = 480, NonOtMinutes = 480, ShiftCardCount = 1m, WorkingCardCount = 1m, RecognizedCardCount = 1m
        }).ToList(), Array.Empty<TaTimecardEngineOtRow>());

    private void Grant(Guid userId, params string[] permissions)
    {
        foreach (var permission in permissions)
            _permissions.Setup(p => p.HasPermissionAsync(userId, permission, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
    }

    private static ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaCalcRunService Runs(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _read.Object);

    private TaCalcRunProcessor Processor(ShdOneErpDbContext c)
        => new(c, _permissions.Object, _engine.Object, _read.Object, _serviceUser.Object, NullLogger<TaCalcRunProcessor>.Instance);

    private static List<Guid> AddEmployees(ShdOneErpDbContext c, Guid legalEntityId, int count)
    {
        var ids = new List<Guid>();
        for (var i = 0; i < count; i++)
        {
            var e = new Employee($"E{i:0000}", Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
                new DateTime(2024, 1, 1), "Active", false, 0, false, null);
            c.Employees.Add(e);
            ids.Add(e.Id);
        }
        c.SaveChanges();
        return ids;
    }

    /// <summary>HR (đủ quyền) xếp hàng một lần tính lại cho danh sách nhân viên.</summary>
    private async Task<Guid> QueueManualAsync(ShdOneErpDbContext c, IEnumerable<Guid> employeeIds, int days = 1)
    {
        Grant(_hrUserId, Manage, View);
        var result = await Runs(c).StartAsync(new StartTaCalcRunRequest
        {
            LegalEntityId = _le, EmployeeIds = employeeIds.ToList(), FromDate = D0, ToDate = D0.AddDays(days - 1)
        });
        result.Success.Should().BeTrue($"xếp hàng phải thành công ({result.ErrorCode}: {result.Message})");
        result.Data!.Status.Should().Be(TaCalcRunStatuses.Queued);
        c.ChangeTracker.Clear();
        return result.Data.Id;
    }

    private static TaCalcRun RunOf(ShdOneErpDbContext c, Guid id) => c.TaCalcRuns.AsNoTracking().Single(r => r.Id == id);

    // ------------------------------------------------------------------ Nhận lần chạy

    [Fact]
    public async Task ProcessNext_WithNothingQueued_ReturnsFalse_AndCallsNoEngine()
    {
        await using var c = CreateContext();

        (await Processor(c).ProcessNextAsync()).Should().BeFalse();

        _engineCalls.Should().BeEmpty();
    }

    [Fact]
    public async Task ARun_IsPickedUpOnlyOnce()
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 2);
        var first = await QueueManualAsync(c, employees.Take(1));
        var second = await QueueManualAsync(c, employees.Skip(1));

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();
        (await Processor(c).ProcessNextAsync()).Should().BeTrue();
        (await Processor(c).ProcessNextAsync()).Should().BeFalse("cả hai lần chạy đã được nhận, không còn gì chờ");

        _engineCalls.Should().HaveCount(2);
        _engineCalls.SelectMany(r => r.EmployeeIds).Should().BeEquivalentTo(employees, "mỗi lần chạy được tính đúng một lần");
        RunOf(c, first).Status.Should().Be(TaCalcRunStatuses.Succeeded);
        RunOf(c, second).Status.Should().Be(TaCalcRunStatuses.Succeeded);
    }

    // ------------------------------------------------------------------ Lô 200 nhân viên

    [Fact]
    public async Task ProcessNext_CalculatesInBatchesOf200Employees_AndRecordsTheTotals()
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 450);
        var runId = await QueueManualAsync(c, employees);

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();

        _engineCalls.Select(r => r.EmployeeIds.Count).Should().Equal(200, 200, 50);
        _engineCalls.Should().OnlyContain(r => r.CurrentUserId == _hrUserId && r.LegalEntityId == _le
                                               && r.FromDate == DateOnly.FromDateTime(D0) && r.ToDate == DateOnly.FromDateTime(D0));
        var run = RunOf(c, runId);
        run.Status.Should().Be(TaCalcRunStatuses.Succeeded);
        run.Trigger.Should().Be(TaCalcTriggers.Manual);
        run.EmployeeCount.Should().Be(450);
        run.DayRowCount.Should().Be(450);
        run.StartedAtUtc.Should().NotBeNull();
        run.FinishedAtUtc.Should().NotBeNull();
        run.DurationMs.Should().NotBeNull();
        run.ErrorJson.Should().BeNull();
        c.TaTimecardDays.Count().Should().Be(450);
        c.TaTimecardDays.Should().OnlyContain(d => d.CalcRunId == runId);
    }

    [Fact]
    public async Task AFailingBatch_FailsTheRunWithTheError_AndKeepsTheEarlierBatchesSaved()
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 450);
        var runId = await QueueManualAsync(c, employees);
        var call = 0;
        _engine.Setup(e => e.CalculateAsync(It.IsAny<TaTimecardEngineRequest>(), It.IsAny<CancellationToken>()))
            .Callback((TaTimecardEngineRequest r, CancellationToken _) => _engineCalls.Add(r))
            .ReturnsAsync((TaTimecardEngineRequest r, CancellationToken _) =>
                ++call == 2 ? throw new InvalidOperationException("engine nổ ở lô 2") : OneDayEach(r));

        (await Processor(c).ProcessNextAsync()).Should().BeTrue("lần chạy đã được nhận và xử lý xong (thất bại cũng là xong)");

        _engineCalls.Should().HaveCount(2, "lô sau lô lỗi không được chạy");
        var run = RunOf(c, runId);
        run.Status.Should().Be(TaCalcRunStatuses.Failed);
        run.FinishedAtUtc.Should().NotBeNull();
        run.EmployeeCount.Should().Be(200, "chỉ lô 1 đã lưu");
        run.DayRowCount.Should().Be(200);
        using var error = JsonDocument.Parse(run.ErrorJson!);
        error.RootElement.GetProperty("code").GetString().Should().Be("TA_CALC_BATCH_FAILED");
        error.RootElement.GetProperty("batch").GetInt32().Should().Be(2);
        error.RootElement.GetProperty("batches").GetInt32().Should().Be(3);
        error.RootElement.GetProperty("message").GetString().Should().NotContain("engine nổ", "thông điệp cho HR không lộ lỗi nội bộ");
        error.RootElement.GetProperty("detail").GetProperty("message").GetString().Should().Be("engine nổ ở lô 2");

        c.TaTimecardDays.Count().Should().Be(200);
        c.TaTimecardDays.Select(d => d.EmployeeId).Should().BeEquivalentTo(_engineCalls[0].EmployeeIds, "lô 1 vẫn được lưu");
    }

    // ------------------------------------------------------------------ Danh tính khi xử lý (A19)

    [Fact]
    public async Task ASystemRun_RunsAsTheServiceUser()
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 3);
        Grant(_serviceUserId, Manage, View);
        var runId = await Runs(c).EnqueueSystemRunAsync(TaCalcTriggers.LogChanged, _le, employees, DateOnly.FromDateTime(D0), DateOnly.FromDateTime(D0));
        c.ChangeTracker.Clear();
        var queued = RunOf(c, runId);
        queued.Status.Should().Be(TaCalcRunStatuses.Queued);
        queued.RequestedByUserId.Should().BeNull("không có người yêu cầu");

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();

        _engineCalls.Should().ContainSingle().Which.CurrentUserId.Should().Be(_serviceUserId);
        var run = RunOf(c, runId);
        run.Status.Should().Be(TaCalcRunStatuses.Succeeded);
        run.Trigger.Should().Be(TaCalcTriggers.LogChanged);
        run.DayRowCount.Should().Be(3);
    }

    [Fact]
    public async Task ASystemRun_WithoutAServiceUser_FailsClosed_AndCallsNoEngine()
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 1);
        _serviceUser.Setup(s => s.GetUserIdAsync(It.IsAny<CancellationToken>())).ReturnsAsync((Guid?)null);
        var runId = await Runs(c).EnqueueSystemRunAsync(TaCalcTriggers.Nightly, _le, employees, DateOnly.FromDateTime(D0), DateOnly.FromDateTime(D0));

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();

        _engineCalls.Should().BeEmpty();
        var run = RunOf(c, runId);
        run.Status.Should().Be(TaCalcRunStatuses.Failed);
        run.ErrorJson.Should().Contain("TA_SERVICE_USER_MISSING");
        c.TaTimecardDays.Should().BeEmpty();
    }

    [Fact]
    public async Task ASystemRun_WhenTheServiceUserLacksThePermission_FailsClosed()
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 1);
        Grant(_serviceUserId, View);   // thiếu quyền tính lại
        var runId = await Runs(c).EnqueueSystemRunAsync(TaCalcTriggers.Nightly, _le, employees, DateOnly.FromDateTime(D0), DateOnly.FromDateTime(D0));

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();

        _engineCalls.Should().BeEmpty();
        RunOf(c, runId).Status.Should().Be(TaCalcRunStatuses.Failed);
        RunOf(c, runId).ErrorJson.Should().Contain("FORBIDDEN");
    }

    [Fact]
    public async Task AManualRun_WhoseRequesterLostThePermissionMeanwhile_FailsClosed()
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 1);
        var runId = await QueueManualAsync(c, employees);
        _permissions.Reset();   // quyền bị thu hồi trước khi worker nhận lần chạy

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();

        _engineCalls.Should().BeEmpty();
        RunOf(c, runId).Status.Should().Be(TaCalcRunStatuses.Failed);
        RunOf(c, runId).ErrorJson.Should().Contain("FORBIDDEN");
    }

    // ------------------------------------------------------------------ Phạm vi đơn vị / pháp nhân

    [Fact]
    public async Task AnOrgUnitRun_ResolvesItsEmployeesAsTheActingUser_WhenProcessed()
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 2);
        var orgUnit = new ShdOneErp.Domain.Entities.Organization.OrgUnit(_le, null, "OU1", "Phòng thử", null, "Department", null, 0, null);
        c.OrgUnits.Add(orgUnit);
        c.SaveChanges();
        Grant(_hrUserId, Manage, View);
        _read.Setup(r => r.GetScopeEmployeeIdsAsync(_hrUserId, _le, orgUnit.Id, DateOnly.FromDateTime(D0), DateOnly.FromDateTime(D0), It.IsAny<CancellationToken>()))
            .ReturnsAsync(employees);
        var started = await Runs(c).StartAsync(new StartTaCalcRunRequest { LegalEntityId = _le, OrgUnitId = orgUnit.Id, FromDate = D0, ToDate = D0 });
        started.Success.Should().BeTrue($"{started.ErrorCode}: {started.Message}");
        c.ChangeTracker.Clear();

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();

        _engineCalls.Should().ContainSingle().Which.EmployeeIds.Should().BeEquivalentTo(employees);
        RunOf(c, started.Data!.Id).Status.Should().Be(TaCalcRunStatuses.Succeeded);
    }

    [Fact]
    public async Task AScopeWithNoEmployees_SucceedsWithZeroCounts()
    {
        await using var c = CreateContext();
        Grant(_hrUserId, Manage, View);
        _read.Setup(r => r.GetScopeEmployeeIdsAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<Guid?>(), It.IsAny<DateOnly>(), It.IsAny<DateOnly>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<Guid>());
        var started = await Runs(c).StartAsync(new StartTaCalcRunRequest { LegalEntityId = _le, FromDate = D0, ToDate = D0 });
        c.ChangeTracker.Clear();

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();

        _engineCalls.Should().BeEmpty();
        var run = RunOf(c, started.Data!.Id);
        run.Status.Should().Be(TaCalcRunStatuses.Succeeded);
        run.EmployeeCount.Should().Be(0);
    }

    // ------------------------------------------------------------------ Lần chạy kẹt

    [Fact]
    public async Task FailStaleRuns_FailsOnlyRunsRunningLongerThanTheLimit()
    {
        await using var c = CreateContext();
        var stale = TaCalcRun.Queue(TaCalcTriggers.Manual, _le, DateOnly.FromDateTime(D0), DateOnly.FromDateTime(D0), _hrUserId, null, DateTime.UtcNow.AddHours(-3));
        stale.Claim(DateTime.UtcNow.AddHours(-3));
        var fresh = TaCalcRun.Queue(TaCalcTriggers.Manual, _le, DateOnly.FromDateTime(D0), DateOnly.FromDateTime(D0), _hrUserId, null, DateTime.UtcNow);
        fresh.Claim(DateTime.UtcNow.AddMinutes(-1));
        c.TaCalcRuns.AddRange(stale, fresh);
        await c.SaveChangesAsync();
        c.ChangeTracker.Clear();

        (await Processor(c).FailStaleRunsAsync(TimeSpan.FromHours(1))).Should().Be(1);

        RunOf(c, stale.Id).Status.Should().Be(TaCalcRunStatuses.Failed);
        RunOf(c, stale.Id).ErrorJson.Should().Contain("TA_CALC_RUN_INTERRUPTED");
        RunOf(c, fresh.Id).Status.Should().Be(TaCalcRunStatuses.Running);
    }

    // ------------------------------------------------------------------ Kỳ đã khóa (T31)

    private void LockPeriod(ShdOneErpDbContext c, DateOnly from, DateOnly to)
    {
        var period = new TaTimecardPeriod(_le, $"K{from:yyMMdd}", from, to, null);
        foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
            period.TransitionTo(step, null, _hrUserId, DateTime.UtcNow);
        c.TaTimecardPeriods.Add(period);
        c.SaveChanges();
        c.ChangeTracker.Clear();
    }

    [Theory]
    [InlineData(TaCalcTriggers.Nightly)]
    [InlineData(TaCalcTriggers.LogChanged)]
    [InlineData(TaCalcTriggers.RequestApproved)]
    public async Task ASystemRun_WhoseEveryDayIsInALockedPeriod_IsSkipped_WithoutCallingTheEngine_OrFailing(string trigger)
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 2);
        Grant(_serviceUserId, Manage, View);
        var day = DateOnly.FromDateTime(D0);
        var runId = await Runs(c).EnqueueSystemRunAsync(trigger, _le, employees, day, day.AddDays(1));
        LockPeriod(c, day.AddDays(-10), day.AddDays(10));

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();

        _engineCalls.Should().BeEmpty();
        var run = RunOf(c, runId);
        run.Status.Should().Be(TaCalcRunStatuses.Skipped);
        run.ErrorJson.Should().Contain(TaPeriodLock.ErrorCode);
        run.FinishedAtUtc.Should().NotBeNull();
        c.TaTimecardDays.Should().BeEmpty();
    }

    [Fact]
    public async Task ARunTouchingALockedPeriodOnlyInPart_CalculatesTheOpenDays_AndWritesNothingForTheLockedOnes()
    {
        await using var c = CreateContext();
        var employees = AddEmployees(c, _le, 2);
        var day = DateOnly.FromDateTime(D0);
        // Engine giả trả một ngày công ở NGÀY ĐẦU của khoảng cho mỗi nhân viên; ngày đầu thuộc kỳ đã khóa.
        var runId = await QueueManualAsync(c, employees, days: 3);
        LockPeriod(c, day.AddDays(-10), day);

        (await Processor(c).ProcessNextAsync()).Should().BeTrue();

        _engineCalls.Should().ContainSingle();
        var run = RunOf(c, runId);
        run.Status.Should().Be(TaCalcRunStatuses.Succeeded, "ngày chưa khóa vẫn được tính; ngày đã khóa chỉ bị bỏ qua");
        run.DayRowCount.Should().Be(0);
        c.TaTimecardDays.Should().BeEmpty("ngày thuộc kỳ đã khóa không được ghi");
    }
}
