using System.Text.RegularExpressions;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>
/// Chuẩn hóa số điện thoại về E.164 (BR-CRM-001/002). Số Việt Nam dạng 0xxxxxxxxx / 84xxxxxxxxx → +84xxxxxxxxx;
/// số quốc tế phải có tiền tố + (ví dụ +82 Hàn Quốc).
/// </summary>
public static partial class PhoneNormalizer
{
    [GeneratedRegex(@"^\+84[235789]\d{8}$")]
    private static partial Regex VietnamE164();

    [GeneratedRegex(@"^\+[1-9]\d{7,14}$")]
    private static partial Regex GenericE164();

    /// <returns>Chuỗi E.164, hoặc null nếu không hợp lệ.</returns>
    public static string? ToE164(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;

        var s = new string(raw.Trim().Where(c => char.IsDigit(c) || c == '+').ToArray());
        if (s.Length == 0)
            return null;

        if (s.StartsWith("00", StringComparison.Ordinal))
            s = "+" + s[2..];
        else if (s.StartsWith('0'))
            s = "+84" + s[1..];
        else if (s.StartsWith("84", StringComparison.Ordinal) && s.Length == 11)
            s = "+" + s;
        else if (!s.StartsWith('+'))
            return null;

        if (s.StartsWith("+84", StringComparison.Ordinal))
            return VietnamE164().IsMatch(s) ? s : null;

        return GenericE164().IsMatch(s) ? s : null;
    }

    /// <summary>Che số theo BR-CRM-015: giữ 3 số đầu và 3 số cuối.</summary>
    public static string Mask(string? phone)
    {
        if (string.IsNullOrEmpty(phone))
            return string.Empty;
        var digits = phone.Trim();
        if (digits.Length <= 6)
            return new string('*', digits.Length);
        return digits[..3] + new string('*', digits.Length - 6) + digits[^3..];
    }
}
