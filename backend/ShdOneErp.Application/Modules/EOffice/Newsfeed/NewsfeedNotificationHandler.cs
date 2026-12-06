using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.EOffice.Newsfeed;

/// <summary>Mã sự kiện thông báo Bảng tin (seed migration 20261206_0186).</summary>
public static class NewsfeedNotificationCodes
{
    public const string Submitted = "NTF-EO-NF-01";
    public const string Approved = "NTF-EO-NF-02";
    public const string Returned = "NTF-EO-NF-03";
    public const string Rejected = "NTF-EO-NF-04";
    public const string Mentioned = "NTF-EO-NF-05";
    public const string Commented = "NTF-EO-NF-06";
    public const string ReadConfirmRequired = "NTF-EO-NF-07";
    public const string Removed = "NTF-EO-NF-08";
    public const string Reported = "NTF-EO-NF-09";
}

/// <summary>
/// Chuyển sự kiện Bảng tin (outbox) thành thông báo trong ứng dụng. Người nhận luôn được lọc lại theo đối tượng xem của bài
/// (người ngoài đối tượng không nhận thông báo, kể cả khi bị nhắc tên). Không thông báo cho chính người thao tác.
/// Khoá chống trùng theo bài + người nhận với thông báo "cần xác nhận đã đọc", để sửa bài / duyệt lại không gửi lặp.
/// </summary>
public sealed class NewsfeedNotificationHandler :
    IEventHandler<NewsfeedPostSubmittedEvent>,
    IEventHandler<NewsfeedPostReviewedEvent>,
    IEventHandler<NewsfeedPostPublishedEvent>,
    IEventHandler<NewsfeedCommentAddedEvent>,
    IEventHandler<NewsfeedPostRemovedEvent>,
    IEventHandler<NewsfeedContentReportedEvent>
{
    private const string EntityType = "EOfficeNewsfeedPost";

    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;
    private readonly IUserScopeDirectory _directory;
    private readonly INewsfeedReader _reader;

    public NewsfeedNotificationHandler(IShdOneErpDbContext context, INotificationService notifications, IUserScopeDirectory directory,
        INewsfeedReader reader)
    {
        _context = context;
        _notifications = notifications;
        _directory = directory;
        _reader = reader;
    }

    public async Task HandleAsync(NewsfeedPostSubmittedEvent e, CancellationToken ct = default)
    {
        var post = await PostAsync(e.PostId, ct);
        if (post is null || post.Status != NewsfeedPostStatuses.Pending) return;
        var reviewers = (await _directory.GetUsersWithPermissionAsync(EOfficePermissions.NewsfeedApprove, e.LegalEntityId, null, null, ct))
            .Where(id => id != e.ActorUserId).Distinct().ToList();
        await PublishAsync(NewsfeedNotificationCodes.Submitted, reviewers, await ModelAsync(post, e.ActorUserId, ct), post.Id, e.EventId.ToString(), ct);
    }

    public async Task HandleAsync(NewsfeedPostReviewedEvent e, CancellationToken ct = default)
    {
        if (e.AuthorUserId == e.ActorUserId) return;
        var post = await PostAsync(e.PostId, ct);
        if (post is null) return;
        var model = await ModelAsync(post, e.ActorUserId, ct);
        model["reason"] = e.Note;
        var code = e.Decision == NewsfeedPostStatuses.Rejected ? NewsfeedNotificationCodes.Rejected : NewsfeedNotificationCodes.Returned;
        await PublishAsync(code, new[] { e.AuthorUserId }, model, post.Id, e.EventId.ToString(), ct);
    }

    public async Task HandleAsync(NewsfeedPostPublishedEvent e, CancellationToken ct = default)
    {
        var post = await PostAsync(e.PostId, ct);
        if (post is null || post.Status is not (NewsfeedPostStatuses.Published or NewsfeedPostStatuses.Scheduled)) return;
        var model = await ModelAsync(post, e.ActorUserId, ct);

        if (e.ApprovedByReviewer && e.AuthorUserId != e.ActorUserId)
        {
            model["publishText"] = e.IsScheduled && e.PublishAtUtc is { } at
                ? $"Bài sẽ tự hiện lúc {at.AddHours(7):dd/MM/yyyy HH:mm}."
                : "Bài đã hiện trên Bảng tin.";
            await PublishAsync(NewsfeedNotificationCodes.Approved, new[] { e.AuthorUserId }, model, post.Id, e.EventId.ToString(), ct);
        }

        // Bài hẹn giờ: chưa báo người xem để không lộ bài trước giờ đăng (giới hạn đã biết — xem báo cáo EO-23/24).
        if (e.IsScheduled) return;

        if (e.MentionUserIds.Count > 0)
        {
            var mentioned = (await _reader.FilterAudienceAsync(post.Id, e.MentionUserIds, ct)).Where(id => id != e.ActorUserId).ToList();
            model["where"] = "bài";
            await PublishAsync(NewsfeedNotificationCodes.Mentioned, mentioned, model, post.Id, $"nf-mention:{post.Id}:v{post.Version}", ct);
        }

        if (post.RequireReadConfirm)
        {
            var audience = (await _reader.GetAudienceUserIdsAsync(post.Id, ct)).Where(id => id != post.AuthorUserId).ToList();
            await PublishAsync(NewsfeedNotificationCodes.ReadConfirmRequired, audience, model, post.Id, $"nf-readconfirm:{post.Id}", ct);
        }
    }

    public async Task HandleAsync(NewsfeedCommentAddedEvent e, CancellationToken ct = default)
    {
        var post = await PostAsync(e.PostId, ct);
        if (post is null || !post.IsLiveAt(DateTime.UtcNow)) return;
        var model = await ModelAsync(post, e.ActorUserId, ct);
        model["excerpt"] = e.Excerpt;

        var mentioned = e.MentionUserIds.Count == 0
            ? new List<Guid>()
            : (await _reader.FilterAudienceAsync(post.Id, e.MentionUserIds, ct)).Where(id => id != e.ActorUserId).ToList();
        if (mentioned.Count > 0)
        {
            var mentionModel = new Dictionary<string, string?>(model) { ["where"] = "bình luận ở bài" };
            await PublishAsync(NewsfeedNotificationCodes.Mentioned, mentioned, mentionModel, post.Id, e.EventId.ToString(), ct);
        }

        // Tác giả bài và tác giả bình luận được trả lời (người đã được nhắc tên thì không nhận thêm thông báo bình luận).
        var parentAuthor = e.ParentCommentId is { } parentId
            ? await _context.EOfficeNewsfeedComments.AsNoTracking().Where(c => c.Id == parentId).Select(c => (Guid?)c.AuthorUserId).FirstOrDefaultAsync(ct)
            : null;
        if (parentAuthor is { } pa && pa != e.ActorUserId && !mentioned.Contains(pa))
        {
            var replyModel = new Dictionary<string, string?>(model) { ["action"] = "trả lời bình luận của bạn trong" };
            await PublishAsync(NewsfeedNotificationCodes.Commented, await _reader.FilterAudienceAsync(post.Id, new[] { pa }, ct), replyModel, post.Id,
                e.EventId.ToString(), ct);
        }
        if (post.AuthorUserId != e.ActorUserId && post.AuthorUserId != parentAuthor && !mentioned.Contains(post.AuthorUserId))
        {
            model["action"] = "bình luận về bài của bạn";
            await PublishAsync(NewsfeedNotificationCodes.Commented, new[] { post.AuthorUserId }, model, post.Id, e.EventId.ToString(), ct);
        }
    }

    public async Task HandleAsync(NewsfeedPostRemovedEvent e, CancellationToken ct = default)
    {
        if (e.AuthorUserId == e.ActorUserId) return;
        var post = await PostAsync(e.PostId, ct);
        if (post is null) return;
        var model = await ModelAsync(post, e.ActorUserId, ct);
        model["reason"] = e.Reason ?? "—";
        await PublishAsync(NewsfeedNotificationCodes.Removed, new[] { e.AuthorUserId }, model, post.Id, e.EventId.ToString(), ct);
    }

    public async Task HandleAsync(NewsfeedContentReportedEvent e, CancellationToken ct = default)
    {
        var post = await PostAsync(e.PostId, ct);
        if (post is null) return;
        var managers = (await _directory.GetUsersWithPermissionAsync(EOfficePermissions.NewsfeedManage, e.LegalEntityId, null, null, ct))
            .Where(id => id != e.ActorUserId).Distinct().ToList();
        var model = await ModelAsync(post, e.ActorUserId, ct);
        model["reason"] = e.Reason;
        model["target"] = e.CommentId.HasValue ? "một bình luận" : "bài";
        await PublishAsync(NewsfeedNotificationCodes.Reported, managers, model, post.Id, e.EventId.ToString(), ct);
    }

    private Task<EOfficeNewsfeedPost?> PostAsync(Guid id, CancellationToken ct)
        => _context.EOfficeNewsfeedPosts.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);

    private async Task<Dictionary<string, string?>> ModelAsync(EOfficeNewsfeedPost post, Guid actorUserId, CancellationToken ct)
    {
        var actorName = await _context.Users.AsNoTracking().Where(u => u.Id == actorUserId).Select(u => u.FullName).FirstOrDefaultAsync(ct);
        var categoryName = await _context.EOfficeNewsfeedCategories.AsNoTracking().Where(c => c.Id == post.CategoryId).Select(c => c.Name).FirstOrDefaultAsync(ct);
        return new Dictionary<string, string?>
        {
            ["postId"] = post.Id.ToString(),
            ["postTitle"] = post.Title,
            ["categoryName"] = categoryName,
            ["actorName"] = actorName ?? "Hệ thống",
        };
    }

    private Task PublishAsync(string code, IReadOnlyCollection<Guid> recipients, IReadOnlyDictionary<string, string?> model, Guid postId,
        string correlationKey, CancellationToken ct)
    {
        if (recipients.Count == 0) return Task.CompletedTask;
        return _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = code,
            RecipientUserIds = recipients,
            Model = model,
            EntityType = EntityType,
            EntityId = postId,
            CorrelationKey = correlationKey,
        }, ct);
    }
}
