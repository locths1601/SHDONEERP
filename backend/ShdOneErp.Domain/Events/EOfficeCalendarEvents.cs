using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Events;

// Lịch công tác (EO-10..EO-11): sự kiện phát qua outbox (BaseEntity.AddDomainEvent → System_OutboxMessages trong cùng transaction).
// Bên tiêu thụ: thông báo trong ứng dụng (CalendarNotificationHandler).

public abstract record CalendarDomainEvent : IDomainEvent
{
    public Guid EventId { get; init; } = Guid.NewGuid();
    public DateTime OccurredOnUtc { get; init; } = DateTime.UtcNow;
    /// <summary>Mã sự kiện lịch (EOffice_CalendarEvents.Id).</summary>
    public Guid CalendarEventId { get; init; }
    public Guid ActorUserId { get; init; }
    public Guid LegalEntityId { get; init; }
    /// <summary>Thao tác trên cả chuỗi lặp lại (LCT-07): mô tả chuỗi thay cho giờ của một lần, để chỉ gửi một thông báo cho cả chuỗi.</summary>
    public string? SeriesText { get; init; }
}

/// <summary>Sự kiện mới: mời người tham gia; loại có yêu cầu chuẩn bị thì báo Hành chính/Lễ tân.</summary>
public sealed record CalendarEventScheduledEvent : CalendarDomainEvent
{
    public IReadOnlyList<Guid> InvitedUserIds { get; init; } = Array.Empty<Guid>();
    public bool NeedsPreparation { get; init; }
}

/// <summary>Sự kiện được sửa: mời người mới, báo người bị bỏ, báo người cũ khi đổi giờ / địa điểm.</summary>
public sealed record CalendarEventChangedEvent : CalendarDomainEvent
{
    public IReadOnlyList<Guid> AddedUserIds { get; init; } = Array.Empty<Guid>();
    public IReadOnlyList<Guid> RemovedUserIds { get; init; } = Array.Empty<Guid>();
    public IReadOnlyList<Guid> KeptUserIds { get; init; } = Array.Empty<Guid>();
    public bool ScheduleChanged { get; init; }
    public bool NeedsPreparation { get; init; }
}

/// <summary>Sự kiện bị hủy kèm lý do.</summary>
public sealed record CalendarEventCancelledEvent : CalendarDomainEvent
{
    public IReadOnlyList<Guid> NotifyUserIds { get; init; } = Array.Empty<Guid>();
    public string Reason { get; init; } = string.Empty;
    public bool HadPreparation { get; init; }
}

/// <summary>Người tham gia trả lời → báo người chủ trì.</summary>
public sealed record CalendarEventRespondedEvent : CalendarDomainEvent
{
    public Guid HostUserId { get; init; }
    public string Response { get; init; } = string.Empty;
}
