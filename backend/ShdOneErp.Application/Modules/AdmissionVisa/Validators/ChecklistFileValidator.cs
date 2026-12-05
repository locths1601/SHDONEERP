using ShdOneErp.Application.Modules.StudentDirectory.Validators;

namespace ShdOneErp.Application.Modules.AdmissionVisa.Validators;

/// <summary>
/// BE-UP-1: whitelist phần mở rộng + MIME + chữ ký (magic bytes) cho tệp đính kèm checklist hồ sơ tuyển sinh.
/// .pdf/.doc/.docx dùng lại <see cref="StudentFileSignature"/>; ảnh (.jpg/.jpeg/.png) được bổ sung vì checklist
/// chuẩn có hạng mục ảnh chân dung/bản scan (TBD — PO xác nhận danh sách định dạng chính thức).
/// </summary>
public static class ChecklistFileValidator
{
    /// <summary>Giữ nguyên giới hạn 50 MB của endpoint cũ (RequestSizeLimit 52428800).</summary>
    public const long MaxFileSizeBytes = 50L * 1024 * 1024;

    public const int HeaderLength = 8;

    private static readonly byte[] JpegSignature = { 0xFF, 0xD8, 0xFF };
    private static readonly byte[] PngSignature = { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };

    /// <summary>Phần mở rộng → MIME chuẩn do server xác định (không tin Content-Type của client).</summary>
    private static readonly IReadOnlyDictionary<string, string> CanonicalMime = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = "application/pdf",
        [".doc"] = "application/msword",
        [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".png"] = "image/png",
    };

    /// <summary>MIME client được phép khai báo cho từng phần mở rộng (ngoài octet-stream/trống).</summary>
    private static readonly IReadOnlyDictionary<string, string[]> AcceptedDeclaredMime = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = new[] { "application/pdf", "application/x-pdf" },
        [".doc"] = new[] { "application/msword" },
        [".docx"] = new[] { "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
        [".jpg"] = new[] { "image/jpeg", "image/pjpeg" },
        [".jpeg"] = new[] { "image/jpeg", "image/pjpeg" },
        [".png"] = new[] { "image/png" },
    };

    public static IReadOnlyCollection<string> AllowedExtensions => CanonicalMime.Keys.ToList();

    public static string? GetCanonicalContentType(string extension) =>
        CanonicalMime.TryGetValue(extension ?? string.Empty, out var mime) ? mime : null;

    /// <summary>Trả về (mã lỗi, thông điệp) hoặc null nếu hợp lệ.</summary>
    public static (string Code, string Message)? Validate(string fileName, string? declaredContentType, long length, ReadOnlySpan<byte> header)
    {
        if (length <= 0)
            return ("EMPTY_FILE", "Vui lòng chọn tập tin hợp lệ.");

        if (length > MaxFileSizeBytes)
            return ("FILE_TOO_LARGE", $"Tập tin vượt quá giới hạn {MaxFileSizeBytes / (1024 * 1024)} MB.");

        var extension = Path.GetExtension(fileName ?? string.Empty).ToLowerInvariant();
        if (!CanonicalMime.ContainsKey(extension))
            return ("INVALID_FILE_TYPE", $"Định dạng tệp '{extension}' không được phép. Chỉ chấp nhận: {string.Join(", ", CanonicalMime.Keys)}.");

        var declared = (declaredContentType ?? string.Empty).Split(';')[0].Trim();
        if (!string.IsNullOrEmpty(declared)
            && !string.Equals(declared, "application/octet-stream", StringComparison.OrdinalIgnoreCase)
            && !AcceptedDeclaredMime[extension].Contains(declared, StringComparer.OrdinalIgnoreCase))
        {
            return ("INVALID_FILE_TYPE", $"Kiểu nội dung '{declared}' không khớp định dạng {extension}.");
        }

        var signatureOk = extension switch
        {
            ".jpg" or ".jpeg" => header.StartsWith(JpegSignature),
            ".png" => header.StartsWith(PngSignature),
            _ => StudentFileSignature.IsValid(extension, header)
        };

        if (!signatureOk)
            return ("INVALID_FILE_SIGNATURE", $"Nội dung tệp không khớp định dạng {extension}. Tệp không hợp lệ.");

        return null;
    }
}
