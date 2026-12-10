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
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// EO-11b — ủy quyền lịch (LCT-14: tạo / đổi / hủy thay trong phạm vi quyền của người ủy quyền, nhật ký "do X làm thay Y", thu hồi có hiệu lực ngay)
/// và lịch công tác tuần (LCT-13: tách sự kiện theo ngày và buổi, công bố / công bố lại / thu hồi, người xem không thấy bản nháp).
/// Hàm quyền xem với người được ủy quyền và việc che sự kiện riêng tư trong bản nháp là SQL: xem CalendarWeeklySqlIntegrationTests.
/// </summary>
public sealed class CalendarWeeklyDelegationTests
{
    // Thứ Hai 04/01/2027 09:00 giờ Việt Nam (UTC+7).
    private static readonly DateTime Monday9Vn = new(2027, 1, 4, 2, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime Monday = new(2027, 1, 4);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ICalendarReader> _reader = new();
    private readonly Mock<IEOfficeAttachmentLinker> _linker = new();
    private readonly Mock<IEOfficeFileReader> _files = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _director = Guid.NewGuid();
    private readonly Guid _assistant = Guid.NewGuid();
    private readonly Guid _stranger = Guid.NewGuid();
    private readonly Guid _secretary = Guid.NewGuid();
    private readonly Guid _staff = Guid.NewGuid();
    private readonly Guid _meetingType = Guid.NewGuid();
    private Guid _acting;

    public CalendarWeeklyDelegationTests()
    {
        _acting = _director;
        _currentUser.Setup(u => u.UserId).Returns(() => _acting);
        // Trợ lý và người lạ không có quyền Lịch công tác riêng: người được ủy quyền làm thay theo quyền của người ủy quyền.
        Grant(_director, EOfficePermissions.MeetingCreate, EOfficePermissions.MeetingEdit, EOfficePermissions.MeetingView);
        Grant(_secretary, EOfficePermissions.MeetingPublish, EOfficePermissions.MeetingView);
        Grant(_staff, EOfficePermissions.MeetingView);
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
        foreach (var (id, name) in new[] { (_director, "Giám đốc"), (_assistant, "Trợ lý"), (_stranger, "Người lạ"), (_secretary, "Thư ký"), (_staff, "Nhân viên") })
            context.Users.Add(WithId(new User(name + id.ToString("N")[..4], id.ToString("N")[..8] + "@wk.test", "x", name), id));
        context.EOfficeCalendarEventTypes.Add(WithId(new EOfficeCalendarEventType("MEETING",
            new CalendarEventTypeValues("Họp nội bộ", "info", 10, CalendarLocationModes.RoomOrOnline, CalendarGuestModes.Optional,
                false, false, false, CalendarShowAs.Busy, false, false, true, true)), _meetingType));
        context.SaveChanges();
        return context;
    }

    private CalendarService Calendar(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _reader.Object, _linker.Object, _files.Object);

    private SaveCalendarEventRequest Online(Guid? onBehalfOf = null) => new()
    {
        LegalEntityId = _le,
        EventTypeId = _meetingType,
        Title = "Gặp đối tác",
        StartUtc = Monday9Vn,
        EndUtc = Monday9Vn.AddHours(1),
        LocationKind = CalendarLocationKinds.Online,
        OnlineUrl = "https://meet.example.com/abc",
        OnBehalfOfUserId = onBehalfOf,
    };

    private static void Delegate(ShdOneErpDbContext c, Guid principal, Guid delegateUser, bool revoked = false)
    {
        var d = new EOfficeCalendarDelegation(principal, delegateUser);
        if (revoked) d.Revoke(principal);
        c.EOfficeCalendarDelegations.Add(d);
        c.SaveChanges();
    }

    // ---------------------------------------------------------------- Ủy quyền: tạo thay

    [Fact]
    public async Task Assistant_creates_an_event_for_the_director_using_the_directors_permission()
    {
        await using var c = CreateContext();
        Delegate(c, _director, _assistant);
        _acting = _assistant;

        var result = await Calendar(c).CreateEventAsync(Online(onBehalfOf: _director));

        result.Success.Should().BeTrue(result.Message);
        var saved = await c.EOfficeCalendarEvents.Include(e => e.Participants).SingleAsync();
        saved.CreatedByUserId.Should().Be(_assistant);
        saved.OnBehalfOfUserId.Should().Be(_director);
        saved.HostUserId.Should().Be(_director, "tạo thay thì chủ trì mặc định là người ủy quyền");
        var log = await c.EOfficeCalendarEventLogs.SingleAsync();
        log.Should().Match<EOfficeCalendarEventLog>(l => l.Action == CalendarEventLogActions.Created && l.ActorUserId == _assistant
                                                         && l.OnBehalfOfUserId == _director);
    }

    [Fact]
    public async Task Creating_on_behalf_without_an_active_delegation_is_forbidden()
    {
        await using var c = CreateContext();
        Delegate(c, _director, _assistant, revoked: true);

        _acting = _assistant;
        (await Calendar(c).CreateEventAsync(Online(onBehalfOf: _director))).ErrorCode.Should().Be("FORBIDDEN", "ủy quyền đã thu hồi");
        _acting = _stranger;
        (await Calendar(c).CreateEventAsync(Online(onBehalfOf: _director))).ErrorCode.Should().Be("FORBIDDEN", "chưa từng được ủy quyền");
        (await c.EOfficeCalendarEvents.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Creating_for_yourself_still_needs_your_own_permission()
    {
        await using var c = CreateContext();
        Delegate(c, _director, _assistant);
        _acting = _assistant;

        (await Calendar(c).CreateEventAsync(Online())).ErrorCode.Should().Be("FORBIDDEN", "trợ lý không có quyền thêm lịch cho chính mình");
    }

    // ---------------------------------------------------------------- Ủy quyền: đổi, hủy thay

    private async Task<EOfficeCalendarEvent> DirectorsEventAsync(ShdOneErpDbContext c)
    {
        _acting = _director;
        var created = await Calendar(c).CreateEventAsync(Online());
        created.Success.Should().BeTrue(created.Message);
        return await c.EOfficeCalendarEvents.SingleAsync();
    }

    private void AccessFor(Guid eventId, Guid user, Guid? delegator)
        => _reader.Setup(r => r.GetAccessAsync(eventId, user, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CalendarAccessRow { EventId = eventId, AccessLevel = CalendarAccessLevels.Full, DelegatorUserId = delegator });

    [Fact]
    public async Task Assistant_edits_and_cancels_the_directors_event_and_the_log_says_on_whose_behalf()
    {
        await using var c = CreateContext();
        var ev = await DirectorsEventAsync(c);
        AccessFor(ev.Id, _assistant, _director);
        _acting = _assistant;

        var update = Online();
        update.Title = "Gặp đối tác (đổi giờ)";
        update.HostUserId = _director;
        update.StartUtc = Monday9Vn.AddHours(1);
        update.EndUtc = Monday9Vn.AddHours(2);
        update.RowVersionBase64 = Convert.ToBase64String(ev.RowVersion);
        (await Calendar(c).UpdateEventAsync(ev.Id, update)).Success.Should().BeTrue();

        (await Calendar(c).CancelEventAsync(ev.Id, new CalendarCancelRequest { Reason = "Đối tác hoãn", RowVersionBase64 = Convert.ToBase64String(ev.RowVersion) }))
            .Success.Should().BeTrue();

        var logs = await c.EOfficeCalendarEventLogs.OrderBy(l => l.CreatedAtUtc).ToListAsync();
        logs.Select(l => l.Action).Should().BeEquivalentTo(new[] { "Created", "Updated", "Cancelled" });
        logs.Where(l => l.Action != "Created").Should().OnlyContain(l => l.ActorUserId == _assistant && l.OnBehalfOfUserId == _director);
        logs.Single(l => l.Action == "Created").OnBehalfOfUserId.Should().BeNull("giám đốc tự tạo");
    }

    [Fact]
    public async Task Assistant_cannot_edit_when_the_director_has_no_edit_permission_or_no_delegation_reaches_the_event()
    {
        await using var c = CreateContext();
        var ev = await DirectorsEventAsync(c);
        _acting = _assistant;
        var cancel = new CalendarCancelRequest { Reason = "x", RowVersionBase64 = Convert.ToBase64String(ev.RowVersion) };

        AccessFor(ev.Id, _assistant, null);
        (await Calendar(c).CancelEventAsync(ev.Id, cancel)).ErrorCode.Should().Be("FORBIDDEN", "không có ủy quyền nào chạm tới sự kiện");

        var noEditDirector = Guid.NewGuid();
        AccessFor(ev.Id, _assistant, noEditDirector);
        (await Calendar(c).CancelEventAsync(ev.Id, cancel)).ErrorCode.Should().Be("FORBIDDEN", "người ủy quyền không có quyền đổi, hủy");
    }

    // ---------------------------------------------------------------- Ủy quyền: thêm, thu hồi

    private CalendarDelegationService Delegations(ShdOneErpDbContext c) => new(c, _currentUser.Object, _reader.Object);

    private void Overview(Guid user, bool canDelegate, params Guid[] delegates)
        => _reader.Setup(r => r.GetDelegationsAsync(user, It.IsAny<CancellationToken>())).ReturnsAsync(new CalendarDelegationOverviewDto
        {
            CanDelegate = canDelegate,
            MyDelegates = delegates.Select(d => new CalendarDelegationPersonDto { UserId = d, PrincipalUserId = user }).ToList(),
        });

    [Fact]
    public async Task Only_people_with_the_delegate_permission_can_delegate_and_not_to_themselves_or_twice()
    {
        await using var c = CreateContext();
        _acting = _director;

        Overview(_director, canDelegate: false);
        (await Delegations(c).CreateAsync(new CreateCalendarDelegationRequest { DelegateUserId = _assistant })).ErrorCode.Should().Be("FORBIDDEN");

        Overview(_director, canDelegate: true);
        (await Delegations(c).CreateAsync(new CreateCalendarDelegationRequest { DelegateUserId = _director })).ErrorCode.Should().Be("CALENDAR_DELEGATE_SELF");
        (await Delegations(c).CreateAsync(new CreateCalendarDelegationRequest { DelegateUserId = _assistant })).Success.Should().BeTrue();

        Overview(_director, canDelegate: true, _assistant);
        (await Delegations(c).CreateAsync(new CreateCalendarDelegationRequest { DelegateUserId = _assistant })).ErrorCode.Should().Be("DUPLICATE_CODE");
        (await Delegations(c).CreateAsync(new CreateCalendarDelegationRequest { DelegateUserId = _stranger })).Success.Should().BeTrue("một người ủy quyền được cho nhiều người");
    }

    [Fact]
    public async Task Only_the_principal_revokes_and_revoking_ends_the_delegation_immediately()
    {
        await using var c = CreateContext();
        Delegate(c, _director, _assistant);
        var id = (await c.EOfficeCalendarDelegations.SingleAsync()).Id;

        _acting = _assistant;
        (await Delegations(c).RevokeAsync(id, new RevokeCalendarDelegationRequest())).ErrorCode.Should().Be("NOT_FOUND");

        _acting = _director;
        (await Delegations(c).RevokeAsync(id, new RevokeCalendarDelegationRequest())).Success.Should().BeTrue();
        (await c.EOfficeCalendarDelegations.SingleAsync()).RevokedAtUtc.Should().NotBeNull();

        _acting = _assistant;
        (await Calendar(c).CreateEventAsync(Online(onBehalfOf: _director))).ErrorCode.Should().Be("FORBIDDEN");
    }

    // ---------------------------------------------------------------- Lịch tuần: tách theo ngày, buổi

    private static CalendarWeeklyDraftRow Row(DateTime startVn, DateTime endVn, string title, bool allDay = false) => new()
    {
        MemberUserId = Guid.Empty,
        MemberName = "Giám đốc",
        EventId = Guid.NewGuid(),
        StartUtc = DateTime.SpecifyKind(startVn.AddHours(-7), DateTimeKind.Utc),
        EndUtc = DateTime.SpecifyKind(endVn.AddHours(-7), DateTimeKind.Utc),
        IsAllDay = allDay,
        Title = title,
    };

    [Fact]
    public void Split_places_events_in_morning_afternoon_or_all_day_and_spreads_trips_over_the_week()
    {
        var rows = new[]
        {
            Row(Monday.AddHours(9), Monday.AddHours(10), "Giao ban"),
            Row(Monday.AddHours(14), Monday.AddHours(15), "Tiếp khách"),
            Row(Monday.AddDays(1).AddHours(8), Monday.AddDays(1).AddHours(17), "Hội thảo"),
            Row(Monday.AddDays(2).AddHours(8), Monday.AddDays(4).AddHours(17), "Công tác Hà Nội"),
            Row(Monday.AddDays(-2).AddHours(8), Monday.AddHours(12), "Đã bắt đầu từ tuần trước"),
            Row(Monday.AddDays(6), Monday.AddDays(8), "Sang tuần sau", allDay: true),
        };

        var items = CalendarWeeklyService.Split(rows, Monday);

        string At(int day, string title) => items.Single(i => i.ItemDate == Monday.AddDays(day) && i.Title == title).Session;
        At(0, "Giao ban").Should().Be(CalendarWeeklySessions.Morning);
        At(0, "Tiếp khách").Should().Be(CalendarWeeklySessions.Afternoon);
        At(1, "Hội thảo").Should().Be(CalendarWeeklySessions.AllDay, "bắt đầu sáng, kết thúc chiều");
        items.Where(i => i.Title == "Công tác Hà Nội").Select(i => i.ItemDate).Should().Equal(Monday.AddDays(2), Monday.AddDays(3), Monday.AddDays(4));
        items.Where(i => i.Title == "Công tác Hà Nội").Should().OnlyContain(i => i.Session == CalendarWeeklySessions.AllDay);
        items.Where(i => i.Title == "Đã bắt đầu từ tuần trước").Should().ContainSingle()
            .Which.Should().Match<CalendarWeeklyItemDto>(i => i.ItemDate == Monday && i.Session == CalendarWeeklySessions.Morning);
        items.Where(i => i.Title == "Sang tuần sau").Should().ContainSingle("chỉ giữ phần trong tuần")
            .Which.ItemDate.Should().Be(Monday.AddDays(6));
    }

    [Fact]
    public void Monday_of_any_day_is_the_start_of_that_week()
    {
        CalendarWeeklyService.MondayOf(new DateTime(2027, 1, 10)).Should().Be(Monday, "Chủ nhật thuộc tuần bắt đầu thứ Hai trước đó");
        CalendarWeeklyService.MondayOf(new DateTime(2027, 1, 4)).Should().Be(Monday);
        CalendarWeeklyService.MondayOf(new DateTime(2027, 1, 6)).Should().Be(Monday);
    }

    // ---------------------------------------------------------------- Lịch tuần: công bố

    private CalendarWeeklyService Weekly(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _reader.Object)
    {
        UtcNow = () => Monday9Vn,
    };

    private void Draft(params CalendarWeeklyDraftRow[] rows)
        => _reader.Setup(r => r.GetWeeklyDraftAsync(It.IsAny<Guid>(), _le, It.IsAny<DateTime>(), It.IsAny<DateTime>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(rows);

    [Fact]
    public async Task Publishing_snapshots_the_draft_republishing_replaces_it_and_unpublishing_hides_it()
    {
        await using var c = CreateContext();
        Draft(Row(Monday.AddHours(9), Monday.AddHours(10), "Giao ban"), Row(Monday.AddDays(1).AddHours(14), Monday.AddDays(1).AddHours(15), "Ký hợp đồng"));

        _acting = _staff;
        (await Weekly(c).PublishAsync(new PublishCalendarWeeklyRequest { LegalEntityId = _le, WeekStart = "2027-01-06" })).ErrorCode.Should().Be("FORBIDDEN");

        _acting = _secretary;
        var first = await Weekly(c).PublishAsync(new PublishCalendarWeeklyRequest { LegalEntityId = _le, WeekStart = "2027-01-06", Note = "Tuần 1" });
        first.Success.Should().BeTrue(first.Message);
        var schedule = await c.EOfficeCalendarWeeklySchedules.Include(s => s.Items).SingleAsync();
        schedule.WeekStartDate.Should().Be(Monday, "ngày bất kỳ trong tuần được đưa về thứ Hai");
        schedule.Status.Should().Be(CalendarWeeklyStatuses.Published);
        schedule.Items.Should().HaveCount(2);

        Draft(Row(Monday.AddHours(9), Monday.AddHours(10), "Giao ban"));
        (await Weekly(c).PublishAsync(new PublishCalendarWeeklyRequest { LegalEntityId = _le, WeekStart = "2027-01-04", RowVersionBase64 = "stale" }))
            .Success.Should().BeFalse("phiên bản cũ thì phải tải lại");
        (await Weekly(c).PublishAsync(new PublishCalendarWeeklyRequest
            { LegalEntityId = _le, WeekStart = "2027-01-04", RowVersionBase64 = Convert.ToBase64String(schedule.RowVersion) })).Success.Should().BeTrue();
        schedule = await c.EOfficeCalendarWeeklySchedules.Include(s => s.Items).SingleAsync();
        schedule.PublishCount.Should().Be(2);
        schedule.Items.Should().ContainSingle();

        (await Weekly(c).UnpublishAsync(new UnpublishCalendarWeeklyRequest
            { LegalEntityId = _le, WeekStart = "2027-01-04", RowVersionBase64 = Convert.ToBase64String(schedule.RowVersion) })).Success.Should().BeTrue();
        (await c.EOfficeCalendarWeeklySchedules.SingleAsync()).Status.Should().Be(CalendarWeeklyStatuses.Draft);
    }

    [Fact]
    public async Task Viewers_get_no_draft_and_publishers_see_when_the_calendar_changed_after_publishing()
    {
        await using var c = CreateContext();
        var published = CalendarWeeklyService.Split(new[] { Row(Monday.AddHours(9), Monday.AddHours(10), "Giao ban") }, Monday);
        _reader.Setup(r => r.GetWeeklyAsync(It.IsAny<Guid>(), _le, Monday, It.IsAny<CancellationToken>())).ReturnsAsync(new CalendarWeeklyStoredDto
        {
            Header = new CalendarWeeklyHeaderRow { Id = Guid.NewGuid(), LegalEntityId = _le, WeekStartDate = Monday, Status = "Published", PublishCount = 1 },
            Items = published,
        });
        _reader.Setup(r => r.GetWeeklyMembersAsync(It.IsAny<Guid>(), _le, It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<CalendarWeeklyMemberDto>());
        var moved = Row(Monday.AddHours(10), Monday.AddHours(11), "Giao ban");
        moved.EventId = published[0].EventId!.Value;
        Draft(moved);

        _acting = _staff;
        var viewer = (await Weekly(c).GetWeekAsync(_le, "2027-01-04")).Data!;
        viewer.Draft.Should().BeNull();
        viewer.CanPublish.Should().BeFalse();
        viewer.Published.Should().ContainSingle();

        _acting = _secretary;
        var publisher = (await Weekly(c).GetWeekAsync(_le, "2027-01-04")).Data!;
        publisher.Draft.Should().ContainSingle();
        publisher.HasChangesSincePublish.Should().BeTrue("giờ họp đã đổi sau lần công bố");

        _acting = _stranger;
        (await Weekly(c).GetWeekAsync(_le, "2027-01-04")).ErrorCode.Should().Be("FORBIDDEN");
        (await Weekly(c).GetWeekAsync(_le, "04/01/2027")).ErrorCode.Should().Be("FORBIDDEN", "quyền kiểm trước định dạng");
    }

    [Fact]
    public async Task Weekly_members_are_replaced_in_order_and_must_be_active_users()
    {
        await using var c = CreateContext();
        _acting = _secretary;
        var save = (params Guid[] ids) => Weekly(c).SaveMembersAsync(new SaveCalendarWeeklyMembersRequest
        {
            LegalEntityId = _le,
            Members = ids.Select(id => new CalendarWeeklyMemberInput { UserId = id, DisplayTitle = id == _director ? "Giám đốc" : null }).ToList(),
        });

        (await save(_director, _assistant)).Success.Should().BeTrue();
        (await save(_assistant, _director, _director)).Success.Should().BeTrue("trùng người được bỏ");
        var rows = await c.EOfficeCalendarWeeklyMembers.OrderBy(m => m.SortOrder).ToListAsync();
        rows.Select(m => m.UserId).Should().Equal(_assistant, _director);
        rows.Single(m => m.UserId == _director).DisplayTitle.Should().Be("Giám đốc");

        (await save(Guid.NewGuid())).ErrorCode.Should().Be("CALENDAR_INVALID_WEEKLY_MEMBER");
        _acting = _staff;
        (await save(_director)).ErrorCode.Should().Be("FORBIDDEN");
    }
}
