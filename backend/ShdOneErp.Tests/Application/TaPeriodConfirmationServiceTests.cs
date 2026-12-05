using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T34 — xác nhận công ở tầng service: HR mở xác nhận (một dòng chờ cho mỗi nhân viên có ngày công, hạn, một hẹn giờ), nhân viên chỉ
/// trả lời cho CHÍNH dòng của mình, khiếu nại phải có ngày + ý kiến, kỳ không chuyển tiếp khi còn khiếu nại, HR xử lý khiếu nại cần
/// quyền tại pháp nhân của kỳ, tự xác nhận khi quá hạn chỉ đổi dòng còn chờ và chỉ một lần. Hẹn giờ bền qua khởi động lại và tài khoản
/// dịch vụ chạy trên SQL Server thật ở <c>Integration/TaPeriodConfirmationsSqlIntegrationTests</c>.
/// </summary>
public class TaPeriodConfirmationServiceTests
{
    private const string Manage = "ta.period.manage";

    /// <summary>2099-04-02 03:00 UTC = 10:00 giờ Việt Nam cùng ngày.</summary>
    private static readonly DateTimeOffset Now = new(2099, 4, 2, 3, 0, 0, TimeSpan.Zero);

    private readonly Guid _hr = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly ShdOneErpDbContext _c;
    private FixedClock _clock = new(Now);

    public TaPeriodConfirmationServiceTests()
    {
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(new AuditSaveChangesInterceptor(As(_hr)))
            .Options);
        Grant(_hr, Manage, _le);
    }

    private sealed class FixedClock : TimeProvider
    {
        private readonly DateTimeOffset _now;
        public FixedClock(DateTimeOffset now) => _now = now;
        public override DateTimeOffset GetUtcNow() => _now;
    }

    private static ICurrentUser As(Guid? userId)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(userId);
        return user.Object;
    }

    private void Grant(Guid userId, string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private TaPeriodConfirmationService Service(Guid? userId) => new(_c, As(userId), _permissions.Object, new TimerService(_c), _clock);

    private TaPeriodWriteService Writer()
    {
        var read = new Mock<ITaPeriodReadService>();
        read.Setup(r => r.GetLockBlockersAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(new TaPeriodLockBlockersDto());
        return new TaPeriodWriteService(_c, As(_hr), _permissions.Object, read.Object, TaPeriodsServiceTests.NoUnitApprovals(), Service(_hr));
    }

    private async Task<TaTimecardPeriod> PeriodAsync(string status = TaPeriodStatuses.Open, Guid? legalEntityId = null)
    {
        var period = new TaTimecardPeriod(legalEntityId ?? _le, "2099-03", new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 31), null)
        {
            RowVersion = Guid.NewGuid().ToByteArray()[..8]
        };
        foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
        {
            if (period.Status == status) break;
            period.TransitionTo(step, null, _hr, Now.UtcDateTime);
        }
        _c.TaTimecardPeriods.Add(period);
        await _c.SaveChangesAsync();
        return period;
    }

    private Employee Employee(string code, Guid? userId, Guid? legalEntityId = null)
    {
        var e = new Employee(code, Guid.NewGuid(), userId, legalEntityId ?? _le, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        _c.Employees.Add(e);
        _c.SaveChanges();
        return e;
    }

    private TaTimecardDay Day(Guid employeeId, Guid? periodId, string date, bool deleted = false)
    {
        var day = new TaTimecardDay(employeeId, DateOnly.Parse(date), new TaTimecardDayValues { LegalEntityId = _le, PeriodId = periodId },
            Guid.NewGuid(), Now.UtcDateTime);
        if (deleted) day.SoftDelete(Guid.NewGuid(), Now.UtcDateTime);
        _c.TaTimecardDays.Add(day);
        _c.SaveChanges();
        return day;
    }

    private void Settings(int confirmationDays)
    {
        _c.TaLegalEntitySettings.Add(new TaLegalEntitySetting(_le,
            new TaLegalEntitySettingValues(1320, 360, 1, false, 0, confirmationDays, 0, false, null), null));
        _c.SaveChanges();
    }

    private static TransitionTaPeriodRequest To(TaTimecardPeriod period, string status)
        => new() { ToStatus = status, RowVersionBase64 = Convert.ToBase64String(period.RowVersion) };

    /// <summary>Kỳ ở bước nhân viên xác nhận, mở qua đường thật (HR chuyển trạng thái), với các nhân viên cho trước có ngày công.</summary>
    private async Task<TaTimecardPeriod> ConfirmingPeriodAsync(params Employee[] employees)
    {
        var period = await PeriodAsync();
        foreach (var e in employees) Day(e.Id, period.Id, "2099-03-02");
        (await Writer().TransitionAsync(period.Id, To(period, TaPeriodStatuses.EmployeeConfirming))).Success.Should().BeTrue();
        return period;
    }

    private TaTimecardConfirmation RowOf(TaTimecardPeriod period, Employee employee)
        => _c.TaTimecardConfirmations.AsNoTracking().Single(c => c.PeriodId == period.Id && c.EmployeeId == employee.Id);

    // ------------------------------------------------------------------ Mở xác nhận

    [Fact]
    public async Task OpeningConfirmation_CreatesOnePendingRowPerEmployeeWithDayRows_SetsTheDueDate_AndSchedulesOneTimer()
    {
        Settings(confirmationDays: 5);
        var period = await PeriodAsync();
        var twoDays = Employee("E1", Guid.NewGuid());
        var oneDay = Employee("E2", null);
        var onlyDeletedDay = Employee("E3", Guid.NewGuid());
        var otherPeriodOnly = Employee("E4", Guid.NewGuid());
        Day(twoDays.Id, period.Id, "2099-03-02");
        Day(twoDays.Id, period.Id, "2099-03-03");
        Day(oneDay.Id, period.Id, "2099-03-02");
        Day(onlyDeletedDay.Id, period.Id, "2099-03-02", deleted: true);
        Day(otherPeriodOnly.Id, Guid.NewGuid(), "2099-03-02");

        var result = await Writer().TransitionAsync(period.Id, To(period, TaPeriodStatuses.EmployeeConfirming));

        result.Success.Should().BeTrue(result.Message);
        var rows = _c.TaTimecardConfirmations.AsNoTracking().Where(c => c.PeriodId == period.Id).ToList();
        rows.Select(r => r.EmployeeId).Should().BeEquivalentTo(new[] { twoDays.Id, oneDay.Id });
        rows.Should().OnlyContain(r => r.Status == TaConfirmationStatuses.Pending);

        var saved = _c.TaTimecardPeriods.AsNoTracking().Single(p => p.Id == period.Id);
        saved.Status.Should().Be(TaPeriodStatuses.EmployeeConfirming);
        saved.ConfirmationDueDate.Should().Be(new DateOnly(2099, 4, 7), "hôm nay theo giờ pháp nhân (02/04) + 5 ngày");

        var timer = _c.SysTimers.AsNoTracking().Single(t => t.EntityId == period.Id && t.Status == SysTimer.Statuses.Pending);
        timer.TimerType.Should().Be(TaPeriodConfirmationAutoConfirmTimerHandler.Type);
        timer.DueAtUtc.Should().Be(new DateTime(2099, 4, 7, 17, 0, 0, DateTimeKind.Utc), "00:00 ngày 08/04 giờ Việt Nam — ngay sau hết ngày hạn");
    }

    [Fact]
    public async Task OpeningConfirmation_WithoutLegalEntitySettings_GivesThreeDays()
    {
        var period = await ConfirmingPeriodAsync(Employee("E1", Guid.NewGuid()));

        _c.TaTimecardPeriods.AsNoTracking().Single(p => p.Id == period.Id).ConfirmationDueDate.Should().Be(new DateOnly(2099, 4, 5));
    }

    [Fact]
    public async Task OpeningConfirmationAgain_AfterAReopen_KeepsTheEarlierAnswers_AddsNewcomers_AndKeepsOneTimer()
    {
        var early = Employee("E1", Guid.NewGuid());
        var period = await PeriodAsync();
        Day(early.Id, period.Id, "2099-03-02");
        var row = new TaTimecardConfirmation(period.Id, early.Id);
        row.Confirm(Now.UtcDateTime);
        _c.TaTimecardConfirmations.Add(row);
        await _c.SaveChangesAsync();
        var newcomer = Employee("E2", Guid.NewGuid());
        Day(newcomer.Id, period.Id, "2099-03-20");

        (await Writer().TransitionAsync(period.Id, To(period, TaPeriodStatuses.EmployeeConfirming))).Success.Should().BeTrue();

        RowOf(period, early).Status.Should().Be(TaConfirmationStatuses.Confirmed);
        RowOf(period, newcomer).Status.Should().Be(TaConfirmationStatuses.Pending);
        _c.SysTimers.AsNoTracking().Count(t => t.EntityId == period.Id && t.Status == SysTimer.Statuses.Pending).Should().Be(1);
    }

    // ------------------------------------------------------------------ Nhân viên trả lời: chỉ dòng của mình

    [Fact]
    public async Task Confirm_ActsOnlyOnTheSignedInUsersOwnRow()
    {
        var aliceUser = Guid.NewGuid();
        var alice = Employee("E1", aliceUser);
        var bob = Employee("E2", Guid.NewGuid());
        var period = await ConfirmingPeriodAsync(alice, bob);

        (await Service(aliceUser).ConfirmMineAsync(period.Id)).Success.Should().BeTrue();

        RowOf(period, alice).Status.Should().Be(TaConfirmationStatuses.Confirmed);
        RowOf(period, bob).Status.Should().Be(TaConfirmationStatuses.Pending, "người khác không bị ảnh hưởng");
    }

    [Fact]
    public async Task AUserWithoutARowInThePeriod_CanNeitherConfirmNorDispute_AndChangesNothing()
    {
        var bob = Employee("E2", Guid.NewGuid());
        var outsiderUser = Guid.NewGuid();
        Employee("E9", outsiderUser);
        var period = await ConfirmingPeriodAsync(bob);
        var dispute = new DisputeTaTimecardRequest { Dates = { new DateTime(2099, 3, 2) }, Comment = "Sai" };

        (await Service(outsiderUser).ConfirmMineAsync(period.Id)).ErrorCode.Should().Be("NOT_FOUND");
        (await Service(outsiderUser).DisputeMineAsync(period.Id, dispute)).ErrorCode.Should().Be("NOT_FOUND");
        (await Service(Guid.NewGuid()).ConfirmMineAsync(period.Id)).ErrorCode.Should().Be("NOT_FOUND", "tài khoản không gắn nhân viên");
        (await Service(null).ConfirmMineAsync(period.Id)).ErrorCode.Should().Be("UNAUTHORIZED");

        RowOf(period, bob).Status.Should().Be(TaConfirmationStatuses.Pending);
    }

    [Fact]
    public async Task Dispute_RecordsTheDatesAndComment_AndRequiresBoth()
    {
        var user = Guid.NewGuid();
        var alice = Employee("E1", user);
        var period = await ConfirmingPeriodAsync(alice);

        (await Service(user).DisputeMineAsync(period.Id, new DisputeTaTimecardRequest { Comment = "Sai" })).ErrorCode
            .Should().Be("TA_CONFIRMATION_DATES_REQUIRED");
        (await Service(user).DisputeMineAsync(period.Id, new DisputeTaTimecardRequest { Dates = { new DateTime(2099, 3, 2) } })).ErrorCode
            .Should().Be("TA_CONFIRMATION_COMMENT_REQUIRED");
        RowOf(period, alice).Status.Should().Be(TaConfirmationStatuses.Pending);

        var ok = await Service(user).DisputeMineAsync(period.Id,
            new DisputeTaTimecardRequest { Dates = { new DateTime(2099, 3, 2), new DateTime(2099, 3, 5) }, Comment = "Thiếu log chiều" });

        ok.Success.Should().BeTrue(ok.Message);
        var row = RowOf(period, alice);
        row.Status.Should().Be(TaConfirmationStatuses.Disputed);
        row.DisputedDates.Should().Equal(new DateOnly(2099, 3, 2), new DateOnly(2099, 3, 5));
        row.Comment.Should().Be("Thiếu log chiều");
        (await Service(user).ConfirmMineAsync(period.Id)).ErrorCode.Should().Be("TA_CONFIRMATION_ALREADY_ANSWERED");
    }

    [Fact]
    public async Task Answers_AreRefused_AfterTheDueDate_OrOnceThePeriodHasMovedOn()
    {
        var user = Guid.NewGuid();
        var alice = Employee("E1", user);
        var period = await ConfirmingPeriodAsync(alice);

        _clock = new FixedClock(new DateTimeOffset(2099, 4, 5, 16, 59, 0, TimeSpan.Zero)); // 23:59 ngày hạn (05/04) giờ VN
        var lastMinute = Service(user);
        _clock = new FixedClock(new DateTimeOffset(2099, 4, 5, 17, 0, 0, TimeSpan.Zero));  // 00:00 ngày 06/04 giờ VN
        (await Service(user).ConfirmMineAsync(period.Id)).ErrorCode.Should().Be("TA_CONFIRMATION_OVERDUE");
        (await lastMinute.ConfirmMineAsync(period.Id)).Success.Should().BeTrue("ngày hạn vẫn còn trả lời được");

        var bobUser = Guid.NewGuid();
        var bob = Employee("E2", bobUser);
        _clock = new FixedClock(Now);
        var open = await PeriodAsync(TaPeriodStatuses.Open, legalEntityId: _le);
        _c.TaTimecardConfirmations.Add(new TaTimecardConfirmation(open.Id, bob.Id));
        await _c.SaveChangesAsync();
        (await Service(bobUser).ConfirmMineAsync(open.Id)).ErrorCode.Should().Be("TA_CONFIRMATION_CLOSED");
    }

    // ------------------------------------------------------------------ Kỳ không chuyển tiếp khi còn khiếu nại

    [Fact]
    public async Task ThePeriod_CannotMoveToManagerApproval_WhileADisputeIsUnresolved()
    {
        var user = Guid.NewGuid();
        var alice = Employee("E1", user);
        var silent = Employee("E2", Guid.NewGuid());
        var period = await ConfirmingPeriodAsync(alice, silent);
        (await Service(user).DisputeMineAsync(period.Id, new DisputeTaTimecardRequest { Dates = { new DateTime(2099, 3, 2) }, Comment = "Sai" }))
            .Success.Should().BeTrue();
        var current = _c.TaTimecardPeriods.AsNoTracking().Single(p => p.Id == period.Id);

        var blocked = await Writer().TransitionAsync(period.Id, To(current, TaPeriodStatuses.ManagerApproving));

        blocked.ErrorCode.Should().Be("TA_PERIOD_DISPUTES_OPEN");
        _c.ChangeTracker.Clear();
        _c.TaTimecardPeriods.AsNoTracking().Single(p => p.Id == period.Id).Status.Should().Be(TaPeriodStatuses.EmployeeConfirming);
        RowOf(period, silent).Status.Should().Be(TaConfirmationStatuses.Pending);
    }

    [Fact]
    public async Task OnceTheDisputeIsResolved_ThePeriodMovesOn_SilentEmployeesAreAutoConfirmed_AndTheTimerIsCancelled()
    {
        var user = Guid.NewGuid();
        var alice = Employee("E1", user);
        var silent = Employee("E2", null);
        var period = await ConfirmingPeriodAsync(alice, silent);
        await Service(user).DisputeMineAsync(period.Id, new DisputeTaTimecardRequest { Dates = { new DateTime(2099, 3, 2) }, Comment = "Sai" });
        var disputed = RowOf(period, alice);

        var resolved = await Service(_hr).ResolveAsync(disputed.Id,
            new ResolveTaConfirmationRequest { ResolutionNote = "Đã thêm log", RowVersionBase64 = Convert.ToBase64String(disputed.RowVersion) });
        resolved.Success.Should().BeTrue(resolved.Message);
        var current = _c.TaTimecardPeriods.AsNoTracking().Single(p => p.Id == period.Id);
        var moved = await Writer().TransitionAsync(period.Id, To(current, TaPeriodStatuses.ManagerApproving));

        moved.Success.Should().BeTrue(moved.Message);
        RowOf(period, alice).Status.Should().Be(TaConfirmationStatuses.Resolved);
        RowOf(period, silent).Status.Should().Be(TaConfirmationStatuses.AutoConfirmed);
        _c.SysTimers.AsNoTracking().Where(t => t.EntityId == period.Id).Should().OnlyContain(t => t.Status == SysTimer.Statuses.Cancelled);
    }

    // ------------------------------------------------------------------ HR xử lý khiếu nại

    [Fact]
    public async Task Resolve_NeedsTheManagePermissionAtThePeriodsLegalEntity_AndTheCurrentRowVersion()
    {
        var user = Guid.NewGuid();
        var alice = Employee("E1", user);
        var period = await ConfirmingPeriodAsync(alice);
        await Service(user).DisputeMineAsync(period.Id, new DisputeTaTimecardRequest { Dates = { new DateTime(2099, 3, 2) }, Comment = "Sai" });
        var row = RowOf(period, alice);
        var request = new ResolveTaConfirmationRequest { ResolutionNote = "Đã sửa", RowVersionBase64 = Convert.ToBase64String(row.RowVersion) };
        var elsewhere = Guid.NewGuid();
        Grant(elsewhere, Manage, _otherLe);

        (await Service(elsewhere).ResolveAsync(row.Id, request)).ErrorCode.Should().Be("FORBIDDEN");
        (await Service(user).ResolveAsync(row.Id, request)).ErrorCode.Should().Be("FORBIDDEN", "chính nhân viên không tự xử lý khiếu nại của mình");
        (await Service(_hr).ResolveAsync(row.Id, new ResolveTaConfirmationRequest { ResolutionNote = "x", RowVersionBase64 = "AAAAAAAAAAE=" }))
            .ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        (await Service(_hr).ResolveAsync(Guid.NewGuid(), request)).ErrorCode.Should().Be("NOT_FOUND");
        RowOf(period, alice).Status.Should().Be(TaConfirmationStatuses.Disputed);

        (await Service(_hr).ResolveAsync(row.Id, request)).Success.Should().BeTrue();
        var saved = RowOf(period, alice);
        saved.Status.Should().Be(TaConfirmationStatuses.Resolved);
        saved.ResolvedByUserId.Should().Be(_hr);
    }

    // ------------------------------------------------------------------ Tự xác nhận khi quá hạn

    [Fact]
    public async Task AutoConfirm_ChangesOnlyPendingRows_OnlyAfterTheDueDate_AndOnlyOnce()
    {
        var aliceUser = Guid.NewGuid();
        var alice = Employee("E1", aliceUser);
        var silent = Employee("E2", Guid.NewGuid());
        var noLogin = Employee("E3", null);
        var period = await ConfirmingPeriodAsync(alice, silent, noLogin);
        (await Service(aliceUser).ConfirmMineAsync(period.Id)).Success.Should().BeTrue();
        var service = Service(null);

        (await service.AutoConfirmOverdueAsync(period.Id, new DateTime(2099, 4, 5, 16, 59, 0, DateTimeKind.Utc))).Should().Be(0, "chưa hết ngày hạn");
        var changed = await service.AutoConfirmOverdueAsync(period.Id, new DateTime(2099, 4, 5, 17, 0, 0, DateTimeKind.Utc));
        await _c.SaveChangesAsync();
        var again = await service.AutoConfirmOverdueAsync(period.Id, new DateTime(2099, 4, 6, 17, 0, 0, DateTimeKind.Utc));

        changed.Should().Be(2);
        again.Should().Be(0);
        RowOf(period, alice).Status.Should().Be(TaConfirmationStatuses.Confirmed);
        RowOf(period, silent).Status.Should().Be(TaConfirmationStatuses.AutoConfirmed);
        RowOf(period, noLogin).Status.Should().Be(TaConfirmationStatuses.AutoConfirmed, "Q-CONF-1: không có tài khoản = tự xác nhận như người im lặng");
    }

    [Fact]
    public async Task AutoConfirm_DoesNothing_OnceThePeriodIsNoLongerInTheConfirmationStep()
    {
        var silent = Employee("E2", Guid.NewGuid());
        var period = await PeriodAsync(TaPeriodStatuses.Open);
        _c.TaTimecardConfirmations.Add(new TaTimecardConfirmation(period.Id, silent.Id));
        await _c.SaveChangesAsync();

        (await Service(null).AutoConfirmOverdueAsync(period.Id, Now.UtcDateTime.AddDays(30))).Should().Be(0);
        RowOf(period, silent).Status.Should().Be(TaConfirmationStatuses.Pending);
    }
}
