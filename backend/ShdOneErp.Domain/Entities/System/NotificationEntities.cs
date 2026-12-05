using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.System;

// FND-NTF (CRM Phase B — B1, DEC-15 / AS-B-02): thông báo nội bộ in-app + email. Migration 0091.

public static class NtfChannels
{
    public const string InApp = "InApp";
    public const string Email = "Email";
    public const string Digest = "Digest";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { InApp, Email, Digest };
}

public static class NtfSeverities
{
    public const string Info = "Info";
    public const string Warning = "Warning";
    public const string Critical = "Critical";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { Info, Warning, Critical };
}

/// <summary>Danh mục sự kiện thông báo (dữ liệu cấu hình). Nội dung dùng trường trộn <c>{{key}}</c> từ payload sự kiện.</summary>
public class NtfEventDefinition : BaseEntity
{
    public string Code { get; private set; } = string.Empty;
    public string Module { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string Severity { get; private set; } = NtfSeverities.Info;
    public bool IsMandatory { get; private set; }

    /// <summary>Danh sách kênh mặc định, phân tách dấu phẩy: InApp,Email,Digest.</summary>
    public string DefaultChannels { get; private set; } = NtfChannels.InApp;
    public string TitleTemplate { get; private set; } = string.Empty;
    public string BodyTemplate { get; private set; } = string.Empty;
    public string? DeepLinkTemplate { get; private set; }
    public int? EscalateAfterMinutes { get; private set; }
    public bool IsActive { get; private set; } = true;
    public Guid? UpdatedByUserId { get; private set; }

    private NtfEventDefinition() { }

    public NtfEventDefinition(string code, string module, string name, string severity, bool isMandatory, string defaultChannels,
        string titleTemplate, string bodyTemplate, string? deepLinkTemplate, int? escalateAfterMinutes)
    {
        Code = code.Trim().ToUpperInvariant();
        Module = module.Trim().ToUpperInvariant();
        Update(name, severity, isMandatory, defaultChannels, titleTemplate, bodyTemplate, deepLinkTemplate, escalateAfterMinutes, true, null);
    }

    public IReadOnlyList<string> Channels => DefaultChannels.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    public void Update(string name, string severity, bool isMandatory, string defaultChannels, string titleTemplate, string bodyTemplate,
        string? deepLinkTemplate, int? escalateAfterMinutes, bool isActive, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new BusinessRuleViolationException("NTF_INVALID_NAME", "Nhập tên sự kiện.");
        if (!NtfSeverities.All.Contains(severity)) throw new BusinessRuleViolationException("NTF_INVALID_SEVERITY", "Mức độ không hợp lệ.");
        var channels = defaultChannels.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (channels.Length == 0 || channels.Any(c => !NtfChannels.All.Contains(c)))
            throw new BusinessRuleViolationException("NTF_INVALID_CHANNEL", "Kênh mặc định phải thuộc InApp, Email, Digest.");
        if (string.IsNullOrWhiteSpace(titleTemplate)) throw new BusinessRuleViolationException("NTF_INVALID_TEMPLATE", "Nhập tiêu đề thông báo.");
        if (escalateAfterMinutes is <= 0) throw new BusinessRuleViolationException("NTF_INVALID_ESCALATION", "Thời gian leo thang phải lớn hơn 0.");
        Name = name.Trim();
        Severity = severity;
        IsMandatory = isMandatory;
        DefaultChannels = string.Join(',', channels.Distinct());
        TitleTemplate = titleTemplate.Trim();
        BodyTemplate = bodyTemplate?.Trim() ?? string.Empty;
        DeepLinkTemplate = string.IsNullOrWhiteSpace(deepLinkTemplate) ? null : deepLinkTemplate.Trim();
        EscalateAfterMinutes = escalateAfterMinutes;
        IsActive = isActive;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

/// <summary>Một thông báo trong hộp thư của một người dùng.</summary>
public class NtfNotification
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string EventCode { get; private set; } = string.Empty;
    public string Module { get; private set; } = string.Empty;
    public Guid RecipientUserId { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string Body { get; private set; } = string.Empty;
    public string? DeepLink { get; private set; }
    public string? EntityType { get; private set; }
    public Guid? EntityId { get; private set; }
    public string Severity { get; private set; } = NtfSeverities.Info;
    public bool IsRead { get; private set; }
    public DateTime? ReadAtUtc { get; private set; }
    public bool IsArchived { get; private set; }
    public string CorrelationKey { get; private set; } = string.Empty;
    public int EscalationLevel { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private NtfNotification() { }

    public NtfNotification(string eventCode, string module, Guid recipientUserId, string title, string body, string? deepLink,
        string? entityType, Guid? entityId, string severity, string correlationKey, int escalationLevel = 0)
    {
        EventCode = eventCode;
        Module = module;
        RecipientUserId = recipientUserId;
        Title = Clip(title, 300);
        Body = Clip(body, 2000);
        DeepLink = deepLink is null ? null : Clip(deepLink, 500);
        EntityType = entityType;
        EntityId = entityId;
        Severity = severity;
        CorrelationKey = Clip(correlationKey, 200);
        EscalationLevel = escalationLevel;
    }

    public void MarkRead()
    {
        if (IsRead) return;
        IsRead = true;
        ReadAtUtc = DateTime.UtcNow;
    }

    public void Archive()
    {
        IsArchived = true;
        MarkRead();
    }

    private static string Clip(string value, int max) => value.Length > max ? value[..max] : value;
}

/// <summary>Nhật ký gửi theo kênh.</summary>
public class NtfDelivery
{
    public static class Statuses
    {
        public const string Sent = "Sent";
        public const string Skipped = "Skipped";
        public const string Pending = "Pending";
        public const string Failed = "Failed";
    }

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid NotificationId { get; private set; }
    public string Channel { get; private set; } = NtfChannels.InApp;
    public string Status { get; private set; } = Statuses.Sent;
    public string? SkipReason { get; private set; }
    public Guid? EmailMessageId { get; private set; }
    public DateTime AttemptedAtUtc { get; private set; } = DateTime.UtcNow;

    private NtfDelivery() { }

    public NtfDelivery(Guid notificationId, string channel, string status, string? skipReason = null, Guid? emailMessageId = null)
    {
        NotificationId = notificationId;
        Channel = channel;
        Status = status;
        SkipReason = skipReason;
        EmailMessageId = emailMessageId;
    }

    /// <summary>B3: đã gửi qua email bản tin (kênh Digest, hoặc email hoãn vì giờ yên lặng).</summary>
    public void MarkSentInDigest()
    {
        Status = Statuses.Sent;
        SkipReason = SkipReason is null ? "Digest" : SkipReason + ";Digest";
        AttemptedAtUtc = DateTime.UtcNow;
    }
}

/// <summary>B3: nhật ký chạy một lần mỗi ngày (bản tin theo người, job quét hằng ngày) — khóa (RunKey, RunDate) chống chạy lặp.</summary>
public class NtfRun
{
    public string RunKey { get; private set; } = string.Empty;
    public DateTime RunDate { get; private set; }
    public DateTime ExecutedAtUtc { get; private set; } = DateTime.UtcNow;
    public int ItemCount { get; private set; }

    private NtfRun() { }

    public NtfRun(string runKey, DateOnly runDate, int itemCount)
    {
        RunKey = runKey.Length > 100 ? runKey[..100] : runKey;
        RunDate = runDate.ToDateTime(TimeOnly.MinValue);
        ItemCount = itemCount;
    }
}

/// <summary>Tùy chọn của người dùng theo (sự kiện × kênh). Không có dòng = theo mặc định của sự kiện.</summary>
public class NtfUserPreference
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid UserId { get; private set; }
    public string EventCode { get; private set; } = string.Empty;
    public string Channel { get; private set; } = NtfChannels.InApp;
    public bool IsEnabled { get; private set; }
    public DateTime UpdatedAtUtc { get; private set; } = DateTime.UtcNow;

    private NtfUserPreference() { }

    public NtfUserPreference(Guid userId, string eventCode, string channel, bool isEnabled)
    {
        UserId = userId;
        EventCode = eventCode;
        Channel = channel;
        IsEnabled = isEnabled;
    }

    public void Set(bool isEnabled)
    {
        IsEnabled = isEnabled;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}

/// <summary>Thiết lập thông báo của người dùng: giờ yên lặng, bản tin hằng ngày.</summary>
public class NtfUserSetting
{
    public Guid UserId { get; private set; }
    public TimeSpan? QuietHoursStart { get; private set; }
    public TimeSpan? QuietHoursEnd { get; private set; }
    public bool DigestEnabled { get; private set; } = true;
    public TimeSpan DigestTime { get; private set; } = TimeSpan.FromHours(8);
    public string? TimeZoneId { get; private set; }
    public DateTime UpdatedAtUtc { get; private set; } = DateTime.UtcNow;

    private NtfUserSetting() { }

    public NtfUserSetting(Guid userId) => UserId = userId;

    public void Update(TimeSpan? quietStart, TimeSpan? quietEnd, bool digestEnabled, TimeSpan digestTime, string? timeZoneId)
    {
        if ((quietStart is null) != (quietEnd is null))
            throw new BusinessRuleViolationException("NTF_INVALID_QUIET_HOURS", "Nhập đủ giờ bắt đầu và kết thúc giờ yên lặng.");
        QuietHoursStart = quietStart;
        QuietHoursEnd = quietEnd;
        DigestEnabled = digestEnabled;
        DigestTime = digestTime;
        TimeZoneId = string.IsNullOrWhiteSpace(timeZoneId) ? null : timeZoneId.Trim();
        UpdatedAtUtc = DateTime.UtcNow;
    }

    /// <summary>Giờ yên lặng có thể qua đêm (21:00–07:00).</summary>
    public bool IsQuiet(TimeSpan localTime) =>
        QuietHoursStart is { } s && QuietHoursEnd is { } e
        && (s <= e ? localTime >= s && localTime < e : localTime >= s || localTime < e);
}
