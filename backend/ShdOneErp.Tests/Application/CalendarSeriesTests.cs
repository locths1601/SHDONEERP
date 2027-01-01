using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Calendar;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// EO-11d LCT-07 — lặp lại: trải quy tắc (hằng ngày / hằng tuần theo thứ / hằng tháng; đến ngày hoặc số lần), báo các lần trùng phòng
/// trước khi lưu, bỏ qua lần trùng khi người dùng chọn, sửa / hủy một lần hoặc lần này và các lần sau; cả chuỗi chỉ một thông báo.
/// </summary>
public sealed class CalendarSeriesTests
{
    // Thứ Hai 04/01/2027 09:00 giờ Việt Nam (UTC+7).
    private static readonly DateTime Start = new(2027, 1, 4, 2, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime LocalStart = new(2027, 1, 4, 9, 0, 0);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ICalendarReader> _reader = new();
    private readonly Mock<IEOfficeAttachmentLinker> _linker = new();
    private readonly Mock<IEOfficeFileReader> _files = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _host = Guid.NewGuid();
    private readonly Guid _member = Guid.NewGuid();
    private readonly Guid _type = Guid.NewGuid();
    private readonly Guid _room = Guid.NewGuid();
    private readonly HashSet<DateTime> _roomBusyStarts = new();
    /// <summary>Giờ bắt đầu → sự kiện đang giữ phòng ở giờ đó (để thử các lần cùng chuỗi).</summary>
    private readonly Dictionary<DateTime, Guid> _roomHeldBy = new();

    public CalendarSeriesTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_host);
        foreach (var code in new[] { EOfficePermissions.MeetingView, EOfficePermissions.MeetingCreate, EOfficePermissions.MeetingEdit })
            _permissions.Setup(p => p.HasPermissionAsync(_host, code, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
        _linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Ok());
        _reader.Setup(r => r.GetBusyAsync(It.IsAny<Guid>(), It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(),
            It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<CalendarBusyRow>());
        _reader.Setup(r => r.GetRoomBusyAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(),
                It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, Guid _, DateTime s, DateTime e, Guid? exclude, CancellationToken _) => _roomBusyStarts.Contains(s)
                ? new[] { new CalendarRoomBusyRow { EventId = Guid.NewGuid(), StartUtc = s, EndUtc = e, Title = "Họp khác" } }
                : _roomHeldBy.TryGetValue(s, out var holder) && holder != exclude
                    ? new[] { new CalendarRoomBusyRow { EventId = holder, StartUtc = s, EndUtc = e, Title = "Giao ban tuần" } }
                    : Array.Empty<CalendarRoomBusyRow>());
        _reader.Setup(r => r.GetAccessAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, Guid _, CancellationToken _) => new CalendarAccessRow { EventId = id, AccessLevel = CalendarAccessLevels.Full, IsHost = true });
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
        foreach (var (id, name) in new[] { (_host, "Chủ trì"), (_member, "Thành viên") })
            context.Users.Add(WithId(new User(name + id.ToString("N")[..4], id.ToString("N")[..8] + "@sr.test", "x", name), id));
        context.EOfficeCalendarEventTypes.Add(WithId(new EOfficeCalendarEventType("MEETING",
            new CalendarEventTypeValues("Họp nội bộ", "info", 10, CalendarLocationModes.RoomOrOnline, CalendarGuestModes.Optional,
                false, false, false, CalendarShowAs.Busy, false, EnableAttendance: false, true, true)), _type));
        context.EOfficeMeetingRooms.Add(WithId(new EOfficeMeetingRoom(_le,
            new MeetingRoomValues("Phòng A", MeetingRoomKinds.MeetingRoom, 6, null, "Tầng 3", 0, true), null), _room));
        context.SaveChanges();
        return context;
    }

    private CalendarService Calendar(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _reader.Object, _linker.Object, _files.Object)
    {
        UtcNow = () => Start.AddDays(-7),
    };

    private SaveCalendarEventRequest Weekly(int count, bool skip = false) => new()
    {
        LegalEntityId = _le,
        EventTypeId = _type,
        Title = "Giao ban tuần",
        StartUtc = Start,
        EndUtc = Start.AddHours(1),
        LocationKind = CalendarLocationKinds.Room,
        RoomId = _room,
        HostUserId = _host,
        ParticipantUserIds = new List<Guid> { _member },
        Recurrence = new CalendarRecurrenceRequest { Frequency = CalendarRecurrenceFrequencies.Weekly, WeekDays = new List<int> { 1 }, Count = count },
        SkipConflicts = skip,
    };

    // ------------------------------------------------------------------ quy tắc

    [Fact]
    public void Expand_weekly_on_chosen_weekdays_keeps_the_local_time_and_stops_at_the_count()
    {
        var starts = CalendarRecurrence.Expand(LocalStart,
            new CalendarRecurrenceRule(CalendarRecurrenceFrequencies.Weekly, 1, new[] { 1, 3 }, null, 5));

        starts.Should().Equal(LocalStart, LocalStart.AddDays(2), LocalStart.AddDays(7), LocalStart.AddDays(9), LocalStart.AddDays(14));
    }

    [Fact]
    public void Expand_daily_every_two_days_until_a_date_includes_that_date()
    {
        var starts = CalendarRecurrence.Expand(LocalStart,
            new CalendarRecurrenceRule(CalendarRecurrenceFrequencies.Daily, 2, Array.Empty<int>(), new DateTime(2027, 1, 10), null));

        starts.Should().Equal(LocalStart, LocalStart.AddDays(2), LocalStart.AddDays(4), LocalStart.AddDays(6));
    }

    [Fact]
    public void Expand_monthly_on_the_31st_skips_months_without_that_day()
    {
        var first = new DateTime(2027, 1, 31, 14, 0, 0);
        var starts = CalendarRecurrence.Expand(first,
            new CalendarRecurrenceRule(CalendarRecurrenceFrequencies.Monthly, 1, Array.Empty<int>(), null, 4));

        starts.Should().Equal(first, new DateTime(2027, 3, 31, 14, 0, 0), new DateTime(2027, 5, 31, 14, 0, 0), new DateTime(2027, 7, 31, 14, 0, 0));
    }

    [Theory]
    [InlineData("Yearly", 1, 5, null)]
    [InlineData("Weekly", 0, 5, null)]
    [InlineData("Weekly", 1, 1, null)]
    [InlineData("Weekly", 1, 101, null)]
    [InlineData("Weekly", 1, null, null)]
    [InlineData("Weekly", 1, null, "2027-01-04")]
    [InlineData("Weekly", 1, null, "2028-03-01")]
    public void Expand_rejects_invalid_rules(string frequency, int interval, int? count, string? until)
    {
        var act = () => CalendarRecurrence.Expand(LocalStart, new CalendarRecurrenceRule(frequency, interval, Array.Empty<int>(),
            until == null ? null : DateTime.Parse(until), count));

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("CALENDAR_INVALID_RECURRENCE");
    }

    [Fact]
    public void Expand_weekly_must_include_the_weekday_of_the_first_occurrence()
    {
        var act = () => CalendarRecurrence.Expand(LocalStart,
            new CalendarRecurrenceRule(CalendarRecurrenceFrequencies.Weekly, 1, new[] { 2, 4 }, null, 4));

        act.Should().Throw<BusinessRuleViolationException>();
    }

    // ------------------------------------------------------------------ tạo chuỗi

    [Fact]
    public async Task Create_series_makes_one_event_per_occurrence_and_announces_only_the_first()
    {
        await using var c = CreateContext();
        var result = await Calendar(c).CreateEventAsync(Weekly(4));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.OccurrenceCount.Should().Be(4);
        var events = c.EOfficeCalendarEvents.Local.OrderBy(e => e.StartUtc).ToList();
        events.Should().HaveCount(4);
        events.Select(e => e.StartUtc).Should().Equal(Start, Start.AddDays(7), Start.AddDays(14), Start.AddDays(21));
        events.Select(e => e.SeriesId).Distinct().Should().ContainSingle().Which.Should().NotBeNull();
        events[0].Id.Should().Be(result.Data.Id);

        var scheduled = events.SelectMany(e => e.DomainEvents).OfType<CalendarEventScheduledEvent>().ToList();
        scheduled.Should().ContainSingle().Which.SeriesText.Should().Be("Hằng tuần vào T2 · 4 lần từ 04/01/2027");
        (await c.EOfficeCalendarSeries.SingleAsync()).RuleText.Should().Be("Hằng tuần vào T2 · 4 lần từ 04/01/2027");
    }

    [Fact]
    public async Task Create_series_with_a_room_conflict_lists_it_and_saves_nothing_unless_told_to_skip()
    {
        _roomBusyStarts.Add(Start.AddDays(14));
        await using var c = CreateContext();

        var refused = await Calendar(c).CreateEventAsync(Weekly(4));
        refused.Success.Should().BeFalse();
        refused.ErrorCode.Should().Be(CalendarService.SeriesConflictCode);
        refused.Details.Should().ContainSingle().Which.Message.Should().StartWith("18/01/2027 09:00");
        (await c.EOfficeCalendarEvents.CountAsync()).Should().Be(0);

        var check = await Calendar(c).CheckAsync(new CalendarCheckRequest
        {
            LegalEntityId = _le, StartUtc = Start, EndUtc = Start.AddHours(1), RoomId = _room, HostUserId = _host,
            Recurrence = Weekly(4).Recurrence,
        });
        check.Data!.SeriesOccurrences.Should().Be(4);
        check.Data.SeriesConflicts.Should().ContainSingle().Which.StartUtc.Should().Be(Start.AddDays(14));

        var skipped = await Calendar(c).CreateEventAsync(Weekly(4, skip: true));
        skipped.Success.Should().BeTrue(skipped.Message);
        skipped.Data!.OccurrenceCount.Should().Be(3);
        skipped.Data.SkippedCount.Should().Be(1);
        (await c.EOfficeCalendarEvents.Select(e => e.StartUtc).ToListAsync()).Should().NotContain(Start.AddDays(14));
    }

    [Fact]
    public async Task Series_only_applies_to_events_within_one_day()
    {
        await using var c = CreateContext();
        var request = Weekly(3);
        request.EndUtc = Start.AddDays(1);

        var result = await Calendar(c).CreateEventAsync(request);

        result.Success.Should().BeFalse();
    }

    // ------------------------------------------------------------------ sửa / hủy

    private async Task<List<EOfficeCalendarEvent>> SeriesAsync(ShdOneErpDbContext c)
    {
        (await Calendar(c).CreateEventAsync(Weekly(4))).Success.Should().BeTrue();
        foreach (var e in c.EOfficeCalendarEvents.Local) e.ClearDomainEvents();
        return c.EOfficeCalendarEvents.Local.OrderBy(e => e.StartUtc).ToList();
    }

    private static SaveCalendarEventRequest EditOf(EOfficeCalendarEvent e, DateTime start, string scope) => new()
    {
        LegalEntityId = e.LegalEntityId,
        EventTypeId = e.EventTypeId,
        Title = "Giao ban (đổi giờ)",
        StartUtc = start,
        EndUtc = start.AddMinutes(90),
        LocationKind = e.LocationKind,
        RoomId = e.RoomId,
        HostUserId = e.HostUserId,
        ParticipantUserIds = e.Participants.Select(p => p.UserId).ToList(),
        SeriesScope = scope,
        RowVersionBase64 = null,
    };

    [Fact]
    public async Task Edit_this_and_following_shifts_later_occurrences_and_leaves_earlier_ones()
    {
        await using var c = CreateContext();
        var events = await SeriesAsync(c);

        var result = await Calendar(c).UpdateEventAsync(events[1].Id, EditOf(events[1], events[1].StartUtc.AddHours(1), CalendarSeriesScopes.Following));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.OccurrenceCount.Should().Be(3);
        events[0].StartUtc.Should().Be(Start);
        events[0].Title.Should().Be("Giao ban tuần");
        events.Skip(1).Select(e => e.StartUtc).Should().Equal(Start.AddDays(7).AddHours(1), Start.AddDays(14).AddHours(1), Start.AddDays(21).AddHours(1));
        events.Skip(1).Should().OnlyContain(e => e.Title == "Giao ban (đổi giờ)" && e.EndUtc - e.StartUtc == TimeSpan.FromMinutes(90));
        events.SelectMany(e => e.DomainEvents).OfType<CalendarEventChangedEvent>().Should().ContainSingle()
            .Which.SeriesText.Should().EndWith("và 2 lần sau");
    }

    [Fact]
    public async Task Edit_only_this_occurrence_leaves_the_rest_of_the_series()
    {
        await using var c = CreateContext();
        var events = await SeriesAsync(c);

        var result = await Calendar(c).UpdateEventAsync(events[1].Id, EditOf(events[1], events[1].StartUtc.AddHours(1), CalendarSeriesScopes.Occurrence));

        result.Success.Should().BeTrue(result.Message);
        events[2].StartUtc.Should().Be(Start.AddDays(14));
        events[1].SeriesId.Should().Be(events[2].SeriesId);
    }

    [Fact]
    public async Task Edit_following_refuses_when_a_later_occurrence_would_clash_with_the_room()
    {
        await using var c = CreateContext();
        var events = await SeriesAsync(c);
        _roomBusyStarts.Add(Start.AddDays(21).AddHours(1));

        var result = await Calendar(c).UpdateEventAsync(events[1].Id, EditOf(events[1], events[1].StartUtc.AddHours(1), CalendarSeriesScopes.Following));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be(CalendarService.SeriesConflictCode);
        events[3].StartUtc.Should().Be(Start.AddDays(21));
    }

    [Fact]
    public async Task Edit_following_does_not_clash_with_the_old_slots_of_occurrences_that_move_too()
    {
        await using var c = CreateContext();
        var events = await SeriesAsync(c);
        foreach (var e in events) _roomHeldBy[e.StartUtc] = e.Id; // phòng đang do chính chuỗi giữ ở mọi lần

        // Lùi lần 2 và các lần sau một tuần: lần 2 rơi vào chỗ cũ của lần 3, lần 3 vào chỗ cũ của lần 4 — các chỗ đó cũng đang dời đi.
        var request = EditOf(events[1], events[1].StartUtc.AddDays(7), CalendarSeriesScopes.Following);
        request.EndUtc = request.StartUtc.AddHours(1);
        var result = await Calendar(c).UpdateEventAsync(events[1].Id, request);

        result.Success.Should().BeTrue(result.Message);
        events.Skip(1).Select(e => e.StartUtc).Should().Equal(Start.AddDays(14), Start.AddDays(21), Start.AddDays(28));
        events[0].StartUtc.Should().Be(Start);
    }

    [Fact]
    public async Task Edit_following_still_clashes_with_an_occurrence_of_the_series_that_stays_put()
    {
        await using var c = CreateContext();
        var events = await SeriesAsync(c);
        foreach (var e in events) _roomHeldBy[e.StartUtc] = e.Id;

        // Kéo lần 2 và các lần sau lùi về trước một tuần: lần 2 rơi vào chỗ của lần 1, lần này không dời.
        var request = EditOf(events[1], events[1].StartUtc.AddDays(-7), CalendarSeriesScopes.Following);
        request.EndUtc = request.StartUtc.AddHours(1);
        var result = await Calendar(c).UpdateEventAsync(events[1].Id, request);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be(CalendarService.RoomConflictCode);
    }

    [Fact]
    public async Task Cancel_this_and_following_cancels_later_occurrences_with_one_notice()
    {
        await using var c = CreateContext();
        var events = await SeriesAsync(c);

        var result = await Calendar(c).CancelEventAsync(events[2].Id,
            new CalendarCancelRequest { Reason = "Đổi lịch giao ban", SeriesScope = CalendarSeriesScopes.Following });

        result.Success.Should().BeTrue(result.Message);
        events.Select(e => e.IsCancelled).Should().Equal(false, false, true, true);
        events.SelectMany(e => e.DomainEvents).OfType<CalendarEventCancelledEvent>().Should().ContainSingle();
    }
}
