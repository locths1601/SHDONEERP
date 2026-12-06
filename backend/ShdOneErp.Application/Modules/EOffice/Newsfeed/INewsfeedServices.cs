using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Application.Modules.EOffice.Newsfeed;

/// <summary>Đọc Bảng tin qua stored procedure (rule 15). Mọi SP tự lọc theo quyền của <c>userId</c> truyền vào.</summary>
public interface INewsfeedReader
{
    Task<NewsfeedPostAccessRow?> GetAccessAsync(Guid postId, Guid userId, CancellationToken ct = default);
    Task<PagedResult<NewsfeedPostDto>> GetFeedAsync(Guid userId, NewsfeedFeedQuery query, CancellationToken ct = default);
    Task<NewsfeedPostDto?> GetByIdAsync(Guid postId, Guid userId, CancellationToken ct = default);
    Task<PagedResult<NewsfeedPostListItemDto>> GetReviewQueueAsync(Guid userId, NewsfeedReviewQuery query, CancellationToken ct = default);
    Task<PagedResult<NewsfeedPostListItemDto>> GetMineAsync(Guid userId, string? status, int pageNumber, int pageSize, CancellationToken ct = default);
    Task<IReadOnlyList<EOfficeAttachmentDto>> GetAttachmentsByPostsAsync(IReadOnlyCollection<Guid> postIds, Guid userId, CancellationToken ct = default);
    Task<(IReadOnlyList<NewsfeedCommentRow> Comments, IReadOnlyList<EOfficeAttachmentDto> Attachments)> GetCommentsAsync(Guid postId, Guid userId,
        CancellationToken ct = default);
    Task<bool> CanViewCommentAsync(Guid commentId, Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<NewsfeedReactionUserDto>> GetReactionsAsync(Guid postId, Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<NewsfeedReadConfirmationDto>> GetReadConfirmationsAsync(Guid postId, Guid userId, CancellationToken ct = default);
    Task<NewsfeedSummaryDto> GetSummaryAsync(Guid userId, CancellationToken ct = default);
    Task<PagedResult<NewsfeedReportDto>> GetReportsAsync(Guid userId, NewsfeedReportQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<NewsfeedCategoryDto>> GetCategoriesAsync(bool includeInactive, CancellationToken ct = default);
    Task<IReadOnlyList<NewsfeedAudienceOptionDto>> GetAudienceOptionsAsync(Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<NewsfeedMentionCandidateDto>> SearchMentionCandidatesAsync(string? searchTerm, Guid userId, CancellationToken ct = default);

    /// <summary>Giữ lại những người thuộc đối tượng xem của bài (dùng cho thông báo, @nhắc tên).</summary>
    Task<IReadOnlyList<Guid>> FilterAudienceAsync(Guid postId, IReadOnlyCollection<Guid> userIds, CancellationToken ct = default);
    Task<IReadOnlyList<Guid>> GetAudienceUserIdsAsync(Guid postId, CancellationToken ct = default);
}

/// <summary>Nghiệp vụ Bảng tin (EO-19..EO-25). Mọi thao tác kiểm quyền lại tại pháp nhân của bài (fail-closed).</summary>
public interface INewsfeedService
{
    // EO-19 — thiết lập
    Task<IReadOnlyList<NewsfeedCategoryDto>> GetCategoriesAsync(bool includeInactive, CancellationToken ct = default);
    Task<Result<Guid>> CreateCategoryAsync(SaveNewsfeedCategoryRequest request, CancellationToken ct = default);
    Task<Result> UpdateCategoryAsync(Guid id, SaveNewsfeedCategoryRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<NewsfeedAudienceOptionDto>> GetAudienceOptionsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<NewsfeedMentionCandidateDto>> SearchMentionCandidatesAsync(string? searchTerm, CancellationToken ct = default);

    // EO-20 — soạn, gửi
    Task<Result<NewsfeedSaveResultDto>> CreatePostAsync(SaveNewsfeedPostRequest request, CancellationToken ct = default);
    Task<Result<NewsfeedSaveResultDto>> UpdatePostAsync(Guid postId, SaveNewsfeedPostRequest request, CancellationToken ct = default);
    Task<Result> RemovePostAsync(Guid postId, NewsfeedReasonRequest request, CancellationToken ct = default);
    Task<Result<PagedResult<NewsfeedPostListItemDto>>> GetMinePostsAsync(string? status, int pageNumber, int pageSize, CancellationToken ct = default);

    // EO-21 — duyệt
    Task<Result<PagedResult<NewsfeedPostListItemDto>>> GetReviewQueueAsync(NewsfeedReviewQuery query, CancellationToken ct = default);
    Task<Result<NewsfeedSaveResultDto>> ReviewPostAsync(Guid postId, ReviewNewsfeedPostRequest request, CancellationToken ct = default);

    // EO-22 — feed
    Task<Result<PagedResult<NewsfeedPostDto>>> GetFeedAsync(NewsfeedFeedQuery query, CancellationToken ct = default);
    Task<Result<NewsfeedPostDto>> GetPostAsync(Guid postId, CancellationToken ct = default);
    Task<Result> PinPostAsync(Guid postId, PinNewsfeedPostRequest request, CancellationToken ct = default);
    Task<Result> RecordViewAsync(Guid postId, CancellationToken ct = default);
    Task<Result<NewsfeedSummaryDto>> GetSummaryAsync(CancellationToken ct = default);

    // EO-23 — tương tác
    Task<Result> ReactAsync(Guid postId, ReactNewsfeedPostRequest request, CancellationToken ct = default);
    Task<Result<IReadOnlyList<NewsfeedReactionUserDto>>> GetReactionsAsync(Guid postId, CancellationToken ct = default);
    Task<Result<NewsfeedCommentListDto>> GetCommentsAsync(Guid postId, CancellationToken ct = default);
    Task<Result<Guid>> AddCommentAsync(Guid postId, SaveNewsfeedCommentRequest request, CancellationToken ct = default);
    Task<Result> UpdateCommentAsync(Guid postId, Guid commentId, SaveNewsfeedCommentRequest request, CancellationToken ct = default);
    Task<Result> DeleteCommentAsync(Guid postId, Guid commentId, CancellationToken ct = default);

    // EO-24 — xác nhận đã đọc
    Task<Result> ConfirmReadAsync(Guid postId, CancellationToken ct = default);
    Task<Result<NewsfeedReadStatsDto>> GetReadStatsAsync(Guid postId, CancellationToken ct = default);

    // EO-25 — báo cáo vi phạm, ẩn bình luận
    Task<Result> ReportAsync(Guid postId, ReportNewsfeedContentRequest request, CancellationToken ct = default);
    Task<Result<PagedResult<NewsfeedReportDto>>> GetReportsAsync(NewsfeedReportQuery query, CancellationToken ct = default);
    Task<Result> ResolveReportAsync(Guid reportId, ResolveNewsfeedReportRequest request, CancellationToken ct = default);
    Task<Result> HideCommentAsync(Guid postId, Guid commentId, NewsfeedReasonRequest request, CancellationToken ct = default);
    Task<Result> UnhideCommentAsync(Guid postId, Guid commentId, CancellationToken ct = default);
}
