using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Modules.EOffice.Calendar;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// EO-11d — nhắc lịch trước giờ (LCT-16: theo số phút của pháp nhân, không nhắc người đã từ chối, không nhắc lại cùng giờ bắt đầu,
/// đổi giờ thì nhắc lại, 0 phút = tắt) và điểm danh (LCT-17: tự điểm danh trong khung giờ, chủ trì điểm danh hộ / bỏ điểm danh).
/// </summary>
public sealed class CalendarReminderAttendanceTests
{
    // Thứ Hai 04/01/2027 09:00 giờ Việt Nam (UTC+7).
    private static readonly DateTime Start = new(2027, 1, 4, 2, 0, 0, DateTimeKind.Utc);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ICalendarReader> _reader = new();
    private readonly Mock<IEOfficeAttachmentLinker> _linker = new();
    private readonly Mock<IEOfficeFileReader> _files = new();
    private readonly Mock<INotificationService> _notifications = new();
    private readonly List<NotificationRequest> _published = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _host = Guid.NewGuid();
    private readonly Guid _member = Guid.NewGuid();
    private readonly Guid _decliner = Guid.NewGuid();
    private readonly Guid _outsider = Guid.NewGuid();
    private readonly Guid _attendanceType = Guid.NewGuid();
    private readonly Guid _plainType = Guid.NewGuid();
    private Guid _acting;

    public CalendarReminderAttendanceTests()
    {
        _acting = _host;
        _currentUser.Setup(u => u.UserId).Returns(() => _acting);
        foreach (var user in new[] { _host, _member, _decliner, _outsider })
            foreach (var code in new[] { EOfficePermissions.MeetingView, EOfficePermissions.MeetingCreate })
                _permissions.Setup(p => p.HasPermissionAsync(user, code, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                    .ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(_host, EOfficePermissions.MeetingEdit, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        _linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Ok());
        _reader.Setup(r => r.GetBusyAsync(It.IsAny<Guid>(), It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(),
            It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<CalendarBusyRow>());
        _reader.Setup(r => r.GetRoomBusyAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(),
            It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<CalendarRoomBusyRow>());
        // Người tham gia và chủ trì xem đầy đủ; người ngoài chỉ thấy "Bận".
        _reader.Setup(r => r.GetAccessAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, Guid user, CancellationToken _) => new CalendarAccessRow
            {
                EventId = id,
                AccessLevel = user == _outsider ? CalendarAccessLevels.Busy : CalendarAccessLevels.Full,
                IsHost = user == _host,
            });
        _notifications.Setup(n => n.PublishAsync(It.IsAny<NotificationRequest>(), It.IsAny<CancellationToken>()))
            .Callback<NotificationRequest, CancellationToken>((r, _) => _published.Add(r))
            .ReturnsAsync(1);
    }

    private static T WithId<T>(T entity, Guid id) where T : BaseEntity
    {
        typeof(BaseEntity).GetProperty("Id")!.SetValue(entity, id);
        return entity;
    }

    private ShdOneErpDbContext CreateContext()
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var le = new LegalEntity("SHD", "Pháp nhân SHD", status: EntityStatus.Active);
        typeof(LegalEntity).GetProperty("Id")!.SetValue(le, _le);
        context.LegalEntities.Add(le);
        foreach (var (id, name) in new[] { (_host, "Chủ trì"), (_member, "Thành viên"), (_decliner, "Từ chối"), (_outsider, "Người ngoài") })
            context.Users.Add(WithId(new User(name + id.ToString("N")[..4], id.ToString("N")[..8] + "@ra.test", "x", name), id));
        context.EOfficeCalendarEventTypes.Add(WithId(new EOfficeCalendarEventType("MEETING",
            new CalendarEventTypeValues("Họp nội bộ", "info", 10, CalendarLocationModes.RoomOrOnline, CalendarGuestModes.Optional,
                false, false, false, CalendarShowAs.Busy, false, EnableAttendance: true, true, true)), _attendanceType));
        context.EOfficeCalendarEventTypes.Add(WithId(new EOfficeCalendarEventType("TRIP",
            new CalendarEventTypeValues("Đi công tác", "warning", 20, CalendarLocationModes.RoomOrOnline, CalendarGuestModes.Optional,
                false, false, false, CalendarShowAs.Busy, false, EnableAttendance: false, true, true)), _plainType));
        context.SaveChanges();
        return context;
    }

    private CalendarService Calendar(ShdOneErpDbContext c, DateTime now)
        => new(c, _currentUser.Object, _permissions.Object, _reader.Object, _linker.Object, _files.Object) { UtcNow = () => now };

    private CalendarReminderService Reminders(ShdOneErpDbContext c, DateTime now) => new(c, _notifications.Object) { UtcNow = () => now };

    private async Task<Guid> CreateAsync(ShdOneErpDbContext c, Guid? type = null)
    {
        _acting = _host;
        var result = await Calendar(c, Start.AddDays(-7)).CreateEventAsync(new SaveCalendarEventRequest
        {
            LegalEntityId = _le,
            EventTypeId = type ?? _attendanceType,
            Title = "Giao ban tuần",
            StartUtc = Start,
            EndUtc = Start.AddHours(1),
            LocationKind = CalendarLocationKinds.Online,
            OnlineUrl = "https://meet.example.com/x",
            HostUserId = _host,
            ParticipantUserIds = new List<Guid> { _host, _member, _decliner },
        });
        result.Success.Should().BeTrue(result.Message);
        var ev = await c.EOfficeCalendarEvents.Include(e => e.Participants).SingleAsync(e => e.Id == result.Data!.Id);
        ev.Respond(_decliner, CalendarResponses.Declined);
        await c.SaveChangesAsync();
        return ev.Id;
    }

    // ---------------------------------------------------------------- Nhắc lịch (LCT-16)

    [Fact]
    public async Task Reminds_non_declined_participants_once_when_the_default_15_minute_window_opens()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c);

        (await Reminders(c, Start.AddMinutes(-20)).SendNextDueAsync()).Should().BeFalse("còn 20 phút, chưa tới 15 phút nhắc");
        _published.Should().BeEmpty();

        (await Reminders(c, Start.AddMinutes(-14)).SendNextDueAsync()).Should().BeTrue();
        var sent = _published.Should().ContainSingle().Subject;
        sent.EventCode.Should().Be(CalendarNotificationCodes.Reminder);
        sent.EntityId.Should().Be(id);
        sent.RecipientUserIds.Should().BeEquivalentTo(new[] { _host, _member }, "người đã từ chối không được nhắc");

        (await Reminders(c, Start.AddMinutes(-10)).SendNextDueAsync()).Should().BeFalse("đã nhắc cho giờ bắt đầu này");
        _published.Should().HaveCount(1);
    }

    [Fact]
    public async Task Moving_the_event_reminds_again_for_the_new_start()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c);
        (await Reminders(c, Start.AddMinutes(-10)).SendNextDueAsync()).Should().BeTrue();

        var ev = await c.EOfficeCalendarEvents.SingleAsync(e => e.Id == id);
        typeof(EOfficeCalendarEvent).GetProperty(nameof(EOfficeCalendarEvent.StartUtc))!.SetValue(ev, Start.AddHours(2));
        typeof(EOfficeCalendarEvent).GetProperty(nameof(EOfficeCalendarEvent.EndUtc))!.SetValue(ev, Start.AddHours(3));
        await c.SaveChangesAsync();

        (await Reminders(c, Start.AddHours(2).AddMinutes(-5)).SendNextDueAsync()).Should().BeTrue();
        _published.Select(p => p.CorrelationKey).Should().OnlyHaveUniqueItems();
        (await c.EOfficeCalendarReminders.CountAsync()).Should().Be(2);
    }

    [Fact]
    public async Task Zero_minutes_turns_reminders_off_and_past_or_cancelled_events_are_skipped()
    {
        await using var c = CreateContext();
        await CreateAsync(c);
        c.EOfficeLegalEntitySettings.Add(new EOfficeLegalEntitySetting(_le,
            new EOfficeLegalEntitySettingValues(null, 420, 1200, CalendarReminderMinutes: 0), _host));
        await c.SaveChangesAsync();

        (await Reminders(c, Start.AddMinutes(-1)).SendNextDueAsync()).Should().BeFalse("pháp nhân tắt nhắc lịch");
        (await Reminders(c, Start.AddMinutes(5)).SendNextDueAsync()).Should().BeFalse("đã qua giờ bắt đầu thì không nhắc dồn");
        _published.Should().BeEmpty();
    }

    [Fact]
    public void Reminder_and_attendance_minutes_are_validated()
    {
        var act = () => new EOfficeLegalEntitySetting(_le, new EOfficeLegalEntitySettingValues(null, 420, 1200, CalendarReminderMinutes: 1441), null);
        act.Should().Throw<BusinessRuleViolationException>();
        var act2 = () => new EOfficeLegalEntitySetting(_le, new EOfficeLegalEntitySettingValues(null, 420, 1200, CalendarAttendanceOpenMinutes: -1), null);
        act2.Should().Throw<BusinessRuleViolationException>();
    }

    // ---------------------------------------------------------------- Điểm danh (LCT-17)

    [Fact]
    public async Task Participant_checks_in_only_inside_the_window_from_30_minutes_before_start_until_the_end()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c);
        _acting = _member;
        var self = new CalendarAttendanceRequest();

        (await Calendar(c, Start.AddMinutes(-31)).SetAttendanceAsync(id, self)).ErrorCode.Should().Be("CALENDAR_ATTENDANCE_NOT_OPEN");
        (await Calendar(c, Start.AddHours(1).AddMinutes(1)).SetAttendanceAsync(id, self)).ErrorCode.Should().Be("CALENDAR_ATTENDANCE_CLOSED");

        var ok = await Calendar(c, Start.AddMinutes(-5)).SetAttendanceAsync(id, self);
        ok.Success.Should().BeTrue(ok.Message);
        var row = await c.EOfficeCalendarAttendances.SingleAsync();
        row.Should().Match<EOfficeCalendarAttendance>(a => a.UserId == _member && a.MarkedByUserId == _member && a.CheckedInAtUtc == Start.AddMinutes(-5));

        (await Calendar(c, Start).SetAttendanceAsync(id, self)).Success.Should().BeTrue("điểm danh lại không tạo dòng mới");
        (await c.EOfficeCalendarAttendances.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task Host_marks_and_unmarks_others_but_a_participant_cannot_mark_someone_else()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c);

        _acting = _member;
        (await Calendar(c, Start).SetAttendanceAsync(id, new CalendarAttendanceRequest { UserId = _decliner })).ErrorCode.Should().Be("FORBIDDEN");

        _acting = _host;
        (await Calendar(c, Start.AddHours(5)).SetAttendanceAsync(id, new CalendarAttendanceRequest { UserId = _member })).Success
            .Should().BeTrue("chủ trì điểm danh hộ được sau buổi họp");
        (await c.EOfficeCalendarAttendances.SingleAsync()).MarkedByUserId.Should().Be(_host);

        (await Calendar(c, Start.AddHours(5)).SetAttendanceAsync(id, new CalendarAttendanceRequest { UserId = _member, Present = false })).Success.Should().BeTrue();
        (await c.EOfficeCalendarAttendances.CountAsync()).Should().Be(0);

        (await Calendar(c, Start.AddHours(1 + CalendarService.AttendanceMarkGraceHours).AddMinutes(1))
            .SetAttendanceAsync(id, new CalendarAttendanceRequest { UserId = _member })).ErrorCode.Should().Be("CALENDAR_ATTENDANCE_CLOSED");
        (await Calendar(c, Start).SetAttendanceAsync(id, new CalendarAttendanceRequest { UserId = _outsider })).ErrorCode
            .Should().Be("CALENDAR_ATTENDANCE_NOT_PARTICIPANT");
    }

    [Fact]
    public async Task Attendance_requires_the_type_flag_and_full_access()
    {
        await using var c = CreateContext();
        var plain = await CreateAsync(c, _plainType);
        _acting = _member;
        (await Calendar(c, Start).SetAttendanceAsync(plain, new CalendarAttendanceRequest())).ErrorCode.Should().Be("CALENDAR_ATTENDANCE_DISABLED");

        var id = await CreateAsync(c);
        _acting = _outsider;
        (await Calendar(c, Start).SetAttendanceAsync(id, new CalendarAttendanceRequest())).ErrorCode.Should().Be("NOT_FOUND");
    }
}
