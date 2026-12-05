using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Infrastructure.Authentication.Sso;

/// <summary>
/// Cấu hình <c>Authentication:Sso</c> (thiết kế §5.6). ClientSecret không để trong appsettings của repo —
/// dùng user-secrets / biến môi trường (vd <c>Authentication__Sso__Microsoft__ClientSecret</c>).
/// Cấu hình thiếu → nhà cung cấp coi như tắt (fail-closed).
/// </summary>
public sealed class SsoOptions
{
    public const string SectionName = "Authentication:Sso";

    /// <summary>Trang frontend nhận kết quả, vd http://localhost:3111/login/sso-callback.</summary>
    public string? FrontendCallbackUrl { get; set; }
    /// <summary>URL công khai của API (sau proxy). Trống → lấy từ request.</summary>
    public string? ApiBaseUrl { get; set; }
    public MicrosoftSsoOptions Microsoft { get; set; } = new();
    public GoogleSsoOptions Google { get; set; } = new();

    public SsoProviderOptions? Get(string provider) => provider switch
    {
        SsoProviders.Microsoft => Microsoft,
        SsoProviders.Google => Google,
        _ => null,
    };

    public bool IsEnabled(string provider) =>
        !string.IsNullOrWhiteSpace(FrontendCallbackUrl) && Get(provider) is { } p && p.IsComplete;
}

public abstract class SsoProviderOptions
{
    public bool Enabled { get; set; }
    public string? ClientId { get; set; }
    public string? ClientSecret { get; set; }

    public abstract string Authority { get; }
    public abstract string DisplayName { get; }

    public virtual bool IsComplete => Enabled && !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret);
}

public sealed class MicrosoftSsoOptions : SsoProviderOptions
{
    /// <summary>Tenant của công ty (GUID) hoặc "organizations" khi cho nhiều tenant (khi đó bắt buộc AllowedTenantIds).</summary>
    public string? TenantId { get; set; }
    public string[] AllowedTenantIds { get; set; } = Array.Empty<string>();
    public string Instance { get; set; } = "https://login.microsoftonline.com";

    public override string Authority => $"{Instance.TrimEnd('/')}/{(string.IsNullOrWhiteSpace(TenantId) ? "organizations" : TenantId.Trim())}/v2.0";
    public override string DisplayName => "Microsoft";

    /// <summary>Tenant được phép: AllowedTenantIds, hoặc TenantId nếu là GUID.</summary>
    public IReadOnlyList<string> EffectiveAllowedTenantIds =>
        AllowedTenantIds.Where(t => !string.IsNullOrWhiteSpace(t)).Select(t => t.Trim()).ToArray() is { Length: > 0 } list
            ? list
            : Guid.TryParse(TenantId, out _) ? new[] { TenantId!.Trim() } : Array.Empty<string>();

    public override bool IsComplete => base.IsComplete && EffectiveAllowedTenantIds.Count > 0;
}

public sealed class GoogleSsoOptions : SsoProviderOptions
{
    /// <summary>Tên miền Google Workspace được phép (claim hd), vd "shd.vn".</summary>
    public string[] AllowedHostedDomains { get; set; } = Array.Empty<string>();
    public string AuthorityUrl { get; set; } = "https://accounts.google.com";

    public override string Authority => AuthorityUrl.TrimEnd('/');
    public override string DisplayName => "Google";

    public IReadOnlyList<string> EffectiveHostedDomains =>
        AllowedHostedDomains.Where(d => !string.IsNullOrWhiteSpace(d)).Select(d => d.Trim().ToLowerInvariant()).ToArray();

    public override bool IsComplete => base.IsComplete && EffectiveHostedDomains.Count > 0;
}
