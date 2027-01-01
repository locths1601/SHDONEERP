using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Events;

// Văn thư — văn bản đi (EO-05): sự kiện phát qua outbox, bên tiêu thụ là OutgoingDocumentNotificationHandler.

public abstract record OutgoingDocumentDomainEvent : IDomainEvent
{
    public Guid EventId { get; init; } = Guid.NewGuid();
    public DateTime OccurredOnUtc { get; init; } = DateTime.UtcNow;
    /// <summary>Mã văn bản (EOffice_OutgoingDocuments.Id).</summary>
    public Guid DocumentId { get; init; }
    public Guid ActorUserId { get; init; }
}

/// <summary>Đến lượt một người duyệt (gửi duyệt hoặc người trước vừa duyệt).</summary>
public sealed record OutgoingDocumentApprovalRequestedEvent : OutgoingDocumentDomainEvent
{
    public Guid ApproverUserId { get; init; }
    public int Round { get; init; }
}

/// <summary>Người duyệt trả lại dự thảo cho người soạn, kèm ý kiến.</summary>
public sealed record OutgoingDocumentReturnedEvent : OutgoingDocumentDomainEvent
{
    public Guid DrafterUserId { get; init; }
    public string Comment { get; init; } = string.Empty;
}

/// <summary>Người duyệt cuối cùng duyệt: báo người soạn.</summary>
public sealed record OutgoingDocumentApprovedEvent : OutgoingDocumentDomainEvent
{
    public Guid DrafterUserId { get; init; }
}

/// <summary>Văn thư cấp số và phát hành (EO-06): báo người soạn và người nhận nội bộ.</summary>
public sealed record OutgoingDocumentIssuedEvent : OutgoingDocumentDomainEvent
{
    public Guid DrafterUserId { get; init; }
    public IReadOnlyList<Guid> RecipientUserIds { get; init; } = Array.Empty<Guid>();
}
