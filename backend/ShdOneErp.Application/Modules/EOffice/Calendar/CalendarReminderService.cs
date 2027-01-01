using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Calendar;

/// <summary>
/// Nhắc lịch trước giờ (LCT-16): sự kiện chưa hủy, không cả ngày, sắp bắt đầu trong số phút nhắc của pháp nhân (thiết lập LCT-02,
/// mặc định 15, 0 = tắt). Người nhận: người tham gia chưa từ chối. Thông báo đi qua cổng chung nên theo cấu hình bật/tắt (Rule 50 DO 8).
/// Mỗi lần gọi nhắc một sự kiện; bản ghi "đã nhắc" và thông báo lưu cùng một lần SaveChanges. Hai instance cùng nhắc thì
/// unique (EventId, StartUtc) chặn bản sau; khóa tương quan theo giờ bắt đầu chặn trùng thông báo. Đổi giờ thì giờ mới được nhắc lại.
/// </summary>
public sealed class CalendarReminderService : ICalendarReminderService
{
    /// <summary>Số sự kiện sắp tới xét mỗi lần. Sự kiện đã qua giờ bắt đầu không nhắc (tắt ứng dụng lâu rồi bật lại thì không nhắc dồn).</summary>
    private const int BatchSize = 50;

    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;

    public CalendarReminderService(IShdOneErpDbContext context, INotificationService notifications)
    {
        _context = context;
        _notifications = notifications;
    }

    public Func<DateTime> UtcNow { get; set; } = () => DateTime.UtcNow;

    public async Task<bool> SendNextDueAsync(CancellationToken ct = default)
    {
        var now = UtcNow();
        var horizon = now.AddMinutes(EOfficeLegalEntitySetting.MaxCalendarReminderMinutes);
        var candidates = await _context.EOfficeCalendarEvents.AsNoTracking()
            .Where(e => e.Status == CalendarEventStatuses.Scheduled && !e.IsAllDay && e.StartUtc > now && e.StartUtc <= horizon)
            .Where(e => !_context.EOfficeCalendarReminders.Any(r => r.EventId == e.Id && r.StartUtc == e.StartUtc))
            .OrderBy(e => e.StartUtc)
            .Select(e => new { e.Id, e.LegalEntityId, e.StartUtc })
            .Take(BatchSize)
            .ToListAsync(ct);
        if (candidates.Count == 0) return false;

        var legalEntityIds = candidates.Select(c => c.LegalEntityId).Distinct().ToList();
        var minutes = await _context.EOfficeLegalEntitySettings.AsNoTracking()
            .Where(s => legalEntityIds.Contains(s.LegalEntityId))
            .ToDictionaryAsync(s => s.LegalEntityId, s => s.CalendarReminderMinutes, ct);
        int MinutesOf(Guid le) => minutes.TryGetValue(le, out var m) ? m : EOfficeLegalEntitySetting.DefaultCalendarReminderMinutes;

        var due = candidates.FirstOrDefault(c => MinutesOf(c.LegalEntityId) > 0 && c.StartUtc.AddMinutes(-MinutesOf(c.LegalEntityId)) <= now);
        if (due == null) return false;

        var ev = await _context.EOfficeCalendarEvents.AsNoTracking().Include(e => e.Participants).FirstAsync(e => e.Id == due.Id, ct);
        var recipients = ev.Participants.Where(p => p.Response != CalendarResponses.Declined).Select(p => p.UserId).Distinct().ToList();

        _context.EOfficeCalendarReminders.Add(new EOfficeCalendarReminder(ev.Id, ev.StartUtc));
        if (recipients.Count > 0)
        {
            await _notifications.PublishAsync(new NotificationRequest
            {
                EventCode = CalendarNotificationCodes.Reminder,
                RecipientUserIds = recipients,
                Model = await ModelAsync(ev, ct),
                EntityType = "EOfficeCalendarEvent",
                EntityId = ev.Id,
                CorrelationKey = $"cal-remind:{ev.Id}:{ev.StartUtc.Ticks}",
            }, ct);
        }
        // PublishAsync tự lưu khi có thông báo; lưu lại cho trường hợp không ai nhận để không xét sự kiện này lần nữa.
        await _context.SaveChangesAsync(ct);
        return true;
    }

    private async Task<Dictionary<string, string?>> ModelAsync(EOfficeCalendarEvent ev, CancellationToken ct)
    {
        var typeName = await _context.EOfficeCalendarEventTypes.AsNoTracking().Where(t => t.Id == ev.EventTypeId).Select(t => t.Name).FirstOrDefaultAsync(ct);
        var location = ev.LocationKind switch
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
            ["timeText"] = CalendarNotificationHandler.TimeText(ev),
            ["locationText"] = location,
        };
    }
}
