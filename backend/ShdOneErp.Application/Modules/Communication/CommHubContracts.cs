using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Entities.Communication;

namespace ShdOneErp.Application.Modules.Communication;

public static class CommHubPermissions
{
    public const string Send = "comm.message.send";
    public const string InboxView = "comm.inbox.view";
    public const string InboxManage = "comm.inbox.manage";
    public const string LogView = "comm.log.view";
    public const string QuotaManage = "comm.quota.manage";
}

/// <summary>Cấu hình hub (mục <c>Comm</c>). Mọi giá trị nhà cung cấp là cấu hình (TBD-CRM-B02).</summary>
public class CommHubOptions
{
    /// <summary>AS-B-12: cửa sổ tin OA tư vấn sau tin cuối của khách.</summary>
    public int OaWindowHours { get; set; } = 48;

    /// <summary>CustomerCare: khách nhắn đến trong N ngày thay cho đồng ý CONSULT_ON_REQUEST.</summary>
    public int CustomerCareInboundDays { get; set; } = 7;

    /// <summary>Địa chỉ trang công khai hủy đăng ký: {base}/p/unsubscribe/{token}.</summary>
    public string? PublicBaseUrl { get; set; }

    /// <summary>Sandbox: số điện thoại / địa chỉ kết thúc bằng chuỗi này → giả lập lỗi (ZNS lỗi để thử fallback).</summary>
    public string SandboxFailSuffix { get; set; } = "0000";

    /// <summary>Sandbox: tự phát trạng thái Delivered ngay sau khi gửi (giả lập webhook).</summary>
    public bool SandboxAutoDeliver { get; set; } = true;

    /// <summary>Sandbox: khóa ký webhook (HMAC-SHA256 hex của body, header X-Sandbox-Signature).</summary>
    public string SandboxWebhookSecret { get; set; } = "sandbox-dev-secret";
}

// ---------------------------------------------------------------- gửi tin

public class CommSendRequest
{
    public Guid? LeadId { get; set; }
    public Guid? OpportunityId { get; set; }
    public string Channel { get; set; } = CommChannels.Email;

    /// <summary>Mẫu đã duyệt; null = soạn tự do (chỉ Zalo OA trong cửa sổ, hoặc Email CustomerCare).</summary>
    public Guid? TemplateId { get; set; }
    public string? Subject { get; set; }
    public string? Body { get; set; }

    /// <summary>Người nhận trong gia đình; null = người liên hệ chính / thông tin trên lead.</summary>
    public Guid? ParticipantId { get; set; }
}

public class CommCheckStepDto
{
    public int Step { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;

    /// <summary>Pass | Fail | Skip.</summary>
    public string Result { get; set; } = "Pass";
    public string? Detail { get; set; }
}

public class CommSendPreviewDto
{
    public bool CanSend { get; set; }
    public string? BlockReason { get; set; }
    public string? BlockMessage { get; set; }
    public string Channel { get; set; } = string.Empty;
    public string MessageClass { get; set; } = string.Empty;
    public string? BrandCode { get; set; }
    public string? ToAddress { get; set; }
    public string? ToName { get; set; }
    public string? SenderDisplay { get; set; }
    public string? Subject { get; set; }
    public string Body { get; set; } = string.Empty;
    public List<string> MissingFields { get; set; } = new();
    public List<CommCheckStepDto> Checks { get; set; } = new();
    public int? SmsSegments { get; set; }
}

public class CommSendResultDto
{
    public Guid MessageId { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? BlockReason { get; set; }
    public CommSendPreviewDto Preview { get; set; } = new();
}

public class CommRecipientDto
{
    public Guid? ParticipantId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? Relation { get; set; }
    public bool IsPrimaryContact { get; set; }
    public bool IsStudent { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public bool HasZalo { get; set; }
}

public class CommSendOptionsDto
{
    public Guid LeadId { get; set; }
    public string? BrandCode { get; set; }
    public string? BrandName { get; set; }
    public List<CommRecipientDto> Recipients { get; set; } = new();
    public List<CommTemplateListItemDto> Templates { get; set; } = new();
    public bool OaWindowOpen { get; set; }
    public DateTime? LastInboundAtUtc { get; set; }
}

// ---------------------------------------------------------------- nhật ký / hộp thư / quota

public class CommMessageQuery
{
    public Guid? LeadId { get; set; }
    public string? Channel { get; set; }
    public string? Status { get; set; }
    public string? BlockReason { get; set; }
    public string? BrandCode { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? Direction { get; set; }
    public string? SearchTerm { get; set; }
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 50;
}

public class CommMessageListItemDto
{
    public Guid Id { get; set; }
    public string Direction { get; set; } = "Out";
    public string Channel { get; set; } = string.Empty;
    public string? BrandCode { get; set; }
    public string MessageClass { get; set; } = string.Empty;
    public string? TemplateCode { get; set; }
    public string ToAddress { get; set; } = string.Empty;
    public string? ToName { get; set; }
    public string? RenderedSubject { get; set; }
    public string RenderedBody { get; set; } = string.Empty;
    public Guid? LeadId { get; set; }
    public string? LeadCode { get; set; }
    public string? LeadName { get; set; }
    public Guid? SenderUserId { get; set; }
    public string? SenderName { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? BlockReason { get; set; }
    public string? ErrorCode { get; set; }
    public string? ErrorMessage { get; set; }
    public Guid? ParentMessageId { get; set; }
    public int Attempts { get; set; }
    public DateTime QueuedAtUtc { get; set; }
    public DateTime? SentAtUtc { get; set; }
    public DateTime? DeliveredAtUtc { get; set; }
    public DateTime? ReadAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public bool IsAddressMasked { get; set; }
}

public class CommMessageEventDto
{
    public Guid Id { get; set; }
    public string EventType { get; set; } = string.Empty;
    public string? PayloadJson { get; set; }
    public DateTime OccurredAtUtc { get; set; }
}

public class CommMessageDetailDto : CommMessageListItemDto
{
    public string? ConsentCheckJson { get; set; }
    public string? ProviderMessageId { get; set; }
    public List<CommMessageEventDto> Events { get; set; } = new();
    public List<CommMessageListItemDto> Children { get; set; } = new();
}

public class CommConversationQuery
{
    /// <summary>Mine | Unassigned | All.</summary>
    public string? View { get; set; }
    public string? BrandCode { get; set; }
    public string? SearchTerm { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 30;
}

public class CommConversationDto
{
    public Guid Id { get; set; }
    public string Channel { get; set; } = CommChannels.ZaloOa;
    public string BrandCode { get; set; } = string.Empty;
    public string ExternalUserId { get; set; } = string.Empty;
    public string? DisplayName { get; set; }
    public Guid? LeadId { get; set; }
    public string? LeadCode { get; set; }
    public string? LeadName { get; set; }
    public Guid? AssignedToUserId { get; set; }
    public string? AssignedToName { get; set; }
    public DateTime? LastInboundAtUtc { get; set; }
    public DateTime? LastOutboundAtUtc { get; set; }
    public int UnreadCount { get; set; }
    public string? LastMessagePreview { get; set; }
    public bool WindowOpen { get; set; }
}

public class AssignConversationRequest
{
    public Guid LeadId { get; set; }
}

public class CommQuotaDto
{
    public Guid? Id { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public string Channel { get; set; } = CommChannels.Sms;
    public int DailyLimit { get; set; }
    public int WarnPercent { get; set; } = 80;
    public int UsedToday { get; set; }
}

// ---------------------------------------------------------------- công khai: hủy đăng ký

public class UnsubscribeInfoDto
{
    /// <summary>Valid | Used | Expired | NotFound.</summary>
    public string State { get; set; } = "NotFound";
    public string? BrandName { get; set; }
    public string? MaskedContact { get; set; }
    public List<UnsubscribePurposeDto> Purposes { get; set; } = new();
    public DateTime? UsedAtUtc { get; set; }
}

public class UnsubscribePurposeDto
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool Default { get; set; }
}

public class UnsubscribeConfirmRequest
{
    public List<string> PurposeCodes { get; set; } = new();
}

// ---------------------------------------------------------------- adapter nhà cung cấp

public sealed record CommAdapterResult(bool Success, string? ProviderMessageId, string? ErrorCode, string? ErrorMessage, bool Transient);

/// <summary>Adapter nhà cung cấp (AS-B-05). Phase B: Sandbox (ZNS / OA / SMS) và SmtpQueue (Email → Sys_EmailMessages, dev ghi .eml).</summary>
public interface ICommProviderAdapter
{
    string ProviderCode { get; }

    /// <summary>Gửi một tin (thêm thay đổi vào DbContext nếu cần — dispatcher lưu).</summary>
    Task<CommAdapterResult> SendAsync(CommMessage message, CommSenderIdentity identity, CancellationToken ct);

    /// <summary>Xác thực chữ ký webhook.</summary>
    bool VerifyWebhook(string body, IReadOnlyDictionary<string, string> headers);
}

public interface ICommHubService
{
    Task<Result<CommSendOptionsDto>> GetSendOptionsAsync(Guid? leadId, Guid? opportunityId, string? channel, CancellationToken ct = default);
    Task<Result<CommSendPreviewDto>> PreviewAsync(CommSendRequest request, CancellationToken ct = default);
    Task<Result<CommSendResultDto>> SendAsync(CommSendRequest request, CancellationToken ct = default);
}

public interface ICommDispatcher
{
    /// <summary>Gửi các tin Queued đến hạn. Trả số tin đã xử lý.</summary>
    Task<int> DispatchDueAsync(int batchSize, CancellationToken ct = default);
}

public interface ICommWebhookService
{
    /// <summary>Webhook công khai: xác thực chữ ký → trạng thái tin / tin đến OA. Trả false nếu chữ ký sai.</summary>
    Task<Result> HandleAsync(string providerCode, string body, IReadOnlyDictionary<string, string> headers, CancellationToken ct = default);
}

public interface ICommInboxService
{
    Task<Result> AssignConversationAsync(Guid conversationId, Guid leadId, CancellationToken ct = default);
    Task<Result> MarkConversationReadAsync(Guid conversationId, CancellationToken ct = default);
    Task<Result<Guid>> SaveQuotaAsync(CommQuotaDto request, CancellationToken ct = default);
}

public interface IUnsubscribeService
{
    Task<UnsubscribeInfoDto> GetAsync(string token, CancellationToken ct = default);
    Task<Result<UnsubscribeInfoDto>> ConfirmAsync(string token, UnsubscribeConfirmRequest request, string? ipAddress, string? userAgent, CancellationToken ct = default);
}

public interface ICommHubReadService
{
    Task<PagedResult<CommMessageListItemDto>> GetMessagesAsync(CommMessageQuery query, CancellationToken ct = default);
    Task<CommMessageDetailDto?> GetMessageAsync(Guid id, CancellationToken ct = default);
    Task<PagedResult<CommConversationDto>> GetConversationsAsync(CommConversationQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<CommMessageListItemDto>> GetConversationMessagesAsync(Guid conversationId, CancellationToken ct = default);
    Task<IReadOnlyList<CommQuotaDto>> GetQuotasAsync(CancellationToken ct = default);
}
