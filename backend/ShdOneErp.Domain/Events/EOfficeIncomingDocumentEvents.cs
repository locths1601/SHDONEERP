using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Events;

// Văn thư — văn bản đến (EO-04): sự kiện phát qua outbox, bên tiêu thụ là IncomingDocumentNotificationHandler.

public abstract record IncomingDocumentDomainEvent : IDomainEvent
{
    public Guid EventId { get; init; } = Guid.NewGuid();
    public DateTime OccurredOnUtc { get; init; } = DateTime.UtcNow;
    /// <summary>Mã văn bản (EOffice_IncomingDocuments.Id).</summary>
    public Guid DocumentId { get; init; }
    public Guid ActorUserId { get; init; }
}

/// <summary>Có người được giao chủ trì / mời phối hợp (phân công, đổi phân công, giao tiếp). Chỉ ghi người MỚI cần báo.</summary>
public sealed record IncomingDocumentAssignedEvent : IncomingDocumentDomainEvent
{
    public Guid? LeadUserId { get; init; }
    public IReadOnlyList<Guid> CoordinatorUserIds { get; init; } = Array.Empty<Guid>();
}

/// <summary>Người chủ trì chuyển lại cho người giao, kèm lý do.</summary>
public sealed record IncomingDocumentReturnedEvent : IncomingDocumentDomainEvent
{
    public Guid AssignerUserId { get; init; }
    public string Reason { get; init; } = string.Empty;
}

/// <summary>Đổi hạn xử lý (gia hạn): báo người chủ trì đang giữ việc.</summary>
public sealed record IncomingDocumentDueChangedEvent : IncomingDocumentDomainEvent
{
    public Guid LeadUserId { get; init; }
    public string Reason { get; init; } = string.Empty;
}

/// <summary>Văn bản hoàn thành: báo những người đã giao việc (mọi cấp) và văn thư vào sổ.</summary>
public sealed record IncomingDocumentCompletedEvent : IncomingDocumentDomainEvent
{
    public IReadOnlyList<Guid> NotifyUserIds { get; init; } = Array.Empty<Guid>();
}
