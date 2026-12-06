using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;

namespace ShdOneErp.Application.Modules.EOffice.Newsfeed;

/// <summary>
/// Tệp của bài Bảng tin: xem được khi xem được bài (BT-F03 — người ngoài đối tượng không mở được tệp, kể cả có link).
/// Quyền tính ở SQL (fn_EOffice_Newsfeed_Access), cùng nguồn với feed.
/// </summary>
public sealed class NewsfeedPostAttachmentOwner : IEOfficeAttachmentOwner
{
    private readonly INewsfeedReader _reader;

    public NewsfeedPostAttachmentOwner(INewsfeedReader reader) => _reader = reader;

    public string OwnerType => NewsfeedService.PostOwnerType;
    public string UploadPermissionCode => EOfficePermissions.NewsfeedCreate;

    public async Task<bool> CanViewAsync(Guid userId, Guid ownerId, CancellationToken ct = default)
        => await _reader.GetAccessAsync(ownerId, userId, ct) != null;
}

/// <summary>Ảnh trong bình luận: xem được khi xem được bài và bình luận chưa xoá, chưa bị ẩn (trừ quản trị nội dung, tác giả).</summary>
public sealed class NewsfeedCommentAttachmentOwner : IEOfficeAttachmentOwner
{
    private readonly INewsfeedReader _reader;

    public NewsfeedCommentAttachmentOwner(INewsfeedReader reader) => _reader = reader;

    public string OwnerType => NewsfeedService.CommentOwnerType;
    public string UploadPermissionCode => EOfficePermissions.NewsfeedView;

    public Task<bool> CanViewAsync(Guid userId, Guid ownerId, CancellationToken ct = default)
        => _reader.CanViewCommentAsync(ownerId, userId, ct);
}
