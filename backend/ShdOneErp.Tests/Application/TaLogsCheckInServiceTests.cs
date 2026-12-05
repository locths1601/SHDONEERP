using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T07 — nhân viên tự chấm công trên web ("Công của tôi"): nhân viên luôn suy ra từ tài khoản đăng nhập (lời gọi không có
/// tham số nào chỉ tới nhân viên), chỉ nhận khi hồ sơ chấm công cho phép check-in web, giờ log = giờ máy chủ đổi sang giờ địa
/// phương của pháp nhân cắt về phút, nguồn "Web", lần bấm thứ hai trong cùng phút bị từ chối, và phát cùng sự kiện
/// "log thay đổi" như T05. Không cần quyền ta.* và không có giới hạn mạng / IP (Q-WEB, TBD – default applied).
/// </summary>
public class TaLogsCheckInServiceTests
{
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly FixedClock _clock = new(new DateTimeOffset(2026, 12, 5, 1, 3, 47, TimeSpan.Zero)); // 08:03:47 giờ Việt Nam

    public TaLogsCheckInServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(() => SignedInUserId);
        _currentUser.Setup(u => u.Username).Returns("nv.an");
    }

    /// <summary>Người đang đăng nhập; null = chưa đăng nhập.</summary>
    private Guid? SignedInUserId { get; set; }

    private sealed class FixedClock : TimeProvider
    {
        public DateTimeOffset UtcNow { get; set; }
        public FixedClock(DateTimeOffset utcNow) => UtcNow = utcNow;
        public override DateTimeOffset GetUtcNow() => UtcNow;
    }

    private ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(new AuditSaveChangesInterceptor(_currentUser.Object))
            .Options);

    private TaLogsCheckInService Service(ShdOneErpDbContext c)
        => new(c, new TaCurrentEmployeeResolver(c, _currentUser.Object), _clock);

    private static async Task<Employee> AddEmployeeAsync(ShdOneErpDbContext c, Guid legalEntityId, string code, Guid? userId,
        bool? webCheckInAllowed = true, bool mobileCheckInAllowed = false)
    {
        var e = new Employee(code, Guid.NewGuid(), userId, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        // null = nhân viên chưa có hồ sơ chấm công.
        if (webCheckInAllowed is { } web)
            c.TaEmployeeTimeProfiles.Add(new TaEmployeeTimeProfile(e.Id, legalEntityId, null, mobileCheckInAllowed, web, false, null));
        await c.SaveChangesAsync();
        return e;
    }

    private static async Task<List<TaAttendanceLogChangedEvent>> LogChangedEventsAsync(ShdOneErpDbContext c)
    {
        var messages = await c.Set<OutboxMessage>().Where(m => m.EventType == typeof(TaAttendanceLogChangedEvent).FullName).ToListAsync();
        return messages.Select(m => JsonSerializer.Deserialize<TaAttendanceLogChangedEvent>(m.PayloadJson)!).ToList();
    }

    [Fact]
    public async Task CheckIn_StoresAWebLog_ForTheSignedInUsersOwnEmployee_AtVietnamLocalTimeCutToTheMinute()
    {
        await using var c = CreateContext();
        SignedInUserId = _userId;
        var colleague = await AddEmployeeAsync(c, _le, "NV001", Guid.NewGuid());
        var me = await AddEmployeeAsync(c, _le, "NV002", _userId);

        var result = await Service(c).CheckInAsync();

        result.Success.Should().BeTrue(result.Message);
        var log = await c.TaAttendanceLogs.SingleAsync();
        result.Data!.LogId.Should().Be(log.Id);
        result.Data.LogTime.Should().Be(new DateTime(2026, 12, 5, 8, 3, 0));
        log.EmployeeId.Should().Be(me.Id).And.NotBe(colleague.Id);
        log.LegalEntityId.Should().Be(_le);
        log.LogTime.Should().Be(new DateTime(2026, 12, 5, 8, 3, 0));
        log.Source.Should().Be("Web");
        log.Status.Should().Be("Active");
        log.CreatedByUserId.Should().Be(_userId);
    }

    [Fact]
    public async Task CheckIn_JustAfterMidnightVietnamTime_BelongsToTheLocalDay_NotTheUtcDay()
    {
        await using var c = CreateContext();
        SignedInUserId = _userId;
        await AddEmployeeAsync(c, _le, "NV001", _userId);
        _clock.UtcNow = new DateTimeOffset(2026, 12, 4, 17, 30, 12, TimeSpan.Zero); // 00:30 ngày 05/12 giờ Việt Nam

        var result = await Service(c).CheckInAsync();

        result.Success.Should().BeTrue(result.Message);
        (await c.TaAttendanceLogs.SingleAsync()).LogTime.Should().Be(new DateTime(2026, 12, 5, 0, 30, 0));
    }

    [Fact]
    public async Task CheckIn_RaisesTheSameLogChangedEventAsAManualLog()
    {
        await using var c = CreateContext();
        SignedInUserId = _userId;
        var me = await AddEmployeeAsync(c, _le, "NV001", _userId);

        var result = await Service(c).CheckInAsync();

        var changed = (await LogChangedEventsAsync(c)).Should().ContainSingle().Subject;
        changed.Change.Should().Be(TaAttendanceLogChangedEvent.Added);
        changed.LogId.Should().Be(result.Data!.LogId);
        changed.EmployeeId.Should().Be(me.Id);
        changed.LegalEntityId.Should().Be(_le);
        changed.LogDate.Should().Be(new DateOnly(2026, 12, 5));
        changed.LogTime.Should().Be(new DateTime(2026, 12, 5, 8, 3, 0));
        changed.ActorUserId.Should().Be(_userId);
    }

    [Fact]
    public async Task CheckIn_IsRefused_WhenNobodyIsSignedIn()
    {
        await using var c = CreateContext();
        SignedInUserId = null;
        await AddEmployeeAsync(c, _le, "NV001", userId: null); // nhân viên chưa gắn tài khoản không được khớp với "không ai"

        var result = await Service(c).CheckInAsync();

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("UNAUTHORIZED");
        (await c.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task CheckIn_IsRefusedWithAClearMessage_WhenTheAccountHasNoEmployeeRecord()
    {
        await using var c = CreateContext();
        SignedInUserId = _userId;
        await AddEmployeeAsync(c, _le, "NV001", Guid.NewGuid());

        var result = await Service(c).CheckInAsync();

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("NO_EMPLOYEE_PROFILE");
        result.Message.Should().Contain("chưa được gắn với hồ sơ nhân sự");
        (await c.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
    }

    [Theory]
    [InlineData(null, false)]   // chưa có hồ sơ chấm công = không được check-in
    [InlineData(false, true)]   // được chấm trên điện thoại nhưng không được trên web
    [InlineData(false, false)]
    public async Task CheckIn_IsRefusedWithAClearMessage_WhenTheProfileDoesNotAllowWebCheckIn(bool? webAllowed, bool mobileAllowed)
    {
        await using var c = CreateContext();
        SignedInUserId = _userId;
        await AddEmployeeAsync(c, _le, "NV001", _userId, webAllowed, mobileAllowed);

        var result = await Service(c).CheckInAsync();

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("WEB_CHECK_IN_NOT_ALLOWED");
        result.Message.Should().Be("Bạn chưa được phép chấm công trên web. Hãy liên hệ Phòng Nhân sự để được bật chấm công web trong hồ sơ chấm công.");
        (await c.TaAttendanceLogs.AnyAsync()).Should().BeFalse();
        (await LogChangedEventsAsync(c)).Should().BeEmpty();
    }

    [Fact]
    public async Task CheckIn_UsesOnlyTheSignedInUsersOwnProfile_AColleaguesSwitchNeverLetsThemIn()
    {
        // Đồng nghiệp được phép chấm web, người đang đăng nhập thì không: không có đường nào để mượn hồ sơ / nhân viên khác.
        await using var c = CreateContext();
        SignedInUserId = _userId;
        var colleague = await AddEmployeeAsync(c, _le, "NV001", Guid.NewGuid(), webCheckInAllowed: true);
        await AddEmployeeAsync(c, _le, "NV002", _userId, webCheckInAllowed: false);

        var result = await Service(c).CheckInAsync();

        result.ErrorCode.Should().Be("WEB_CHECK_IN_NOT_ALLOWED");
        (await c.TaAttendanceLogs.AnyAsync(l => l.EmployeeId == colleague.Id)).Should().BeFalse();
    }

    [Fact]
    public async Task CheckIn_SecondPressInTheSameMinute_IsRejectedAsDuplicate_ButTheNextMinuteIsAccepted()
    {
        await using var c = CreateContext();
        SignedInUserId = _userId;
        await AddEmployeeAsync(c, _le, "NV001", _userId);
        (await Service(c).CheckInAsync()).Success.Should().BeTrue();

        _clock.UtcNow = _clock.UtcNow.AddSeconds(12); // 08:03:59
        var second = await Service(c).CheckInAsync();

        second.Success.Should().BeFalse();
        second.ErrorCode.Should().Be("DUPLICATE_LOG");
        second.Message.Should().Contain("08:03");
        (await c.TaAttendanceLogs.CountAsync()).Should().Be(1);
        (await LogChangedEventsAsync(c)).Should().HaveCount(1, "lần bấm bị từ chối không được phát sự kiện");

        _clock.UtcNow = _clock.UtcNow.AddSeconds(1); // 08:04:00
        (await Service(c).CheckInAsync()).Success.Should().BeTrue();
        (await c.TaAttendanceLogs.CountAsync()).Should().Be(2);
    }

    [Fact]
    public async Task CheckIn_AVoidedLogOfTheSameMinute_DoesNotBlockANewOne()
    {
        await using var c = CreateContext();
        SignedInUserId = _userId;
        var me = await AddEmployeeAsync(c, _le, "NV001", _userId);
        var voided = TaAttendanceLog.CreateManual(me.Id, _le, new DateTime(2026, 12, 5, 8, 3, 0), null);
        voided.Void("Nhập nhầm", null);
        c.TaAttendanceLogs.Add(voided);
        await c.SaveChangesAsync();

        var result = await Service(c).CheckInAsync();

        result.Success.Should().BeTrue(result.Message);
        (await c.TaAttendanceLogs.CountAsync(l => l.Status == "Active")).Should().Be(1);
    }

    [Fact]
    public async Task CheckIn_WhenAConcurrentPressWinsTheUniqueIndex_IsRejectedAsDuplicate_NotA500()
    {
        await using var c = new RejectingContext(
            "Cannot insert duplicate key row in object 'dbo.Ta_AttendanceLogs' with unique index 'UX_Ta_AttendanceLogs_ActiveEmployeeMinute'.");
        SignedInUserId = _userId;
        await AddEmployeeAsync(c, _le, "NV001", _userId);
        c.RejectWrites = true;

        var result = await Service(c).CheckInAsync();

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("DUPLICATE_LOG");
    }

    private sealed class RejectingContext : ShdOneErpDbContext
    {
        private readonly string _sqlServerMessage;
        public bool RejectWrites { get; set; }

        public RejectingContext(string sqlServerMessage)
            : base(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options)
            => _sqlServerMessage = sqlServerMessage;

        public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
            => RejectWrites
                ? throw new DbUpdateException("An error occurred while saving the entity changes.", new InvalidOperationException(_sqlServerMessage))
                : base.SaveChangesAsync(cancellationToken);
    }
}
