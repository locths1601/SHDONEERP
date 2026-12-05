namespace ShdOneErp.Application.Modules.StudentDirectory.Validators;

/// <summary>
/// BR08: kiểm tra chữ ký (magic bytes) của tệp tải lên để chống giả mạo phần mở rộng.
/// Chỉ hỗ trợ 3 định dạng được phép theo contract: .doc, .docx, .pdf.
/// </summary>
public static class StudentFileSignature
{
    /// <summary>Chữ ký của tệp .doc (OLE2 Compound Document).</summary>
    private static readonly byte[] DocSignature = { 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1 };

    /// <summary>Chữ ký của tệp .docx (ZIP: PK\x03\x04).</summary>
    private static readonly byte[] ZipSignature = { 0x50, 0x4B, 0x03, 0x04 };

    /// <summary>Chữ ký của tệp .pdf (%PDF-).</summary>
    private static readonly byte[] PdfSignature = { 0x25, 0x50, 0x44, 0x46, 0x2D };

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
