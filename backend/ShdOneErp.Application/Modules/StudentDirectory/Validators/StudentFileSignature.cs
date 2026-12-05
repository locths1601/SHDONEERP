namespace ShdOneErp.Application.Modules.StudentDirectory.Validators;

/// <summary>
/// BR08: kiểm tra chữ ký (magic bytes) của tệp tải lên để chống giả mạo phần mở rộng.
/// Tài liệu hồ sơ: .doc, .docx, .pdf. Bản scan hạng mục checklist được nhận thêm ảnh .jpg/.jpeg/.png
/// (quyết định chủ sản phẩm 05/12/2026) — phần mở rộng vẫn phải qua whitelist của luồng tải lên trước.
/// </summary>
public static class StudentFileSignature
{
    /// <summary>Chữ ký của tệp .doc (OLE2 Compound Document).</summary>
    private static readonly byte[] DocSignature = { 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1 };

    /// <summary>Chữ ký của tệp .docx (ZIP: PK\x03\x04).</summary>
    private static readonly byte[] ZipSignature = { 0x50, 0x4B, 0x03, 0x04 };

    /// <summary>Chữ ký của tệp .pdf (%PDF-).</summary>
    private static readonly byte[] PdfSignature = { 0x25, 0x50, 0x44, 0x46, 0x2D };

    /// <summary>Chữ ký của tệp .jpg/.jpeg (JPEG SOI + marker).</summary>
    private static readonly byte[] JpegSignature = { 0xFF, 0xD8, 0xFF };

    /// <summary>Chữ ký của tệp .png.</summary>
    private static readonly byte[] PngSignature = { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };

    /// <summary>Ảnh được nhận thêm cho bản scan hạng mục checklist → kiểu nội dung chuẩn do server đặt.</summary>
    public static readonly IReadOnlyDictionary<string, string> ScanImageContentTypes =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".png"] = "image/png",
        };

    /// <summary>
    /// Kiểm tra phần đầu tệp có khớp với phần mở rộng khai báo hay không.
    /// </summary>
    /// <param name="extension">Phần mở rộng đã chuẩn hóa, ví dụ ".pdf".</param>
    /// <param name="header">Các byte đầu tiên của tệp (tối thiểu 8 byte).</param>
    /// <returns>true nếu hợp lệ; false nếu sai chữ ký hoặc phần mở rộng không được hỗ trợ.</returns>
    public static bool IsValid(string extension, ReadOnlySpan<byte> header)
    {
        if (string.IsNullOrWhiteSpace(extension))
            return false;

        var normalized = extension.ToLowerInvariant();

        return normalized switch
        {
            ".doc" => StartsWith(header, DocSignature),
            ".docx" => StartsWith(header, ZipSignature),
            ".pdf" => StartsWith(header, PdfSignature),
            ".jpg" or ".jpeg" => StartsWith(header, JpegSignature),
            ".png" => StartsWith(header, PngSignature),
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
}
