using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Text.Json;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.Sso;
using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Infrastructure.Authentication.Sso;

/// <summary>
/// OIDC authorization code + PKCE cho Microsoft Entra ID và Google (thiết kế §5.6, hướng A).
/// Discovery + JWKS tự tải bằng HttpClient và cache 12 giờ; gặp kid lạ thì tải lại JWKS (tối đa 1 lần / 5 phút).
/// Đăng ký singleton.
/// </summary>
public sealed class OidcProviderClient : IOidcProviderClient
{
    public const string HttpClientName = "sso";
    private static readonly TimeSpan MetadataTtl = TimeSpan.FromHours(12);
    private readonly TimeSpan _minKeyRefresh;

    private readonly IHttpClientFactory _http;
    private readonly IOptions<SsoOptions> _options;
    private readonly ConcurrentDictionary<string, Metadata> _metadata = new();
    private readonly SemaphoreSlim _lock = new(1, 1);

    public OidcProviderClient(IHttpClientFactory http, IOptions<SsoOptions> options)
        : this(http, options, TimeSpan.FromMinutes(5)) { }

    /// <param name="minKeyRefresh">Khoảng tối thiểu giữa 2 lần tải lại JWKS khi gặp kid lạ (test dùng 0).</param>
    public OidcProviderClient(IHttpClientFactory http, IOptions<SsoOptions> options, TimeSpan minKeyRefresh)
    {
        _http = http;
        _options = options;
        _minKeyRefresh = minKeyRefresh;
    }

    private sealed record Metadata(string Issuer, string AuthorizationEndpoint, string TokenEndpoint, string JwksUri,
        IReadOnlyList<SecurityKey> Keys, DateTime LoadedAtUtc, DateTime KeysLoadedAtUtc);

    public async Task<string> BuildAuthorizationUrlAsync(string provider, string redirectUri, string state, string nonce, string codeChallenge, CancellationToken ct = default)
    {
        var options = ProviderOptions(provider);
        var meta = await GetMetadataAsync(provider, options, forceKeys: false, ct);
        var query = new List<KeyValuePair<string, string>>
        {
            new("client_id", options.ClientId!),
            new("response_type", "code"),
            new("response_mode", "query"),
            new("redirect_uri", redirectUri),
            new("scope", "openid email profile"),
            new("state", state),
            new("nonce", nonce),
            new("code_challenge", codeChallenge),
            new("code_challenge_method", "S256"),
            new("prompt", "select_account"),
        };
        // Gợi ý tên miền cho Google khi chỉ cho phép đúng 1 domain (server vẫn kiểm claim hd)
        if (options is GoogleSsoOptions g && g.EffectiveHostedDomains.Count == 1)
            query.Add(new("hd", g.EffectiveHostedDomains[0]));

        var qs = string.Join("&", query.Select(kv => $"{Uri.EscapeDataString(kv.Key)}={Uri.EscapeDataString(kv.Value)}"));
        return $"{meta.AuthorizationEndpoint}{(meta.AuthorizationEndpoint.Contains('?') ? "&" : "?")}{qs}";
    }

    public async Task<Result<SsoIdentity>> ExchangeCodeAsync(string provider, string code, string redirectUri, string codeVerifier, string expectedNonce, CancellationToken ct = default)
    {
        SsoProviderOptions options;
        Metadata meta;
        string idToken;
        try
        {
            options = ProviderOptions(provider);
            meta = await GetMetadataAsync(provider, options, forceKeys: false, ct);

            using var client = _http.CreateClient(HttpClientName);
            using var response = await client.PostAsync(meta.TokenEndpoint, new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "authorization_code",
                ["code"] = code,
                ["redirect_uri"] = redirectUri,
                ["client_id"] = options.ClientId!,
                ["client_secret"] = options.ClientSecret!,
                ["code_verifier"] = codeVerifier,
            }), ct);
            if (!response.IsSuccessStatusCode)
                return Fail(SsoErrorCodes.ProviderError, "Nhà cung cấp từ chối mã đăng nhập (có thể đã hết hạn). Vui lòng thử lại.");
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            if (!doc.RootElement.TryGetProperty("id_token", out var tokenEl) || tokenEl.GetString() is not { Length: > 0 } token)
                return Fail(SsoErrorCodes.ProviderError, "Nhà cung cấp không trả id_token.");
            idToken = token;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or TaskCanceledException or InvalidOperationException)
        {
            return Fail(SsoErrorCodes.ProviderError, "Không kết nối được nhà cung cấp đăng nhập. Vui lòng thử lại.");
        }

        JwtSecurityToken jwt;
        try
        {
            jwt = Validate(idToken, provider, options, meta);
        }
        catch (SecurityTokenSignatureKeyNotFoundException) when (DateTime.UtcNow - meta.KeysLoadedAtUtc > _minKeyRefresh)
        {
            // Nhà cung cấp vừa xoay khóa → tải lại JWKS một lần
            meta = await GetMetadataAsync(provider, options, forceKeys: true, ct);
            try { jwt = Validate(idToken, provider, options, meta); }
            catch (Exception ex) when (ex is SecurityTokenException or ArgumentException) { return InvalidToken(); }
        }
        catch (Exception ex) when (ex is SecurityTokenException or ArgumentException)
        {
            return InvalidToken();
        }

        var claims = jwt.Payload;
        if (!string.Equals(Str(claims, "nonce"), expectedNonce, StringComparison.Ordinal))
            return InvalidToken();

        return provider switch
        {
            SsoProviders.Microsoft => MicrosoftIdentity(claims, (MicrosoftSsoOptions)options),
            SsoProviders.Google => GoogleIdentity(claims, (GoogleSsoOptions)options),
            _ => InvalidToken(),
        };
    }

    private static Result<SsoIdentity> MicrosoftIdentity(JwtPayload claims, MicrosoftSsoOptions options)
    {
        var tid = Str(claims, "tid");
        var oid = Str(claims, "oid");
        if (string.IsNullOrWhiteSpace(tid) || string.IsNullOrWhiteSpace(oid))
            return InvalidToken();
        if (!options.EffectiveAllowedTenantIds.Contains(tid, StringComparer.OrdinalIgnoreCase))
            return Fail(SsoErrorCodes.TenantNotAllowed, "Tài khoản Microsoft này không thuộc tổ chức được phép đăng nhập.");
        // Tài khoản khách (B2B guest / tài khoản Microsoft cá nhân) có idp ngoài tenant → từ chối (review đợt 3 Important 3)
        var idp = Str(claims, "idp");
        if (idp is not null && !string.Equals(idp.TrimEnd('/'), $"https://sts.windows.net/{tid}", StringComparison.OrdinalIgnoreCase)
            && !string.Equals(idp, Str(claims, "iss"), StringComparison.OrdinalIgnoreCase))
            return Fail(SsoErrorCodes.TenantNotAllowed, "Tài khoản khách (guest) không được đăng nhập. Hãy dùng tài khoản công ty.");
        // Claim email của Entra không được xác minh (nOAuth) → chỉ dùng khi xms_edov=true; mặc định dùng UPN do công ty quản lý
        var emailVerified = claims.TryGetValue("xms_edov", out var edov) && (edov is true || (edov is string es && bool.TryParse(es, out var eb) && eb));
        var email = (emailVerified ? Str(claims, "email") : null) ?? Str(claims, "preferred_username");
        return Result<SsoIdentity>.Ok(new SsoIdentity(SsoProviders.Microsoft, $"{tid.ToLowerInvariant()}:{oid.ToLowerInvariant()}", Normalize(email)));
    }

    private static Result<SsoIdentity> GoogleIdentity(JwtPayload claims, GoogleSsoOptions options)
    {
        var sub = Str(claims, "sub");
        if (string.IsNullOrWhiteSpace(sub))
            return InvalidToken();
        var hd = Str(claims, "hd")?.ToLowerInvariant();
        if (hd is null || !options.EffectiveHostedDomains.Contains(hd))
            return Fail(SsoErrorCodes.DomainNotAllowed, "Tài khoản Google này không thuộc tên miền công ty được phép đăng nhập.");
        var verified = claims.TryGetValue("email_verified", out var v) && (v is true || (v is string s && bool.TryParse(s, out var b) && b));
        if (!verified)
            return Fail(SsoErrorCodes.EmailNotVerified, "Email tài khoản Google chưa được xác minh.");
        return Result<SsoIdentity>.Ok(new SsoIdentity(SsoProviders.Google, sub, Normalize(Str(claims, "email"))));
    }

    private static JwtSecurityToken Validate(string idToken, string provider, SsoProviderOptions options, Metadata meta)
    {
        var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
        var parameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            IssuerValidator = (issuer, token, _) => IsExpectedIssuer(provider, meta.Issuer, issuer, token)
                ? issuer
                : throw new SecurityTokenInvalidIssuerException("Issuer không hợp lệ."),
            ValidateAudience = true,
            ValidAudience = options.ClientId,
            ValidateLifetime = true,
            RequireExpirationTime = true,
            ClockSkew = TimeSpan.FromMinutes(2),
            ValidateIssuerSigningKey = true,
            RequireSignedTokens = true,
            IssuerSigningKeys = meta.Keys,
            ValidAlgorithms = new[] { SecurityAlgorithms.RsaSha256 },
        };
        handler.ValidateToken(idToken, parameters, out var validated);
        return (JwtSecurityToken)validated;
    }

    /// <summary>Microsoft (multi-tenant) có issuer dạng ".../{tenantid}/v2.0" → thay bằng tid của chính token.</summary>
    private static bool IsExpectedIssuer(string provider, string metadataIssuer, string issuer, SecurityToken token)
    {
        if (provider == SsoProviders.Microsoft)
        {
            var tid = (token as JwtSecurityToken)?.Payload.TryGetValue("tid", out var t) == true ? t?.ToString() : null;
            if (string.IsNullOrWhiteSpace(tid)) return false;
            var expected = metadataIssuer.Replace("{tenantid}", tid, StringComparison.OrdinalIgnoreCase);
            return string.Equals(issuer, expected, StringComparison.OrdinalIgnoreCase);
        }
        // Google phát hành với cả "https://accounts.google.com" và "accounts.google.com"
        var bare = metadataIssuer.Replace("https://", string.Empty, StringComparison.OrdinalIgnoreCase);
        return string.Equals(issuer, metadataIssuer, StringComparison.Ordinal) || string.Equals(issuer, bare, StringComparison.Ordinal);
    }

    private SsoProviderOptions ProviderOptions(string provider)
    {
        var options = _options.Value;
        if (!options.IsEnabled(provider) || options.Get(provider) is not { } p)
            throw new InvalidOperationException($"SSO {provider} chưa được bật / cấu hình.");
        return p;
    }

    private async Task<Metadata> GetMetadataAsync(string provider, SsoProviderOptions options, bool forceKeys, CancellationToken ct)
    {
        var key = $"{provider}|{options.Authority}";
        var now = DateTime.UtcNow;
        if (!forceKeys && _metadata.TryGetValue(key, out var cached) && now - cached.LoadedAtUtc < MetadataTtl)
            return cached;

        await _lock.WaitAsync(ct);
        try
        {
            if (_metadata.TryGetValue(key, out cached))
            {
                if (!forceKeys && now - cached.LoadedAtUtc < MetadataTtl) return cached;
                if (forceKeys && now - cached.KeysLoadedAtUtc < _minKeyRefresh) return cached;
            }

            using var client = _http.CreateClient(HttpClientName);
            string issuer, authorize, tokenEndpoint, jwksUri;
            if (forceKeys && cached is not null)
            {
                (issuer, authorize, tokenEndpoint, jwksUri) = (cached.Issuer, cached.AuthorizationEndpoint, cached.TokenEndpoint, cached.JwksUri);
            }
            else
            {
                using var discovery = JsonDocument.Parse(await client.GetStringAsync($"{options.Authority}/.well-known/openid-configuration", ct));
                var root = discovery.RootElement;
                issuer = root.GetProperty("issuer").GetString()!;
                authorize = root.GetProperty("authorization_endpoint").GetString()!;
                tokenEndpoint = root.GetProperty("token_endpoint").GetString()!;
                jwksUri = root.GetProperty("jwks_uri").GetString()!;
            }
            var keys = new JsonWebKeySet(await client.GetStringAsync(jwksUri, ct)).GetSigningKeys();
            var meta = new Metadata(issuer, authorize, tokenEndpoint, jwksUri, keys.ToList(),
                forceKeys && cached is not null ? cached.LoadedAtUtc : now, now);
            _metadata[key] = meta;
            return meta;
        }
        finally
        {
            _lock.Release();
        }
    }

    private static string? Str(JwtPayload claims, string name) =>
        claims.TryGetValue(name, out var v) && v is not null ? v.ToString() : null;

    private static string? Normalize(string? email) => string.IsNullOrWhiteSpace(email) ? null : email.Trim().ToLowerInvariant();

    private static Result<SsoIdentity> InvalidToken() =>
        Fail(SsoErrorCodes.TokenInvalid, "Phản hồi đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.");

    private static Result<SsoIdentity> Fail(string code, string message) => Result<SsoIdentity>.Fail(code, message);
}
