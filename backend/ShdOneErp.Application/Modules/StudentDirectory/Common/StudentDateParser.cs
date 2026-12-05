using System.Globalization;

namespace ShdOneErp.Application.Modules.StudentDirectory.Common;

/// <summary>
/// Parse tường minh chuỗi ngày của dòng batch thành <see cref="DateTime"/>.
///
/// Lý do tồn tại: dòng batch (<c>StudentBatchRowRequest</c>) khai báo ngày ở dạng
/// CHUỖI THÔ thay vì <c>DateTime?</c>. Nếu khai báo <c>DateTime?</c>, System.Text.Json
/// ném <c>JsonException</c> khi gặp giá trị sai định dạng trong lúc MVC model binding,
/// khiến MVC ghi lỗi ModelState cho CẢ body và từ chối request 400 TRƯỚC khi vào
/// controller — một dòng sai làm hỏng cả batch, vi phạm BR12/BR13 (partial success).
///
/// Với chuỗi thô, việc parse được đẩy vào tầng service và lỗi được báo riêng cho
/// từng dòng trong <c>results[]</c>, giữ nguyên semantics partial success.
///
/// Định dạng được hỗ trợ:
///   - ISO: <c>yyyy-MM-dd</c>, <c>yyyy-MM-dd HH:mm</c>, <c>yyyy-MM-ddTHH:mm[:ss]</c>
///   - Việt Nam: <c>dd/MM/yyyy</c>, <c>dd/MM/yyyy HH:mm[:ss]</c> (Quick Entry paste từ Excel)
/// </summary>
public static class StudentDateParser
{
    private static readonly string[] ExactFormats =
    {
        "yyyy-MM-dd",
        "yyyy-MM-dd HH:mm",
        "yyyy-MM-dd HH:mm:ss",
        "yyyy-MM-ddTHH:mm",
        "yyyy-MM-ddTHH:mm:ss",
        "dd/MM/yyyy",
        "dd/MM/yyyy HH:mm",
        "dd/MM/yyyy HH:mm:ss",
        "MM/yyyy",
        "yyyy-MM"
    };

    /// <summary>
    /// Parse chuỗi ngày. Trả về <c>true</c> khi hợp lệ (hoặc rỗng — ngày không bắt buộc).
    /// Khi không hợp lệ, <paramref name="value"/> = null và <paramref name="error"/> chứa
    /// thông báo tiếng Việt để đưa vào <c>fieldErrors</c> của dòng.
    /// </summary>
    public static bool TryParse(string? raw, out DateTime? value, out string? error)
    {
        value = null;
        error = null;

        if (string.IsNullOrWhiteSpace(raw))
        {
            // Ngày không bắt buộc — coi như không nhập.
            return true;
        }

        var text = raw.Trim();

        if (DateTime.TryParseExact(text, ExactFormats, CultureInfo.InvariantCulture,
                DateTimeStyles.None, out var exact))
        {
            value = exact;
            return true;
        }

        // ISO-8601 có offset (vd "1998-01-15T10:30:00Z" hoặc "+07:00").
        if (DateTime.TryParse(text, CultureInfo.InvariantCulture,
                DateTimeStyles.RoundtripKind, out var roundtrip))
        {
            value = roundtrip;
            return true;
        }

        error = $"Ngày không hợp lệ. Định dạng được hỗ trợ: dd/MM/yyyy hoặc yyyy-MM-dd. Giá trị nhận được: '{text}'.";
        return false;
    }
}
