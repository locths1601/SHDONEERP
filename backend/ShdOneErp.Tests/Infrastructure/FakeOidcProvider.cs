using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.IdentityModel.Tokens;

namespace ShdOneErp.Tests.Infrastructure;

/// <summary>
/// Nhà cung cấp OIDC giả cho test: phục vụ discovery, JWKS và token endpoint; ký id_token bằng khóa RSA test.
/// Không gọi mạng thật.
/// </summary>
public sealed class FakeOidcProvider : HttpMessageHandler
{
    public string Authority { get; }
    public string Issuer { get; }
    public RsaSecurityKey Key { get; private set; }
    /// <summary>id_token token endpoint trả lần tới (null → trả 400).</summary>
    public string? NextIdToken { get; set; }
    public Dictionary<string, string>? LastTokenRequest { get; private set; }
    public int JwksRequests { get; private set; }
    public int DiscoveryRequests { get; private set; }

    public FakeOidcProvider(string authority, string? issuer = null)
    {
        Authority = authority.TrimEnd('/');
        Issuer = issuer ?? Authority;
        Key = NewKey();
    }

    private static RsaSecurityKey NewKey() => new(RSA.Create(2048)) { KeyId = Guid.NewGuid().ToString("N") };

    /// <summary>Xoay khóa: token mới ký bằng khóa mới (kid khác) — client phải tải lại JWKS.</summary>
    public void RotateKey() => Key = NewKey();

    public string Sign(IDictionary<string, object> claims, DateTime? expiresUtc = null, string? audience = null, string? issuer = null, SecurityKey? signingKey = null)
    {
        var now = DateTime.UtcNow;
        var exp = expiresUtc ?? now.AddMinutes(10);
        var handler = new JwtSecurityTokenHandler();
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = issuer ?? Issuer,
            Audience = audience,
            IssuedAt = exp < now ? exp.AddMinutes(-10) : now,
            NotBefore = exp < now ? exp.AddMinutes(-10) : now.AddMinutes(-1),
            Expires = exp,
            Claims = new Dictionary<string, object>(claims),
            SigningCredentials = new SigningCredentials(signingKey ?? Key, SecurityAlgorithms.RsaSha256),
        };
        return handler.CreateEncodedJwt(descriptor);
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var url = request.RequestUri!.ToString();
        if (url == $"{Authority}/.well-known/openid-configuration")
        {
            DiscoveryRequests++;
            return Json(new Dictionary<string, object>
            {
                ["issuer"] = Issuer,
                ["authorization_endpoint"] = $"{Authority}/authorize",
                ["token_endpoint"] = $"{Authority}/token",
                ["jwks_uri"] = $"{Authority}/keys",
            });
        }
        if (url == $"{Authority}/keys")
        {
            JwksRequests++;
            var p = Key.Rsa.ExportParameters(false);
            return Json(new { keys = new[] { new { kty = "RSA", use = "sig", alg = "RS256", kid = Key.KeyId, n = Base64UrlEncoder.Encode(p.Modulus), e = Base64UrlEncoder.Encode(p.Exponent) } } });
        }
        if (url == $"{Authority}/token" && request.Method == HttpMethod.Post)
        {
            var body = await request.Content!.ReadAsStringAsync(cancellationToken);
            LastTokenRequest = body.Split('&').Select(kv => kv.Split('=', 2))
                .ToDictionary(kv => Uri.UnescapeDataString(kv[0]), kv => Uri.UnescapeDataString(kv.Length > 1 ? kv[1].Replace('+', ' ') : ""));
            if (NextIdToken is null)
                return new HttpResponseMessage(HttpStatusCode.BadRequest) { Content = new StringContent("{\"error\":\"invalid_grant\"}", Encoding.UTF8, "application/json") };
            return Json(new { access_token = "at", token_type = "Bearer", id_token = NextIdToken });
        }
        return new HttpResponseMessage(HttpStatusCode.NotFound);
    }

    private static HttpResponseMessage Json(object value) =>
        new(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(value), Encoding.UTF8, "application/json") };
}

/// <summary>IHttpClientFactory trả HttpClient đi qua handler giả.</summary>
public sealed class FakeHttpClientFactory : IHttpClientFactory
{
    private readonly HttpMessageHandler _handler;
    public FakeHttpClientFactory(HttpMessageHandler handler) => _handler = handler;
    public HttpClient CreateClient(string name) => new(_handler, disposeHandler: false);
}

/// <summary>Gộp nhiều nhà cung cấp giả theo authority.</summary>
public sealed class MultiOidcHandler : HttpMessageHandler
{
    private readonly FakeOidcProvider[] _providers;
    public MultiOidcHandler(params FakeOidcProvider[] providers) => _providers = providers;
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var p = _providers.First(x => request.RequestUri!.ToString().StartsWith(x.Authority, StringComparison.Ordinal));
        var invoker = new HttpMessageInvoker(p, disposeHandler: false);
        return invoker.SendAsync(request, cancellationToken);
    }
}

public static class ClaimsExtensions
{
    public static Dictionary<string, object> With(this Dictionary<string, object> d, string key, object? value)
    {
        var copy = new Dictionary<string, object>(d);
        if (value is null) copy.Remove(key); else copy[key] = value;
        return copy;
    }
}
