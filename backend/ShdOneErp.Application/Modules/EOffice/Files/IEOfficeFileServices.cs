using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.EOffice.Files;

/// <summary>
/// Một loại chủ của tệp đính kèm (bài Bảng tin, văn bản đến/đi…). Mỗi lane đăng ký đúng một lớp cho loại của mình;
/// tệp của loại không đăng ký thì không tải lên và không mở được (fail closed).
/// </summary>
public interface IEOfficeAttachmentOwner
{
    /// <summary>Mã loại chủ, lưu ở <c>EOffice_Attachments.OwnerType</c> (vd. <c>NewsfeedPost</c>).</summary>
    string OwnerType { get; }

    /// <summary>Mã quyền cần có TẠI pháp nhân để tải tệp cho loại chủ này.</summary>
    string UploadPermissionCode { get; }

    /// <summary>Người dùng có được xem chủ <paramref name="ownerId"/> (và vì thế mọi tệp của nó) không.</summary>
    Task<bool> CanViewAsync(Guid userId, Guid ownerId, CancellationToken ct = default);
}

/// <summary>Kho tạm các phần tệp đang tải (hạ tầng: thư mục trên máy chủ).</summary>
public interface IEOfficeUploadChunkStore
{
    /// <summary>
    /// Ghi phần <paramref name="index"/> (ghi đè nếu đã có). Chỉ giữ lại khi luồng dài đúng <paramref name="expectedBytes"/>;
    /// ngắn hơn hoặc dài hơn thì bỏ và trả <c>false</c>.
    /// </summary>
    Task<bool> WriteChunkAsync(Guid uploadId, int index, Stream content, long expectedBytes, CancellationToken ct = default);

    /// <summary>Các phần đã ghi xong, tăng dần.</summary>
    Task<IReadOnlyList<int>> ListChunksAsync(Guid uploadId, CancellationToken ct = default);

    /// <summary>Ghép các phần 0..<paramref name="totalChunks"/>-1 thành một luồng đọc; tệp ghép tự xoá khi đóng luồng.</summary>
    Task<Stream> OpenAssembledAsync(Guid uploadId, int totalChunks, CancellationToken ct = default);

    Task DeleteAsync(Guid uploadId, CancellationToken ct = default);
}

/// <summary>Quyền xem một tệp đã cấp cho một người, mang trong mã xem tệp.</summary>
public sealed record EOfficeMediaGrant(Guid UserId, string OwnerType, Guid AttachmentId);

/// <summary>
/// Mã xem tệp ngắn hạn (hạ tầng: ASP.NET Data Protection có hạn dùng). Thẻ &lt;img&gt;/&lt;video&gt;/&lt;iframe&gt; không gửi được
/// header Authorization, nên URL tệp mang mã này thay cho token đăng nhập — không đưa JWT vào URL.
/// </summary>
public interface IEOfficeMediaTokens
{
    string Issue(EOfficeMediaGrant grant, TimeSpan lifetime);

    /// <summary><c>null</c> khi mã sai, bị sửa hoặc hết hạn.</summary>
    EOfficeMediaGrant? Read(string token);
}

/// <summary>Đọc phiên tải và tệp đính kèm qua SP (rule 15).</summary>
public interface IEOfficeFileReader
{
    Task<EOfficeUploadSessionRow?> GetUploadSessionAsync(Guid uploadId, Guid currentUserId, CancellationToken ct = default);
    Task<EOfficeAttachmentDto?> GetAttachmentAsync(Guid attachmentId, CancellationToken ct = default);

    /// <summary>Tệp của một chủ. Người gọi phải tự kiểm quyền xem chủ trước.</summary>
    Task<IReadOnlyList<EOfficeAttachmentDto>> GetAttachmentsByOwnerAsync(string ownerType, Guid ownerId, CancellationToken ct = default);
}

/// <summary>Tải tệp theo từng phần và mở tệp đã kiểm quyền (EO-M1).</summary>
public interface IEOfficeFileService
{
    EOfficeFilePolicyDto GetPolicy();

    Task<Result<EOfficeUploadSessionDto>> CreateUploadAsync(string ownerType, CreateEOfficeUploadRequest request, CancellationToken ct = default);
    Task<Result<EOfficeUploadSessionDto>> GetUploadAsync(string ownerType, Guid uploadId, CancellationToken ct = default);
    Task<Result<EOfficeUploadSessionDto>> UploadChunkAsync(string ownerType, Guid uploadId, int index, Stream content, long? declaredLength,
        CancellationToken ct = default);
    Task<Result<EOfficeAttachmentDto>> CompleteUploadAsync(string ownerType, Guid uploadId, CancellationToken ct = default);
    Task<Result> CancelUploadAsync(string ownerType, Guid uploadId, CancellationToken ct = default);

    /// <summary>Mở một bản của tệp: tệp chưa gắn chủ chỉ người tải mở được; đã gắn thì theo quyền xem chủ.</summary>
    Task<Result<EOfficeFileContent>> OpenAsync(string ownerType, Guid attachmentId, EOfficeFileVariant variant, CancellationToken ct = default);

    /// <summary>Cấp mã xem cho các tệp người gọi đang được xem; tệp không được xem bị bỏ qua (không báo lỗi riêng).</summary>
    Task<IReadOnlyList<EOfficeMediaTokenDto>> IssueMediaTokensAsync(string ownerType, IReadOnlyList<Guid> attachmentIds, CancellationToken ct = default);

    /// <summary>Mở tệp bằng mã xem: mã hợp lệ VÀ người được cấp vẫn đang được xem tệp (kiểm lại mỗi lần).</summary>
    Task<Result<EOfficeFileContent>> OpenWithMediaTokenAsync(string token, EOfficeFileVariant variant, CancellationToken ct = default);
}

/// <summary>
/// Gắn tệp vào chủ trong cùng đơn vị công việc của lane (không tự lưu): danh sách tệp của chủ trở thành đúng
/// <c>attachmentIds</c> theo thứ tự. Tệp mới phải do chính người gọi tải lên, chưa gắn đâu, đúng loại chủ và đúng pháp nhân.
/// </summary>
public interface IEOfficeAttachmentLinker
{
    Task<Result> SyncAsync(string ownerType, Guid ownerId, Guid legalEntityId, IReadOnlyList<Guid> attachmentIds, CancellationToken ct = default);
}
