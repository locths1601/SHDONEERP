using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Documents;

public interface IIncomingDocumentDueReminderService
{
    /// <summary>Nhắc một văn bản tới lúc nhắc. Trả <c>false</c> khi không còn văn bản nào cần nhắc lúc này.</summary>
    Task<bool> SendNextDueAsync(CancellationToken ct = default);
}

/// <summary>
/// Nhắc hạn xử lý văn bản đến (EO-08, VT-L03). Văn bản đang xử lý (đã phân công, chưa hoàn thành) có hạn:
/// <list type="bullet">
///   <item>"Sắp đến hạn" (NTF-EO-VB-06): từ ngày làm việc liền trước hạn, theo lịch làm việc của pháp nhân (Business calendars).</item>
///   <item>"Quá hạn" (NTF-EO-VB-07): từ ngày sau hạn; văn bản quá hạn hơn <see cref="OverdueLookbackDays"/> ngày không nhắc (bật job lần đầu
///   không nhắc dồn văn bản cũ).</item>
/// </list>
/// Người nhận: người chủ trì và người phân công của lượt đang xử lý. Mỗi (văn bản, loại, hạn) nhắc một lần: bản ghi "đã nhắc" và
/// thông báo lưu cùng một lần SaveChanges, unique index chặn bản thứ hai khi nhiều instance cùng chạy; đổi hạn thì hạn mới được nhắc lại.
/// Văn bản chưa phân công không có người chủ trì nên không nhắc. Không nhắc văn bản đã hoàn thành.
/// </summary>
public sealed class IncomingDocumentDueReminderService : IIncomingDocumentDueReminderService
{
    public const int OverdueLookbackDays = 30;
    /// <summary>Xét hạn trong khoảng này (đủ phủ kỳ nghỉ dài: ngày làm việc liền trước có thể cách hạn nhiều ngày).</summary>
    private const int DueSoonHorizonDays = 14;
    private const int BatchSize = 50;

    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;
    private readonly IBusinessCalendarService _calendars;

    public IncomingDocumentDueReminderService(IShdOneErpDbContext context, INotificationService notifications, IBusinessCalendarService calendars)
    {
        _context = context;
        _notifications = notifications;
        _calendars = calendars;
    }

    public Func<DateTime> UtcNow { get; set; } = () => DateTime.UtcNow;

    public async Task<bool> SendNextDueAsync(CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(UtcNow().AddHours(7));
        var oldest = today.AddDays(-OverdueLookbackDays);
        var horizon = today.AddDays(DueSoonHorizonDays);

        // Quá hạn trước, rồi sắp đến hạn; mỗi loại theo hạn sớm nhất.
        var overdue = await _context.EOfficeIncomingDocuments.AsNoTracking()
            .Where(d => d.Status == IncomingDocumentStatuses.InProgress && d.DueDate != null && d.DueDate < today && d.DueDate >= oldest)
            .Where(d => !_context.EOfficeIncomingDocumentReminders.Any(r =>
                r.DocumentId == d.Id && r.Kind == IncomingDueReminderKinds.Overdue && r.DueDate == d.DueDate))
            .OrderBy(d => d.DueDate)
            .Select(d => new Candidate(d.Id, d.LegalEntityId, d.DueDate!.Value))
            .FirstOrDefaultAsync(ct);
        if (overdue != null) return await SendAsync(overdue, IncomingDueReminderKinds.Overdue, ct);

        var soon = await _context.EOfficeIncomingDocuments.AsNoTracking()
            .Where(d => d.Status == IncomingDocumentStatuses.InProgress && d.DueDate != null && d.DueDate >= today && d.DueDate <= horizon)
            .Where(d => !_context.EOfficeIncomingDocumentReminders.Any(r =>
                r.DocumentId == d.Id && r.Kind == IncomingDueReminderKinds.DueSoon && r.DueDate == d.DueDate))
            .OrderBy(d => d.DueDate)
            .Select(d => new Candidate(d.Id, d.LegalEntityId, d.DueDate!.Value))
            .Take(BatchSize)
            .ToListAsync(ct);
        var calendars = new Dictionary<Guid, CalendarSnapshot>();
        foreach (var c in soon)
        {
            if (!calendars.TryGetValue(c.LegalEntityId, out var cal))
                calendars[c.LegalEntityId] = cal = await _calendars.ResolveAsync(c.LegalEntityId, null, null, ct);
            if (today >= PreviousWorkingDay(cal, c.DueDate)) return await SendAsync(c, IncomingDueReminderKinds.DueSoon, ct);
        }
        return false;
    }

    /// <summary>Ngày làm việc liền trước <paramref name="due"/> (ngày có giờ làm theo lịch). Không tìm thấy trong 30 ngày thì lấy ngày trước hạn.</summary>
    public static DateOnly PreviousWorkingDay(CalendarSnapshot cal, DateOnly due)
    {
        for (var d = due.AddDays(-1); d >= due.AddDays(-30); d = d.AddDays(-1))
            if (BusinessCalendarMath.IntervalsOn(cal, d).Count > 0) return d;
        return due.AddDays(-1);
    }

    private sealed record Candidate(Guid Id, Guid LegalEntityId, DateOnly DueDate);

    private async Task<bool> SendAsync(Candidate c, string kind, CancellationToken ct)
    {
        var doc = await _context.EOfficeIncomingDocuments.AsNoTracking().FirstAsync(d => d.Id == c.Id, ct);
        var active = await _context.EOfficeIncomingDocumentAssignments.AsNoTracking()
            .FirstOrDefaultAsync(a => a.DocumentId == c.Id && a.Status == IncomingAssignmentStatuses.Active, ct);
        var recipients = active == null ? new List<Guid>() : new[] { active.LeadUserId, active.AssignerUserId }.Distinct().ToList();

        _context.EOfficeIncomingDocumentReminders.Add(new EOfficeIncomingDocumentReminder(c.Id, kind, c.DueDate));
        if (recipients.Count > 0)
        {
            var confidential = doc.Confidentiality != DocumentConfidentialities.Normal;
            var code = kind == IncomingDueReminderKinds.Overdue ? IncomingDocumentNotificationCodes.Overdue : IncomingDocumentNotificationCodes.DueSoon;
            await _notifications.PublishAsync(new NotificationRequest
            {
                EventCode = code,
                RecipientUserIds = recipients,
                Model = new Dictionary<string, string?>
                {
                    ["documentId"] = doc.Id.ToString(),
                    ["documentText"] = $"số đến {doc.IncomingNumber}/{doc.Year} · {doc.Symbol}",
                    ["summary"] = confidential ? "Văn bản mật" : doc.Summary,
                    ["dueText"] = $" · Hạn {c.DueDate.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)}",
                },
                EntityType = "EOfficeIncomingDocument",
                EntityId = doc.Id,
                CorrelationKey = $"{code}:{doc.Id}:{c.DueDate:yyyyMMdd}",
            }, ct);
        }
        // PublishAsync tự lưu khi có thông báo; lưu lại cho trường hợp không ai nhận để không xét văn bản này lần nữa.
        await _context.SaveChangesAsync(ct);
        return true;
    }
}
