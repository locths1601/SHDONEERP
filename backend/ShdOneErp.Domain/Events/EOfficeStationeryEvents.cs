using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Events;

// Hành chính — văn phòng phẩm (EO-14): sự kiện phát qua outbox, bên tiêu thụ là StationeryNotificationHandler.

public abstract record StationeryDomainEvent : IDomainEvent
{
    public Guid EventId { get; init; } = Guid.NewGuid();
    public DateTime OccurredOnUtc { get; init; } = DateTime.UtcNow;
    /// <summary>Mã đề nghị (EOffice_StationeryRequests.Id).</summary>
    public Guid RequestId { get; init; }
    public Guid LegalEntityId { get; init; }
    public Guid ActorUserId { get; init; }
}

/// <summary>Đề nghị mới: báo người duyệt cấp tại pháp nhân.</summary>
public sealed record StationeryRequestSubmittedEvent : StationeryDomainEvent;

/// <summary>Đã cấp hoặc bị từ chối: báo người lập.</summary>
public sealed record StationeryRequestDecidedEvent : StationeryDomainEvent
{
    public Guid RequesterUserId { get; init; }
    public string Status { get; init; } = string.Empty;
}
