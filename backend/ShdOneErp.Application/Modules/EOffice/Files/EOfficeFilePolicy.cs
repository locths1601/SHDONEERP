using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Files;

/// <summary>Một dòng của danh sách định dạng cho phép.</summary>
public sealed record EOfficeFileRule(string Extension, string Kind, string ContentType, long MaxBytes, bool NeedsConversion);

/// <summary>
/// Danh sách định dạng và dung lượng tệp đính kèm Văn phòng số (EO-M1, SPEC Bảng tin BT-F02, BT-V01..V05).
/// Định dạng ngoài danh sách bị từ chối, kể cả khi đổi đuôi. Kiểu MIME lấy theo đuôi tệp ở máy chủ, không tin trình duyệt.
/// Dung lượng: ảnh/tài liệu 20 MB, video 500 MB — giá trị đề xuất, TBD (câu hỏi Q1 của SPEC Bảng tin).
/// </summary>
public static class EOfficeFilePolicy
{
    public const long DocumentMaxBytes = 20L * 1024 * 1024;
    public const long VideoMaxBytes = 500L * 1024 * 1024;
    public const int ChunkSizeBytes = 5 * 1024 * 1024;
    public static readonly TimeSpan UploadSessionLifetime = TimeSpan.FromHours(24);

    private static readonly EOfficeFileRule[] RuleList =
    {
        new(".jpg", EOfficeFileKinds.Image, "image/jpeg", DocumentMaxBytes, false),
        new(".jpeg", EOfficeFileKinds.Image, "image/jpeg", DocumentMaxBytes, false),
        new(".png", EOfficeFileKinds.Image, "image/png", DocumentMaxBytes, false),
        new(".gif", EOfficeFileKinds.Image, "image/gif", DocumentMaxBytes, false),
        new(".webp", EOfficeFileKinds.Image, "image/webp", DocumentMaxBytes, false),
        // HEIC: đa số trình duyệt không hiển thị được → chuyển sang JPG.
        new(".heic", EOfficeFileKinds.Image, "image/heic", DocumentMaxBytes, true),
        new(".heif", EOfficeFileKinds.Image, "image/heif", DocumentMaxBytes, true),

        new(".mp4", EOfficeFileKinds.Video, "video/mp4", VideoMaxBytes, false),
        new(".webm", EOfficeFileKinds.Video, "video/webm", VideoMaxBytes, false),
        new(".mov", EOfficeFileKinds.Video, "video/quicktime", VideoMaxBytes, true),
        new(".m4v", EOfficeFileKinds.Video, "video/x-m4v", VideoMaxBytes, true),
        new(".avi", EOfficeFileKinds.Video, "video/x-msvideo", VideoMaxBytes, true),
        new(".mkv", EOfficeFileKinds.Video, "video/x-matroska", VideoMaxBytes, true),
        new(".wmv", EOfficeFileKinds.Video, "video/x-ms-wmv", VideoMaxBytes, true),

        new(".pdf", EOfficeFileKinds.Pdf, "application/pdf", DocumentMaxBytes, false),

        new(".doc", EOfficeFileKinds.Office, "application/msword", DocumentMaxBytes, true),
        new(".docx", EOfficeFileKinds.Office, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", DocumentMaxBytes, true),
        new(".xls", EOfficeFileKinds.Office, "application/vnd.ms-excel", DocumentMaxBytes, true),
        new(".xlsx", EOfficeFileKinds.Office, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", DocumentMaxBytes, true),
        new(".ppt", EOfficeFileKinds.Office, "application/vnd.ms-powerpoint", DocumentMaxBytes, true),
        new(".pptx", EOfficeFileKinds.Office, "application/vnd.openxmlformats-officedocument.presentationml.presentation", DocumentMaxBytes, true),
        new(".odt", EOfficeFileKinds.Office, "application/vnd.oasis.opendocument.text", DocumentMaxBytes, true),
        new(".ods", EOfficeFileKinds.Office, "application/vnd.oasis.opendocument.spreadsheet", DocumentMaxBytes, true),
        new(".odp", EOfficeFileKinds.Office, "application/vnd.oasis.opendocument.presentation", DocumentMaxBytes, true),

        new(".zip", EOfficeFileKinds.Other, "application/zip", DocumentMaxBytes, false),
        new(".rar", EOfficeFileKinds.Other, "application/vnd.rar", DocumentMaxBytes, false),
        new(".7z", EOfficeFileKinds.Other, "application/x-7z-compressed", DocumentMaxBytes, false),
        new(".txt", EOfficeFileKinds.Other, "text/plain", DocumentMaxBytes, false),
        new(".csv", EOfficeFileKinds.Other, "text/csv", DocumentMaxBytes, false),
    };

    private static readonly Dictionary<string, EOfficeFileRule> ByExtension =
        RuleList.ToDictionary(r => r.Extension, StringComparer.OrdinalIgnoreCase);

    public static IReadOnlyList<EOfficeFileRule> Rules => RuleList;

    /// <summary>Quy tắc theo đuôi của <paramref name="fileName"/>; <c>null</c> khi định dạng không được phép.</summary>
    public static EOfficeFileRule? Find(string? fileName)
    {
        var extension = Path.GetExtension(Path.GetFileName(fileName ?? string.Empty));
        return string.IsNullOrEmpty(extension) ? null : ByExtension.GetValueOrDefault(extension);
    }

    /// <summary>Trạng thái bản xem lúc vừa tải lên: xem được ngay, chờ chuyển đổi, hoặc không có bản xem.</summary>
    public static string InitialPreviewStatus(EOfficeFileRule rule)
        => rule.Kind == EOfficeFileKinds.Other ? EOfficePreviewStatuses.NotApplicable
            : rule.NeedsConversion ? EOfficePreviewStatuses.Pending
            : EOfficePreviewStatuses.Ready;
}
