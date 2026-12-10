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
/// Lịch công tác (EO-09..EO-11) — domain và tầng service: hành vi theo cờ của loại sự kiện (SPEC v0.3 §2), khung giờ đặt phòng,
/// trùng phòng chặn / trùng người cảnh báo, quyền đổi / hủy, trả lời lời mời, danh mục loại sự kiện.
/// Mức xem (fn_EOffice_Calendar_Access) và khoá ô phòng (unique index) là SQL: có test riêng ở CalendarSqlIntegrationTests.
/// </summary>
public sealed class CalendarServiceTests
{
    // Thứ Hai 04/01/2027, giờ Việt Nam (UTC+7).
    private static readonly DateTime Monday9Vn = new(2027, 1, 4, 2, 0, 0, DateTimeKind.Utc);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ICalendarReader> _reader = new();
    private readonly Mock<IEOfficeAttachmentLinker> _linker = new();
    private readonly Mock<IEOfficeFileReader> _files = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Guid _host = Guid.NewGuid();
    private readonly Guid _guest = Guid.NewGuid();
    private readonly Guid _manager = Guid.NewGuid();
    private readonly Guid _admin = Guid.NewGuid();
    private readonly Guid _room = Guid.NewGuid();
    private readonly Guid _meetingType = Guid.NewGuid();
    private readonly Guid _receptionType = Guid.NewGuid();
    private readonly Guid _tripType = Guid.NewGuid();
    private readonly Guid _personalType = Guid.NewGuid();
    private Guid _acting;

    public CalendarServiceTests()
    {
        _acting = _host;
        _currentUser.Setup(u => u.UserId).Returns(() => _acting);
        Grant(_host, EOfficePermissions.MeetingCreate, EOfficePermissions.MeetingEdit, EOfficePermissions.MeetingView);
        Grant(_guest, EOfficePermissions.MeetingView);
        Grant(_manager, EOfficePermissions.MeetingManage, EOfficePermissions.MeetingView, EOfficePermissions.MeetingRoomManage);
        _permissions.Setup(p => p.HasGlobalPermissionAsync(_admin, EOfficePermissions.SettingManage, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Ok());
        _reader.Setup(r => r.GetBusyAsync(It.IsAny<Guid>(), It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(),
            It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<CalendarBusyRow>());
        _reader.Setup(r => r.GetRoomBusyAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(),
            It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<CalendarRoomBusyRow>());
    }

    private void Grant(Guid user, params string[] codes)
    {
        foreach (var code in codes)
            _permissions.Setup(p => p.HasPermissionAsync(user, code, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
    }

    private void Access(Guid eventId, Guid user, string level = CalendarAccessLevels.Full, bool canManage = false)
        => _reader.Setup(r => r.GetAccessAsync(eventId, user, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CalendarAccessRow { EventId = eventId, AccessLevel = level, CanManage = canManage });

    private static T WithId<T>(T entity, Guid id) where T : BaseEntity
    {
        typeof(BaseEntity).GetProperty("Id")!.SetValue(entity, id);
        return entity;
    }

    private static CalendarEventTypeValues Flags(string name, string location, string guests, bool prep = false, bool multiDay = false,
        string showAs = CalendarShowAs.Busy, bool active = true)
        => new(name, "info", 10, location, guests, prep, false, multiDay, showAs, false, false, true, active);

    private ShdOneErpDbContext CreateContext()
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "SHD2") })
        {
            var le = new LegalEntity(code, "Pháp nhân " + code, status: EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }
        foreach (var (id, name) in new[] { (_host, "Chủ trì"), (_guest, "Người mời"), (_manager, "Quản lý"), (_admin, "Quản trị") })
            context.Users.Add(WithId(new User(name + id.ToString("N")[..4], id.ToString("N")[..8] + "@cal.test", "x", name), id));

        context.EOfficeCalendarEventTypes.Add(WithId(new EOfficeCalendarEventType("MEETING",
            Flags("Họp nội bộ", CalendarLocationModes.RoomOrOnline, CalendarGuestModes.Optional)), _meetingType));
        context.EOfficeCalendarEventTypes.Add(WithId(new EOfficeCalendarEventType("RECEPTION",
            Flags("Tiếp khách", CalendarLocationModes.Room, CalendarGuestModes.Required, prep: true)), _receptionType));
        context.EOfficeCalendarEventTypes.Add(WithId(new EOfficeCalendarEventType("BUSINESS_TRIP",
            Flags("Đi công tác", CalendarLocationModes.External, CalendarGuestModes.None, multiDay: true, showAs: CalendarShowAs.Away)), _tripType));
        context.EOfficeCalendarEventTypes.Add(WithId(new EOfficeCalendarEventType("PERSONAL",
            Flags("Việc riêng", CalendarLocationModes.None, CalendarGuestModes.None)), _personalType));
        context.EOfficeMeetingRooms.Add(WithId(new EOfficeMeetingRoom(_le,
            new MeetingRoomValues("Phòng A", MeetingRoomKinds.MeetingRoom, 6, new[] { "TV" }, "Tầng 3", 10, true), null), _room));
        context.EOfficeLegalEntitySettings.Add(new EOfficeLegalEntitySetting(_le,
            new EOfficeLegalEntitySettingValues(null, 420, 1200, true, true, true), null));
        context.SaveChanges();
        return context;
    }

    private CalendarService Service(ShdOneErpDbContext c)
        => new(c, _currentUser.Object, _permissions.Object, _reader.Object, _linker.Object, _files.Object)
        {
            UtcNow = () => new DateTime(2027, 1, 1, 0, 0, 0, DateTimeKind.Utc),
        };

    private SaveCalendarEventRequest Meeting(DateTime? start = null, int minutes = 60, Guid? room = null, params Guid[] participants) => new()
    {
        LegalEntityId = _le,
        EventTypeId = _meetingType,
        Title = "Họp giao ban",
        StartUtc = start ?? Monday9Vn,
        EndUtc = (start ?? Monday9Vn).AddMinutes(minutes),
        LocationKind = CalendarLocationKinds.Room,
        RoomId = room ?? _room,
        HostUserId = _host,
        ParticipantUserIds = participants.ToList(),
        RowVersionBase64 = "",
    };

    private static Task<EOfficeCalendarEvent> LoadAsync(ShdOneErpDbContext c, Guid id)
        => c.EOfficeCalendarEvents.Include(e => e.Participants).Include(e => e.Guests).Include(e => e.RoomSlots).SingleAsync(e => e.Id == id);

    // ---------------------------------------------------------------- Domain: cờ của loại sự kiện

    [Fact]
    public void Reception_requires_a_guest_and_a_room()
    {
        var type = new EOfficeCalendarEventType("RECEPTION", Flags("Tiếp khách", CalendarLocationModes.Room, CalendarGuestModes.Required, prep: true));
        CalendarEventContent Content(string location, Guid? room, params CalendarGuestInput[] guests) => new(type.Id, "Tiếp đoàn", Monday9Vn,
            Monday9Vn.AddHours(1), false, location, room, null, location == CalendarLocationKinds.External ? "Số 1" : null, _host, null, false,
            Array.Empty<Guid>(), guests, new[] { "Water", "Unknown" }, null);

        var noGuest = () => new EOfficeCalendarEvent(_le, type, Content(CalendarLocationKinds.Room, _room), _host);
        noGuest.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("CALENDAR_GUESTS_REQUIRED");

        var outside = () => new EOfficeCalendarEvent(_le, type, Content(CalendarLocationKinds.External, null, new CalendarGuestInput("Ông A", "Cty B", null, 0)), _host);
        outside.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("CALENDAR_INVALID_LOCATION");

        var ok = new EOfficeCalendarEvent(_le, type, Content(CalendarLocationKinds.Room, _room, new CalendarGuestInput("Ông A", "Cty B", null, 2)), _host);
        ok.PreparationItems.Should().Be("Water", "mã chuẩn bị không hợp lệ bị bỏ");
        ok.RoomSlots.Should().HaveCount(12, "1 giờ = 12 ô 5 phút");
        ok.DomainEvents.OfType<CalendarEventScheduledEvent>().Single().NeedsPreparation.Should().BeTrue();
    }

    [Fact]
    public void Type_without_guests_or_preparation_drops_them()
    {
        var type = new EOfficeCalendarEventType("PERSONAL", Flags("Việc riêng", CalendarLocationModes.None, CalendarGuestModes.None));
        var withGuest = () => new EOfficeCalendarEvent(_le, type, new CalendarEventContent(type.Id, "Khám bệnh", Monday9Vn, Monday9Vn.AddHours(1), false,
            CalendarLocationKinds.None, null, null, null, _host, null, true, Array.Empty<Guid>(), new[] { new CalendarGuestInput("X", null, null, 0) },
            null, null), _host);
        withGuest.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("CALENDAR_GUESTS_NOT_ALLOWED");

        var ev = new EOfficeCalendarEvent(_le, type, new CalendarEventContent(type.Id, "Khám bệnh", Monday9Vn, Monday9Vn.AddHours(1), false,
            CalendarLocationKinds.None, null, null, null, _host, null, true, Array.Empty<Guid>(), Array.Empty<CalendarGuestInput>(), new[] { "Water" }, "x"), _host);
        ev.PreparationItems.Should().BeNull();
        ev.PreparationNote.Should().BeNull();
        ev.RoomSlots.Should().BeEmpty();
    }

    [Fact]
    public void Host_is_an_accepted_participant_and_moving_the_event_resets_answers()
    {
        var type = new EOfficeCalendarEventType("MEETING", Flags("Họp", CalendarLocationModes.RoomOrOnline, CalendarGuestModes.Optional));
        WithId(type, _meetingType);
        CalendarEventContent At(DateTime start, params Guid[] people) => new(type.Id, "Họp", start, start.AddMinutes(30), false, CalendarLocationKinds.Online,
            null, "https://meet.example/abc", null, _host, null, false, people, Array.Empty<CalendarGuestInput>(), null, null);

        var ev = new EOfficeCalendarEvent(_le, type, At(Monday9Vn, _guest), _host);
        ev.Participants.Single(p => p.UserId == _host).Response.Should().Be(CalendarResponses.Accepted);
        ev.Respond(_guest, CalendarResponses.Accepted);

        var same = ev.Update(type, At(Monday9Vn, _guest), _host);
        same.ScheduleChanged.Should().BeFalse();
        ev.Participants.Single(p => p.UserId == _guest).Response.Should().Be(CalendarResponses.Accepted);

        var moved = ev.Update(type, At(Monday9Vn.AddHours(1), _guest, _manager), _host);
        moved.ScheduleChanged.Should().BeTrue();
        moved.AddedUserIds.Should().Equal(_manager);
        ev.Participants.Single(p => p.UserId == _guest).Response.Should().Be(CalendarResponses.Pending);
        ev.Participants.Single(p => p.UserId == _host).Response.Should().Be(CalendarResponses.Accepted);
    }

    [Fact]
    public void Cancel_needs_a_reason_frees_the_room_and_blocks_further_changes()
    {
        var type = new EOfficeCalendarEventType("MEETING", Flags("Họp", CalendarLocationModes.RoomOrOnline, CalendarGuestModes.Optional));
        var ev = new EOfficeCalendarEvent(_le, type, new CalendarEventContent(type.Id, "Họp", Monday9Vn, Monday9Vn.AddMinutes(30), false,
            CalendarLocationKinds.Room, _room, null, null, _host, null, false, new[] { _guest }, Array.Empty<CalendarGuestInput>(), null, null), _host);

        ev.Invoking(e => e.Cancel("  ", _host)).Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("CALENDAR_REASON_REQUIRED");
        ev.Cancel("Đổi kế hoạch", _host);
        ev.RoomSlots.Should().BeEmpty();
        ev.Status.Should().Be(CalendarEventStatuses.Cancelled);
        ev.Invoking(e => e.Respond(_guest, CalendarResponses.Accepted)).Should().Throw<BusinessRuleViolationException>()
            .Which.Code.Should().Be("CALENDAR_EVENT_CANCELLED");
    }

    [Fact]
    public void Room_booking_must_follow_the_five_minute_grid()
    {
        var type = new EOfficeCalendarEventType("MEETING", Flags("Họp", CalendarLocationModes.RoomOrOnline, CalendarGuestModes.Optional));
        var act = () => new EOfficeCalendarEvent(_le, type, new CalendarEventContent(type.Id, "Họp", Monday9Vn.AddMinutes(3), Monday9Vn.AddMinutes(33), false,
            CalendarLocationKinds.Room, _room, null, null, _host, null, false, Array.Empty<Guid>(), Array.Empty<CalendarGuestInput>(), null, null), _host);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("CALENDAR_ROOM_SLOT_GRID");
    }

    [Fact]
    public void Event_type_code_is_normalized_and_validated()
    {
        new EOfficeCalendarEventType(" client_visit ", Flags("Gặp khách", CalendarLocationModes.External, CalendarGuestModes.Optional)).Code
            .Should().Be("CLIENT_VISIT");
        var bad = () => new EOfficeCalendarEventType("gặp khách", Flags("Gặp khách", CalendarLocationModes.External, CalendarGuestModes.Optional));
        bad.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("CALENDAR_INVALID_TYPE_CODE");
    }

    // ---------------------------------------------------------------- Service: thêm lịch

    [Fact]
    public async Task Create_books_the_room_and_reports_busy_participants_as_a_warning()
    {
        await using var c = CreateContext();
        _reader.Setup(r => r.GetBusyAsync(_host, It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(), null,
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new[] { new CalendarBusyRow { UserId = _guest, FullName = "Người mời", StartUtc = Monday9Vn, EndUtc = Monday9Vn.AddHours(2) } });

        var result = await Service(c).CreateEventAsync(Meeting(participants: _guest));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Warnings.Should().ContainSingle().Which.Should().Contain("Người mời");
        var saved = await LoadAsync(c, result.Data.Id);
        saved.RoomSlots.Should().HaveCount(12);
        saved.Participants.Select(p => p.UserId).Should().BeEquivalentTo(new[] { _host, _guest });
    }

    [Fact]
    public async Task Create_is_blocked_when_the_room_is_taken()
    {
        await using var c = CreateContext();
        _reader.Setup(r => r.GetRoomBusyAsync(_host, _room, It.IsAny<DateTime>(), It.IsAny<DateTime>(), null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new[] { new CalendarRoomBusyRow { EventId = Guid.NewGuid(), StartUtc = Monday9Vn, EndUtc = Monday9Vn.AddMinutes(30), Title = "Họp khác" } });

        var result = await Service(c).CreateEventAsync(Meeting());

        result.ErrorCode.Should().Be(CalendarService.RoomConflictCode);
        (await c.EOfficeCalendarEvents.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Create_checks_booking_window_room_owner_and_permission_at_the_event_legal_entity()
    {
        await using var c = CreateContext();
        var service = Service(c);

        (await service.CreateEventAsync(Meeting(start: Monday9Vn.AddHours(-3)))).ErrorCode.Should().Be("CALENDAR_INVALID_BOOKING", "06:00 trước khung 07:00");
        (await service.CreateEventAsync(Meeting(start: Monday9Vn.AddHours(10), minutes: 90))).ErrorCode.Should().Be("CALENDAR_INVALID_BOOKING",
            "19:00–20:30 vượt khung 20:00");

        var foreignRoom = WithId(new EOfficeMeetingRoom(_otherLe, new MeetingRoomValues("Phòng B", MeetingRoomKinds.MeetingRoom, 10, null, null, 0, true), null),
            Guid.NewGuid());
        c.EOfficeMeetingRooms.Add(foreignRoom);
        await c.SaveChangesAsync();
        (await service.CreateEventAsync(Meeting(room: foreignRoom.Id))).ErrorCode.Should().Be("CALENDAR_INVALID_BOOKING");

        var otherLe = Meeting();
        otherLe.LegalEntityId = _otherLe;
        (await service.CreateEventAsync(otherLe)).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task Multi_day_only_for_types_that_allow_it()
    {
        await using var c = CreateContext();
        var service = Service(c);
        var meeting = Meeting();
        meeting.LocationKind = CalendarLocationKinds.Online;
        meeting.RoomId = null;
        meeting.OnlineUrl = "https://meet.example/x";
        meeting.EndUtc = Monday9Vn.AddDays(1);
        (await service.CreateEventAsync(meeting)).ErrorCode.Should().Be("CALENDAR_MULTI_DAY_NOT_ALLOWED");

        var trip = new SaveCalendarEventRequest
        {
            LegalEntityId = _le, EventTypeId = _tripType, Title = "Công tác Đà Nẵng", StartUtc = new DateTime(2027, 1, 3, 17, 0, 0, DateTimeKind.Utc),
            EndUtc = new DateTime(2027, 1, 6, 17, 0, 0, DateTimeKind.Utc), IsAllDay = true, LocationKind = CalendarLocationKinds.External,
            Address = "Đà Nẵng", HostUserId = _host,
        };
        var saved = await service.CreateEventAsync(trip);
        saved.Success.Should().BeTrue(saved.Message);
        (await LoadAsync(c, saved.Data!.Id)).ShowAs.Should().Be(CalendarShowAs.Away);
    }

    [Fact]
    public async Task Check_suggests_free_slots_when_participants_are_busy()
    {
        await using var c = CreateContext();
        _reader.Setup(r => r.GetBusyAsync(_host, It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(), null,
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new[] { new CalendarBusyRow { UserId = _guest, FullName = "Người mời", StartUtc = Monday9Vn.AddHours(-2), EndUtc = Monday9Vn.AddHours(2) } });

        var result = await Service(c).CheckAsync(new CalendarCheckRequest
        {
            LegalEntityId = _le, StartUtc = Monday9Vn, EndUtc = Monday9Vn.AddHours(1), RoomId = _room, ParticipantUserIds = new List<Guid> { _guest },
        });

        result.Success.Should().BeTrue(result.Message);
        result.Data!.CanSave.Should().BeTrue("trùng người chỉ cảnh báo");
        result.Data.BusyParticipants.Should().ContainSingle();
        result.Data.Suggestions.Should().HaveCount(3);
        result.Data.Suggestions[0].StartUtc.Should().Be(Monday9Vn.AddHours(2), "11:00 là giờ trống đầu tiên sau khi người mời bận tới 11:00");
    }

    // ---------------------------------------------------------------- Service: đổi, hủy, trả lời

    [Fact]
    public async Task Only_host_creator_or_manager_can_change_or_cancel()
    {
        await using var c = CreateContext();
        var id = (await Service(c).CreateEventAsync(Meeting(participants: _guest))).Data!.Id;
        var rowVersion = "";

        _acting = _guest;
        Access(id, _guest);
        var byGuest = await Service(c).CancelEventAsync(id, new CalendarCancelRequest { Reason = "x", RowVersionBase64 = rowVersion });
        byGuest.ErrorCode.Should().Be("FORBIDDEN");

        _acting = Guid.NewGuid();
        (await Service(c).CancelEventAsync(id, new CalendarCancelRequest { Reason = "x" })).ErrorCode.Should().Be("NOT_FOUND",
            "người không xem được sự kiện không biết nó tồn tại");

        _acting = _manager;
        Access(id, _manager, canManage: true);
        var byManager = await Service(c).CancelEventAsync(id, new CalendarCancelRequest { Reason = "Phòng bảo trì", RowVersionBase64 = rowVersion });
        byManager.Success.Should().BeTrue(byManager.Message);
        (await LoadAsync(c, id)).RoomSlots.Should().BeEmpty();
    }

    [Fact]
    public async Task Update_keeps_the_legal_entity_and_rejects_stale_row_version()
    {
        await using var c = CreateContext();
        var id = (await Service(c).CreateEventAsync(Meeting())).Data!.Id;
        Access(id, _host);

        var moved = Meeting(start: Monday9Vn.AddHours(1));
        moved.LegalEntityId = _otherLe;
        (await Service(c).UpdateEventAsync(id, moved)).ErrorCode.Should().Be("CALENDAR_LEGAL_ENTITY_LOCKED");

        var stale = Meeting(start: Monday9Vn.AddHours(1));
        stale.RowVersionBase64 = Convert.ToBase64String(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 });
        (await Service(c).UpdateEventAsync(id, stale)).ErrorCode.Should().Be(EOfficeConcurrency.ConflictCode);

        var ok = await Service(c).UpdateEventAsync(id, Meeting(start: Monday9Vn.AddHours(1), minutes: 30));
        ok.Success.Should().BeTrue(ok.Message);
        var saved = await LoadAsync(c, id);
        saved.RoomSlots.Should().HaveCount(6);
        saved.RoomSlots.Min(s => s.SlotStartUtc).Should().Be(Monday9Vn.AddHours(1));
    }

    [Fact]
    public async Task Only_invited_people_can_respond()
    {
        await using var c = CreateContext();
        var id = (await Service(c).CreateEventAsync(Meeting(participants: _guest))).Data!.Id;

        _acting = _manager;
        (await Service(c).RespondAsync(id, new CalendarRespondRequest { Response = CalendarResponses.Accepted })).ErrorCode.Should().Be("NOT_FOUND");

        _acting = _guest;
        (await Service(c).RespondAsync(id, new CalendarRespondRequest { Response = CalendarResponses.Declined })).Success.Should().BeTrue();
        (await LoadAsync(c, id)).Participants.Single(p => p.UserId == _guest).Response.Should().Be(CalendarResponses.Declined);
    }

    // ---------------------------------------------------------------- Thiết lập

    [Fact]
    public async Task Event_types_need_global_setting_permission_and_one_must_stay_active()
    {
        await using var c = CreateContext();
        var request = new SaveCalendarEventTypeRequest
        {
            Code = "CLIENT_VISIT", Name = "Gặp khách hàng", Color = "purple", LocationMode = CalendarLocationModes.External,
            GuestMode = CalendarGuestModes.Optional, ShowAs = CalendarShowAs.Away,
        };

        _acting = _manager;
        (await Service(c).CreateEventTypeAsync(request)).ErrorCode.Should().Be("FORBIDDEN");

        _acting = _admin;
        (await Service(c).CreateEventTypeAsync(request)).Success.Should().BeTrue();
        (await Service(c).CreateEventTypeAsync(request)).ErrorCode.Should().Be("DUPLICATE_CODE");

        foreach (var type in await c.EOfficeCalendarEventTypes.Where(t => t.Id != _personalType).ToListAsync())
            type.Update(new CalendarEventTypeValues(type.Name, type.Color, type.SortOrder, type.LocationMode, type.GuestMode, type.RequirePreparation,
                type.AllowVehicleBooking, type.AllowMultiDay, type.ShowAs, type.DefaultPrivate, type.EnableAttendance, type.ShowInWeeklySchedule, false));
        await c.SaveChangesAsync();

        var last = await c.EOfficeCalendarEventTypes.SingleAsync(t => t.Id == _personalType);
        var deactivate = new SaveCalendarEventTypeRequest
        {
            Code = last.Code, Name = last.Name, Color = last.Color, LocationMode = last.LocationMode, GuestMode = last.GuestMode, ShowAs = last.ShowAs,
            IsActive = false, RowVersionBase64 = "",
        };
        (await Service(c).UpdateEventTypeAsync(_personalType, deactivate)).ErrorCode.Should().Be("CALENDAR_LAST_ACTIVE_TYPE");
    }

    [Fact]
    public async Task Rooms_are_managed_per_legal_entity()
    {
        await using var c = CreateContext();
        var request = new SaveMeetingRoomRequest { LegalEntityId = _le, Name = "Phòng A", Kind = MeetingRoomKinds.MeetingRoom, Capacity = 8 };

        _acting = _host;
        (await Service(c).CreateRoomAsync(request)).ErrorCode.Should().Be("FORBIDDEN");

        _acting = _manager;
        (await Service(c).CreateRoomAsync(request)).ErrorCode.Should().Be("DUPLICATE_CODE");
        request.Name = "Sảnh lễ tân";
        request.Kind = MeetingRoomKinds.ReceptionArea;
        (await Service(c).CreateRoomAsync(request)).Success.Should().BeTrue();

        request.LegalEntityId = _otherLe;
        request.Name = "Phòng C";
        (await Service(c).CreateRoomAsync(request)).ErrorCode.Should().Be("FORBIDDEN");
    }
}
