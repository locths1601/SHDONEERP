using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Common.Notifications;

// FND-NTF (CRM Phase B — B3): leo thang khi chưa đọc, bản tin hằng ngày, job quét hằng ngày, nhật ký gửi.

public sealed record NotificationEscalationPayload(string Permission, Guid LegalEntityId, Guid? BusinessUnitId, Guid? BranchId, int AfterMinutes);

/// <summary>
/// Hẹn giờ <see cref="TimerType"/> đặt khi tạo thông báo cấp 0 của sự kiện có EscalateAfterMinutes. Đến hạn mà người nhận chưa đọc
/// (và chưa lưu trữ) → gửi lại nội dung cho người có quyền leo thang trong phạm vi, cấp 1 (tối đa 1 cấp ở Phase B).
/// </summary>
public sealed class NotificationEscalation : ITimerHandler
{
    public const string TimerType = "NTF_ESCALATE";

    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;
    private readonly IUserScopeDirectory _directory;

    public NotificationEscalation(IShdOneErpDbContext context, INotificationService notifications, IUserScopeDirectory directory)
    {
        _context = context;
        _notifications = notifications;
        _directory = directory;
    }

    string ITimerHandler.TimerType => TimerType;

    public async Task HandleAsync(SysTimer timer, CancellationToken ct)
    {
        var n = await _context.NtfNotifications.AsNoTracking().FirstOrDefaultAsync(x => x.Id == timer.EntityId, ct);
        if (n is null || n.IsRead || n.IsArchived || n.EscalationLevel > 0) return;
        var payload = timer.PayloadJson is null ? null : JsonSerializer.Deserialize<NotificationEscalationPayload>(timer.PayloadJson);
        if (payload is null) return;

        var alreadyNotified = await _context.NtfNotifications.AsNoTracking()
            .Where(x => x.EventCode == n.EventCode && x.CorrelationKey == n.CorrelationKey).Select(x => x.RecipientUserId).ToListAsync(ct);
        var targets = (await _directory.GetUsersWithPermissionAsync(payload.Permission, payload.LegalEntityId, payload.BusinessUnitId, payload.BranchId, ct))
            .Except(alreadyNotified).ToList();
        if (targets.Count == 0) return;

        var name = await _context.Users.AsNoTracking().Where(u => u.Id == n.RecipientUserId).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Người nhận";
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = n.EventCode,
            RecipientUserIds = targets,
            TitleOverride = "Leo thang: " + n.Title,
            BodyOverride = $"{name} chưa xem sau {payload.AfterMinutes} phút. {n.Body}",
            DeepLinkOverride = n.DeepLink,
            EntityType = n.EntityType,
            EntityId = n.EntityId,
            CorrelationKey = "esc:" + n.CorrelationKey,
            EscalationLevel = 1
        }, ct);
    }
}

/// <summary>Job chạy một lần mỗi ngày (giờ Việt Nam) trước giờ bản tin — ví dụ quét cơ hội "rotting", hạn kỳ nhập học.</summary>
public interface IDailyNotificationJob
{
    string Code { get; }

    /// <summary>Giờ chạy (giờ địa phương Việt Nam), ví dụ 07:30 để kịp vào bản tin 08:00.</summary>
    TimeSpan LocalRunTime { get; }

    /// <summary>Trả số thông báo tạo ra.</summary>
    Task<int> RunAsync(DateTime nowUtc, CancellationToken ct);
}

public interface INotificationDigestService
{
    /// <summary>Chạy job hằng ngày đến giờ + gửi bản tin cho người đến giờ bản tin. Trả số email bản tin đã xếp hàng.</summary>
    Task<int> RunDueAsync(DateTime nowUtc, CancellationToken ct = default);
}

public class NotificationDigestService : INotificationDigestService
{
    public const string DefaultTimeZone = "SE Asia Standard Time";
    private const int MaxItems = 50;

    private readonly IShdOneErpDbContext _context;
    private readonly IEmailQueue _email;
    private readonly IEnumerable<IDailyNotificationJob> _jobs;
    private readonly NotificationOptions _options;

    public NotificationDigestService(IShdOneErpDbContext context, IEmailQueue email, IEnumerable<IDailyNotificationJob> jobs, NotificationOptions? options = null)
    {
        _context = context;
        _email = email;
        _jobs = jobs;
        _options = options ?? new NotificationOptions();
    }

    public async Task<int> RunDueAsync(DateTime nowUtc, CancellationToken ct = default)
    {
        await RunDailyJobsAsync(nowUtc, ct);

        var users = await _context.Users.AsNoTracking().Where(u => u.IsActive).Select(u => u.Id).ToListAsync(ct);
        var settings = await _context.NtfUserSettings.AsNoTracking().ToDictionaryAsync(s => s.UserId, ct);
        var sent = 0;
        foreach (var userId in users)
        {
            settings.TryGetValue(userId, out var s);
            if (s is { DigestEnabled: false }) continue;
            var tz = CalendarSnapshot.ResolveTimeZone(s?.TimeZoneId ?? DefaultTimeZone);
            var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc), tz);
            if (local.TimeOfDay < (s?.DigestTime ?? TimeSpan.FromHours(8))) continue;
            var key = $"DIGEST:{userId:N}";
            var date = DateOnly.FromDateTime(local);
            var runDate = date.ToDateTime(TimeOnly.MinValue);
            if (await _context.NtfRuns.AnyAsync(r => r.RunKey == key && r.RunDate == runDate, ct)) continue;

            var count = await BuildAndSendAsync(userId, nowUtc, date, ct);
            _context.NtfRuns.Add(new NtfRun(key, date, count));
            await _context.SaveChangesAsync(ct);
            if (count > 0) sent++;
        }
        return sent;
    }

    private async Task RunDailyJobsAsync(DateTime nowUtc, CancellationToken ct)
    {
        var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc), CalendarSnapshot.ResolveTimeZone(DefaultTimeZone));
        var date = DateOnly.FromDateTime(local);
        var runDate = date.ToDateTime(TimeOnly.MinValue);
        foreach (var job in _jobs)
        {
            if (local.TimeOfDay < job.LocalRunTime) continue;
            var key = $"JOB:{job.Code}";
            if (await _context.NtfRuns.AnyAsync(r => r.RunKey == key && r.RunDate == runDate, ct)) continue;
            var created = await job.RunAsync(nowUtc, ct);
            _context.NtfRuns.Add(new NtfRun(key, date, created));
            await _context.SaveChangesAsync(ct);
        }
    }

    /// <summary>
    /// Nội dung bản tin: thông báo có kênh Bản tin đang chờ, email bị hoãn vì giờ yên lặng, và thông báo chưa đọc trong 24 giờ qua.
    /// Trả số mục (0 = không gửi).
    /// </summary>
    private async Task<int> BuildAndSendAsync(Guid userId, DateTime nowUtc, DateOnly date, CancellationToken ct)
    {
        var pending = await (from d in _context.NtfDeliveries
                             join n in _context.NtfNotifications on d.NotificationId equals n.Id
                             where n.RecipientUserId == userId && d.Status == NtfDelivery.Statuses.Pending
                                   && (d.Channel == NtfChannels.Digest || (d.Channel == NtfChannels.Email && d.SkipReason == "QuietHours"))
                             select d).ToListAsync(ct);
        var pendingIds = pending.Select(d => d.NotificationId).Distinct().ToList();
        var since = nowUtc.AddHours(-24);
        var items = await _context.NtfNotifications.AsNoTracking()
            .Where(n => n.RecipientUserId == userId && !n.IsArchived && (pendingIds.Contains(n.Id) || (!n.IsRead && n.CreatedAtUtc >= since)))
            .OrderByDescending(n => n.Severity == NtfSeverities.Critical).ThenByDescending(n => n.Severity == NtfSeverities.Warning)
            .ThenByDescending(n => n.CreatedAtUtc)
            .ToListAsync(ct);
        if (items.Count == 0) return 0;

        var html = new StringBuilder();
        html.Append($"<p>Bạn có <strong>{items.Count}</strong> mục cần chú ý trong 24 giờ qua.</p>");
        foreach (var group in items.Take(MaxItems).GroupBy(n => n.Module))
        {
            html.Append($"<h3 style=\"margin:16px 0 4px;font-size:14px\">{EmailLayout.Encode(group.Key)}</h3><ul style=\"padding-left:18px;margin:0\">");
            foreach (var n in group)
            {
                var url = n.DeepLink is not null && !string.IsNullOrWhiteSpace(_options.FrontendBaseUrl) ? _options.FrontendBaseUrl!.TrimEnd('/') + n.DeepLink : null;
                var title = url is null ? EmailLayout.Encode(n.Title) : $"<a href=\"{EmailLayout.Encode(url)}\">{EmailLayout.Encode(n.Title)}</a>";
                var tag = n.Severity == NtfSeverities.Critical ? " <span style=\"color:#b91c1c\">[Khẩn]</span>" : "";
                html.Append($"<li style=\"margin:4px 0\">{title}{tag}<br/><span style=\"color:#555\">{EmailLayout.Encode(n.Body)}</span></li>");
            }
            html.Append("</ul>");
        }
        if (items.Count > MaxItems) html.Append($"<p>… và {items.Count - MaxItems} mục khác.</p>");
        if (!string.IsNullOrWhiteSpace(_options.FrontendBaseUrl))
            html.Append(EmailLayout.Button("Mở hộp thông báo", _options.FrontendBaseUrl!.TrimEnd('/') + "/notifications"));

        var subject = $"Bản tin SHD OneERP {date:dd/MM/yyyy} — {items.Count} mục";
        await _email.EnqueueToUserAsync(userId, new EmailContent(subject, EmailLayout.Wrap(subject, html.ToString()), "NotificationDigest"), ct);

        foreach (var d in pending) d.MarkSentInDigest();
        var logged = pending.Where(d => d.Channel == NtfChannels.Digest).Select(d => d.NotificationId).ToHashSet();
        foreach (var n in items.Where(n => !logged.Contains(n.Id)))
            _context.NtfDeliveries.Add(new NtfDelivery(n.Id, NtfChannels.Digest, NtfDelivery.Statuses.Sent, "Digest"));
        return items.Count;
    }
}

// ---------------------------------------------------------------- nhật ký gửi (SCR-SYS-NTF)

public class NotificationDeliveryQuery
{
    public string? EventCode { get; set; }
    public string? Channel { get; set; }
    public string? Status { get; set; }
    public string? SearchTerm { get; set; }
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 50;
}

public class NotificationDeliveryDto
{
    public Guid Id { get; set; }
    public Guid NotificationId { get; set; }
    public string EventCode { get; set; } = string.Empty;
    public string? EventName { get; set; }
    public string Title { get; set; } = string.Empty;
    public Guid RecipientUserId { get; set; }
    public string? RecipientName { get; set; }
    public string Channel { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string? SkipReason { get; set; }
    public int EscalationLevel { get; set; }
    public bool IsRead { get; set; }
    public DateTime AttemptedAtUtc { get; set; }
}

public interface INotificationDeliveryReadService
{
    Task<PagedResult<NotificationDeliveryDto>> GetDeliveriesAsync(NotificationDeliveryQuery query, CancellationToken ct = default);
}
