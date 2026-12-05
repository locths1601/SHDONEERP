using System.Security.Cryptography;

namespace ShdOneErp.Application.Modules.Identity.Accounts;

/// <summary>Sinh mật khẩu tạm ngẫu nhiên (CSPRNG) đạt chính sách: ≥ 12 ký tự, có hoa, thường, số, ký tự đặc biệt.</summary>
public static class TemporaryPassword
{
    public const int DefaultLength = 16;
    // Bỏ ký tự dễ nhầm (0/O, 1/l/I) để đọc / gõ lại không sai.
    private const string Upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    private const string Lower = "abcdefghijkmnpqrstuvwxyz";
    private const string Digits = "23456789";
    private const string Special = "!@#$%*?-_+=";

    public static string Generate(int length = DefaultLength)
    {
        if (length < 12) length = 12;
        var all = Upper + Lower + Digits + Special;
        var chars = new char[length];
        chars[0] = Pick(Upper);
        chars[1] = Pick(Lower);
        chars[2] = Pick(Digits);
        chars[3] = Pick(Special);
        for (var i = 4; i < length; i++) chars[i] = Pick(all);
        // Xáo trộn Fisher–Yates để vị trí các nhóm ký tự không cố định
        for (var i = length - 1; i > 0; i--)
        {
            var j = RandomNumberGenerator.GetInt32(i + 1);
            (chars[i], chars[j]) = (chars[j], chars[i]);
        }
        return new string(chars);
    }

    private static char Pick(string alphabet) => alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)];
}
