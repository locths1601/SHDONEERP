using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Common.Notifications;

// FND-NTF (CRM Phase B — B1). Nền tảng dùng chung: module nghiệp vụ tự phân giải người nhận (đã lọc GBAC) rồi gọi PublishAsync
// từ handler outbox (không gọi trong request — tránh ghi đôi).

public static class NotificationPermissions
{
    public const string Manage = "system.notification.manage";
}

public class NotificationOptions
{
    /// <summary>Địa chỉ frontend để dựng link trong email (cấu hình <c>App:FrontendBaseUrl</c>); trống thì email không có nút mở.</summary>
    public string? FrontendBaseUrl { get; set; }
}

public sealed class NotificationRequest
{
    public string EventCode { get; init; } = string.Empty;
    public IReadOnlyCollection<Guid> RecipientUserIds { get; init; } = Array.Empty<Guid>();

    /// <summary>Trường trộn cho tiêu đề / nội dung / link: {{key}}.</summary>
    public IReadOnlyDictionary<string, string?> Model { get; init; } = new Dictionary<string, string?>();
    public string? EntityType { get; init; }
    public Guid? EntityId { get; init; }

    /// <summary>Chống trùng: cùng (sự kiện, người nhận, khóa) chỉ tạo một thông báo (outbox xử lý lại không nhân đôi).</summary>
    public string CorrelationKey { get; init; } = string.Empty;
    public int EscalationLevel { get; init; }

    /// <summary>B3: phạm vi leo thang — sự kiện có EscalateAfterMinutes, thông báo chưa đọc sau N phút → gửi người có quyền này trong phạm vi.</summary>
    public NotificationEscalationScope? Escalation { get; init; }

    /// <summary>Nội dung đã dựng sẵn (leo thang dùng lại nội dung gốc) — bỏ qua mẫu của sự kiện.</summary>
    public string? TitleOverride { get; init; }
    public string? BodyOverride { get; init; }
    public string? DeepLinkOverride { get; init; }
}

public sealed record NotificationEscalationScope(string Permission, Guid LegalEntityId, Guid? BusinessUnitId, Guid? BranchId);

public interface INotificationService
{
    /// <summary>Tạo thông báo + gửi theo kênh (lưu ngay). Trả số thông báo mới.</summary>
    Task<int> PublishAsync(NotificationRequest request, CancellationToken ct = default);
}

/// <summary>Danh bạ người dùng theo quyền trong phạm vi (SP) — bộ chọn người nhận ScopePermission (AS-B-10).</summary>
public interface IUserScopeDirectory
{
    Task<IReadOnlyList<Guid>> GetUsersWithPermissionAsync(string permissionCode, Guid legalEntityId, Guid? businessUnitId, Guid? branchId, CancellationToken ct = default);
}

public static class NotificationTemplate
{
    private static readonly Regex Token = new(@"\{\{\s*([A-Za-z0-9_.]+)\s*\}\}", RegexOptions.Compiled);

    public static string Render(string template, IReadOnlyDictionary<string, string?> model) =>
        Token.Replace(template ?? string.Empty, m => model.TryGetValue(m.Groups[1].Value, out var v) ? v ?? string.Empty : string.Empty);
}

public class NotificationService : INotificationService
{
    private readonly IShdOneErpDbContext _context;
    private readonly IEmailQueue _email;
    private readonly NotificationOptions _options;
    private readonly Scheduling.ITimerService? _timers;

    public NotificationService(IShdOneErpDbContext context, IEmailQueue email, NotificationOptions? options = null, Scheduling.ITimerService? timers = null)
    {
        _context = context;
        _email = email;
        _options = options ?? new NotificationOptions();
        _timers = timers;
    }

    public async Task<int> PublishAsync(NotificationRequest request, CancellationToken ct = default)
    {
        var code = request.EventCode.Trim().ToUpperInvariant();
        var def = await _context.NtfEventDefinitions.AsNoTracking().FirstOrDefaultAsync(d => d.Code == code && d.IsActive, ct);
        if (def is null || request.RecipientUserIds.Count == 0) return 0;

        var recipients = request.RecipientUserIds.Distinct().ToList();
        var active = await _context.Users.AsNoTracking().Where(u => recipients.Contains(u.Id) && u.IsActive).Select(u => u.Id).ToListAsync(ct);
        var key = request.CorrelationKey ?? string.Empty;
        var already = await _context.NtfNotifications.AsNoTracking()
            .Where(n => n.EventCode == code && n.CorrelationKey == key && active.Contains(n.RecipientUserId))
            .Select(n => n.RecipientUserId).ToListAsync(ct);
        var targets = active.Except(already).ToList();
        if (targets.Count == 0) return 0;

        var prefs = await _context.NtfUserPreferences.AsNoTracking().Where(p => targets.Contains(p.UserId) && p.EventCode == code).ToListAsync(ct);
        var settings = await _context.NtfUserSettings.AsNoTracking().Where(s => targets.Contains(s.UserId)).ToListAsync(ct);

        var title = request.TitleOverride ?? NotificationTemplate.Render(def.TitleTemplate, request.Model);
        var body = request.BodyOverride ?? NotificationTemplate.Render(def.BodyTemplate, request.Model);
        var link = request.DeepLinkOverride ?? (def.DeepLinkTemplate is null ? null : NotificationTemplate.Render(def.DeepLinkTemplate, request.Model));
        var channels = def.Channels;

        foreach (var userId in targets)
        {
            var n = new NtfNotification(def.Code, def.Module, userId, title, body, link, request.EntityType, request.EntityId, def.Severity, key,
                request.EscalationLevel);
            _context.NtfNotifications.Add(n);
            // In-app: luôn vào hộp thư (tắt in-app chỉ áp cho sự kiện không bắt buộc)
            var inAppOn = def.IsMandatory || Enabled(prefs, userId, NtfChannels.InApp, channels.Contains(NtfChannels.InApp));
            if (!inAppOn) n.MarkRead();
            _context.NtfDeliveries.Add(new NtfDelivery(n.Id, NtfChannels.InApp, inAppOn ? NtfDelivery.Statuses.Sent : NtfDelivery.Statuses.Skipped,
                inAppOn ? null : "PreferenceOff"));

            var emailOn = Enabled(prefs, userId, NtfChannels.Email, channels.Contains(NtfChannels.Email)) || (def.IsMandatory && channels.Contains(NtfChannels.Email));
            if (channels.Contains(NtfChannels.Email) || prefs.Any(p => p.UserId == userId && p.Channel == NtfChannels.Email))
            {
                if (!emailOn)
                {
                    _context.NtfDeliveries.Add(new NtfDelivery(n.Id, NtfChannels.Email, NtfDelivery.Statuses.Skipped, "PreferenceOff"));
                }
                else if (IsQuietNow(settings.FirstOrDefault(s => s.UserId == userId)))
                {
                    // BR-CRM-037: giờ yên lặng chỉ hoãn email — đưa vào bản tin (B3)
                    _context.NtfDeliveries.Add(new NtfDelivery(n.Id, NtfChannels.Email, NtfDelivery.Statuses.Pending, "QuietHours"));
                }
                else
                {
                    var url = link is not null && !string.IsNullOrWhiteSpace(_options.FrontendBaseUrl) ? _options.FrontendBaseUrl!.TrimEnd('/') + link : null;
                    var html = EmailLayout.Wrap(title, $"<p>{EmailLayout.Encode(body)}</p>" + (url is null ? "" : EmailLayout.Button("Mở trong SHD OneERP", url)));
                    await _email.EnqueueToUserAsync(userId, new EmailContent(title, html, "Notification", request.EntityType, request.EntityId), ct);
                    _context.NtfDeliveries.Add(new NtfDelivery(n.Id, NtfChannels.Email, NtfDelivery.Statuses.Sent));
                }
            }

            // B3: kênh bản tin — chờ gom vào email bản tin hằng ngày của người nhận
            if (channels.Contains(NtfChannels.Digest))
                _context.NtfDeliveries.Add(new NtfDelivery(n.Id, NtfChannels.Digest, NtfDelivery.Statuses.Pending));

            // B3: leo thang khi chưa đọc (tối đa 1 cấp ở Phase B)
            if (_timers is not null && request.Escalation is { } esc && request.EscalationLevel == 0 && def.EscalateAfterMinutes is { } after && after > 0)
                await _timers.ScheduleAsync(NotificationEscalation.TimerType, "NtfNotification", n.Id, DateTime.UtcNow.AddMinutes(after),
                    new NotificationEscalationPayload(esc.Permission, esc.LegalEntityId, esc.BusinessUnitId, esc.BranchId, after), "escalate", ct);
        }

        await _context.SaveChangesAsync(ct);
        return targets.Count;
    }

    private static bool Enabled(List<NtfUserPreference> prefs, Guid userId, string channel, bool @default) =>
        prefs.FirstOrDefault(p => p.UserId == userId && p.Channel == channel)?.IsEnabled ?? @default;

    private static bool IsQuietNow(NtfUserSetting? s)
    {
        if (s is null) return false;
        var tz = Scheduling.CalendarSnapshot.ResolveTimeZone(s.TimeZoneId ?? "SE Asia Standard Time");
        return s.IsQuiet(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz).TimeOfDay);
    }
}

// ---------------------------------------------------------------- hộp thư (người dùng hiện tại)

public class NotificationItemDto
{
    public Guid Id { get; set; }
    public string EventCode { get; set; } = string.Empty;
    public string Module { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public string? DeepLink { get; set; }
    public string? EntityType { get; set; }
    public Guid? EntityId { get; set; }
    public string Severity { get; set; } = NtfSeverities.Info;
    public bool IsRead { get; set; }
    public bool IsArchived { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? ReadAtUtc { get; set; }
}

public class NotificationQuery
{
    public bool UnreadOnly { get; set; }
    public bool Archived { get; set; }
    public string? Module { get; set; }
    public string? Severity { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class NotificationCountsDto
{
    public int Unread { get; set; }
    public int UnreadCritical { get; set; }
}

public class NotificationPreferenceRowDto
{
    public string EventCode { get; set; } = string.Empty;
    public string Module { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Severity { get; set; } = NtfSeverities.Info;
    public bool IsMandatory { get; set; }
    public string DefaultChannels { get; set; } = NtfChannels.InApp;
    public bool? InApp { get; set; }
    public bool? Email { get; set; }
}

public class NotificationPreferencesDto
{
    public List<NotificationPreferenceRowDto> Events { get; set; } = new();
    public string? QuietHoursStart { get; set; }
    public string? QuietHoursEnd { get; set; }
    public bool DigestEnabled { get; set; } = true;
    public string DigestTime { get; set; } = "08:00";
}

public class SaveNotificationPreferencesRequest
{
    public List<NotificationPreferenceRowDto> Events { get; set; } = new();
    public string? QuietHoursStart { get; set; }
    public string? QuietHoursEnd { get; set; }
    public bool DigestEnabled { get; set; } = true;
    public string DigestTime { get; set; } = "08:00";
}

public class NotificationEventDefinitionDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Module { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Severity { get; set; } = NtfSeverities.Info;
    public bool IsMandatory { get; set; }
    public string DefaultChannels { get; set; } = NtfChannels.InApp;
    public string TitleTemplate { get; set; } = string.Empty;
    public string BodyTemplate { get; set; } = string.Empty;
    public string? DeepLinkTemplate { get; set; }
    public int? EscalateAfterMinutes { get; set; }
    public bool IsActive { get; set; }
    public int SentLast7Days { get; set; }
    public string? RowVersion { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }
}

public interface INotificationReadService
{
    Task<PagedResult<NotificationItemDto>> GetMineAsync(NotificationQuery query, CancellationToken ct = default);
    Task<NotificationCountsDto> GetCountsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<NotificationEventDefinitionDto>> GetEventDefinitionsAsync(CancellationToken ct = default);
}

public interface INotificationInboxService
{
    Task<Result> MarkReadAsync(Guid id, CancellationToken ct = default);
    Task<Result<int>> MarkAllReadAsync(string? module, CancellationToken ct = default);
    Task<Result> ArchiveAsync(Guid id, CancellationToken ct = default);
    Task<Result<NotificationPreferencesDto>> GetPreferencesAsync(CancellationToken ct = default);
    Task<Result<NotificationPreferencesDto>> SavePreferencesAsync(SaveNotificationPreferencesRequest request, CancellationToken ct = default);
    Task<Result> UpdateEventDefinitionAsync(string code, NotificationEventDefinitionDto request, CancellationToken ct = default);
}

public class NotificationInboxService : INotificationInboxService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public NotificationInboxService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    public async Task<Result> MarkReadAsync(Guid id, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } uid) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var n = await _context.NtfNotifications.FirstOrDefaultAsync(x => x.Id == id && x.RecipientUserId == uid, ct);
        if (n is null) return Result.Fail("NOT_FOUND", "Không tìm thấy thông báo.");
        n.MarkRead();
        await _context.SaveChangesAsync(ct);
        return Result.Ok();
    }

    public async Task<Result<int>> MarkAllReadAsync(string? module, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } uid) return Result<int>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var mod = string.IsNullOrWhiteSpace(module) ? null : module.Trim().ToUpperInvariant();
        var unread = await _context.NtfNotifications.Where(x => x.RecipientUserId == uid && !x.IsRead && (mod == null || x.Module == mod)).ToListAsync(ct);
        foreach (var n in unread) n.MarkRead();
        await _context.SaveChangesAsync(ct);
        return Result<int>.Ok(unread.Count, $"Đã đánh dấu {unread.Count} thông báo là đã đọc.");
    }

    public async Task<Result> ArchiveAsync(Guid id, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } uid) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var n = await _context.NtfNotifications.FirstOrDefaultAsync(x => x.Id == id && x.RecipientUserId == uid, ct);
        if (n is null) return Result.Fail("NOT_FOUND", "Không tìm thấy thông báo.");
        n.Archive();
        await _context.SaveChangesAsync(ct);
        return Result.Ok();
    }

    public async Task<Result<NotificationPreferencesDto>> GetPreferencesAsync(CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } uid) return Result<NotificationPreferencesDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var defs = await _context.NtfEventDefinitions.AsNoTracking().Where(d => d.IsActive).OrderBy(d => d.Module).ThenBy(d => d.Code).ToListAsync(ct);
        var prefs = await _context.NtfUserPreferences.AsNoTracking().Where(p => p.UserId == uid).ToListAsync(ct);
        var setting = await _context.NtfUserSettings.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == uid, ct);
        return Result<NotificationPreferencesDto>.Ok(new NotificationPreferencesDto
        {
            Events = defs.Select(d => new NotificationPreferenceRowDto
            {
                EventCode = d.Code, Module = d.Module, Name = d.Name, Severity = d.Severity, IsMandatory = d.IsMandatory, DefaultChannels = d.DefaultChannels,
                InApp = prefs.FirstOrDefault(p => p.EventCode == d.Code && p.Channel == NtfChannels.InApp)?.IsEnabled,
                Email = prefs.FirstOrDefault(p => p.EventCode == d.Code && p.Channel == NtfChannels.Email)?.IsEnabled
            }).ToList(),
            QuietHoursStart = setting?.QuietHoursStart?.ToString(@"hh\:mm"),
            QuietHoursEnd = setting?.QuietHoursEnd?.ToString(@"hh\:mm"),
            DigestEnabled = setting?.DigestEnabled ?? true,
            DigestTime = (setting?.DigestTime ?? TimeSpan.FromHours(8)).ToString(@"hh\:mm")
        });
    }

    public async Task<Result<NotificationPreferencesDto>> SavePreferencesAsync(SaveNotificationPreferencesRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } uid) return Result<NotificationPreferencesDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var defs = await _context.NtfEventDefinitions.AsNoTracking().ToDictionaryAsync(d => d.Code, ct);
        foreach (var row in request.Events)
        {
            if (!defs.TryGetValue(row.EventCode, out var def))
                return Result<NotificationPreferencesDto>.Fail("VALIDATION_ERROR", $"Sự kiện {row.EventCode} không tồn tại.");
            if (def.IsMandatory && (row.InApp == false || row.Email == false && def.Channels.Contains(NtfChannels.Email)))
                return Result<NotificationPreferencesDto>.Fail("NTF_MANDATORY", $"\"{def.Name}\" là thông báo bắt buộc, không tắt được.");
        }

        TimeSpan? qs = null, qe = null;
        if (!string.IsNullOrWhiteSpace(request.QuietHoursStart) || !string.IsNullOrWhiteSpace(request.QuietHoursEnd))
        {
            if (!TimeSpan.TryParse(request.QuietHoursStart, out var s) || !TimeSpan.TryParse(request.QuietHoursEnd, out var e))
                return Result<NotificationPreferencesDto>.Fail("VALIDATION_ERROR", "Giờ yên lặng không hợp lệ (HH:mm).");
            qs = s; qe = e;
        }
        if (!TimeSpan.TryParse(request.DigestTime, out var digest))
            return Result<NotificationPreferencesDto>.Fail("VALIDATION_ERROR", "Giờ bản tin không hợp lệ (HH:mm).");

        var existing = await _context.NtfUserPreferences.Where(p => p.UserId == uid).ToListAsync(ct);
        foreach (var row in request.Events)
            foreach (var (channel, value) in new[] { (NtfChannels.InApp, row.InApp), (NtfChannels.Email, row.Email) })
            {
                var hit = existing.FirstOrDefault(p => p.EventCode == row.EventCode && p.Channel == channel);
                if (value is null)
                {
                    if (hit is not null) _context.NtfUserPreferences.Remove(hit);
                }
                else if (hit is null) _context.NtfUserPreferences.Add(new NtfUserPreference(uid, row.EventCode, channel, value.Value));
                else hit.Set(value.Value);
            }

        var setting = await _context.NtfUserSettings.FirstOrDefaultAsync(s => s.UserId == uid, ct);
        if (setting is null) _context.NtfUserSettings.Add(setting = new NtfUserSetting(uid));
        try
        {
            setting.Update(qs, qe, request.DigestEnabled, digest, null);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<NotificationPreferencesDto>.Fail("VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return await GetPreferencesAsync(ct);
    }

    public async Task<Result> UpdateEventDefinitionAsync(string code, NotificationEventDefinitionDto request, CancellationToken ct = default)
    {
        if (!_currentUser.IsAdmin && (_currentUser.UserId is not { } uid || !await _permissions.HasAnyScopePermissionAsync(uid, NotificationPermissions.Manage, ct)))
            return Result.Fail("FORBIDDEN", "Cần quyền system.notification.manage.");
        var def = await _context.NtfEventDefinitions.FirstOrDefaultAsync(d => d.Code == code, ct);
        if (def is null) return Result.Fail("NOT_FOUND", "Không tìm thấy sự kiện.");
        if (!string.IsNullOrWhiteSpace(request.RowVersion))
        {
            try
            {
                if (!def.RowVersion.SequenceEqual(Convert.FromBase64String(request.RowVersion)))
                    return Result.Fail("CONCURRENCY_CONFLICT", "Sự kiện đã bị người khác sửa, vui lòng tải lại.");
            }
            catch (FormatException) { return Result.Fail("VALIDATION_ERROR", "RowVersion không hợp lệ."); }
        }
        try
        {
            def.Update(request.Name, request.Severity, request.IsMandatory, request.DefaultChannels, request.TitleTemplate, request.BodyTemplate,
                request.DeepLinkTemplate, request.EscalateAfterMinutes, request.IsActive, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail("VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã lưu sự kiện thông báo.");
    }
}
