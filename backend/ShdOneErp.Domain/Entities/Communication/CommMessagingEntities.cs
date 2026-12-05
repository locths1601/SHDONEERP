using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Communication;

// CRM Phase B — B5 (FEAT-17): Communication Hub — tin gửi / nhận, nhật ký sự kiện gửi, hội thoại OA, quota, hủy đăng ký.

public static class CommMessageStatuses
{
    public const string Queued = "Queued";
    public const string Sending = "Sending";
    public const string Sent = "Sent";
    public const string Delivered = "Delivered";
    public const string Read = "Read";
    public const string Failed = "Failed";
    public const string Blocked = "Blocked";
    public const string Received = "Received";
}

public static class CommBlockReasons
{
    public const string NoAddress = "NO_ADDRESS";
    public const string TemplateNotApproved = "TEMPLATE_NOT_APPROVED";
    public const string NoConsent = "NO_CONSENT";
    public const string Withdrawn = "WITHDRAWN";
    public const string WindowClosed = "WINDOW_CLOSED";
    public const string Quota = "QUOTA";
    public const string NoSender = "NO_SENDER";
}

public static class CommMessageEventTypes
{
    public const string Queued = "Queued";
    public const string Sent = "Sent";
    public const string Delivered = "Delivered";
    public const string Read = "Read";
    public const string Failed = "Failed";
    public const string Retry = "Retry";
    public const string FallbackTriggered = "FallbackTriggered";
    public const string Blocked = "Blocked";
    public const string Received = "Received";
}

/// <summary>Một tin gửi đi / nhận về. Nội dung đã render lưu nguyên văn tại thời điểm gửi (BR-CRM-040).</summary>
public class CommMessage : BaseEntity
{
    public const int MaxAttempts = 3;

    public string Direction { get; private set; } = "Out";
    public string Channel { get; private set; } = CommChannels.Email;
    public string? BrandCode { get; private set; }
    public Guid? TemplateId { get; private set; }
    public Guid? TemplateVersionId { get; private set; }
    public string MessageClass { get; private set; } = CommMessageClasses.CustomerCare;
    public Guid? SenderIdentityId { get; private set; }
    public Guid? ContactPointId { get; private set; }
    public Guid? ParticipantId { get; private set; }
    public string ToAddress { get; private set; } = string.Empty;
    public string? ToName { get; private set; }
    public string? RenderedSubject { get; private set; }
    public string RenderedBody { get; private set; } = string.Empty;
    public string? RelatedEntityType { get; private set; }
    public Guid? RelatedEntityId { get; private set; }
    public Guid? LeadId { get; private set; }
    public Guid? BusinessUnitId { get; private set; }
    public Guid? SenderUserId { get; private set; }
    public string Status { get; private set; } = CommMessageStatuses.Queued;
    public string? BlockReason { get; private set; }
    public string? ConsentCheckJson { get; private set; }
    public Guid? ParentMessageId { get; private set; }
    public Guid? ConversationId { get; private set; }
    public string? ProviderMessageId { get; private set; }
    public string? ErrorCode { get; private set; }
    public string? ErrorMessage { get; private set; }
    public int Attempts { get; private set; }
    public DateTime? NextAttemptAtUtc { get; private set; }
    public DateTime QueuedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? SentAtUtc { get; private set; }
    public DateTime? DeliveredAtUtc { get; private set; }
    public DateTime? ReadAtUtc { get; private set; }

    private CommMessage() { }

    public static CommMessage Outbound(string channel, string? brandCode, string messageClass, Guid? templateId, Guid? templateVersionId,
        Guid? senderIdentityId, Guid? contactPointId, Guid? participantId, string toAddress, string? toName, string? subject, string body,
        string? relatedEntityType, Guid? relatedEntityId, Guid? leadId, Guid? businessUnitId, Guid? senderUserId, Guid? parentMessageId,
        Guid? conversationId) => new()
    {
        Direction = "Out", Channel = channel, BrandCode = brandCode, MessageClass = messageClass, TemplateId = templateId,
        TemplateVersionId = templateVersionId, SenderIdentityId = senderIdentityId, ContactPointId = contactPointId, ParticipantId = participantId,
        ToAddress = toAddress ?? string.Empty, ToName = toName, RenderedSubject = subject, RenderedBody = body ?? string.Empty,
        RelatedEntityType = relatedEntityType, RelatedEntityId = relatedEntityId, LeadId = leadId, BusinessUnitId = businessUnitId,
        SenderUserId = senderUserId, ParentMessageId = parentMessageId, ConversationId = conversationId, NextAttemptAtUtc = DateTime.UtcNow
    };

    public static CommMessage Inbound(string channel, string? brandCode, string fromAddress, string? fromName, string body, Guid? leadId,
        Guid? businessUnitId, Guid conversationId, string? providerMessageId) => new()
    {
        Direction = "In", Channel = channel, BrandCode = brandCode, ToAddress = fromAddress, ToName = fromName, RenderedBody = body ?? string.Empty,
        LeadId = leadId, BusinessUnitId = businessUnitId, ConversationId = conversationId, ProviderMessageId = providerMessageId,
        Status = CommMessageStatuses.Received, RelatedEntityType = leadId is null ? null : "CrmLead", RelatedEntityId = leadId,
        MessageClass = CommMessageClasses.CustomerCare, NextAttemptAtUtc = null
    };

    public void SetConsentCheck(string json) => ConsentCheckJson = json;

    public void Block(string reason)
    {
        Status = CommMessageStatuses.Blocked;
        BlockReason = reason;
        NextAttemptAtUtc = null;
    }

    public void MarkSending()
    {
        Status = CommMessageStatuses.Sending;
        Attempts++;
    }

    public void MarkSent(string? providerMessageId)
    {
        Status = CommMessageStatuses.Sent;
        ProviderMessageId = providerMessageId;
        SentAtUtc = DateTime.UtcNow;
        NextAttemptAtUtc = null;
        ErrorCode = null;
        ErrorMessage = null;
    }

    /// <summary>Lỗi tạm thời → xếp lại (tối đa <see cref="MaxAttempts"/> lần); lỗi vĩnh viễn → Failed.</summary>
    public bool MarkAttemptFailed(string? errorCode, string? errorMessage, bool transient)
    {
        ErrorCode = errorCode;
        ErrorMessage = errorMessage is { Length: > 1000 } ? errorMessage[..1000] : errorMessage;
        if (transient && Attempts < MaxAttempts)
        {
            Status = CommMessageStatuses.Queued;
            NextAttemptAtUtc = DateTime.UtcNow.AddMinutes(Math.Pow(2, Attempts));
            return false;
        }
        Status = CommMessageStatuses.Failed;
        NextAttemptAtUtc = null;
        return true;
    }

    /// <summary>Trạng thái từ webhook — chỉ tiến lên (Sent → Delivered → Read); Failed từ nhà cung cấp sau khi Sent.</summary>
    public bool ApplyProviderStatus(string eventType, string? errorCode, string? errorMessage, DateTime atUtc)
    {
        switch (eventType)
        {
            case CommMessageEventTypes.Delivered when Status is CommMessageStatuses.Sent:
                Status = CommMessageStatuses.Delivered;
                DeliveredAtUtc = atUtc;
                return true;
            case CommMessageEventTypes.Read when Status is CommMessageStatuses.Sent or CommMessageStatuses.Delivered:
                Status = CommMessageStatuses.Read;
                DeliveredAtUtc ??= atUtc;
                ReadAtUtc = atUtc;
                return true;
            case CommMessageEventTypes.Failed when Status is CommMessageStatuses.Sent or CommMessageStatuses.Sending or CommMessageStatuses.Queued:
                Status = CommMessageStatuses.Failed;
                ErrorCode = errorCode;
                ErrorMessage = errorMessage;
                return true;
            default:
                return false;
        }
    }

    public void AttachConversation(Guid conversationId) => ConversationId = conversationId;

    public void AssignLead(Guid leadId, Guid? businessUnitId)
    {
        LeadId = leadId;
        BusinessUnitId ??= businessUnitId;
        RelatedEntityType ??= "CrmLead";
        RelatedEntityId ??= leadId;
    }
}

/// <summary>Nhật ký sự kiện gửi — chỉ ghi thêm (BR-CRM-040).</summary>
public class CommMessageEvent
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid MessageId { get; private set; }
    public string EventType { get; private set; } = string.Empty;
    public string? PayloadJson { get; private set; }
    public DateTime OccurredAtUtc { get; private set; } = DateTime.UtcNow;

    private CommMessageEvent() { }

    public CommMessageEvent(Guid messageId, string eventType, string? payloadJson = null, DateTime? occurredAtUtc = null)
    {
        MessageId = messageId;
        EventType = eventType;
        PayloadJson = payloadJson is { Length: > 4000 } ? payloadJson[..4000] : payloadJson;
        if (occurredAtUtc is { } at) OccurredAtUtc = at;
    }
}

/// <summary>Hội thoại Zalo OA với một người dùng Zalo (cửa sổ tương tác tính từ LastInboundAtUtc).</summary>
public class CommConversation
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string Channel { get; private set; } = CommChannels.ZaloOa;
    public string BrandCode { get; private set; } = string.Empty;
    public string ExternalUserId { get; private set; } = string.Empty;
    public string? DisplayName { get; private set; }
    public Guid? ContactPointId { get; private set; }
    public Guid? LeadId { get; private set; }
    public Guid? BusinessUnitId { get; private set; }
    public Guid? AssignedToUserId { get; private set; }
    public DateTime? LastInboundAtUtc { get; private set; }
    public DateTime? LastOutboundAtUtc { get; private set; }
    public int UnreadCount { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private CommConversation() { }

    public CommConversation(string channel, string brandCode, string externalUserId, string? displayName)
    {
        Channel = channel;
        BrandCode = brandCode;
        ExternalUserId = externalUserId;
        DisplayName = displayName;
    }

    public void RecordInbound(DateTime atUtc, string? displayName)
    {
        LastInboundAtUtc = atUtc;
        UnreadCount++;
        if (!string.IsNullOrWhiteSpace(displayName)) DisplayName = displayName;
    }

    public void RecordOutbound(DateTime atUtc) => LastOutboundAtUtc = atUtc;

    public void MarkRead() => UnreadCount = 0;

    public void Link(Guid? contactPointId, Guid leadId, Guid? businessUnitId, Guid? assignedToUserId)
    {
        ContactPointId = contactPointId ?? ContactPointId;
        LeadId = leadId;
        BusinessUnitId = businessUnitId;
        AssignedToUserId = assignedToUserId;
    }

    public bool IsWindowOpen(DateTime nowUtc, TimeSpan window) => LastInboundAtUtc is { } last && nowUtc - last <= window;
}

/// <summary>Ánh xạ định danh ngoài (ZaloUserId) ↔ điểm liên lạc (SĐT).</summary>
public class CommExternalIdentity
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string Channel { get; private set; } = CommChannels.ZaloOa;
    public string BrandCode { get; private set; } = string.Empty;
    public string ExternalUserId { get; private set; } = string.Empty;
    public Guid? ContactPointId { get; private set; }
    public string? PhoneE164 { get; private set; }
    public DateTime? VerifiedAtUtc { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private CommExternalIdentity() { }

    public CommExternalIdentity(string channel, string brandCode, string externalUserId, Guid? contactPointId, string? phoneE164, bool verified)
    {
        Channel = channel;
        BrandCode = brandCode;
        ExternalUserId = externalUserId;
        ContactPointId = contactPointId;
        PhoneE164 = phoneE164;
        if (verified) VerifiedAtUtc = DateTime.UtcNow;
    }

    public void LinkPhone(Guid? contactPointId, string phoneE164)
    {
        ContactPointId = contactPointId;
        PhoneE164 = phoneE164;
        VerifiedAtUtc ??= DateTime.UtcNow;
    }
}

/// <summary>Quota gửi theo khối × kênh × ngày (giờ VN). BusinessUnitId null = mặc định toàn hệ thống.</summary>
public class CommQuota : BaseEntity
{
    public Guid? BusinessUnitId { get; private set; }
    public string Channel { get; private set; } = CommChannels.Sms;
    public int DailyLimit { get; private set; }
    public int WarnPercent { get; private set; } = 80;
    public Guid? UpdatedByUserId { get; private set; }

    private CommQuota() { }

    public CommQuota(Guid? businessUnitId, string channel, int dailyLimit, int warnPercent, Guid? actorUserId)
    {
        if (!CommChannels.All.Contains(channel))
            throw new BusinessRuleViolationException("COMM_INVALID_CHANNEL", "Kênh không hợp lệ.");
        BusinessUnitId = businessUnitId;
        Channel = channel;
        Update(dailyLimit, warnPercent, actorUserId);
    }

    public void Update(int dailyLimit, int warnPercent, Guid? actorUserId)
    {
        if (dailyLimit is < 0 or > 10_000_000)
            throw new BusinessRuleViolationException("COMM_INVALID_QUOTA", "Hạn mức ngày không hợp lệ.");
        if (warnPercent is < 1 or > 100)
            throw new BusinessRuleViolationException("COMM_INVALID_QUOTA", "Ngưỡng cảnh báo phải từ 1 tới 100%.");
        DailyLimit = dailyLimit;
        WarnPercent = warnPercent;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

/// <summary>Token hủy đăng ký một chạm: lưu dạng băm, dùng một lần, hết hạn 180 ngày.</summary>
public class CommUnsubscribeToken
{
    public const int LifetimeDays = 180;

    public Guid Id { get; private set; } = Guid.NewGuid();
    public string TokenHash { get; private set; } = string.Empty;
    public Guid MessageId { get; private set; }
    public Guid? LeadId { get; private set; }
    public Guid? ParticipantId { get; private set; }
    public string ContactPointType { get; private set; } = "Email";
    public string ContactValue { get; private set; } = string.Empty;
    public string? BrandCode { get; private set; }
    public string PurposeCodes { get; private set; } = string.Empty;
    public string Channel { get; private set; } = CommChannels.Email;
    public DateTime ExpiresAtUtc { get; private set; }
    public DateTime? UsedAtUtc { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private CommUnsubscribeToken() { }

    public CommUnsubscribeToken(string tokenHash, Guid messageId, Guid? leadId, Guid? participantId, string contactPointType, string contactValue,
        string? brandCode, IEnumerable<string> purposeCodes, string channel)
    {
        TokenHash = tokenHash;
        MessageId = messageId;
        LeadId = leadId;
        ParticipantId = participantId;
        ContactPointType = contactPointType;
        ContactValue = contactValue;
        BrandCode = brandCode;
        PurposeCodes = string.Join(',', purposeCodes);
        Channel = channel;
        ExpiresAtUtc = DateTime.UtcNow.AddDays(LifetimeDays);
    }

    public IReadOnlyList<string> Purposes => PurposeCodes.Split(',', StringSplitOptions.RemoveEmptyEntries);

    public void MarkUsed() => UsedAtUtc = DateTime.UtcNow;
}
