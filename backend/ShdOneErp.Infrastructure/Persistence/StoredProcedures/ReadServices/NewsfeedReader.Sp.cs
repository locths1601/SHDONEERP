using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Newsfeed;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc Bảng tin qua SP (migration 20261210_0198). Quyền xem tính trong SQL theo <c>@CurrentUserId</c>.</summary>
public sealed class NewsfeedReader : INewsfeedReader
{
    private readonly ISpExecutor _sp;

    public NewsfeedReader(ISpExecutor sp) => _sp = sp;

    public Task<NewsfeedPostAccessRow?> GetAccessAsync(Guid postId, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<NewsfeedPostAccessRow>("sp_EOffice_Newsfeed_Post_GetAccess",
            new { PostId = postId, CurrentUserId = userId }, ct);

    public Task<PagedResult<NewsfeedPostDto>> GetFeedAsync(Guid userId, NewsfeedFeedQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<NewsfeedPostDto>("sp_EOffice_Newsfeed_Post_GetFeed", new
        {
            CurrentUserId = userId, q.CategoryId, q.SearchTerm, q.OnlyUnconfirmed, q.PageNumber, q.PageSize,
        }, cancellationToken: ct);

    public Task<NewsfeedPostDto?> GetByIdAsync(Guid postId, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<NewsfeedPostDto>("sp_EOffice_Newsfeed_Post_GetById", new { Id = postId, CurrentUserId = userId }, ct);

    public Task<PagedResult<NewsfeedPostListItemDto>> GetReviewQueueAsync(Guid userId, NewsfeedReviewQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<NewsfeedPostListItemDto>("sp_EOffice_Newsfeed_Post_GetReviewQueue", new
        {
            CurrentUserId = userId, q.Status, q.SearchTerm, q.PageNumber, q.PageSize,
        }, cancellationToken: ct);

    public Task<PagedResult<NewsfeedPostListItemDto>> GetMineAsync(Guid userId, string? status, int pageNumber, int pageSize, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<NewsfeedPostListItemDto>("sp_EOffice_Newsfeed_Post_GetMine", new
        {
            CurrentUserId = userId, Status = status, PageNumber = pageNumber, PageSize = pageSize,
        }, cancellationToken: ct);

    public async Task<IReadOnlyList<EOfficeAttachmentDto>> GetAttachmentsByPostsAsync(IReadOnlyCollection<Guid> postIds, Guid userId, CancellationToken ct = default)
        => postIds.Count == 0
            ? Array.Empty<EOfficeAttachmentDto>()
            : await _sp.ExecuteStoredProcedureListAsync<EOfficeAttachmentDto>("sp_EOffice_Newsfeed_Attachment_GetByPosts",
                new { PostIds = string.Join(',', postIds), CurrentUserId = userId }, ct);

    public Task<(IReadOnlyList<NewsfeedCommentRow> Comments, IReadOnlyList<EOfficeAttachmentDto> Attachments)> GetCommentsAsync(Guid postId, Guid userId,
        CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_EOffice_Newsfeed_Comment_GetByPost", async reader =>
        {
            var comments = await reader.ReadListAsync<NewsfeedCommentRow>();
            var files = await reader.ReadListAsync<EOfficeAttachmentDto>();
            return (comments, files);
        }, new { PostId = postId, CurrentUserId = userId }, ct);

    public async Task<bool> CanViewCommentAsync(Guid commentId, Guid userId, CancellationToken ct = default)
        => await _sp.ExecuteStoredProcedureSingleAsync<bool?>("sp_EOffice_Newsfeed_Comment_CanView", new { CommentId = commentId, CurrentUserId = userId }, ct) == true;

    public Task<IReadOnlyList<NewsfeedReactionUserDto>> GetReactionsAsync(Guid postId, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<NewsfeedReactionUserDto>("sp_EOffice_Newsfeed_Reaction_GetByPost", new { PostId = postId, CurrentUserId = userId }, ct);

    public Task<IReadOnlyList<NewsfeedReadConfirmationDto>> GetReadConfirmationsAsync(Guid postId, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<NewsfeedReadConfirmationDto>("sp_EOffice_Newsfeed_ReadConfirmation_GetByPost",
            new { PostId = postId, CurrentUserId = userId }, ct);

    public async Task<NewsfeedSummaryDto> GetSummaryAsync(Guid userId, CancellationToken ct = default)
        => await _sp.ExecuteStoredProcedureSingleAsync<NewsfeedSummaryDto>("sp_EOffice_Newsfeed_GetMySummary", new { CurrentUserId = userId }, ct)
           ?? new NewsfeedSummaryDto();

    public Task<PagedResult<NewsfeedReportDto>> GetReportsAsync(Guid userId, NewsfeedReportQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<NewsfeedReportDto>("sp_EOffice_Newsfeed_Report_GetPaged", new
        {
            CurrentUserId = userId, q.Status, q.PageNumber, q.PageSize,
        }, cancellationToken: ct);

    public Task<IReadOnlyList<NewsfeedCategoryDto>> GetCategoriesAsync(bool includeInactive, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<NewsfeedCategoryDto>("sp_EOffice_Newsfeed_Category_GetList", new { IncludeInactive = includeInactive }, ct);

    public Task<IReadOnlyList<NewsfeedAudienceOptionDto>> GetAudienceOptionsAsync(Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<NewsfeedAudienceOptionDto>("sp_EOffice_Newsfeed_AudienceOption_GetList", new { CurrentUserId = userId }, ct);

    public Task<IReadOnlyList<NewsfeedMentionCandidateDto>> SearchMentionCandidatesAsync(string? searchTerm, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<NewsfeedMentionCandidateDto>("sp_EOffice_Newsfeed_MentionCandidate_Search",
            new { SearchTerm = searchTerm, CurrentUserId = userId }, ct);

    public async Task<IReadOnlyList<Guid>> FilterAudienceAsync(Guid postId, IReadOnlyCollection<Guid> userIds, CancellationToken ct = default)
        => userIds.Count == 0
            ? Array.Empty<Guid>()
            : (await _sp.ExecuteStoredProcedureListAsync<UserIdRow>("sp_EOffice_Newsfeed_Post_FilterAudience",
                new { PostId = postId, UserIds = string.Join(',', userIds) }, ct)).Select(r => r.UserId).ToList();

    public async Task<IReadOnlyList<Guid>> GetAudienceUserIdsAsync(Guid postId, CancellationToken ct = default)
        => (await _sp.ExecuteStoredProcedureListAsync<UserIdRow>("sp_EOffice_Newsfeed_Post_GetAudienceUserIds", new { PostId = postId }, ct))
            .Select(r => r.UserId).ToList();

    private sealed class UserIdRow
    {
        public Guid UserId { get; set; }
    }
}
