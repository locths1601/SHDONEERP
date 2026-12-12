using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.EOffice.Calendar;

/// <summary>Mã sự kiện thông báo Lịch công tác (seed migration 20261210_0199).</summary>
public static class CalendarNotificationCodes
{
    public const string Invited = "NTF-EO-CAL-01";
    public const string Changed = "NTF-EO-CAL-02";
    public const string Cancelled = "NTF-EO-CAL-03";
    public const string Preparation = "NTF-EO-CAL-04";
    public const string Responded = "NTF-EO-CAL-05";
    /// <summary>Nhắc lịch trước giờ (LCT-16, seed migration 20261213_0204).</summary>
    public const string Reminder = "NTF-EO-CAL-06";
}

/// <summary>
/// Chuyển sự kiện Lịch công tác (outbox) thành thông báo trong ứng dụng. Không gửi cho chính người thao tác.
/// Tiếp khách: báo người có quyền thiết lập phòng tại pháp nhân (Hành chính / Lễ tân), chỉ thông báo — không cần xác nhận (TBD SPEC §6).
/// Sự kiện riêng tư: thông báo chuẩn bị không ghi tiêu đề, chỉ ghi tên loại.
/// </summary>
public sealed class CalendarNotificationHandler :
    IEventHandler<CalendarEventScheduledEvent>,
    IEventHandler<CalendarEventChangedEvent>,
    IEventHandler<CalendarEventCancelledEvent>,
    IEventHandler<CalendarEventRespondedEvent>
{
    private const string EntityType = "EOfficeCalendarEvent";

    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;
    private readonly IUserScopeDirectory _directory;

    public CalendarNotificationHandler(IShdOneErpDbContext context, INotificationService notifications, IUserScopeDirectory directory)
    {
        _context = context;
        _notifications = notifications;
        _directory = directory;
    }

    public async Task HandleAsync(CalendarEventScheduledEvent e, CancellationToken ct = default)
    {
        var ev = await EventAsync(e.CalendarEventId, ct);
        if (ev is null || ev.IsCancelled) return;
        var model = await ModelAsync(ev, e.ActorUserId, ct);
        if (e.SeriesText != null) model["timeText"] = e.SeriesText;
        await PublishAsync(CalendarNotificationCodes.Invited, Others(e.InvitedUserIds, e.ActorUserId), model, ev.Id, e.EventId.ToString(), ct);
        if (e.NeedsPreparation) await NotifyPreparationAsync(ev, e.ActorUserId, model, e.EventId.ToString(), ct);
    }

    public async Task HandleAsync(CalendarEventChangedEvent e, CancellationToken ct = default)
    {
        var ev = await EventAsync(e.CalendarEventId, ct);
        if (ev is null || ev.IsCancelled) return;
        var model = await ModelAsync(ev, e.ActorUserId, ct);
        if (e.SeriesText != null) model["timeText"] = e.SeriesText;
        var key = e.EventId.ToString();
        await PublishAsync(CalendarNotificationCodes.Invited, Others(e.AddedUserIds, e.ActorUserId), model, ev.Id, key, ct);
        if (e.ScheduleChanged)
            await PublishAsync(CalendarNotificationCodes.Changed, Others(e.KeptUserIds, e.ActorUserId), model, ev.Id, key, ct);
        if (e.RemovedUserIds.Count > 0)
        {
            var removed = new Dictionary<string, string?>(model) { ["reason"] = "Bạn không còn trong danh sách tham gia." };
            await PublishAsync(CalendarNotificationCodes.Cancelled, Others(e.RemovedUserIds, e.ActorUserId), removed, ev.Id, key, ct);
        }
        if (e.NeedsPreparation) await NotifyPreparationAsync(ev, e.ActorUserId, model, key, ct);
    }

    public async Task HandleAsync(CalendarEventCancelledEvent e, CancellationToken ct = default)
    {
        var ev = await EventAsync(e.CalendarEventId, ct);
        if (ev is null) return;
        var model = await ModelAsync(ev, e.ActorUserId, ct);
        if (e.SeriesText != null) model["timeText"] = e.SeriesText;
        model["reason"] = e.Reason;
        var recipients = Others(e.NotifyUserIds, e.ActorUserId).ToList();
        if (e.HadPreparation)
            recipients.AddRange(await PreparationRecipientsAsync(ev, e.ActorUserId, ct));
        await PublishAsync(CalendarNotificationCodes.Cancelled, recipients.Distinct().ToList(), model, ev.Id, e.EventId.ToString(), ct);
    }

    public async Task HandleAsync(CalendarEventRespondedEvent e, CancellationToken ct = default)
    {
        if (e.HostUserId == e.ActorUserId) return;
        var ev = await EventAsync(e.CalendarEventId, ct);
        if (ev is null || ev.IsCancelled) return;
        var model = await ModelAsync(ev, e.ActorUserId, ct);
        model["responseText"] = e.Response switch
        {
            CalendarResponses.Accepted => "sẽ tham gia",
            CalendarResponses.Declined => "từ chối tham gia",
            _ => "chưa chắc tham gia",
        };
        await PublishAsync(CalendarNotificationCodes.Responded, new[] { e.HostUserId }, model, ev.Id, e.EventId.ToString(), ct);
    }

    private async Task NotifyPreparationAsync(EOfficeCalendarEvent ev, Guid actorUserId, Dictionary<string, string?> model, string key, CancellationToken ct)
    {
        var recipients = await PreparationRecipientsAsync(ev, actorUserId, ct);
        if (recipients.Count == 0) return;
        var prep = new Dictionary<string, string?>(model)
        {
            ["guestText"] = ev.Guests.Count == 0 ? "—" : string.Join("; ", ev.Guests.OrderBy(g => g.SortOrder).Select(GuestText)),
            ["preparationText"] = PreparationText(ev),
        };
        if (ev.IsPrivate) prep["eventTitle"] = model["eventTypeName"];
        await PublishAsync(CalendarNotificationCodes.Preparation, recipients, prep, ev.Id, $"cal-prep:{key}", ct);
    }

    private async Task<List<Guid>> PreparationRecipientsAsync(EOfficeCalendarEvent ev, Guid actorUserId, CancellationToken ct)
        => (await _directory.GetUsersWithPermissionAsync(EOfficePermissions.MeetingRoomManage, ev.LegalEntityId, null, null, ct))
            .Where(id => id != actorUserId).Distinct().ToList();

    private static IReadOnlyCollection<Guid> Others(IEnumerable<Guid> ids, Guid actorUserId) => ids.Where(id => id != actorUserId).Distinct().ToList();

    private static string GuestText(EOfficeCalendarGuest g)
    {
        var text = g.Organization is null ? g.FullName : $"{g.FullName} ({g.Organization})";
        return g.Companions > 0 ? $"{text} +{g.Companions}" : text;
    }

    private static string PreparationText(EOfficeCalendarEvent ev)
    {
        var items = CalendarCodeLists.Split(ev.PreparationItems).Select(code => code switch
        {
            "Water" => "nước uống",
            "Greeting" => "đón tại sảnh",
            "Parking" => "chỗ gửi xe",
            "Documents" => "tài liệu",
            _ => code,
        }).ToList();
        if (ev.PreparationNote != null) items.Add(ev.PreparationNote);
        return items.Count == 0 ? "—" : string.Join(", ", items);
    }

    private Task<EOfficeCalendarEvent?> EventAsync(Guid id, CancellationToken ct)
        => _context.EOfficeCalendarEvents.AsNoTracking().Include(e => e.Guests).FirstOrDefaultAsync(e => e.Id == id, ct);

    private async Task<Dictionary<string, string?>> ModelAsync(EOfficeCalendarEvent ev, Guid actorUserId, CancellationToken ct)
    {
        var actorName = await _context.Users.AsNoTracking().Where(u => u.Id == actorUserId).Select(u => u.FullName).FirstOrDefaultAsync(ct);
        var typeName = await _context.EOfficeCalendarEventTypes.AsNoTracking().Where(t => t.Id == ev.EventTypeId).Select(t => t.Name).FirstOrDefaultAsync(ct);
        string location = ev.LocationKind switch
        {
            CalendarLocationKinds.Room => await _context.EOfficeMeetingRooms.AsNoTracking().Where(r => r.Id == ev.RoomId).Select(r => r.Name).FirstOrDefaultAsync(ct)
                                          ?? "Phòng họp",
            CalendarLocationKinds.Online => "Trực tuyến",
            CalendarLocationKinds.External => ev.Address ?? "Bên ngoài",
            _ => "—",
        };
        return new Dictionary<string, string?>
        {
            ["eventId"] = ev.Id.ToString(),
            ["eventTitle"] = ev.Title,
            ["eventTypeName"] = typeName ?? "Sự kiện",
            ["timeText"] = TimeText(ev),
            ["locationText"] = location,
            ["actorName"] = actorName ?? "Hệ thống",
        };
    }

    /// <summary>Giờ theo múi giờ Việt Nam, ví dụ "Thứ 3 15/12 09:00–10:30".</summary>
    public static string TimeText(EOfficeCalendarEvent ev)
    {
        var tz = CalendarService.BusinessTimeZone;
        var start = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(ev.StartUtc, DateTimeKind.Utc), tz);
        var end = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(ev.EndUtc, DateTimeKind.Utc), tz);
        static string Day(DateTime d) => d.DayOfWeek == DayOfWeek.Sunday ? "CN" : $"Thứ {(int)d.DayOfWeek + 1}";
        if (ev.IsAllDay)
        {
            var lastDay = end.AddTicks(-1);
            return lastDay.Date == start.Date ? $"{Day(start)} {start:dd/MM} (cả ngày)" : $"{start:dd/MM}–{lastDay:dd/MM} (cả ngày)";
        }
        return end.Date == start.Date
            ? $"{Day(start)} {start:dd/MM} {start:HH:mm}–{end:HH:mm}"
            : $"{start:dd/MM HH:mm} – {end:dd/MM HH:mm}";
    }

    private Task PublishAsync(string code, IReadOnlyCollection<Guid> recipients, IReadOnlyDictionary<string, string?> model, Guid eventId,
        string correlationKey, CancellationToken ct)
    {
        if (recipients.Count == 0) return Task.CompletedTask;
        return _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = code,
            RecipientUserIds = recipients,
            Model = model,
            EntityType = EntityType,
            EntityId = eventId,
            CorrelationKey = correlationKey,
        }, ct);
    }
}

/// <summary>Tệp đính kèm của sự kiện: chỉ người xem đầy đủ (chủ trì, người tạo, người tham gia, quản lý) mở được.</summary>
public sealed class CalendarEventAttachmentOwner : IEOfficeAttachmentOwner
{
    private readonly ICalendarReader _reader;

    public CalendarEventAttachmentOwner(ICalendarReader reader) => _reader = reader;

    public string OwnerType => CalendarService.AttachmentOwnerType;
    public string UploadPermissionCode => EOfficePermissions.MeetingCreate;

    public async Task<bool> CanViewAsync(Guid userId, Guid ownerId, CancellationToken ct = default)
        => (await _reader.GetAccessAsync(ownerId, userId, ct))?.AccessLevel == CalendarAccessLevels.Full;
}
