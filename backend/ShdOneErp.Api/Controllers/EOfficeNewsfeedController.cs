using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Newsfeed;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Bảng tin (EO-19..EO-25). Policy trên từng action là cổng ngoài; service kiểm lại quyền tại pháp nhân của bài,
/// quyền xem bài tính ở SQL (fn_EOffice_Newsfeed_Access). Tệp của bài: <c>/uploads</c>, <c>/attachments</c>;
/// ảnh trong bình luận: <c>/comment-files/uploads</c>, <c>/comment-files/attachments</c>.
/// </summary>
[Route("api/v1/eoffice/newsfeed")]
[Authorize]
public class EOfficeNewsfeedController : EOfficeAttachmentControllerBase
{
    private const string ViewPolicy = "Permission:eoffice.newsfeed_post.view";
    private const string CreatePolicy = "Permission:eoffice.newsfeed_post.create";
    private const string ApprovePolicy = "Permission:eoffice.newsfeed_post.approve";
    private const string ManagePolicy = "Permission:eoffice.newsfeed_post.manage";
    private const string SettingPolicy = "Permission:eoffice.setting.manage";

    private const string PostFiles = NewsfeedService.PostOwnerType;
    private const string CommentFiles = NewsfeedService.CommentOwnerType;

    private readonly INewsfeedService _newsfeed;

    public EOfficeNewsfeedController(INewsfeedService newsfeed, IEOfficeFileService files) : base(files) => _newsfeed = newsfeed;

    // ---------------------------------------------------------------- EO-19 thiết lập, danh mục
    [HttpGet("categories")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetCategories(CancellationToken ct) => ApiOk(await _newsfeed.GetCategoriesAsync(false, ct));

    [HttpGet("settings/categories")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> GetAllCategories(CancellationToken ct) => ApiOk(await _newsfeed.GetCategoriesAsync(true, ct));

    [HttpPost("settings/categories")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> CreateCategory([FromBody] SaveNewsfeedCategoryRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.CreateCategoryAsync(request, ct));

    [HttpPut("settings/categories/{id:guid}")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> UpdateCategory(Guid id, [FromBody] SaveNewsfeedCategoryRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.UpdateCategoryAsync(id, request, ct));

    [HttpGet("audience-options")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> GetAudienceOptions(CancellationToken ct) => ApiOk(await _newsfeed.GetAudienceOptionsAsync(ct));

    [HttpGet("mention-candidates")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> SearchMentionCandidates([FromQuery] string? search, CancellationToken ct)
        => ApiOk(await _newsfeed.SearchMentionCandidatesAsync(search, ct));

    // ---------------------------------------------------------------- EO-20 soạn, gửi, sửa, gỡ
    [HttpPost("posts")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> CreatePost([FromBody] SaveNewsfeedPostRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.CreatePostAsync(request, ct));

    [HttpPut("posts/{id:guid}")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> UpdatePost(Guid id, [FromBody] SaveNewsfeedPostRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.UpdatePostAsync(id, request, ct));

    /// <summary>Tác giả gỡ bài của mình, hoặc quản trị nội dung gỡ bài bất kỳ (service phân biệt).</summary>
    [HttpPost("posts/{id:guid}/remove")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> RemovePost(Guid id, [FromBody] NewsfeedReasonRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.RemovePostAsync(id, request, ct));

    [HttpGet("posts/mine")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> GetMine([FromQuery] string? status, [FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
        => FromResult(await _newsfeed.GetMinePostsAsync(status, pageNumber, pageSize, ct));

    // ---------------------------------------------------------------- EO-21 duyệt
    [HttpGet("review")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> GetReviewQueue([FromQuery] NewsfeedReviewQuery query, CancellationToken ct)
        => FromResult(await _newsfeed.GetReviewQueueAsync(query, ct));

    [HttpPost("posts/{id:guid}/review")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> ReviewPost(Guid id, [FromBody] ReviewNewsfeedPostRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.ReviewPostAsync(id, request, ct));

    [HttpPost("posts/{id:guid}/pin")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> PinPost(Guid id, [FromBody] PinNewsfeedPostRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.PinPostAsync(id, request, ct));

    // ---------------------------------------------------------------- EO-22 feed
    [HttpGet("posts")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetFeed([FromQuery] NewsfeedFeedQuery query, CancellationToken ct)
        => FromResult(await _newsfeed.GetFeedAsync(query, ct));

    [HttpGet("posts/{id:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPost(Guid id, CancellationToken ct) => FromResult(await _newsfeed.GetPostAsync(id, ct));

    [HttpPost("posts/{id:guid}/view")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> RecordView(Guid id, CancellationToken ct) => FromResult(await _newsfeed.RecordViewAsync(id, ct));

    [HttpGet("summary")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetSummary(CancellationToken ct) => FromResult(await _newsfeed.GetSummaryAsync(ct));

    // ---------------------------------------------------------------- EO-23 cảm xúc, bình luận
    [HttpPut("posts/{id:guid}/reaction")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> React(Guid id, [FromBody] ReactNewsfeedPostRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.ReactAsync(id, request, ct));

    [HttpGet("posts/{id:guid}/reactions")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetReactions(Guid id, CancellationToken ct) => FromResult(await _newsfeed.GetReactionsAsync(id, ct));

    [HttpGet("posts/{id:guid}/comments")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetComments(Guid id, CancellationToken ct) => FromResult(await _newsfeed.GetCommentsAsync(id, ct));

    [HttpPost("posts/{id:guid}/comments")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> AddComment(Guid id, [FromBody] SaveNewsfeedCommentRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.AddCommentAsync(id, request, ct));

    [HttpPut("posts/{id:guid}/comments/{commentId:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> UpdateComment(Guid id, Guid commentId, [FromBody] SaveNewsfeedCommentRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.UpdateCommentAsync(id, commentId, request, ct));

    [HttpDelete("posts/{id:guid}/comments/{commentId:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> DeleteComment(Guid id, Guid commentId, CancellationToken ct)
        => FromResult(await _newsfeed.DeleteCommentAsync(id, commentId, ct));

    // ---------------------------------------------------------------- EO-24 xác nhận đã đọc
    [HttpPost("posts/{id:guid}/read-confirmation")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> ConfirmRead(Guid id, CancellationToken ct) => FromResult(await _newsfeed.ConfirmReadAsync(id, ct));

    /// <summary>Danh sách đã đọc / chưa đọc: service chỉ cho tác giả, người duyệt, quản trị nội dung.</summary>
    [HttpGet("posts/{id:guid}/read-confirmations")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetReadStats(Guid id, CancellationToken ct) => FromResult(await _newsfeed.GetReadStatsAsync(id, ct));

    // ---------------------------------------------------------------- EO-25 báo cáo vi phạm, ẩn bình luận
    [HttpPost("posts/{id:guid}/reports")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> Report(Guid id, [FromBody] ReportNewsfeedContentRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.ReportAsync(id, request, ct));

    [HttpGet("reports")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> GetReports([FromQuery] NewsfeedReportQuery query, CancellationToken ct)
        => FromResult(await _newsfeed.GetReportsAsync(query, ct));

    [HttpPost("reports/{reportId:guid}/resolve")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> ResolveReport(Guid reportId, [FromBody] ResolveNewsfeedReportRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.ResolveReportAsync(reportId, request, ct));

    [HttpPost("posts/{id:guid}/comments/{commentId:guid}/hide")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> HideComment(Guid id, Guid commentId, [FromBody] NewsfeedReasonRequest request, CancellationToken ct)
        => FromResult(await _newsfeed.HideCommentAsync(id, commentId, request, ct));

    [HttpPost("posts/{id:guid}/comments/{commentId:guid}/unhide")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UnhideComment(Guid id, Guid commentId, CancellationToken ct)
        => FromResult(await _newsfeed.UnhideCommentAsync(id, commentId, ct));

    // ---------------------------------------------------------------- Tệp của bài (EO-M1)
    [HttpPost("uploads")]
    [Authorize(Policy = CreatePolicy)]
    public Task<IActionResult> CreatePostUpload([FromBody] CreateEOfficeUploadRequest request, CancellationToken ct)
        => CreateUploadCore(PostFiles, request, ct);

    [HttpGet("uploads/{uploadId:guid}")]
    [Authorize(Policy = CreatePolicy)]
    public Task<IActionResult> GetPostUpload(Guid uploadId, CancellationToken ct) => GetUploadCore(PostFiles, uploadId, ct);

    [HttpPut("uploads/{uploadId:guid}/chunks/{index:int}")]
    [Authorize(Policy = CreatePolicy)]
    [RequestSizeLimit(ChunkRequestLimit)]
    public Task<IActionResult> UploadPostChunk(Guid uploadId, int index, CancellationToken ct) => UploadChunkCore(PostFiles, uploadId, index, ct);

    [HttpPost("uploads/{uploadId:guid}/complete")]
    [Authorize(Policy = CreatePolicy)]
    public Task<IActionResult> CompletePostUpload(Guid uploadId, CancellationToken ct) => CompleteUploadCore(PostFiles, uploadId, ct);

    [HttpDelete("uploads/{uploadId:guid}")]
    [Authorize(Policy = CreatePolicy)]
    public Task<IActionResult> CancelPostUpload(Guid uploadId, CancellationToken ct) => CancelUploadCore(PostFiles, uploadId, ct);

    [HttpPost("attachments/media-tokens")]
    [Authorize(Policy = ViewPolicy)]
    public Task<IActionResult> PostMediaTokens([FromBody] IssueEOfficeMediaTokensRequest request, CancellationToken ct)
        => MediaTokensCore(PostFiles, request, ct);

    [HttpGet("attachments/{attachmentId:guid}/content")]
    [Authorize(Policy = ViewPolicy)]
    public Task<IActionResult> PostFileContent(Guid attachmentId, [FromQuery] EOfficeFileVariant variant = EOfficeFileVariant.Original,
        [FromQuery] bool download = false, CancellationToken ct = default)
        => ContentCore(PostFiles, attachmentId, variant, download, ct);

    // ---------------------------------------------------------------- Ảnh trong bình luận
    [HttpPost("comment-files/uploads")]
    [Authorize(Policy = ViewPolicy)]
    public Task<IActionResult> CreateCommentUpload([FromBody] CreateEOfficeUploadRequest request, CancellationToken ct)
        => CreateUploadCore(CommentFiles, request, ct);

    [HttpGet("comment-files/uploads/{uploadId:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public Task<IActionResult> GetCommentUpload(Guid uploadId, CancellationToken ct) => GetUploadCore(CommentFiles, uploadId, ct);

    [HttpPut("comment-files/uploads/{uploadId:guid}/chunks/{index:int}")]
    [Authorize(Policy = ViewPolicy)]
    [RequestSizeLimit(ChunkRequestLimit)]
    public Task<IActionResult> UploadCommentChunk(Guid uploadId, int index, CancellationToken ct) => UploadChunkCore(CommentFiles, uploadId, index, ct);

    [HttpPost("comment-files/uploads/{uploadId:guid}/complete")]
    [Authorize(Policy = ViewPolicy)]
    public Task<IActionResult> CompleteCommentUpload(Guid uploadId, CancellationToken ct) => CompleteUploadCore(CommentFiles, uploadId, ct);

    [HttpDelete("comment-files/uploads/{uploadId:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public Task<IActionResult> CancelCommentUpload(Guid uploadId, CancellationToken ct) => CancelUploadCore(CommentFiles, uploadId, ct);

    [HttpPost("comment-files/attachments/media-tokens")]
    [Authorize(Policy = ViewPolicy)]
    public Task<IActionResult> CommentMediaTokens([FromBody] IssueEOfficeMediaTokensRequest request, CancellationToken ct)
        => MediaTokensCore(CommentFiles, request, ct);
}
