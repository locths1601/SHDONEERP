using System.Security.Cryptography;
using System.Text;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Khóa API của máy chấm công (T08, TA-DEC-05). Khóa là 32 byte ngẫu nhiên từ bộ sinh số ngẫu nhiên mật mã (256 bit), chỉ hiện
/// MỘT lần lúc tạo / tạo lại; cơ sở dữ liệu chỉ giữ SHA-256 của nó (<c>Ta_Devices.ApiKeyHash</c>). Vì khóa có 256 bit ngẫu nhiên nên
/// một hàm băm nhanh là đủ (không dò được bằng từ điển như mật khẩu) và cho phép tra thiết bị thẳng theo hash.
/// Khóa không bao giờ được ghi log, lưu, hay trả lại sau lần hiện đầu tiên.
/// </summary>
public static class TaDeviceApiKey
{
    /// <summary>Tiền tố giúp nhận ra khóa (công cụ quét bí mật, người cài máy) — không mang thông tin gì về thiết bị.</summary>
    public const string Prefix = "shdta_";
    /// <summary>Tên header máy / middleware gửi khóa (không dùng <c>Authorization</c> để khóa không đi qua bộ xử lý JWT).</summary>
    public const string HeaderName = "X-Device-Key";
    private const string HashPrefix = "sha256:";
    private const int KeyBytes = 32;
    /// <summary>Giá trị dài hơn chắc chắn không phải khóa — từ chối mà không băm.</summary>
    private const int MaxAcceptedLength = 512;

    public static string Generate()
    {
        var bytes = RandomNumberGenerator.GetBytes(KeyBytes);
        return Prefix + Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    public static string Hash(string key)
        => HashPrefix + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key))).ToLowerInvariant();

    /// <summary>Hash của khóa do máy gửi; false khi không có khóa hoặc giá trị không thể là khóa.</summary>
    public static bool TryHash(string? presentedKey, out string hash)
    {
        hash = string.Empty;
        var key = presentedKey?.Trim();
        if (string.IsNullOrEmpty(key) || key.Length > MaxAcceptedLength) return false;
        hash = Hash(key);
        return true;
    }
}
