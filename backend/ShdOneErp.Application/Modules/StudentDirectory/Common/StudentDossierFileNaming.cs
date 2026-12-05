using System.Globalization;
using System.Text;

namespace ShdOneErp.Application.Modules.StudentDirectory.Common;

/// <summary>
/// Tên file chuẩn theo SHD-KR-HS-01 › Phụ lục 4A (G21).
///   Mẫu cấu hình ở hạng mục checklist, ví dụ "02. Passport_&lt;HoTen&gt;".
///   Token hỗ trợ: &lt;HoTen&gt; / {HoTen} (họ tên không dấu, in hoa), &lt;MaHV&gt; / {MaHV} (mã học viên).
///   Hạng mục chưa có mẫu: "{STT:00}. {Tên hạng mục không dấu}_&lt;HoTen&gt;".
///   Giữ phần mở rộng của file gốc; thay ký tự không hợp lệ trong tên file bằng "-".
/// </summary>
public static class StudentDossierFileNaming
{
    private const int MaxBaseLength = 150;
    private static readonly char[] InvalidChars = { '/', '\\', ':', '*', '?', '"', '<', '>', '|' };

    public static string BuildFileName(
        string? pattern,
        string documentName,
        int displayOrder,
        string? studentFullName,
        string? studentCode,
        string? originalFileName)
    {
        var fullName = ToAsciiUpper(studentFullName);
        var code = (studentCode ?? string.Empty).Trim();

        var template = string.IsNullOrWhiteSpace(pattern)
            ? $"{displayOrder:00}. {RemoveDiacritics(documentName).Trim()}_<HoTen>"
            : pattern.Trim();

        var name = template
            .Replace("<HoTen>", fullName, StringComparison.OrdinalIgnoreCase)
            .Replace("{HoTen}", fullName, StringComparison.OrdinalIgnoreCase)
            .Replace("<MaHV>", code, StringComparison.OrdinalIgnoreCase)
            .Replace("{MaHV}", code, StringComparison.OrdinalIgnoreCase);

        name = Sanitize(name);
        if (name.Length > MaxBaseLength)
            name = name[..MaxBaseLength].TrimEnd();
        if (string.IsNullOrWhiteSpace(name))
            name = "Document";

        return name + GetExtension(originalFileName);
    }

    /// <summary>Tên thư mục giai đoạn trong ZIP, ví dụ "1. GD1 - Tiep nhan".</summary>
    public static string BuildStageFolder(int stageOrder, string stageName)
    {
        var name = Sanitize(RemoveDiacritics(stageName).Replace('–', '-'));
        return $"{stageOrder}. {name}".Trim();
    }

    /// <summary>Tên file ZIP: "{MaHV}_{HO TEN}_HoSo.zip".</summary>
    public static string BuildZipName(string? studentCode, string? studentFullName, string? stageName = null)
    {
        var parts = new List<string>();
        if (!string.IsNullOrWhiteSpace(studentCode)) parts.Add(studentCode.Trim());
        var name = ToAsciiUpper(studentFullName);
        if (!string.IsNullOrWhiteSpace(name)) parts.Add(name);
        parts.Add(string.IsNullOrWhiteSpace(stageName) ? "HoSo" : RemoveDiacritics(stageName).Replace(' ', '-'));
        return Sanitize(string.Join("_", parts)) + ".zip";
    }

    /// <summary>Đảm bảo tên duy nhất trong cùng thư mục: "a.pdf", "a (2).pdf", ...</summary>
    public static string MakeUnique(string fileName, ISet<string> used)
    {
        if (used.Add(fileName))
            return fileName;

        var ext = Path.GetExtension(fileName);
        var stem = fileName[..^ext.Length];
        for (var i = 2; ; i++)
        {
            var candidate = $"{stem} ({i}){ext}";
            if (used.Add(candidate))
                return candidate;
        }
    }

    public static string ToAsciiUpper(string? value) =>
        RemoveDiacritics(value ?? string.Empty).Trim().ToUpperInvariant();

    public static string RemoveDiacritics(string value)
    {
        if (string.IsNullOrEmpty(value)) return string.Empty;
        var normalized = value.Replace('đ', 'd').Replace('Đ', 'D').Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        foreach (var c in normalized)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                sb.Append(c);
        }
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    private static string Sanitize(string value)
    {
        var sb = new StringBuilder(value.Length);
        foreach (var c in value)
        {
            if (char.IsControl(c)) continue;
            sb.Append(Array.IndexOf(InvalidChars, c) >= 0 ? '-' : c);
        }
        // Bỏ dấu chấm/khoảng trắng cuối (Windows không cho phép) và chuỗi ".." (ZIP traversal).
        var result = sb.ToString().Replace("..", ".").Trim().TrimEnd('.', ' ');
        while (result.Contains("  ")) result = result.Replace("  ", " ");
        return result;
    }

    private static string GetExtension(string? originalFileName)
    {
        if (string.IsNullOrWhiteSpace(originalFileName)) return string.Empty;
        var ext = Path.GetExtension(originalFileName.Trim());
        if (string.IsNullOrEmpty(ext) || ext.Length > 10) return string.Empty;
        return Sanitize(ext.ToLowerInvariant());
    }
}
