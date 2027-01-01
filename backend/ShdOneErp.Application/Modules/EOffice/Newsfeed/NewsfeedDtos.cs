using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Application.Modules.EOffice.Newsfeed;

public sealed class NewsfeedCategoryDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = "info";
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public int PostCount { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class SaveNewsfeedCategoryRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = "info";
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public string? RowVersionBase64 { get; set; }
}

/// <summary>Pháp nhân hoặc phòng ban có thể chọn làm đối tượng xem.</summary>
public sealed class NewsfeedAudienceOptionDto
{
    public string Kind { get; set; } = string.Empty;
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public Guid? ParentId { get; set; }
    /// <summary>Chỉ với pháp nhân: người gọi được đăng bài tại đây.</summary>
    public bool CanPost { get; set; }
}

public sealed class NewsfeedMentionCandidateDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
    public string? OrgUnitName { get; set; }
}

/// <summary>Quyền của người đang xem trên một bài (dòng của sp_EOffice_Newsfeed_Post_GetAccess).</summary>
public sealed class NewsfeedPostAccessRow
{
    public Guid PostId { get; set; }
    public bool IsAuthor { get; set; }
    public bool CanApprove { get; set; }
    public bool CanManage { get; set; }
    public bool IsLive { get; set; }
    public bool InAudience { get; set; }
    public string Status { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public bool AllowComments { get; set; }

    /// <summary>Xem bài trên feed và tương tác được (cảm xúc, bình luận, xác nhận đã đọc).</summary>
    public bool CanInteract => IsLive && InAudience;
}

/// <summary>Một bài đầy đủ (feed, chi tiết).</summary>
public sealed class NewsfeedPostDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid CategoryId { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public string CategoryColor { get; set; } = "info";
    public string Title { get; set; } = string.Empty;
    public string ContentHtml { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string AudienceType { get; set; } = string.Empty;
    public string? AudienceTargetIds { get; set; }
    public Guid AuthorUserId { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public DateTime? SubmittedAtUtc { get; set; }
    public Guid? ReviewedByUserId { get; set; }
    public string? ReviewedByName { get; set; }
    public DateTime? ReviewedAtUtc { get; set; }
    public string? ReviewNote { get; set; }
    public DateTime? PublishAtUtc { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public bool IsPinned { get; set; }
    public bool RequireReadConfirm { get; set; }
    public bool AllowComments { get; set; }
    public bool AllowDownload { get; set; }
    public int Version { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public DateTime? RemovedAtUtc { get; set; }
    public string? RemovedReason { get; set; }
    public int ReactionCount { get; set; }
    public string? TopReactions { get; set; }
    public string? MyReaction { get; set; }
    public int CommentCount { get; set; }
    public int ViewCount { get; set; }
    public bool IsReadConfirmed { get; set; }
    public bool IsAuthor { get; set; }
    public bool IsLive { get; set; }
    public bool CanApprove { get; set; }
    public bool CanManage { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;

    /// <summary>Bình luận được bật ở bài và ở cài đặt pháp nhân (điền ở service).</summary>
    public bool CommentsEnabled { get; set; }
    public IReadOnlyList<EOfficeAttachmentDto> Attachments { get; set; } = Array.Empty<EOfficeAttachmentDto>();
}

/// <summary>Một dòng của hàng chờ duyệt / bài của tôi.</summary>
public sealed class NewsfeedPostListItemDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid CategoryId { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public string CategoryColor { get; set; } = "info";
    public string Title { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string AudienceType { get; set; } = string.Empty;
    public Guid AuthorUserId { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public DateTime? SubmittedAtUtc { get; set; }
    public Guid? ReviewedByUserId { get; set; }
    public string? ReviewedByName { get; set; }
    public DateTime? ReviewedAtUtc { get; set; }
    public string? ReviewNote { get; set; }
    public DateTime? PublishAtUtc { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public bool IsPinned { get; set; }
    public bool RequireReadConfirm { get; set; }
    public int Version { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public DateTime? RemovedAtUtc { get; set; }
    public string? RemovedReason { get; set; }
    public int AttachmentCount { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class NewsfeedFeedQuery
{
    public Guid? CategoryId { get; set; }
    public string? SearchTerm { get; set; }
    public bool OnlyUnconfirmed { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 10;
}

public sealed class NewsfeedReviewQuery
{
    public string Status { get; set; } = "Pending";
    public string? SearchTerm { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

/// <summary>Lưu bài (tạo hoặc sửa). <see cref="Submit"/> = true thì gửi duyệt / đăng sau khi lưu.</summary>
public sealed class SaveNewsfeedPostRequest
{
    public Guid LegalEntityId { get; set; }
    public Guid CategoryId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string ContentHtml { get; set; } = string.Empty;
    public string AudienceType { get; set; } = "All";
    public List<Guid> AudienceTargetIds { get; set; } = new();
    public DateTime? PublishAtUtc { get; set; }
    public bool RequireReadConfirm { get; set; }
    public bool AllowComments { get; set; } = true;
    public bool AllowDownload { get; set; } = true;
    public List<Guid> AttachmentIds { get; set; } = new();
    public List<Guid> MentionUserIds { get; set; } = new();
    public bool Submit { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public static class NewsfeedReviewDecisions
{
    public const string Approve = "Approve";
    public const string Return = "Return";
    public const string Reject = "Reject";
}

public sealed class ReviewNewsfeedPostRequest
{
    public string Decision { get; set; } = NewsfeedReviewDecisions.Approve;
    public string? Note { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class NewsfeedReasonRequest
{
    public string? Reason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class PinNewsfeedPostRequest
{
    public bool Pinned { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class ReactNewsfeedPostRequest
{
    /// <summary><c>null</c> hoặc rỗng: bỏ cảm xúc.</summary>
    public string? ReactionType { get; set; }
}

public sealed class NewsfeedReactionUserDto
{
    public Guid UserId { get; set; }
    public string UserName { get; set; } = string.Empty;
    public string ReactionType { get; set; } = string.Empty;
    public DateTime ReactedAtUtc { get; set; }
}

public sealed class NewsfeedCommentRow
{
    public Guid Id { get; set; }
    public Guid PostId { get; set; }
    public Guid? ParentCommentId { get; set; }
    public Guid AuthorUserId { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public bool IsEdited { get; set; }
    public bool IsHidden { get; set; }
    public string? HiddenReason { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public bool IsMine { get; set; }
    public string? AttachmentIds { get; set; }
}

public sealed class NewsfeedCommentDto
{
    public Guid Id { get; init; }
    public Guid PostId { get; init; }
    public Guid? ParentCommentId { get; init; }
    public Guid AuthorUserId { get; init; }
    public string AuthorName { get; init; } = string.Empty;
    public string Content { get; init; } = string.Empty;
    public bool IsEdited { get; init; }
    public bool IsHidden { get; init; }
    public string? HiddenReason { get; init; }
    public DateTime CreatedAtUtc { get; init; }
    public DateTime? UpdatedAtUtc { get; init; }
    public string? RowVersionBase64 { get; init; }
    public bool IsMine { get; init; }
    public IReadOnlyList<EOfficeAttachmentDto> Attachments { get; init; } = Array.Empty<EOfficeAttachmentDto>();
}

public sealed class NewsfeedCommentListDto
{
    public bool CanModerate { get; init; }
    public bool CommentsEnabled { get; init; }
    public IReadOnlyList<NewsfeedCommentDto> Items { get; init; } = Array.Empty<NewsfeedCommentDto>();
}

public sealed class SaveNewsfeedCommentRequest
{
    public Guid? ParentCommentId { get; set; }
    public string Content { get; set; } = string.Empty;
    public List<Guid> AttachmentIds { get; set; } = new();
    /// <summary>Pháp nhân đã dùng khi tải ảnh của bình luận (pháp nhân người bình luận có quyền xem Bảng tin).</summary>
    public Guid? AttachmentLegalEntityId { get; set; }
    public List<Guid> MentionUserIds { get; set; } = new();
    public string? RowVersionBase64 { get; set; }
}

public sealed class NewsfeedReadConfirmationDto
{
    public Guid UserId { get; set; }
    public string UserName { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
    public string? OrgUnitName { get; set; }
    public DateTime? ConfirmedAtUtc { get; set; }
    public bool HasViewed { get; set; }
}

public sealed class NewsfeedReadStatsDto
{
    public int AudienceCount { get; init; }
    public int ConfirmedCount { get; init; }
    public int ViewedCount { get; init; }
    public IReadOnlyList<NewsfeedReadConfirmationDto> Items { get; init; } = Array.Empty<NewsfeedReadConfirmationDto>();
}

public sealed class NewsfeedSummaryDto
{
    public int UnconfirmedCount { get; set; }
    public int PendingReviewCount { get; set; }
    public int OpenReportCount { get; set; }
}

public sealed class ReportNewsfeedContentRequest
{
    public Guid? CommentId { get; set; }
    public string Reason { get; set; } = string.Empty;
}

public sealed class ResolveNewsfeedReportRequest
{
    /// <summary><c>RemoveContent</c>: gỡ bài / ẩn bình luận bị báo cáo; <c>Dismiss</c>: bỏ qua.</summary>
    public string Action { get; set; } = "Dismiss";
    public string? Resolution { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class NewsfeedReportDto
{
    public Guid Id { get; set; }
    public Guid PostId { get; set; }
    public string PostTitle { get; set; } = string.Empty;
    public string PostStatus { get; set; } = string.Empty;
    public Guid? CommentId { get; set; }
    public string? CommentContent { get; set; }
    public bool? CommentIsHidden { get; set; }
    public bool? CommentIsDeleted { get; set; }
    public Guid? CommentAuthorUserId { get; set; }
    public string? CommentAuthorName { get; set; }
    public Guid PostAuthorUserId { get; set; }
    public string PostAuthorName { get; set; } = string.Empty;
    public Guid ReporterUserId { get; set; }
    public string ReporterName { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public Guid? ResolvedByUserId { get; set; }
    public string? ResolvedByName { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
    public string? Resolution { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class NewsfeedReportQuery
{
    public string Status { get; set; } = "Open";
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public sealed class NewsfeedSaveResultDto
{
    public Guid Id { get; init; }
    public string Status { get; init; } = string.Empty;
}
