namespace ShdOneErp.Application.Modules.StudentDirectory.Validators;

/// <summary>
/// Trình kiểm tra ảnh đại diện học viên (Avatar).
/// Ràng buộc:
/// - Dung lượng tối đa: 5 MB (5 * 1024 * 1024 byte).
/// - Định dạng cho phép: .png, .jpg, .jpeg, .webp.
/// - Kiểm tra chữ ký magic bytes để chống đổi đuôi tệp giả mạo.
/// </summary>
public static class StudentAvatarValidator
{
    public const long MaxAvatarSizeBytes = 5 * 1024 * 1024; // 5 MB

    public static readonly string[] AllowedExtensions = { ".png", ".jpg", ".jpeg", ".webp" };

    private static readonly byte[] PngSignature = { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };
    private static readonly byte[] JpegSignature = { 0xFF, 0xD8, 0xFF };
    private static readonly byte[] RiffSignature = { 0x52, 0x49, 0x46, 0x46 }; // "RIFF"
    private static readonly byte[] WebpSignature = { 0x57, 0x45, 0x42, 0x50 }; // "WEBP"

    /// <summary>
    /// Kiểm tra chữ ký tệp theo phần mở rộng.
    /// </summary>
    public static bool IsValidSignature(string extension, ReadOnlySpan<byte> header)
    {
        if (string.IsNullOrWhiteSpace(extension))
            return false;

        var normalized = extension.ToLowerInvariant();

        return normalized switch
        {
            ".png" => StartsWith(header, PngSignature),
            ".jpg" or ".jpeg" => StartsWith(header, JpegSignature),
            ".webp" => IsWebp(header),
            _ => false
        };
    }

    private static bool StartsWith(ReadOnlySpan<byte> header, ReadOnlySpan<byte> signature)
    {
        if (header.Length < signature.Length)
            return false;

        for (var i = 0; i < signature.Length; i++)
        {
            if (header[i] != signature[i])
                return false;
        }

        return true;
    }

    private static bool IsWebp(ReadOnlySpan<byte> header)
    {
        if (header.Length < 12)
            return false;

        return StartsWith(header, RiffSignature) &&
               header[8] == WebpSignature[0] &&
               header[9] == WebpSignature[1] &&
               header[10] == WebpSignature[2] &&
               header[11] == WebpSignature[3];
    }
}
