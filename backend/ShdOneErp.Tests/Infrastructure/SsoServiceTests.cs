using System.Security.Cryptography;
using System.Text;
using FluentAssertions;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.IdentityModel.Tokens;
using Moq;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Application.Modules.Identity.Services;
using ShdOneErp.Application.Modules.Identity.Sso;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Infrastructure.Authentication.Sso;
using Xunit;
using Fixture = ShdOneErp.Tests.Application.UserAccountServiceTests.Fixture;

namespace ShdOneErp.Tests.Infrastructure;

/// <summary>Đợt 3 SSO — luồng start → callback → exchange với nhà cung cấp giả (thiết kế §5.6; Review Focus 2).</summary>
public class SsoServiceTests
{
    private const string Tid = "11111111-2222-3333-4444-555555555555";
    private const string Frontend = "http://localhost:3111/login/sso-callback";
    private const string ApiBase = "http://localhost:3110";
    /// <summary>Giá trị ngẫu nhiên frontend giữ trong sessionStorage của đúng tab đã bấm nút (chống login CSRF).</summary>
    private const string Bind = "bind-0123456789abcdef-tab";

    private readonly Fixture _f = new();
    private readonly FakeOidcProvider _ms = new($"https://login.fake-ms.test/{Tid}/v2.0");
    private readonly FakeOidcProvider _google = new("https://accounts.fake-google.test");
    private readonly Mock<IAuthService> _auth = new();
    private readonly SsoOptions _options = new()
    {
        FrontendCallbackUrl = Frontend,
        Microsoft = new MicrosoftSsoOptions { Enabled = true, ClientId = "ms", ClientSecret = "s", Instance = "https://login.fake-ms.test", TenantId = Tid },
        Google = new GoogleSsoOptions { Enabled = true, ClientId = "gg", ClientSecret = "s", AuthorityUrl = "https://accounts.fake-google.test", AllowedHostedDomains = new[] { "shd.vn" } },
    };

    public SsoServiceTests()
    {
        _auth.Setup(a => a.IssueSsoSessionAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, CancellationToken _) => Result<LoginResponse>.Ok(new LoginResponse { AccessToken = "at-" + id, User = new UserDto { Id = id } }));
    }

    private SsoService Service()
    {
        var opts = Microsoft.Extensions.Options.Options.Create(_options);
        var client = new OidcProviderClient(new FakeHttpClientFactory(new MultiOidcHandler(_ms, _google)), opts, TimeSpan.Zero);
        return new SsoService(client, new SsoAccountMatcher(_f.Db, _f.Links, _f.Cache.Object), _auth.Object, _cache, opts);
    }

    private readonly IMemoryCache _cache = new MemoryCache(new MemoryCacheOptions());

    private static Dictionary<string, string> Query(string url) =>
        new Uri(url).Query.TrimStart('?').Split('&').Select(kv => kv.Split('=', 2)).ToDictionary(kv => kv[0], kv => Uri.UnescapeDataString(kv[1]));

    private static Dictionary<string, string> Fragment(string url)
    {
        url.Should().StartWith(Frontend + "#");
        return url[(Frontend.Length + 1)..].Split('&').Select(kv => kv.Split('=', 2)).ToDictionary(kv => kv[0], kv => Uri.UnescapeDataString(kv[1]));
    }

    /// <summary>Bắt đầu với Google, nhà cung cấp ký token đúng nonce cho email đã cho; trả (state, startQuery).</summary>
    private async Task<(string State, Dictionary<string, string> Start)> StartGoogleAsync(SsoService svc, string email, string sub = "g-sub-1", Guid? linkUserId = null)
    {
        var start = await svc.StartAsync("google", ApiBase, linkUserId, linkUserId.HasValue ? null : Bind);
        start.Success.Should().BeTrue(start.Message);
        var q = Query(start.Data!);
        _google.NextIdToken = _google.Sign(new Dictionary<string, object>
        {
            ["sub"] = sub, ["nonce"] = q["nonce"], ["email"] = email, ["email_verified"] = true, ["hd"] = "shd.vn",
        }, audience: "gg");
        return (q["state"], q);
    }

    [Fact]
    public async Task FullLogin_ProfileMatch_IssuesOneTimeCode_ExchangedOnce()
    {
        var employee = _f.AddEmployee("SHD9101", "lan@shd.vn");
        var svc = Service();
        var (state, start) = await StartGoogleAsync(svc, "lan@shd.vn");
        start["redirect_uri"].Should().Be($"{ApiBase}/api/v1/auth/sso/Google/callback");

        var redirect = await svc.CallbackAsync("Google", "provider-code", state, null);

        // PKCE: verifier gửi lên token endpoint khớp challenge lúc start
        var verifier = _google.LastTokenRequest!["code_verifier"];
        Base64UrlEncoder.Encode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))).Should().Be(start["code_challenge"]);
        _google.LastTokenRequest["redirect_uri"].Should().Be(start["redirect_uri"]);

        var code = Fragment(redirect)["code"];
        var exchanged = await svc.ExchangeAsync(code, Bind);
        exchanged.Success.Should().BeTrue(exchanged.Message);
        var userId = _f.Db.Employees.Single(e => e.Id == employee.Id).UserId!.Value;
        exchanged.Data!.User.Id.Should().Be(userId);

        (await svc.ExchangeAsync(code, Bind)).ErrorCode.Should().Be(SsoErrorCodes.CodeInvalid);
        (await svc.ExchangeAsync("bịa-ra", Bind)).ErrorCode.Should().Be(SsoErrorCodes.CodeInvalid);
    }

    [Fact]
    public async Task State_IsOneTime_AndBoundToProvider()
    {
        _f.AddEmployee("SHD9102", "minh@shd.vn");
        var svc = Service();
        var (state, _) = await StartGoogleAsync(svc, "minh@shd.vn");

        // State của Google dùng cho callback Microsoft → từ chối, và state đã bị tiêu
        Fragment(await svc.CallbackAsync("Microsoft", "c", state, null))["error"].Should().Be(SsoErrorCodes.StateInvalid);
        Fragment(await svc.CallbackAsync("Google", "c", state, null))["error"].Should().Be(SsoErrorCodes.StateInvalid);

        var (state2, _) = await StartGoogleAsync(svc, "minh@shd.vn");
        Fragment(await svc.CallbackAsync("Google", "c", state2, null)).Should().ContainKey("code");
        Fragment(await svc.CallbackAsync("Google", "c", state2, null))["error"].Should().Be(SsoErrorCodes.StateInvalid);
        Fragment(await svc.CallbackAsync("Google", "c", "khong-co", null))["error"].Should().Be(SsoErrorCodes.StateInvalid);
        Fragment(await svc.CallbackAsync("Google", "c", null, null))["error"].Should().Be(SsoErrorCodes.StateInvalid);
    }

    [Fact]
    public async Task ProviderError_OrNoMatch_RedirectsWithErrorCode_NoSession()
    {
        var svc = Service();
        var (state, _) = await StartGoogleAsync(svc, "nobody@shd.vn");
        Fragment(await svc.CallbackAsync("Google", null, state, "access_denied"))["error"].Should().Be(SsoErrorCodes.Cancelled);

        var (state2, _) = await StartGoogleAsync(svc, "nobody@shd.vn");
        Fragment(await svc.CallbackAsync("Google", "c", state2, null))["error"].Should().Be(SsoErrorCodes.NoMatch);
        _auth.Verify(a => a.IssueSsoSessionAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    /// <summary>
    /// Review đợt 3 Important 1 (liên kết giả mạo): callback chế độ liên kết không tự lưu — trả mã liên kết dùng 1 lần,
    /// chỉ chính người đã bấm "Liên kết" (cùng userId, gửi kèm token của họ) mới xác nhận được.
    /// </summary>
    [Fact]
    public async Task LinkMode_CallbackReturnsLinkCode_OnlySameUserCanConfirm()
    {
        var attacker = _f.AddUser("ke.xau");
        var victim = _f.AddUser("nan.nhan");
        var svc = Service();

        // Kẻ xấu bắt đầu liên kết cho tài khoản của mình, nạn nhân hoàn tất ở nhà cung cấp
        var (state, _) = await StartGoogleAsync(svc, "nan.nhan@shd.vn", sub: "g-sub-victim", linkUserId: attacker.Id);
        var fragment = Fragment(await svc.CallbackAsync("Google", "c", state, null));
        fragment.Should().NotContainKey("code");
        fragment["mode"].Should().Be("link");
        var linkCode = fragment["linkCode"];
        _f.Db.UserExternalLogins.Should().BeEmpty();

        // Trình duyệt nạn nhân gửi mã kèm token của nạn nhân → khác userId → từ chối, không liên kết
        (await svc.ConfirmLinkAsync(linkCode, victim.Id)).ErrorCode.Should().Be(SsoErrorCodes.CodeInvalid);
        _f.Db.UserExternalLogins.Should().BeEmpty();

        // Luồng hợp lệ: chính người bấm xác nhận
        var (state2, _) = await StartGoogleAsync(svc, "toi.khac@shd.vn", sub: "g-sub-me", linkUserId: victim.Id);
        var code2 = Fragment(await svc.CallbackAsync("Google", "c", state2, null))["linkCode"];
        var confirmed = await svc.ConfirmLinkAsync(code2, victim.Id);
        confirmed.Success.Should().BeTrue(confirmed.Message);
        confirmed.Data.Should().Be(SsoProviders.Google);
        _f.Db.UserExternalLogins.Single().UserId.Should().Be(victim.Id);
        (await svc.ConfirmLinkAsync(code2, victim.Id)).ErrorCode.Should().Be(SsoErrorCodes.CodeInvalid);
    }

    /// <summary>Review đợt 3 (login CSRF): mã đăng nhập chỉ đổi được ở đúng tab đã bắt đầu (giá trị bind).</summary>
    [Fact]
    public async Task LoginCode_ExchangedFromAnotherBrowser_Rejected_AndConsumed()
    {
        _f.AddEmployee("SHD9103", "quan@shd.vn");
        var svc = Service();
        var (state, _) = await StartGoogleAsync(svc, "quan@shd.vn");
        var code = Fragment(await svc.CallbackAsync("Google", "c", state, null))["code"];

        (await svc.ExchangeAsync(code, "bind-cua-trinh-duyet-khac-123")).ErrorCode.Should().Be(SsoErrorCodes.CodeInvalid);
        (await svc.ExchangeAsync(code, Bind)).ErrorCode.Should().Be(SsoErrorCodes.CodeInvalid);
        _auth.Verify(a => a.IssueSsoSessionAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Start_LoginWithoutBind_Rejected()
    {
        (await Service().StartAsync("google", ApiBase, null, null)).ErrorCode.Should().Be(SsoErrorCodes.StateInvalid);
        (await Service().StartAsync("google", ApiBase, null, "ngan")).ErrorCode.Should().Be(SsoErrorCodes.StateInvalid);
    }

    [Fact]
    public async Task Start_DisabledOrUnknownProvider_Fails()
    {
        _options.Microsoft.Enabled = false;
        var svc = Service();
        (await svc.StartAsync("microsoft", ApiBase, null, Bind)).ErrorCode.Should().Be(SsoErrorCodes.ProviderDisabled);
        (await svc.StartAsync("facebook", ApiBase, null, Bind)).ErrorCode.Should().Be(SsoErrorCodes.ProviderDisabled);
        svc.GetProviders().Select(p => p.Provider).Should().Equal(SsoProviders.Google);
    }

    [Fact]
    public async Task ApiBaseUrl_OverridesRequestHost_ForRedirectUri()
    {
        _options.ApiBaseUrl = "https://erp.shd.vn/";
        var start = await Service().StartAsync("google", "http://internal:8080", null, Bind);
        Query(start.Data!)["redirect_uri"].Should().Be("https://erp.shd.vn/api/v1/auth/sso/Google/callback");
    }
}
