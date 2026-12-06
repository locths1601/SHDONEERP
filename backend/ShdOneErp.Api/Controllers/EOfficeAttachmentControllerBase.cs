using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Phần dùng chung của endpoint tệp đính kèm Văn phòng số (EO-M1). Mỗi lane (Bảng tin, Văn thư…) tự khai báo action với
/// policy quyền của mình rồi gọi các hàm ở đây với đúng loại chủ — tệp của lane khác không đi qua được endpoint này.
/// </summary>
public abstract class EOfficeAttachmentControllerBase : ApiControllerBase
{
    /// <summary>Một phần tệp tối đa 5 MB, cộng phần dư cho header.</summary>
    protected const long ChunkRequestLimit = EOfficeFilePolicy.ChunkSizeBytes + 64 * 1024;

    protected IEOfficeFileService Files { get; }

    protected EOfficeAttachmentControllerBase(IEOfficeFileService files) => Files = files;

    protected async Task<IActionResult> CreateUploadCore(string ownerType, CreateEOfficeUploadRequest request, CancellationToken ct)
        => FromResult(await Files.CreateUploadAsync(ownerType, request, ct));

    protected async Task<IActionResult> GetUploadCore(string ownerType, Guid uploadId, CancellationToken ct)
        => FromResult(await Files.GetUploadAsync(ownerType, uploadId, ct));

    /// <summary>Thân yêu cầu là byte thô của phần tệp (application/octet-stream).</summary>
    protected async Task<IActionResult> UploadChunkCore(string ownerType, Guid uploadId, int index, CancellationToken ct)
        => FromResult(await Files.UploadChunkAsync(ownerType, uploadId, index, Request.Body, Request.ContentLength, ct));

    protected async Task<IActionResult> CompleteUploadCore(string ownerType, Guid uploadId, CancellationToken ct)
        => FromResult(await Files.CompleteUploadAsync(ownerType, uploadId, ct));

    protected async Task<IActionResult> CancelUploadCore(string ownerType, Guid uploadId, CancellationToken ct)
        => FromResult(await Files.CancelUploadAsync(ownerType, uploadId, ct));

    /// <summary>Cấp mã xem cho các tệp người gọi đang được xem (dùng trong URL của thẻ ảnh / video / khung PDF).</summary>
    protected async Task<IActionResult> MediaTokensCore(string ownerType, IssueEOfficeMediaTokensRequest request, CancellationToken ct)
        => ApiOk(await Files.IssueMediaTokensAsync(ownerType, request.AttachmentIds ?? new List<Guid>(), ct));

    /// <summary>
    /// Trả tệp theo HTTP Range (video tua được, PDF mở dần). Mặc định xem trực tiếp (inline); <paramref name="download"/> thì tải về.
    /// Không có hoặc không được xem đều là 404, để người ngoài không dò được mã tệp.
    /// </summary>
    protected async Task<IActionResult> ContentCore(string ownerType, Guid attachmentId, EOfficeFileVariant variant, bool download, CancellationToken ct)
        => FileResultCore(await Files.OpenAsync(ownerType, attachmentId, variant, ct), download);

    /// <summary>Kết quả mở tệp → phản hồi HTTP (404 / lỗi chuẩn, hoặc tệp theo Range).</summary>
    protected IActionResult FileResultCore(ShdOneErp.Application.Common.Models.Result<EOfficeFileContent> result, bool download)
    {
        if (!result.Success)
            return result.ErrorCode == "NOT_FOUND"
                ? ApiError("NOT_FOUND", result.Message ?? "Không tìm thấy tệp.", StatusCodes.Status404NotFound)
                : FromResult(result);

        var content = result.Data!;
        // Chỉ ảnh, video, PDF mới hiển thị trong trang; định dạng khác luôn tải về để trình duyệt không tự chạy nội dung.
        var inline = !download && IsInlineSafe(content.ContentType);
        var disposition = new ContentDispositionHeaderValue(inline ? "inline" : "attachment");
        disposition.SetHttpFileName(content.FileName);
        Response.Headers[HeaderNames.ContentDisposition] = disposition.ToString();
        Response.Headers[HeaderNames.XContentTypeOptions] = "nosniff";
        Response.Headers[HeaderNames.CacheControl] = "private, max-age=300";
        return File(content.Content, content.ContentType, enableRangeProcessing: true);
    }

    private static bool IsInlineSafe(string contentType)
        => contentType is "application/pdf" or "image/jpeg" or "image/png" or "image/gif" or "image/webp" or "video/mp4" or "video/webm";

}
