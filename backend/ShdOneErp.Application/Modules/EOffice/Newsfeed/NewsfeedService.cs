using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.EOffice.Newsfeed;

/// <summary>
/// Bảng tin (EO-19..EO-25). Ghi qua EF Core, đọc qua SP (<see cref="INewsfeedReader"/>). Policy của endpoint chỉ là cổng ngoài:
/// mỗi thao tác kiểm lại quyền tại pháp nhân của bài, và quyền xem bài tính ở SQL (fn_EOffice_Newsfeed_Access) — một nguồn duy nhất.
/// Bài không xem được và bài không tồn tại trả cùng một lỗi NOT_FOUND để không lộ bài ngoài đối tượng.
/// </summary>
public sealed class NewsfeedService : INewsfeedService
{
    public const string PostOwnerType = "NewsfeedPost";
    public const string CommentOwnerType = "NewsfeedComment";
    public const int MaxAttachmentsPerPost = 30;
    public const int MaxAttachmentsPerComment = 4;
    public const int MaxMentions = 30;
    public static readonly TimeSpan MaxScheduleAhead = TimeSpan.FromDays(365);

    private const string NotFoundMessage = "Không tìm thấy bài hoặc bạn không có quyền xem bài này.";
    private const string AlreadyProcessedMessage = "Bài đã được xử lý bởi người khác. Vui lòng tải lại danh sách.";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly INewsfeedReader _reader;
    private readonly IEOfficeAttachmentLinker _attachments;

    public NewsfeedService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, INewsfeedReader reader,
        IEOfficeAttachmentLinker attachments)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
        _attachments = attachments;
    }

    private static DateTime Now => DateTime.UtcNow;

    private Task<bool> HasAsync(string code, Guid? legalEntityId, CancellationToken ct)
        => EOfficePermissions.HasAsync(_permissions, _currentUser.UserId, code, legalEntityId, ct);

    private static Result Forbidden(string code) => Result.Fail("FORBIDDEN", $"Bạn không có quyền {code} tại pháp nhân này.");
    private static Result NotFound() => Result.Fail("NOT_FOUND", NotFoundMessage);
    private static Result Unauthenticated() => Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");

    // =====================================================================
    // EO-19 — thiết lập
    // =====================================================================

    public Task<IReadOnlyList<NewsfeedCategoryDto>> GetCategoriesAsync(bool includeInactive, CancellationToken ct = default)
        => _reader.GetCategoriesAsync(includeInactive, ct);

    public async Task<Result<Guid>> CreateCategoryAsync(SaveNewsfeedCategoryRequest request, CancellationToken ct = default)
    {
        if (!await HasAsync(EOfficePermissions.SettingManage, null, ct))
            return Result<Guid>.Fail("FORBIDDEN", "Danh mục Bảng tin dùng chung toàn hệ thống: cần quyền eoffice.setting.manage ở phạm vi toàn hệ thống.");

        return await Guard(async () =>
        {
            var category = new EOfficeNewsfeedCategory(request.Code, request.Name, request.Color, request.SortOrder);
            if (await _context.EOfficeNewsfeedCategories.AnyAsync(c => c.Code == category.Code, ct))
                return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã danh mục {category.Code} đã tồn tại.");
            if (!request.IsActive) category.Update(category.Name, category.Color, category.SortOrder, false);
            _context.EOfficeNewsfeedCategories.Add(category);
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(category.Id, "Đã thêm danh mục.");
        });
    }

    public async Task<Result> UpdateCategoryAsync(Guid id, SaveNewsfeedCategoryRequest request, CancellationToken ct = default)
    {
        if (!await HasAsync(EOfficePermissions.SettingManage, null, ct))
            return Result.Fail("FORBIDDEN", "Danh mục Bảng tin dùng chung toàn hệ thống: cần quyền eoffice.setting.manage ở phạm vi toàn hệ thống.");
        var category = await _context.EOfficeNewsfeedCategories.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (category == null) return Result.Fail("NOT_FOUND", "Không tìm thấy danh mục.");
        var conflict = EOfficeConcurrency.Check(category.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            category.Update(request.Name, request.Color, request.SortOrder, request.IsActive);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã lưu danh mục.");
        });
    }

    public async Task<IReadOnlyList<NewsfeedAudienceOptionDto>> GetAudienceOptionsAsync(CancellationToken ct = default)
        => _currentUser.UserId is { } me ? await _reader.GetAudienceOptionsAsync(me, ct) : Array.Empty<NewsfeedAudienceOptionDto>();

    public async Task<IReadOnlyList<NewsfeedMentionCandidateDto>> SearchMentionCandidatesAsync(string? searchTerm, CancellationToken ct = default)
        => _currentUser.UserId is { } me ? await _reader.SearchMentionCandidatesAsync(searchTerm, me, ct) : Array.Empty<NewsfeedMentionCandidateDto>();

    // =====================================================================
    // EO-20 — soạn, gửi, sửa, gỡ
    // =====================================================================

    public async Task<Result<NewsfeedSaveResultDto>> CreatePostAsync(SaveNewsfeedPostRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<NewsfeedSaveResultDto>(Unauthenticated());
        if (request.LegalEntityId == Guid.Empty || !await HasAsync(EOfficePermissions.NewsfeedCreate, request.LegalEntityId, ct))
            return Fail<NewsfeedSaveResultDto>(Forbidden(EOfficePermissions.NewsfeedCreate));
        if (!await _context.LegalEntities.AnyAsync(x => x.Id == request.LegalEntityId, ct))
            return Result<NewsfeedSaveResultDto>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        var content = await BuildContentAsync(request, isNew: true, ct);
        if (!content.Success) return Fail<NewsfeedSaveResultDto>(content);

        return await Guard(async () =>
        {
            var post = new EOfficeNewsfeedPost(request.LegalEntityId, me, content.Data!);
            _context.EOfficeNewsfeedPosts.Add(post);

            var linked = await LinkPostAttachmentsAsync(post, request.AttachmentIds, ct);
            if (!linked.Success) return Fail<NewsfeedSaveResultDto>(linked);

            if (request.Submit) await SubmitAsync(post, me, request.MentionUserIds, ct);

            await _context.SaveChangesAsync(ct);
            return Result<NewsfeedSaveResultDto>.Ok(new NewsfeedSaveResultDto { Id = post.Id, Status = post.Status }, SavedMessage(post));
        });
    }

    public async Task<Result<NewsfeedSaveResultDto>> UpdatePostAsync(Guid postId, SaveNewsfeedPostRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<NewsfeedSaveResultDto>(Unauthenticated());
        var post = await _context.EOfficeNewsfeedPosts.Include(p => p.Audiences).FirstOrDefaultAsync(p => p.Id == postId, ct);
        if (post == null || post.AuthorUserId != me) return Fail<NewsfeedSaveResultDto>(NotFound());
        if (!await HasAsync(EOfficePermissions.NewsfeedCreate, post.LegalEntityId, ct))
            return Fail<NewsfeedSaveResultDto>(Forbidden(EOfficePermissions.NewsfeedCreate));
        if (request.LegalEntityId != Guid.Empty && request.LegalEntityId != post.LegalEntityId)
            return Result<NewsfeedSaveResultDto>.Fail("NEWSFEED_LEGAL_ENTITY_LOCKED", "Không đổi được pháp nhân của bài đã tạo.");
        var conflict = EOfficeConcurrency.Check(post.RowVersion, request.RowVersionBase64);
        if (conflict != null) return Fail<NewsfeedSaveResultDto>(conflict);

        var content = await BuildContentAsync(request, isNew: false, ct, post.PublishAtUtc);
        if (!content.Success) return Fail<NewsfeedSaveResultDto>(content);

        return await Guard(async () =>
        {
            var wasOut = post.Status is NewsfeedPostStatuses.Published or NewsfeedPostStatuses.Scheduled;
            if (post.SubmittedAtUtc.HasValue)
                _context.EOfficeNewsfeedPostVersions.Add(new EOfficeNewsfeedPostVersion(post, me));

            post.Edit(content.Data!);
            var linked = await LinkPostAttachmentsAsync(post, request.AttachmentIds, ct);
            if (!linked.Success) return Fail<NewsfeedSaveResultDto>(linked);

            // BT-F05 (PO 15/12/2026): sửa bài đã đăng thì phải duyệt lại nếu pháp nhân bật duyệt — bài rời feed tới khi được duyệt.
            if (post.Status != NewsfeedPostStatuses.Pending && (wasOut || request.Submit)) await SubmitAsync(post, me, request.MentionUserIds, ct);

            await _context.SaveChangesAsync(ct);
            return Result<NewsfeedSaveResultDto>.Ok(new NewsfeedSaveResultDto { Id = post.Id, Status = post.Status }, SavedMessage(post));
        });
    }

    public async Task<Result> RemovePostAsync(Guid postId, NewsfeedReasonRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var post = await _context.EOfficeNewsfeedPosts.FirstOrDefaultAsync(p => p.Id == postId, ct);
        if (post == null) return NotFound();

        var isAuthor = post.AuthorUserId == me;
        var canManage = await HasAsync(EOfficePermissions.NewsfeedManage, post.LegalEntityId, ct);
        if (!isAuthor && !canManage) return NotFound();
        if (!isAuthor && string.IsNullOrWhiteSpace(request.Reason))
            return Result.Fail("NEWSFEED_REASON_REQUIRED", "Vui lòng ghi lý do gỡ bài.");
        var conflict = EOfficeConcurrency.Check(post.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            if (post.Status == NewsfeedPostStatuses.Draft)
            {
                // Bài nháp: xoá hẳn cùng tệp đính kèm (chưa ai khác thấy).
                await _attachments.SyncAsync(PostOwnerType, post.Id, post.LegalEntityId, Array.Empty<Guid>(), ct);
                _context.EOfficeNewsfeedPosts.Remove(post);
                await _context.SaveChangesAsync(ct);
                return Result.Ok("Đã xoá bài nháp.");
            }

            post.Remove(me, request.Reason, Now);
            if (!isAuthor)
                post.AddDomainEvent(new NewsfeedPostRemovedEvent { PostId = post.Id, ActorUserId = me, AuthorUserId = post.AuthorUserId, Reason = post.RemovedReason });
            await ResolveOpenReportsAsync(post.Id, null, me, "Đã gỡ bài.", ct);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã gỡ bài.");
        });
    }

    public async Task<Result<PagedResult<NewsfeedPostListItemDto>>> GetMinePostsAsync(string? status, int pageNumber, int pageSize, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<PagedResult<NewsfeedPostListItemDto>>(Unauthenticated());
        return Result<PagedResult<NewsfeedPostListItemDto>>.Ok(await _reader.GetMineAsync(me, status, pageNumber, pageSize, ct));
    }

    // =====================================================================
    // EO-21 — duyệt
    // =====================================================================

    public async Task<Result<PagedResult<NewsfeedPostListItemDto>>> GetReviewQueueAsync(NewsfeedReviewQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<PagedResult<NewsfeedPostListItemDto>>(Unauthenticated());
        return Result<PagedResult<NewsfeedPostListItemDto>>.Ok(await _reader.GetReviewQueueAsync(me, query, ct));
    }

    public async Task<Result<NewsfeedSaveResultDto>> ReviewPostAsync(Guid postId, ReviewNewsfeedPostRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<NewsfeedSaveResultDto>(Unauthenticated());
        var post = await _context.EOfficeNewsfeedPosts.FirstOrDefaultAsync(p => p.Id == postId, ct);
        if (post == null || post.Status == NewsfeedPostStatuses.Draft) return Fail<NewsfeedSaveResultDto>(NotFound());
        if (!await HasAsync(EOfficePermissions.NewsfeedApprove, post.LegalEntityId, ct))
            return Fail<NewsfeedSaveResultDto>(Forbidden(EOfficePermissions.NewsfeedApprove));

        // BT-A03: người thứ hai duyệt cùng bài nhận 409 "bài đã được xử lý".
        if (post.Status != NewsfeedPostStatuses.Pending)
            return Result<NewsfeedSaveResultDto>.Fail(EOfficeConcurrency.ConflictCode, AlreadyProcessedMessage);
        var conflict = EOfficeConcurrency.Check(post.RowVersion, request.RowVersionBase64);
        if (conflict != null) return Result<NewsfeedSaveResultDto>.Fail(conflict.ErrorCode!, AlreadyProcessedMessage);

        return await Guard(async () =>
        {
            switch (request.Decision)
            {
                case NewsfeedReviewDecisions.Approve:
                    post.Approve(me, Now);
                    post.AddDomainEvent(PublishedEvent(post, me, approvedByReviewer: true, Array.Empty<Guid>()));
                    break;
                case NewsfeedReviewDecisions.Return:
                    post.Return(me, request.Note ?? string.Empty, Now);
                    post.AddDomainEvent(ReviewedEvent(post, me));
                    break;
                case NewsfeedReviewDecisions.Reject:
                    post.Reject(me, request.Note ?? string.Empty, Now);
                    post.AddDomainEvent(ReviewedEvent(post, me));
                    break;
                default:
                    return Result<NewsfeedSaveResultDto>.Fail("NEWSFEED_INVALID_DECISION", "Quyết định duyệt không hợp lệ.");
            }

            await _context.SaveChangesAsync(ct);
            var message = request.Decision switch
            {
                NewsfeedReviewDecisions.Approve => post.Status == NewsfeedPostStatuses.Scheduled ? "Đã duyệt. Bài sẽ tự hiện đúng giờ hẹn." : "Đã duyệt và đăng bài.",
                NewsfeedReviewDecisions.Return => "Đã trả lại bài cho người đăng.",
                _ => "Đã từ chối bài."
            };
            return Result<NewsfeedSaveResultDto>.Ok(new NewsfeedSaveResultDto { Id = post.Id, Status = post.Status }, message);
        }, alreadyProcessedAsConflict: true);
    }

    // =====================================================================
    // EO-22 — feed, chi tiết, ghim, lượt xem
    // =====================================================================

    public async Task<Result<PagedResult<NewsfeedPostDto>>> GetFeedAsync(NewsfeedFeedQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<PagedResult<NewsfeedPostDto>>(Unauthenticated());
        var page = await _reader.GetFeedAsync(me, query, ct);
        if (page.Items.Count > 0)
        {
            var files = await _reader.GetAttachmentsByPostsAsync(page.Items.Select(p => p.Id).ToList(), me, ct);
            var byPost = files.GroupBy(f => f.OwnerId!.Value).ToDictionary(g => g.Key, g => (IReadOnlyList<EOfficeAttachmentDto>)g.ToList());
            foreach (var post in page.Items)
                post.Attachments = byPost.TryGetValue(post.Id, out var list) ? list : Array.Empty<EOfficeAttachmentDto>();
        }
        return Result<PagedResult<NewsfeedPostDto>>.Ok(page);
    }

    public async Task<Result<NewsfeedPostDto>> GetPostAsync(Guid postId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<NewsfeedPostDto>(Unauthenticated());
        var post = await _reader.GetByIdAsync(postId, me, ct);
        if (post == null) return Fail<NewsfeedPostDto>(NotFound());
        post.Attachments = await _reader.GetAttachmentsByPostsAsync(new[] { postId }, me, ct);
        return Result<NewsfeedPostDto>.Ok(post);
    }

    public async Task<Result> PinPostAsync(Guid postId, PinNewsfeedPostRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is null) return Unauthenticated();
        var post = await _context.EOfficeNewsfeedPosts.FirstOrDefaultAsync(p => p.Id == postId, ct);
        if (post == null) return NotFound();
        if (!await HasAsync(EOfficePermissions.NewsfeedApprove, post.LegalEntityId, ct)) return Forbidden(EOfficePermissions.NewsfeedApprove);
        var conflict = EOfficeConcurrency.Check(post.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            post.SetPinned(request.Pinned, Now);
            await _context.SaveChangesAsync(ct);
            return Result.Ok(request.Pinned ? "Đã ghim bài lên đầu Bảng tin." : "Đã bỏ ghim bài.");
        });
    }

    public async Task<Result> RecordViewAsync(Guid postId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var access = await _reader.GetAccessAsync(postId, me, ct);
        if (access == null || !access.IsLive) return NotFound();
        if (await _context.EOfficeNewsfeedViews.AnyAsync(v => v.PostId == postId && v.UserId == me, ct)) return Result.Ok();

        _context.EOfficeNewsfeedViews.Add(new EOfficeNewsfeedView(postId, me));
        return await SaveIgnoringDuplicateAsync(ct);
    }

    public async Task<Result<NewsfeedSummaryDto>> GetSummaryAsync(CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<NewsfeedSummaryDto>(Unauthenticated());
        return Result<NewsfeedSummaryDto>.Ok(await _reader.GetSummaryAsync(me, ct));
    }

    // =====================================================================
    // EO-23 — cảm xúc, bình luận
    // =====================================================================

    public async Task<Result> ReactAsync(Guid postId, ReactNewsfeedPostRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var access = await _reader.GetAccessAsync(postId, me, ct);
        if (access == null || !access.CanInteract) return NotFound();
        var type = string.IsNullOrWhiteSpace(request.ReactionType) ? null : request.ReactionType.Trim();
        if (type != null && !NewsfeedReactionTypes.IsValid(type)) return Result.Fail("NEWSFEED_INVALID_REACTION", "Cảm xúc không hợp lệ.");

        var existing = await _context.EOfficeNewsfeedReactions.FirstOrDefaultAsync(r => r.PostId == postId && r.UserId == me, ct);
        if (type == null)
        {
            if (existing == null) return Result.Ok();
            _context.EOfficeNewsfeedReactions.Remove(existing);
        }
        else if (existing == null)
        {
            _context.EOfficeNewsfeedReactions.Add(new EOfficeNewsfeedReaction(postId, me, type));
        }
        else
        {
            existing.Change(type);
        }

        try
        {
            await _context.SaveChangesAsync(ct);
            return Result.Ok();
        }
        catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException || EOfficeConcurrency.IsDuplicateKey(ex))
        {
            // Bấm cảm xúc ở hai tab cùng lúc: kết quả cuối vẫn là một cảm xúc mỗi người.
            return Result.Fail(EOfficeConcurrency.ConflictCode, "Cảm xúc vừa được cập nhật ở nơi khác. Vui lòng thử lại.");
        }
    }

    public async Task<Result<IReadOnlyList<NewsfeedReactionUserDto>>> GetReactionsAsync(Guid postId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<IReadOnlyList<NewsfeedReactionUserDto>>(Unauthenticated());
        if (await _reader.GetAccessAsync(postId, me, ct) == null) return Fail<IReadOnlyList<NewsfeedReactionUserDto>>(NotFound());
        return Result<IReadOnlyList<NewsfeedReactionUserDto>>.Ok(await _reader.GetReactionsAsync(postId, me, ct));
    }

    public async Task<Result<NewsfeedCommentListDto>> GetCommentsAsync(Guid postId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<NewsfeedCommentListDto>(Unauthenticated());
        var access = await _reader.GetAccessAsync(postId, me, ct);
        if (access == null) return Fail<NewsfeedCommentListDto>(NotFound());

        var (rows, files) = await _reader.GetCommentsAsync(postId, me, ct);
        var byComment = files.GroupBy(f => f.OwnerId!.Value).ToDictionary(g => g.Key, g => (IReadOnlyList<EOfficeAttachmentDto>)g.ToList());
        var items = rows.Select(r => new NewsfeedCommentDto
        {
            Id = r.Id,
            PostId = r.PostId,
            ParentCommentId = r.ParentCommentId,
            AuthorUserId = r.AuthorUserId,
            AuthorName = r.AuthorName,
            Content = r.Content,
            IsEdited = r.IsEdited,
            IsHidden = r.IsHidden,
            HiddenReason = r.IsHidden && (access.CanManage || r.IsMine) ? r.HiddenReason : null,
            CreatedAtUtc = r.CreatedAtUtc,
            UpdatedAtUtc = r.UpdatedAtUtc,
            RowVersionBase64 = r.RowVersion != null ? Convert.ToBase64String(r.RowVersion) : null,
            IsMine = r.IsMine,
            Attachments = byComment.TryGetValue(r.Id, out var list) ? list : Array.Empty<EOfficeAttachmentDto>(),
        }).ToList();

        return Result<NewsfeedCommentListDto>.Ok(new NewsfeedCommentListDto
        {
            CanModerate = access.CanManage,
            CommentsEnabled = access.AllowComments && access.CanInteract,
            Items = items,
        });
    }

    public async Task<Result<Guid>> AddCommentAsync(Guid postId, SaveNewsfeedCommentRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<Guid>(Unauthenticated());
        var access = await _reader.GetAccessAsync(postId, me, ct);
        if (access == null || !access.CanInteract) return Fail<Guid>(NotFound());
        if (!access.AllowComments) return Result<Guid>.Fail("NEWSFEED_COMMENTS_DISABLED", "Bài này đã tắt bình luận.");

        if (request.ParentCommentId is { } parentId)
        {
            var parent = await _context.EOfficeNewsfeedComments.AsNoTracking().FirstOrDefaultAsync(c => c.Id == parentId, ct);
            if (parent == null || parent.PostId != postId || parent.IsDeleted || parent.IsHidden)
                return Result<Guid>.Fail("NEWSFEED_INVALID_PARENT_COMMENT", "Bình luận được trả lời không còn tồn tại.");
            // Trả lời một cấp: trả lời một câu trả lời thì gắn vào bình luận gốc.
            if (parent.ParentCommentId.HasValue) request.ParentCommentId = parent.ParentCommentId;
        }

        var attachmentCheck = await CheckCommentAttachmentsAsync(request, me, ct);
        if (!attachmentCheck.Success) return Fail<Guid>(attachmentCheck);

        return await Guard(async () =>
        {
            var comment = new EOfficeNewsfeedComment(postId, request.ParentCommentId, me, request.Content, request.AttachmentIds.Count > 0);
            _context.EOfficeNewsfeedComments.Add(comment);
            if (request.AttachmentIds.Count > 0)
            {
                var linked = await _attachments.SyncAsync(CommentOwnerType, comment.Id, request.AttachmentLegalEntityId!.Value, request.AttachmentIds, ct);
                if (!linked.Success) return Fail<Guid>(linked);
            }

            comment.AddDomainEvent(new NewsfeedCommentAddedEvent
            {
                PostId = postId,
                ActorUserId = me,
                CommentId = comment.Id,
                ParentCommentId = comment.ParentCommentId,
                Excerpt = Excerpt(comment.Content),
                MentionUserIds = CleanMentions(request.MentionUserIds, me),
            });
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(comment.Id, "Đã gửi bình luận.");
        });
    }

    public async Task<Result> UpdateCommentAsync(Guid postId, Guid commentId, SaveNewsfeedCommentRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var comment = await _context.EOfficeNewsfeedComments.FirstOrDefaultAsync(c => c.Id == commentId && c.PostId == postId, ct);
        if (comment == null || comment.AuthorUserId != me || comment.IsDeleted) return Result.Fail("NOT_FOUND", "Không tìm thấy bình luận.");
        var access = await _reader.GetAccessAsync(postId, me, ct);
        if (access == null || !access.CanInteract) return NotFound();
        if (!access.AllowComments) return Result.Fail("NEWSFEED_COMMENTS_DISABLED", "Bài này đã tắt bình luận.");
        var conflict = EOfficeConcurrency.Check(comment.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        var attachmentCheck = await CheckCommentAttachmentsAsync(request, me, ct, comment.Id);
        if (!attachmentCheck.Success) return attachmentCheck;

        return await Guard(async () =>
        {
            comment.Edit(request.Content, request.AttachmentIds.Count > 0);
            var legalEntityId = request.AttachmentLegalEntityId
                                ?? await _context.EOfficeAttachments.Where(a => a.OwnerType == CommentOwnerType && a.OwnerId == comment.Id)
                                    .Select(a => (Guid?)a.LegalEntityId).FirstOrDefaultAsync(ct)
                                ?? access.LegalEntityId;
            var linked = await _attachments.SyncAsync(CommentOwnerType, comment.Id, legalEntityId, request.AttachmentIds, ct);
            if (!linked.Success) return linked;
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã sửa bình luận.");
        });
    }

    public async Task<Result> DeleteCommentAsync(Guid postId, Guid commentId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var comment = await _context.EOfficeNewsfeedComments.FirstOrDefaultAsync(c => c.Id == commentId && c.PostId == postId, ct);
        if (comment == null || comment.AuthorUserId != me || comment.IsDeleted) return Result.Fail("NOT_FOUND", "Không tìm thấy bình luận.");
        if (await _reader.GetAccessAsync(postId, me, ct) == null) return NotFound();

        return await Guard(async () =>
        {
            comment.Delete();
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã xoá bình luận.");
        });
    }

    // =====================================================================
    // EO-24 — xác nhận đã đọc
    // =====================================================================

    public async Task<Result> ConfirmReadAsync(Guid postId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var access = await _reader.GetAccessAsync(postId, me, ct);
        if (access == null || !access.CanInteract) return NotFound();
        var requires = await _context.EOfficeNewsfeedPosts.Where(p => p.Id == postId).Select(p => p.RequireReadConfirm).FirstOrDefaultAsync(ct);
        if (!requires) return Result.Fail("NEWSFEED_READ_CONFIRM_NOT_REQUIRED", "Bài này không yêu cầu xác nhận đã đọc.");
        if (await _context.EOfficeNewsfeedReadConfirmations.AnyAsync(r => r.PostId == postId && r.UserId == me, ct))
            return Result.Ok("Bạn đã xác nhận đã đọc.");

        _context.EOfficeNewsfeedReadConfirmations.Add(new EOfficeNewsfeedReadConfirmation(postId, me));
        if (!await _context.EOfficeNewsfeedViews.AnyAsync(v => v.PostId == postId && v.UserId == me, ct))
            _context.EOfficeNewsfeedViews.Add(new EOfficeNewsfeedView(postId, me));
        var saved = await SaveIgnoringDuplicateAsync(ct);
        return saved.Success ? Result.Ok("Đã xác nhận đã đọc.") : saved;
    }

    public async Task<Result<NewsfeedReadStatsDto>> GetReadStatsAsync(Guid postId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<NewsfeedReadStatsDto>(Unauthenticated());
        var access = await _reader.GetAccessAsync(postId, me, ct);
        if (access == null) return Fail<NewsfeedReadStatsDto>(NotFound());
        if (!access.IsAuthor && !access.CanApprove && !access.CanManage)
            return Result<NewsfeedReadStatsDto>.Fail("FORBIDDEN", "Chỉ người đăng, người duyệt và quản trị nội dung xem được danh sách đã đọc.");

        var rows = await _reader.GetReadConfirmationsAsync(postId, me, ct);
        return Result<NewsfeedReadStatsDto>.Ok(new NewsfeedReadStatsDto
        {
            AudienceCount = rows.Count,
            ConfirmedCount = rows.Count(r => r.ConfirmedAtUtc.HasValue),
            ViewedCount = rows.Count(r => r.HasViewed),
            Items = rows,
        });
    }

    // =====================================================================
    // EO-25 — báo cáo vi phạm, ẩn bình luận
    // =====================================================================

    public async Task<Result> ReportAsync(Guid postId, ReportNewsfeedContentRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var access = await _reader.GetAccessAsync(postId, me, ct);
        if (access == null || !access.CanInteract) return NotFound();
        if (request.CommentId is { } commentId
            && !await _context.EOfficeNewsfeedComments.AnyAsync(c => c.Id == commentId && c.PostId == postId && !c.IsDeleted, ct))
            return Result.Fail("NOT_FOUND", "Không tìm thấy bình luận.");
        if (await _context.EOfficeNewsfeedReports.AnyAsync(r => r.PostId == postId && r.CommentId == request.CommentId && r.ReporterUserId == me
                                                               && r.Status == NewsfeedReportStatuses.Open, ct))
            return Result.Ok("Bạn đã báo cáo nội dung này, quản trị viên đang xem xét.");

        return await Guard(async () =>
        {
            var report = new EOfficeNewsfeedReport(postId, request.CommentId, me, request.Reason);
            report.AddDomainEvent(new NewsfeedContentReportedEvent
            {
                PostId = postId, ActorUserId = me, ReportId = report.Id, CommentId = request.CommentId,
                LegalEntityId = access.LegalEntityId, Reason = report.Reason,
            });
            _context.EOfficeNewsfeedReports.Add(report);
            try
            {
                await _context.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (EOfficeConcurrency.IsDuplicateKey(ex))
            {
                return Result.Ok("Bạn đã báo cáo nội dung này, quản trị viên đang xem xét.");
            }
            return Result.Ok("Đã gửi báo cáo. Cảm ơn bạn.");
        });
    }

    public async Task<Result<PagedResult<NewsfeedReportDto>>> GetReportsAsync(NewsfeedReportQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<PagedResult<NewsfeedReportDto>>(Unauthenticated());
        return Result<PagedResult<NewsfeedReportDto>>.Ok(await _reader.GetReportsAsync(me, query, ct));
    }

    public async Task<Result> ResolveReportAsync(Guid reportId, ResolveNewsfeedReportRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var report = await _context.EOfficeNewsfeedReports.FirstOrDefaultAsync(r => r.Id == reportId, ct);
        if (report == null) return Result.Fail("NOT_FOUND", "Không tìm thấy báo cáo.");
        var post = await _context.EOfficeNewsfeedPosts.FirstOrDefaultAsync(p => p.Id == report.PostId, ct);
        if (post == null) return Result.Fail("NOT_FOUND", "Không tìm thấy báo cáo.");
        if (!await HasAsync(EOfficePermissions.NewsfeedManage, post.LegalEntityId, ct)) return Forbidden(EOfficePermissions.NewsfeedManage);
        if (report.Status != NewsfeedReportStatuses.Open)
            return Result.Fail(EOfficeConcurrency.ConflictCode, "Báo cáo đã được người khác xử lý. Vui lòng tải lại danh sách.");
        var conflict = EOfficeConcurrency.Check(report.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            if (request.Action == "RemoveContent")
            {
                var reason = string.IsNullOrWhiteSpace(request.Resolution) ? report.Reason : request.Resolution!;
                if (report.CommentId is { } commentId)
                {
                    var comment = await _context.EOfficeNewsfeedComments.FirstOrDefaultAsync(c => c.Id == commentId, ct);
                    if (comment is { IsDeleted: false, IsHidden: false }) comment.Hide(me, reason, Now);
                }
                else if (post.Status != NewsfeedPostStatuses.Removed)
                {
                    post.Remove(me, reason, Now);
                    post.AddDomainEvent(new NewsfeedPostRemovedEvent { PostId = post.Id, ActorUserId = me, AuthorUserId = post.AuthorUserId, Reason = post.RemovedReason });
                }
                await ResolveOpenReportsAsync(report.PostId, report.CommentId, me, reason, ct);
                await _context.SaveChangesAsync(ct);
                return Result.Ok(report.CommentId.HasValue ? "Đã ẩn bình luận bị báo cáo." : "Đã gỡ bài bị báo cáo.");
            }

            if (request.Action != "Dismiss") return Result.Fail("NEWSFEED_INVALID_REPORT_STATUS", "Cách xử lý báo cáo không hợp lệ.");
            report.Resolve(NewsfeedReportStatuses.Dismissed, me, request.Resolution, Now);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã bỏ qua báo cáo.");
        });
    }

    public async Task<Result> HideCommentAsync(Guid postId, Guid commentId, NewsfeedReasonRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var (comment, error) = await LoadModeratedCommentAsync(postId, commentId, ct);
        if (error != null) return error;
        var conflict = EOfficeConcurrency.Check(comment!.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            comment.Hide(me, request.Reason ?? string.Empty, Now);
            await ResolveOpenReportsAsync(postId, commentId, me, comment.HiddenReason, ct);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã ẩn bình luận.");
        });
    }

    public async Task<Result> UnhideCommentAsync(Guid postId, Guid commentId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is null) return Unauthenticated();
        var (comment, error) = await LoadModeratedCommentAsync(postId, commentId, ct);
        if (error != null) return error;

        return await Guard(async () =>
        {
            comment!.Unhide();
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã hiện lại bình luận.");
        });
    }

    // =====================================================================
    // Hỗ trợ
    // =====================================================================

    private async Task<(EOfficeNewsfeedComment? Comment, Result? Error)> LoadModeratedCommentAsync(Guid postId, Guid commentId, CancellationToken ct)
    {
        var comment = await _context.EOfficeNewsfeedComments.FirstOrDefaultAsync(c => c.Id == commentId && c.PostId == postId && !c.IsDeleted, ct);
        if (comment == null) return (null, Result.Fail("NOT_FOUND", "Không tìm thấy bình luận."));
        var legalEntityId = await _context.EOfficeNewsfeedPosts.Where(p => p.Id == postId).Select(p => p.LegalEntityId).FirstAsync(ct);
        if (!await HasAsync(EOfficePermissions.NewsfeedManage, legalEntityId, ct)) return (null, Forbidden(EOfficePermissions.NewsfeedManage));
        return (comment, null);
    }

    private async Task ResolveOpenReportsAsync(Guid postId, Guid? commentId, Guid userId, string? resolution, CancellationToken ct)
    {
        var open = await _context.EOfficeNewsfeedReports
            .Where(r => r.PostId == postId && r.Status == NewsfeedReportStatuses.Open && (commentId == null || r.CommentId == commentId))
            .ToListAsync(ct);
        foreach (var r in open) r.Resolve(NewsfeedReportStatuses.ContentRemoved, userId, resolution, Now);
    }

    /// <summary>Gửi bài: duyệt hay đăng ngay tuỳ cài đặt pháp nhân và quyền duyệt của người gửi; phát sự kiện tương ứng.</summary>
    private async Task SubmitAsync(EOfficeNewsfeedPost post, Guid me, IReadOnlyCollection<Guid> mentionUserIds, CancellationToken ct)
    {
        var setting = await _context.EOfficeLegalEntitySettings.AsNoTracking().FirstOrDefaultAsync(s => s.LegalEntityId == post.LegalEntityId, ct);
        var requireApproval = setting?.NewsfeedRequireApproval ?? true;
        var selfPublish = setting?.NewsfeedApproverSelfPublish ?? true;
        var needsReview = requireApproval && !(selfPublish && await HasAsync(EOfficePermissions.NewsfeedApprove, post.LegalEntityId, ct));

        post.Submit(needsReview, Now);
        if (post.Status == NewsfeedPostStatuses.Pending)
            post.AddDomainEvent(new NewsfeedPostSubmittedEvent { PostId = post.Id, ActorUserId = me, LegalEntityId = post.LegalEntityId });
        else
            post.AddDomainEvent(PublishedEvent(post, me, approvedByReviewer: false, CleanMentions(mentionUserIds, me)));
    }

    private static NewsfeedPostPublishedEvent PublishedEvent(EOfficeNewsfeedPost post, Guid actor, bool approvedByReviewer, IReadOnlyList<Guid> mentions) => new()
    {
        PostId = post.Id,
        ActorUserId = actor,
        AuthorUserId = post.AuthorUserId,
        ApprovedByReviewer = approvedByReviewer,
        IsScheduled = post.Status == NewsfeedPostStatuses.Scheduled,
        PublishAtUtc = post.PublishAtUtc,
        RequireReadConfirm = post.RequireReadConfirm,
        MentionUserIds = mentions,
    };

    private static NewsfeedPostReviewedEvent ReviewedEvent(EOfficeNewsfeedPost post, Guid actor) => new()
    {
        PostId = post.Id, ActorUserId = actor, AuthorUserId = post.AuthorUserId, Decision = post.Status, Note = post.ReviewNote,
    };

    private async Task<Result<NewsfeedPostContent>> BuildContentAsync(SaveNewsfeedPostRequest r, bool isNew, CancellationToken ct, DateTime? currentPublishAt = null)
    {
        if (!await _context.EOfficeNewsfeedCategories.AnyAsync(c => c.Id == r.CategoryId && c.IsActive, ct))
            return Result<NewsfeedPostContent>.Fail("NEWSFEED_INVALID_CATEGORY", "Danh mục không tồn tại hoặc đã ngừng dùng.");
        if (r.AttachmentIds.Count > MaxAttachmentsPerPost)
            return Result<NewsfeedPostContent>.Fail("INVALID_ATTACHMENTS", $"Mỗi bài đính kèm tối đa {MaxAttachmentsPerPost} tệp.");
        if (r.MentionUserIds.Count > MaxMentions)
            return Result<NewsfeedPostContent>.Fail("NEWSFEED_TOO_MANY_MENTIONS", $"Mỗi bài nhắc tên tối đa {MaxMentions} người.");

        var publishAt = r.PublishAtUtc.HasValue ? DateTime.SpecifyKind(r.PublishAtUtc.Value, DateTimeKind.Utc) : (DateTime?)null;
        if (publishAt.HasValue && publishAt != currentPublishAt)
        {
            if (publishAt.Value <= Now.AddMinutes(1))
                return Result<NewsfeedPostContent>.Fail("NEWSFEED_INVALID_SCHEDULE", "Giờ hẹn đăng phải sau thời điểm hiện tại.");
            if (publishAt.Value > Now.Add(MaxScheduleAhead))
                return Result<NewsfeedPostContent>.Fail("NEWSFEED_INVALID_SCHEDULE", "Chỉ hẹn giờ đăng trong vòng một năm.");
        }

        var targets = r.AudienceTargetIds.Where(x => x != Guid.Empty).Distinct().ToList();
        if (r.AudienceType == NewsfeedAudienceTypes.LegalEntity
            && await _context.LegalEntities.CountAsync(x => targets.Contains(x.Id), ct) != targets.Count)
            return Result<NewsfeedPostContent>.Fail("NEWSFEED_INVALID_AUDIENCE", "Có pháp nhân trong đối tượng xem không tồn tại.");
        if (r.AudienceType == NewsfeedAudienceTypes.OrgUnit
            && await _context.OrgUnits.CountAsync(x => targets.Contains(x.Id), ct) != targets.Count)
            return Result<NewsfeedPostContent>.Fail("NEWSFEED_INVALID_AUDIENCE", "Có phòng ban trong đối tượng xem không tồn tại.");

        var (html, text) = NewsfeedHtmlSanitizer.Sanitize(r.ContentHtml);
        if (text.Length == 0 && r.AttachmentIds.Count == 0 && isNew && r.Submit)
            return Result<NewsfeedPostContent>.Fail("NEWSFEED_EMPTY_POST", "Bài chưa có nội dung hoặc tệp đính kèm.");

        return Result<NewsfeedPostContent>.Ok(new NewsfeedPostContent(r.CategoryId, r.Title, html, text, r.AudienceType, targets, publishAt,
            r.RequireReadConfirm, r.AllowComments, r.AllowDownload));
    }

    private Task<Result> LinkPostAttachmentsAsync(EOfficeNewsfeedPost post, IReadOnlyList<Guid> attachmentIds, CancellationToken ct)
        => _attachments.SyncAsync(PostOwnerType, post.Id, post.LegalEntityId, attachmentIds, ct);

    /// <summary>Ảnh trong bình luận: tối đa 4 ảnh, do chính người bình luận tải, ở pháp nhân họ có quyền xem Bảng tin.</summary>
    private async Task<Result> CheckCommentAttachmentsAsync(SaveNewsfeedCommentRequest request, Guid me, CancellationToken ct, Guid? commentId = null)
    {
        if (request.MentionUserIds.Count > MaxMentions)
            return Result.Fail("NEWSFEED_TOO_MANY_MENTIONS", $"Mỗi bình luận nhắc tên tối đa {MaxMentions} người.");
        if (request.AttachmentIds.Count == 0) return Result.Ok();
        if (request.AttachmentIds.Count > MaxAttachmentsPerComment)
            return Result.Fail("INVALID_ATTACHMENTS", $"Mỗi bình luận đính kèm tối đa {MaxAttachmentsPerComment} ảnh.");

        var files = await _context.EOfficeAttachments.AsNoTracking().Where(a => request.AttachmentIds.Contains(a.Id))
            .Select(a => new { a.Kind, a.LegalEntityId, a.OwnerId }).ToListAsync(ct);
        if (files.Count != request.AttachmentIds.Distinct().Count() || files.Any(f => f.Kind != EOfficeFileKinds.Image))
            return Result.Fail("INVALID_ATTACHMENTS", "Bình luận chỉ đính kèm được ảnh.");

        var newFiles = files.Where(f => f.OwnerId != commentId || commentId == null).ToList();
        if (newFiles.Count > 0)
        {
            if (request.AttachmentLegalEntityId is not { } le || newFiles.Any(f => f.LegalEntityId != le))
                return Result.Fail("INVALID_ATTACHMENTS", "Có ảnh đính kèm không hợp lệ.");
            if (!await HasAsync(EOfficePermissions.NewsfeedView, le, ct)) return Forbidden(EOfficePermissions.NewsfeedView);
        }
        return Result.Ok();
    }

    private static IReadOnlyList<Guid> CleanMentions(IEnumerable<Guid> ids, Guid me)
        => ids.Where(id => id != Guid.Empty && id != me).Distinct().Take(MaxMentions).ToList();

    private static string Excerpt(string text) => text.Length <= 120 ? text : text[..117] + "…";

    private static string SavedMessage(EOfficeNewsfeedPost post) => post.Status switch
    {
        NewsfeedPostStatuses.Pending => "Đã gửi bài chờ duyệt.",
        NewsfeedPostStatuses.Scheduled => "Bài sẽ tự hiện đúng giờ hẹn.",
        NewsfeedPostStatuses.Published => "Đã đăng bài.",
        _ => "Đã lưu nháp."
    };

    private async Task<Result> SaveIgnoringDuplicateAsync(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (EOfficeConcurrency.IsDuplicateKey(ex))
        {
            // Ghi đồng thời từ hai tab: bản ghi đã có, kết quả như mong muốn.
        }
        return Result.Ok();
    }

    private static Result<T> Fail<T>(Result r) => Result<T>.Fail(r.ErrorCode ?? "BAD_REQUEST", r.Message ?? "Đã xảy ra lỗi.", r.Details);

    /// <summary>Đổi lỗi nghiệp vụ của Domain và lỗi ghi đồng thời thành Result.</summary>
    private static async Task<Result> Guard(Func<Task<Result>> action, bool alreadyProcessedAsConflict = false)
    {
        try
        {
            return await action();
        }
        catch (Exception ex) when (Translate(ex, alreadyProcessedAsConflict) is { } error)
        {
            return Result.Fail(error.Code, error.Message);
        }
    }

    private static async Task<Result<T>> Guard<T>(Func<Task<Result<T>>> action, bool alreadyProcessedAsConflict = false)
    {
        try
        {
            return await action();
        }
        catch (Exception ex) when (Translate(ex, alreadyProcessedAsConflict) is { } error)
        {
            return Result<T>.Fail(error.Code, error.Message);
        }
    }

    private static (string Code, string Message)? Translate(Exception ex, bool alreadyProcessedAsConflict) => ex switch
    {
        BusinessRuleViolationException b when alreadyProcessedAsConflict && b.Code == "NEWSFEED_POST_ALREADY_PROCESSED"
            => (EOfficeConcurrency.ConflictCode, b.Message),
        BusinessRuleViolationException b => (b.Code, b.Message),
        DbUpdateConcurrencyException => (EOfficeConcurrency.ConflictCode,
            alreadyProcessedAsConflict ? AlreadyProcessedMessage : EOfficeConcurrency.ConflictMessage),
        _ => null
    };
}
