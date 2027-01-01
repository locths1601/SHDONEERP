using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.EOffice;

/// <summary>Trạng thái bài Bảng tin (SPEC – Bảng tin §2).</summary>
public static class NewsfeedPostStatuses
{
    public const string Draft = "Draft";
    public const string Pending = "Pending";
    public const string Returned = "Returned";
    public const string Rejected = "Rejected";
    public const string Scheduled = "Scheduled";
    public const string Published = "Published";
    public const string Removed = "Removed";
}

/// <summary>Đối tượng xem của bài (BT-F03).</summary>
public static class NewsfeedAudienceTypes
{
    public const string All = "All";
    public const string LegalEntity = "LegalEntity";
    public const string OrgUnit = "OrgUnit";

    public static bool IsValid(string? value) => value is All or LegalEntity or OrgUnit;
}

/// <summary>Cảm xúc (BT-S02).</summary>
public static class NewsfeedReactionTypes
{
    public static readonly IReadOnlyList<string> All = new[] { "Like", "Love", "Haha", "Wow", "Sad", "Congrats" };
    public static bool IsValid(string? value) => value != null && All.Contains(value);
}

public static class NewsfeedReportStatuses
{
    public const string Open = "Open";
    public const string ContentRemoved = "ContentRemoved";
    public const string Dismissed = "Dismissed";
}

/// <summary>Danh mục bài (Thông báo, Tin tức, Sự kiện, Vinh danh… — EO-19). Dùng chung toàn hệ thống.</summary>
public class EOfficeNewsfeedCategory : BaseEntity
{
    public static readonly IReadOnlyList<string> Colors = new[] { "info", "success", "warning", "danger", "purple", "neutral" };

    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string Color { get; private set; } = "info";
    public int SortOrder { get; private set; }
    public bool IsActive { get; private set; } = true;

    private EOfficeNewsfeedCategory() { }

    public EOfficeNewsfeedCategory(string code, string name, string color, int sortOrder)
    {
        var normalized = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (normalized.Length is 0 or > 40 || !normalized.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '_' or '-'))
            throw new BusinessRuleViolationException("NEWSFEED_INVALID_CATEGORY_CODE", "Mã danh mục chỉ gồm chữ không dấu, số, \"-\" hoặc \"_\", tối đa 40 ký tự.");
        Code = normalized;
        Update(name, color, sortOrder, true);
    }

    public void Update(string name, string color, int sortOrder, bool isActive)
    {
        var trimmed = (name ?? string.Empty).Trim();
        if (trimmed.Length is 0 or > 100)
            throw new BusinessRuleViolationException("NEWSFEED_INVALID_CATEGORY_NAME", "Tên danh mục bắt buộc, tối đa 100 ký tự.");
        if (!Colors.Contains(color))
            throw new BusinessRuleViolationException("NEWSFEED_INVALID_CATEGORY_COLOR", "Màu danh mục không hợp lệ.");
        Name = trimmed;
        Color = color;
        SortOrder = sortOrder;
        IsActive = isActive;
        MarkUpdated();
    }
}

/// <summary>Nội dung soạn của một bài (đã lọc HTML ở tầng Application).</summary>
public sealed record NewsfeedPostContent(
    Guid CategoryId,
    string Title,
    string ContentHtml,
    string ContentText,
    string AudienceType,
    IReadOnlyList<Guid> AudienceTargetIds,
    DateTime? PublishAtUtc,
    bool RequireReadConfirm,
    bool AllowComments,
    bool AllowDownload);

/// <summary>
/// Bài Bảng tin (EO-20..EO-25). Vòng đời: Nháp → Chờ duyệt → Trả lại / Từ chối / Đã lên lịch / Đã đăng → Đã gỡ.
/// Bài "Đã lên lịch" tự hiện trên feed khi tới <see cref="PublishAtUtc"/> (SP tính, không cần tiến trình nền).
/// </summary>
public class EOfficeNewsfeedPost : BaseEntity
{
    public const int TitleMaxLength = 200;
    public const int ContentMaxLength = 50_000;
    public const int NoteMaxLength = 1000;

    private readonly List<EOfficeNewsfeedPostAudience> _audiences = new();

    public Guid LegalEntityId { get; private set; }
    public Guid CategoryId { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string ContentHtml { get; private set; } = string.Empty;
    public string ContentText { get; private set; } = string.Empty;
    public string Status { get; private set; } = NewsfeedPostStatuses.Draft;
    public string AudienceType { get; private set; } = NewsfeedAudienceTypes.All;
    public Guid AuthorUserId { get; private set; }
    public DateTime? SubmittedAtUtc { get; private set; }
    public Guid? ReviewedByUserId { get; private set; }
    public DateTime? ReviewedAtUtc { get; private set; }
    public string? ReviewNote { get; private set; }
    public DateTime? PublishAtUtc { get; private set; }
    public DateTime? PublishedAtUtc { get; private set; }
    public bool IsPinned { get; private set; }
    public DateTime? PinnedAtUtc { get; private set; }
    public bool RequireReadConfirm { get; private set; }
    public bool AllowComments { get; private set; } = true;
    public bool AllowDownload { get; private set; } = true;
    public Guid? RemovedByUserId { get; private set; }
    public DateTime? RemovedAtUtc { get; private set; }
    public string? RemovedReason { get; private set; }
    public int Version { get; private set; } = 1;

    public IReadOnlyCollection<EOfficeNewsfeedPostAudience> Audiences => _audiences.AsReadOnly();

    private EOfficeNewsfeedPost() { }

    public EOfficeNewsfeedPost(Guid legalEntityId, Guid authorUserId, NewsfeedPostContent content)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        LegalEntityId = legalEntityId;
        AuthorUserId = authorUserId;
        Apply(content);
    }

    /// <summary>Bài đã từng hiện trên feed (đã đăng, hoặc đã lên lịch và tới giờ).</summary>
    public bool IsLiveAt(DateTime nowUtc)
        => Status == NewsfeedPostStatuses.Published
           || (Status == NewsfeedPostStatuses.Scheduled && PublishAtUtc.HasValue && PublishAtUtc.Value <= nowUtc);

    /// <summary>Tác giả còn sửa được nội dung: chưa bị từ chối, chưa bị gỡ.</summary>
    public bool IsEditable => Status is not (NewsfeedPostStatuses.Rejected or NewsfeedPostStatuses.Removed);

    /// <summary>Sửa nội dung, tăng số phiên bản. Bài đã đăng có phải duyệt lại hay không do tầng Application quyết định (BT-F05).</summary>
    public void Edit(NewsfeedPostContent content)
    {
        if (!IsEditable)
            throw new BusinessRuleViolationException("NEWSFEED_POST_NOT_EDITABLE", "Bài đã bị từ chối hoặc đã gỡ, không sửa được.");
        Apply(content);
        Version++;
        MarkUpdated();
    }

    /// <summary>
    /// Gửi bài (BT-F01, BT-F04). <paramref name="needsReview"/> = false khi pháp nhân tắt duyệt hoặc người gửi có quyền duyệt
    /// và được tự đăng: bài lên lịch (nếu có giờ hẹn) hoặc đăng ngay.
    /// </summary>
    public void Submit(bool needsReview, DateTime nowUtc)
    {
        if (Status is not (NewsfeedPostStatuses.Draft or NewsfeedPostStatuses.Returned or NewsfeedPostStatuses.Published or NewsfeedPostStatuses.Scheduled))
            throw new BusinessRuleViolationException("NEWSFEED_POST_INVALID_STATE", "Bài không ở trạng thái gửi được.");
        if (PublishAtUtc.HasValue && PublishAtUtc.Value <= nowUtc && Status is NewsfeedPostStatuses.Draft or NewsfeedPostStatuses.Returned)
            PublishAtUtc = null; // Giờ hẹn đã qua: đăng ngay khi được duyệt.

        SubmittedAtUtc = nowUtc;
        ReviewNote = null;
        if (needsReview)
        {
            Status = NewsfeedPostStatuses.Pending;
            ReviewedByUserId = null;
            ReviewedAtUtc = null;
        }
        else
        {
            GoLive(nowUtc);
        }
        MarkUpdated();
    }

    /// <summary>Duyệt (BT-A02). Chỉ bài đang chờ duyệt; người thứ hai nhận lỗi "đã được xử lý" (BT-A03).</summary>
    public void Approve(Guid reviewerUserId, DateTime nowUtc)
    {
        EnsurePending();
        ReviewedByUserId = reviewerUserId;
        ReviewedAtUtc = nowUtc;
        ReviewNote = null;
        GoLive(nowUtc);
        MarkUpdated();
    }

    public void Return(Guid reviewerUserId, string note, DateTime nowUtc) => Decide(NewsfeedPostStatuses.Returned, reviewerUserId, note, nowUtc);

    public void Reject(Guid reviewerUserId, string note, DateTime nowUtc) => Decide(NewsfeedPostStatuses.Rejected, reviewerUserId, note, nowUtc);

    /// <summary>Gỡ bài (tác giả gỡ bài của mình, quản trị gỡ bài bất kỳ — BT-S07). Lưu ai gỡ, lúc nào, lý do.</summary>
    public void Remove(Guid userId, string? reason, DateTime nowUtc)
    {
        if (Status is NewsfeedPostStatuses.Removed or NewsfeedPostStatuses.Draft)
            throw new BusinessRuleViolationException("NEWSFEED_POST_INVALID_STATE", "Bài nháp hoặc đã gỡ thì không gỡ được.");
        Status = NewsfeedPostStatuses.Removed;
        RemovedByUserId = userId;
        RemovedAtUtc = nowUtc;
        RemovedReason = NormalizeNote(reason, required: false);
        IsPinned = false;
        PinnedAtUtc = null;
        MarkUpdated();
    }

    /// <summary>Ghim / bỏ ghim (BT-S01). Chỉ bài đang hiện hoặc đã lên lịch.</summary>
    public void SetPinned(bool pinned, DateTime nowUtc)
    {
        if (pinned && Status is not (NewsfeedPostStatuses.Published or NewsfeedPostStatuses.Scheduled))
            throw new BusinessRuleViolationException("NEWSFEED_POST_INVALID_STATE", "Chỉ ghim được bài đã đăng.");
        IsPinned = pinned;
        PinnedAtUtc = pinned ? nowUtc : null;
        MarkUpdated();
    }

    private void Decide(string status, Guid reviewerUserId, string note, DateTime nowUtc)
    {
        EnsurePending();
        ReviewNote = NormalizeNote(note, required: true);
        Status = status;
        ReviewedByUserId = reviewerUserId;
        ReviewedAtUtc = nowUtc;
        MarkUpdated();
    }

    private void EnsurePending()
    {
        if (Status != NewsfeedPostStatuses.Pending)
            throw new BusinessRuleViolationException("NEWSFEED_POST_ALREADY_PROCESSED", "Bài đã được xử lý. Vui lòng tải lại danh sách.");
    }

    private void GoLive(DateTime nowUtc)
    {
        if (PublishAtUtc.HasValue && PublishAtUtc.Value > nowUtc)
        {
            Status = NewsfeedPostStatuses.Scheduled;
            PublishedAtUtc = null;
        }
        else
        {
            Status = NewsfeedPostStatuses.Published;
            PublishedAtUtc ??= nowUtc;
        }
    }

    private static string? NormalizeNote(string? note, bool required)
    {
        var trimmed = note?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            if (required) throw new BusinessRuleViolationException("NEWSFEED_REASON_REQUIRED", "Vui lòng ghi lý do.");
            return null;
        }
        if (trimmed.Length > NoteMaxLength)
            throw new BusinessRuleViolationException("NEWSFEED_REASON_TOO_LONG", $"Lý do tối đa {NoteMaxLength} ký tự.");
        return trimmed;
    }

    private void Apply(NewsfeedPostContent c)
    {
        var title = (c.Title ?? string.Empty).Trim();
        if (title.Length is 0 or > TitleMaxLength)
            throw new BusinessRuleViolationException("NEWSFEED_INVALID_TITLE", $"Tiêu đề bắt buộc, tối đa {TitleMaxLength} ký tự.");
        if (c.CategoryId == Guid.Empty)
            throw new BusinessRuleViolationException("NEWSFEED_INVALID_CATEGORY", "Vui lòng chọn danh mục.");
        if ((c.ContentHtml ?? string.Empty).Length > ContentMaxLength)
            throw new BusinessRuleViolationException("NEWSFEED_CONTENT_TOO_LONG", "Nội dung bài quá dài.");
        if (!NewsfeedAudienceTypes.IsValid(c.AudienceType))
            throw new BusinessRuleViolationException("NEWSFEED_INVALID_AUDIENCE", "Đối tượng xem không hợp lệ.");
        var targets = c.AudienceTargetIds.Where(x => x != Guid.Empty).Distinct().ToList();
        if (c.AudienceType != NewsfeedAudienceTypes.All && targets.Count == 0)
            throw new BusinessRuleViolationException("NEWSFEED_INVALID_AUDIENCE", "Vui lòng chọn ít nhất một pháp nhân hoặc phòng ban được xem bài.");

        CategoryId = c.CategoryId;
        Title = title;
        ContentHtml = c.ContentHtml ?? string.Empty;
        ContentText = c.ContentText ?? string.Empty;
        AudienceType = c.AudienceType;
        PublishAtUtc = c.PublishAtUtc;
        RequireReadConfirm = c.RequireReadConfirm;
        AllowComments = c.AllowComments;
        AllowDownload = c.AllowDownload;

        var wanted = c.AudienceType == NewsfeedAudienceTypes.All ? new List<Guid>() : targets;
        _audiences.RemoveAll(a => !wanted.Contains(a.TargetId));
        foreach (var id in wanted.Where(id => _audiences.All(a => a.TargetId != id)))
            _audiences.Add(new EOfficeNewsfeedPostAudience(Id, id));
    }
}

public class EOfficeNewsfeedPostAudience : BaseEntity
{
    public Guid PostId { get; private set; }
    public Guid TargetId { get; private set; }

    private EOfficeNewsfeedPostAudience() { }

    public EOfficeNewsfeedPostAudience(Guid postId, Guid targetId)
    {
        PostId = postId;
        TargetId = targetId;
    }
}

/// <summary>Bản lưu nội dung trước mỗi lần sửa bài đã gửi (BT-F05).</summary>
public class EOfficeNewsfeedPostVersion : BaseEntity
{
    public Guid PostId { get; private set; }
    public int VersionNo { get; private set; }
    public Guid CategoryId { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string ContentHtml { get; private set; } = string.Empty;
    public Guid EditedByUserId { get; private set; }

    private EOfficeNewsfeedPostVersion() { }

    public EOfficeNewsfeedPostVersion(EOfficeNewsfeedPost post, Guid editedByUserId)
    {
        PostId = post.Id;
        VersionNo = post.Version;
        CategoryId = post.CategoryId;
        Title = post.Title;
        ContentHtml = post.ContentHtml;
        EditedByUserId = editedByUserId;
    }
}

/// <summary>Cảm xúc của một người với một bài: mỗi người một cảm xúc, đổi được (BT-S02).</summary>
public class EOfficeNewsfeedReaction : BaseEntity
{
    public Guid PostId { get; private set; }
    public Guid UserId { get; private set; }
    public string ReactionType { get; private set; } = "Like";

    private EOfficeNewsfeedReaction() { }

    public EOfficeNewsfeedReaction(Guid postId, Guid userId, string reactionType)
    {
        PostId = postId;
        UserId = userId;
        Change(reactionType);
    }

    public void Change(string reactionType)
    {
        if (!NewsfeedReactionTypes.IsValid(reactionType))
            throw new BusinessRuleViolationException("NEWSFEED_INVALID_REACTION", "Cảm xúc không hợp lệ.");
        if (ReactionType != reactionType && CreatedAtUtc != default) MarkUpdated();
        ReactionType = reactionType;
    }
}

/// <summary>Bình luận (BT-S03): trả lời một cấp, sửa / xoá của mình, quản trị ẩn kèm lý do (BT-S07).</summary>
public class EOfficeNewsfeedComment : BaseEntity
{
    public const int ContentMaxLength = 2000;

    public Guid PostId { get; private set; }
    public Guid? ParentCommentId { get; private set; }
    public Guid AuthorUserId { get; private set; }
    public string Content { get; private set; } = string.Empty;
    public bool IsEdited { get; private set; }
    public bool IsDeleted { get; private set; }
    public bool IsHidden { get; private set; }
    public Guid? HiddenByUserId { get; private set; }
    public DateTime? HiddenAtUtc { get; private set; }
    public string? HiddenReason { get; private set; }

    private EOfficeNewsfeedComment() { }

    public EOfficeNewsfeedComment(Guid postId, Guid? parentCommentId, Guid authorUserId, string content, bool hasAttachments)
    {
        PostId = postId;
        ParentCommentId = parentCommentId;
        AuthorUserId = authorUserId;
        Content = Normalize(content, hasAttachments);
    }

    public void Edit(string content, bool hasAttachments)
    {
        EnsureActive();
        Content = Normalize(content, hasAttachments);
        IsEdited = true;
        MarkUpdated();
    }

    public void Delete()
    {
        EnsureActive();
        IsDeleted = true;
        MarkUpdated();
    }

    public void Hide(Guid userId, string reason, DateTime nowUtc)
    {
        if (IsDeleted) throw new BusinessRuleViolationException("NEWSFEED_COMMENT_DELETED", "Bình luận đã bị xoá.");
        var trimmed = reason?.Trim();
        if (string.IsNullOrEmpty(trimmed)) throw new BusinessRuleViolationException("NEWSFEED_REASON_REQUIRED", "Vui lòng ghi lý do.");
        if (trimmed.Length > EOfficeNewsfeedPost.NoteMaxLength)
            throw new BusinessRuleViolationException("NEWSFEED_REASON_TOO_LONG", $"Lý do tối đa {EOfficeNewsfeedPost.NoteMaxLength} ký tự.");
        IsHidden = true;
        HiddenByUserId = userId;
        HiddenAtUtc = nowUtc;
        HiddenReason = trimmed;
        MarkUpdated();
    }

    public void Unhide()
    {
        IsHidden = false;
        HiddenByUserId = null;
        HiddenAtUtc = null;
        HiddenReason = null;
        MarkUpdated();
    }

    private void EnsureActive()
    {
        if (IsDeleted) throw new BusinessRuleViolationException("NEWSFEED_COMMENT_DELETED", "Bình luận đã bị xoá.");
        if (IsHidden) throw new BusinessRuleViolationException("NEWSFEED_COMMENT_HIDDEN", "Bình luận đã bị ẩn, không sửa được.");
    }

    private static string Normalize(string? content, bool hasAttachments)
    {
        var trimmed = (content ?? string.Empty).Trim();
        if (trimmed.Length == 0 && !hasAttachments)
            throw new BusinessRuleViolationException("NEWSFEED_COMMENT_EMPTY", "Bình luận trống.");
        if (trimmed.Length > ContentMaxLength)
            throw new BusinessRuleViolationException("NEWSFEED_COMMENT_TOO_LONG", $"Bình luận tối đa {ContentMaxLength} ký tự.");
        return trimmed;
    }
}

/// <summary>Lượt xem: mỗi người một lần (BT-S05).</summary>
public class EOfficeNewsfeedView : BaseEntity
{
    public Guid PostId { get; private set; }
    public Guid UserId { get; private set; }

    private EOfficeNewsfeedView() { }

    public EOfficeNewsfeedView(Guid postId, Guid userId)
    {
        PostId = postId;
        UserId = userId;
    }
}

/// <summary>Xác nhận "Đã đọc" thông báo bắt buộc (BT-S06).</summary>
public class EOfficeNewsfeedReadConfirmation : BaseEntity
{
    public Guid PostId { get; private set; }
    public Guid UserId { get; private set; }

    private EOfficeNewsfeedReadConfirmation() { }

    public EOfficeNewsfeedReadConfirmation(Guid postId, Guid userId)
    {
        PostId = postId;
        UserId = userId;
    }
}

/// <summary>Báo cáo vi phạm bài hoặc bình luận (BT-S07).</summary>
public class EOfficeNewsfeedReport : BaseEntity
{
    public Guid PostId { get; private set; }
    public Guid? CommentId { get; private set; }
    public Guid ReporterUserId { get; private set; }
    public string Reason { get; private set; } = string.Empty;
    public string Status { get; private set; } = NewsfeedReportStatuses.Open;
    public Guid? ResolvedByUserId { get; private set; }
    public DateTime? ResolvedAtUtc { get; private set; }
    public string? Resolution { get; private set; }

    private EOfficeNewsfeedReport() { }

    public EOfficeNewsfeedReport(Guid postId, Guid? commentId, Guid reporterUserId, string reason)
    {
        var trimmed = reason?.Trim();
        if (string.IsNullOrEmpty(trimmed)) throw new BusinessRuleViolationException("NEWSFEED_REASON_REQUIRED", "Vui lòng ghi lý do báo cáo.");
        if (trimmed.Length > EOfficeNewsfeedPost.NoteMaxLength)
            throw new BusinessRuleViolationException("NEWSFEED_REASON_TOO_LONG", $"Lý do tối đa {EOfficeNewsfeedPost.NoteMaxLength} ký tự.");
        PostId = postId;
        CommentId = commentId;
        ReporterUserId = reporterUserId;
        Reason = trimmed;
    }

    public void Resolve(string status, Guid userId, string? resolution, DateTime nowUtc)
    {
        if (Status != NewsfeedReportStatuses.Open)
            throw new BusinessRuleViolationException("NEWSFEED_REPORT_ALREADY_PROCESSED", "Báo cáo đã được xử lý.");
        if (status is not (NewsfeedReportStatuses.ContentRemoved or NewsfeedReportStatuses.Dismissed))
            throw new BusinessRuleViolationException("NEWSFEED_INVALID_REPORT_STATUS", "Cách xử lý báo cáo không hợp lệ.");
        Status = status;
        ResolvedByUserId = userId;
        ResolvedAtUtc = nowUtc;
        var trimmed = resolution?.Trim();
        Resolution = string.IsNullOrEmpty(trimmed) ? null : trimmed.Length > EOfficeNewsfeedPost.NoteMaxLength ? trimmed[..EOfficeNewsfeedPost.NoteMaxLength] : trimmed;
        MarkUpdated();
    }
}
