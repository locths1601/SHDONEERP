using System.Security.Cryptography;
using FluentAssertions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using ShdOneErp.Application.Modules.Identity.Sso;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Infrastructure.Authentication.Sso;
using Xunit;

namespace ShdOneErp.Tests.Infrastructure;

/// <summary>Đợt 3 SSO — kiểm id_token bằng nhà cung cấp OIDC giả (thiết kế §5.6, Review Focus 3).</summary>
public class OidcProviderClientTests
{
    private const string Tid = "11111111-2222-3333-4444-555555555555";
    private const string MsInstance = "https://login.fake-ms.test";
    private const string GoogleAuthority = "https://accounts.fake-google.test";
    private const string MsClient = "ms-client-id";
    private const string GoogleClient = "google-client-id";
    private const string Redirect = "https://api.test/api/v1/auth/sso/x/callback";
    private const string Nonce = "nonce-123";

    private readonly FakeOidcProvider _ms = new($"{MsInstance}/{Tid}/v2.0");
    private readonly FakeOidcProvider _google = new(GoogleAuthority);

    private static SsoOptions Options(string tenantId = Tid, string[]? allowedTenants = null) => new()
    {
        FrontendCallbackUrl = "http://localhost:3111/login/sso-callback",
        Microsoft = new MicrosoftSsoOptions { Enabled = true, ClientId = MsClient, ClientSecret = "s", Instance = MsInstance, TenantId = tenantId, AllowedTenantIds = allowedTenants ?? Array.Empty<string>() },
        Google = new GoogleSsoOptions { Enabled = true, ClientId = GoogleClient, ClientSecret = "s", AuthorityUrl = GoogleAuthority, AllowedHostedDomains = new[] { "shd.vn" } },
    };

    private OidcProviderClient Client(SsoOptions? options = null, FakeOidcProvider? ms = null) =>
        new(new FakeHttpClientFactory(new MultiOidcHandler(ms ?? _ms, _google)), Microsoft.Extensions.Options.Options.Create(options ?? Options()), TimeSpan.Zero);

    private static Dictionary<string, object> MsClaims() => new()
    {
        ["tid"] = Tid, ["oid"] = "oid-abc", ["nonce"] = Nonce, ["preferred_username"] = "An.Nguyen@SHD.vn", ["name"] = "An",
    };

    private static Dictionary<string, object> GoogleClaims() => new()
    {
        ["sub"] = "1098765", ["nonce"] = Nonce, ["email"] = "Binh@shd.vn", ["email_verified"] = true, ["hd"] = "shd.vn",
    };

    private Task<ShdOneErp.Application.Common.Models.Result<SsoIdentity>> ExchangeMs(string token, OidcProviderClient? client = null)
    {
        _ms.NextIdToken = token;
        return (client ?? Client()).ExchangeCodeAsync(SsoProviders.Microsoft, "code-1", Redirect, "verifier-1", Nonce);
    }

    private Task<ShdOneErp.Application.Common.Models.Result<SsoIdentity>> ExchangeGoogle(string token)
    {
        _google.NextIdToken = token;
        return Client().ExchangeCodeAsync(SsoProviders.Google, "code-1", Redirect, "verifier-1", Nonce);
    }

    [Fact]
    public async Task Microsoft_ValidToken_ReturnsTenantScopedSubject_AndSendsPkceVerifier()
    {
        var result = await ExchangeMs(_ms.Sign(MsClaims(), audience: MsClient));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Should().Be(new SsoIdentity(SsoProviders.Microsoft, $"{Tid}:oid-abc", "an.nguyen@shd.vn"));
        _ms.LastTokenRequest!["code_verifier"].Should().Be("verifier-1");
        _ms.LastTokenRequest["redirect_uri"].Should().Be(Redirect);
        _ms.LastTokenRequest["grant_type"].Should().Be("authorization_code");
        _ms.LastTokenRequest["client_id"].Should().Be(MsClient);
    }

    /// <summary>
    /// Review đợt 3 Important 3 (nOAuth): claim email của Entra không được xác minh → chỉ dùng khi xms_edov=true,
    /// còn lại dùng preferred_username (UPN do công ty quản lý).
    /// </summary>
    [Fact]
    public async Task Microsoft_UnverifiedEmailClaim_Ignored_VerifiedUsed()
    {
        (await ExchangeMs(_ms.Sign(MsClaims().With("email", "ceo@shd.vn"), audience: MsClient))).Data!.Email.Should().Be("an.nguyen@shd.vn");
        (await ExchangeMs(_ms.Sign(MsClaims().With("email", "an@shd.vn").With("xms_edov", true), audience: MsClient))).Data!.Email.Should().Be("an@shd.vn");
    }

    /// <summary>Review đợt 3 Important 3: tài khoản khách (B2B guest, có idp ngoài tenant) không được đăng nhập.</summary>
    [Fact]
    public async Task Microsoft_GuestAccount_Rejected()
    {
        var guest = MsClaims().With("idp", "https://sts.windows.net/99999999-0000-0000-0000-000000000000/");
        (await ExchangeMs(_ms.Sign(guest, audience: MsClient))).ErrorCode.Should().Be(SsoErrorCodes.TenantNotAllowed);
        (await ExchangeMs(_ms.Sign(MsClaims().With("idp", "live.com"), audience: MsClient))).ErrorCode.Should().Be(SsoErrorCodes.TenantNotAllowed);
        // idp trỏ về chính tenant → thành viên, chấp nhận
        (await ExchangeMs(_ms.Sign(MsClaims().With("idp", $"https://sts.windows.net/{Tid}/"), audience: MsClient))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task Microsoft_MultiTenantIssuerTemplate_AcceptsAllowedTenantOnly()
    {
        var ms = new FakeOidcProvider($"{MsInstance}/organizations/v2.0", issuer: $"{MsInstance}/{{tenantid}}/v2.0");
        var client = Client(Options("organizations", new[] { Tid }), ms);

        ms.NextIdToken = ms.Sign(MsClaims(), audience: MsClient, issuer: $"{MsInstance}/{Tid}/v2.0");
        (await client.ExchangeCodeAsync(SsoProviders.Microsoft, "c", Redirect, "v", Nonce)).Success.Should().BeTrue();

        const string otherTid = "99999999-2222-3333-4444-555555555555";
        ms.NextIdToken = ms.Sign(MsClaims().With("tid", otherTid), audience: MsClient, issuer: $"{MsInstance}/{otherTid}/v2.0");
        (await client.ExchangeCodeAsync(SsoProviders.Microsoft, "c", Redirect, "v", Nonce)).ErrorCode.Should().Be(SsoErrorCodes.TenantNotAllowed);

        // tid trong token khác tenant ở issuer → issuer sai
        ms.NextIdToken = ms.Sign(MsClaims(), audience: MsClient, issuer: $"{MsInstance}/{otherTid}/v2.0");
        (await client.ExchangeCodeAsync(SsoProviders.Microsoft, "c", Redirect, "v", Nonce)).ErrorCode.Should().Be(SsoErrorCodes.TokenInvalid);
    }

    [Fact]
    public async Task Microsoft_TenantNotAllowed_Rejected()
    {
        const string otherTid = "99999999-2222-3333-4444-555555555555";
        var result = await ExchangeMs(_ms.Sign(MsClaims().With("tid", otherTid), audience: MsClient));
        result.ErrorCode.Should().Be(SsoErrorCodes.TenantNotAllowed);
    }

    [Fact]
    public async Task Google_ValidToken_ReturnsSub()
    {
        var result = await ExchangeGoogle(_google.Sign(GoogleClaims(), audience: GoogleClient));
        result.Success.Should().BeTrue(result.Message);
        result.Data!.Should().Be(new SsoIdentity(SsoProviders.Google, "1098765", "binh@shd.vn"));
    }

    [Fact]
    public async Task Google_HostedDomainNotAllowed_OrMissing_Rejected()
    {
        (await ExchangeGoogle(_google.Sign(GoogleClaims().With("hd", "gmail.com"), audience: GoogleClient))).ErrorCode.Should().Be(SsoErrorCodes.DomainNotAllowed);
        (await ExchangeGoogle(_google.Sign(GoogleClaims().With("hd", null), audience: GoogleClient))).ErrorCode.Should().Be(SsoErrorCodes.DomainNotAllowed);
    }

    [Fact]
    public async Task Google_EmailNotVerified_Rejected()
    {
        (await ExchangeGoogle(_google.Sign(GoogleClaims().With("email_verified", false), audience: GoogleClient))).ErrorCode.Should().Be(SsoErrorCodes.EmailNotVerified);
    }

    [Fact]
    public async Task WrongAudience_WrongNonce_Expired_WrongIssuer_ForeignSignature_AllRejected()
    {
        (await ExchangeMs(_ms.Sign(MsClaims(), audience: "other-app"))).ErrorCode.Should().Be(SsoErrorCodes.TokenInvalid);
        (await ExchangeMs(_ms.Sign(MsClaims().With("nonce", "other"), audience: MsClient))).ErrorCode.Should().Be(SsoErrorCodes.TokenInvalid);
        (await ExchangeMs(_ms.Sign(MsClaims().With("nonce", null), audience: MsClient))).ErrorCode.Should().Be(SsoErrorCodes.TokenInvalid);
        (await ExchangeMs(_ms.Sign(MsClaims(), audience: MsClient, expiresUtc: DateTime.UtcNow.AddMinutes(-30)))).ErrorCode.Should().Be(SsoErrorCodes.TokenInvalid);
        (await ExchangeMs(_ms.Sign(MsClaims(), audience: MsClient, issuer: "https://evil.test"))).ErrorCode.Should().Be(SsoErrorCodes.TokenInvalid);
        var foreign = new RsaSecurityKey(RSA.Create(2048)) { KeyId = _ms.Key.KeyId };
        (await ExchangeMs(_ms.Sign(MsClaims(), audience: MsClient, signingKey: foreign))).ErrorCode.Should().Be(SsoErrorCodes.TokenInvalid);
    }

    [Fact]
    public async Task TokenEndpointError_ReturnsProviderError()
    {
        _ms.NextIdToken = null;
        var result = await Client().ExchangeCodeAsync(SsoProviders.Microsoft, "bad", Redirect, "v", Nonce);
        result.ErrorCode.Should().Be(SsoErrorCodes.ProviderError);
    }

    [Fact]
    public async Task KeyRotation_RefetchesJwksOnce_AndCachesDiscovery()
    {
        var client = Client();
        (await ExchangeMs(_ms.Sign(MsClaims(), audience: MsClient), client)).Success.Should().BeTrue();
        _ms.RotateKey();
        (await ExchangeMs(_ms.Sign(MsClaims(), audience: MsClient), client)).Success.Should().BeTrue();
        _ms.JwksRequests.Should().Be(2);
        _ms.DiscoveryRequests.Should().Be(1);
    }

    [Fact]
    public async Task AuthorizationUrl_HasPkceStateNonceAndQueryResponseMode()
    {
        var url = await Client().BuildAuthorizationUrlAsync(SsoProviders.Google, Redirect, "st-1", "no-1", "challenge-1");
        url.Should().StartWith($"{GoogleAuthority}/authorize?");
        var q = new Uri(url).Query.TrimStart('?').Split('&').Select(kv => kv.Split('=', 2)).ToDictionary(kv => kv[0], kv => Uri.UnescapeDataString(kv[1]));
        q["client_id"].Should().Be(GoogleClient);
        q["response_type"].Should().Be("code");
        q["response_mode"].Should().Be("query");
        q["redirect_uri"].Should().Be(Redirect);
        q["state"].Should().Be("st-1");
        q["nonce"].Should().Be("no-1");
        q["code_challenge"].Should().Be("challenge-1");
        q["code_challenge_method"].Should().Be("S256");
        q["scope"].Should().Be("openid email profile");
        q["hd"].Should().Be("shd.vn");
    }

    [Fact]
    public void Options_IsEnabled_FailsClosedOnIncompleteConfig()
    {
        Options().IsEnabled(SsoProviders.Microsoft).Should().BeTrue();
        Options().IsEnabled(SsoProviders.Google).Should().BeTrue();
        Options("organizations").IsEnabled(SsoProviders.Microsoft).Should().BeFalse(); // không có tenant cho phép
        var o = Options(); o.Google.AllowedHostedDomains = Array.Empty<string>();
        o.IsEnabled(SsoProviders.Google).Should().BeFalse();
        o.Microsoft.ClientSecret = "";
        o.IsEnabled(SsoProviders.Microsoft).Should().BeFalse();
        o.IsEnabled("Facebook").Should().BeFalse();
    }
}
