using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Events;

// Bảng tin (EO-20..EO-25): sự kiện phát qua outbox (BaseEntity.AddDomainEvent → System_OutboxMessages trong cùng transaction).
// Bên tiêu thụ: thông báo trong ứng dụng (NewsfeedNotificationHandler).

public abstract record NewsfeedDomainEvent : IDomainEvent
{
    public Guid EventId { get; init; } = Guid.NewGuid();
    public DateTime OccurredOnUtc { get; init; } = DateTime.UtcNow;
    public Guid PostId { get; init; }
    public Guid ActorUserId { get; init; }
}

/// <summary>Bài được gửi và đang chờ duyệt → báo người duyệt trong phạm vi pháp nhân của bài.</summary>
public sealed record NewsfeedPostSubmittedEvent : NewsfeedDomainEvent
{
    public Guid LegalEntityId { get; init; }
}

/// <summary>Người duyệt trả lại / từ chối bài → báo tác giả kèm lý do (BT-A02). Duyệt thì phát <see cref="NewsfeedPostPublishedEvent"/>.</summary>
public sealed record NewsfeedPostReviewedEvent : NewsfeedDomainEvent
{
    public string Decision { get; init; } = string.Empty;
    public string? Note { get; init; }
    public Guid AuthorUserId { get; init; }
}

/// <summary>
/// Bài lên feed (đăng ngay) hoặc được duyệt để lên lịch. <see cref="IsScheduled"/> = true thì chưa báo người được nhắc tên
/// và người phải xác nhận đã đọc, để không lộ bài trước giờ đăng (báo cho tác giả vẫn gửi).
/// </summary>
public sealed record NewsfeedPostPublishedEvent : NewsfeedDomainEvent
{
    public Guid AuthorUserId { get; init; }
    public bool ApprovedByReviewer { get; init; }
    public bool IsScheduled { get; init; }
    public DateTime? PublishAtUtc { get; init; }
    public bool RequireReadConfirm { get; init; }
    public IReadOnlyList<Guid> MentionUserIds { get; init; } = Array.Empty<Guid>();
}

/// <summary>Bình luận mới / trả lời → báo tác giả bài, tác giả bình luận cha, người được nhắc tên.</summary>
public sealed record NewsfeedCommentAddedEvent : NewsfeedDomainEvent
{
    public Guid CommentId { get; init; }
    public Guid? ParentCommentId { get; init; }
    public string Excerpt { get; init; } = string.Empty;
    public IReadOnlyList<Guid> MentionUserIds { get; init; } = Array.Empty<Guid>();
}

/// <summary>Bài bị gỡ bởi người khác tác giả → báo tác giả kèm lý do.</summary>
public sealed record NewsfeedPostRemovedEvent : NewsfeedDomainEvent
{
    public Guid AuthorUserId { get; init; }
    public string? Reason { get; init; }
}

/// <summary>Có báo cáo vi phạm → báo người quản trị nội dung của pháp nhân.</summary>
public sealed record NewsfeedContentReportedEvent : NewsfeedDomainEvent
{
    public Guid ReportId { get; init; }
    public Guid? CommentId { get; init; }
    public Guid LegalEntityId { get; init; }
    public string Reason { get; init; } = string.Empty;
}
