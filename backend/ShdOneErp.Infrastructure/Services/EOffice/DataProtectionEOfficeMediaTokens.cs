using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Infrastructure.Services.EOffice;

/// <summary>
/// Mã xem tệp ký và mã hoá bằng ASP.NET Data Protection có hạn dùng (ADR-014). Mã chỉ mang người dùng, loại chủ và mã tệp;
/// quyền xem vẫn kiểm lại ở mỗi yêu cầu. Nhiều instance API phải dùng chung kho khoá Data Protection để đọc mã của nhau.
/// </summary>
public sealed class DataProtectionEOfficeMediaTokens : IEOfficeMediaTokens
{
    private const string Purpose = "ShdOneErp.EOffice.MediaToken.v1";
    private readonly ITimeLimitedDataProtector _protector;

    public DataProtectionEOfficeMediaTokens(IDataProtectionProvider provider)
        => _protector = provider.CreateProtector(Purpose).ToTimeLimitedDataProtector();

    public string Issue(EOfficeMediaGrant grant, TimeSpan lifetime)
    {
        var payload = $"{grant.UserId:N}|{grant.OwnerType}|{grant.AttachmentId:N}";
        var bytes = _protector.Protect(Encoding.UTF8.GetBytes(payload), lifetime);
        return Base64UrlEncode(bytes);
    }

    public EOfficeMediaGrant? Read(string token)
    {
        try
        {
            var parts = Encoding.UTF8.GetString(_protector.Unprotect(Base64UrlDecode(token))).Split('|');
            return parts.Length == 3 && Guid.TryParseExact(parts[0], "N", out var user) && Guid.TryParseExact(parts[2], "N", out var attachment)
                   && parts[1].Length > 0
                ? new EOfficeMediaGrant(user, parts[1], attachment)
                : null;
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException)
        {
            return null;
        }
    }

    private static string Base64UrlEncode(byte[] bytes)
        => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] Base64UrlDecode(string value)
    {
        var s = value.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(s.PadRight(s.Length + (4 - s.Length % 4) % 4, '='));
    }
}
