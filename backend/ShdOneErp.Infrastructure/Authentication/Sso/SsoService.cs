using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Application.Modules.Identity.Services;
using ShdOneErp.Application.Modules.Identity.Sso;
using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Infrastructure.Authentication.Sso;

/// <summary>
/// Luồng SSO phía backend (thiết kế §5.6). Một instance API: state / mã đổi token giữ trong IMemoryCache
/// (thiết kế §2 "Không làm": chạy nhiều instance). Mỗi state / mã chỉ dùng được một lần, kể cả khi 2 request đến cùng lúc.
/// </summary>
public sealed class SsoService : ISsoService
{
    private static readonly TimeSpan StateTtl = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan CodeTtl = TimeSpan.FromSeconds(60);

    private readonly IOidcProviderClient _oidc;
    private readonly ISsoAccountMatcher _matcher;
    private readonly IAuthService _auth;
    private readonly IMemoryCache _cache;
    private readonly IOptions<SsoOptions> _options;

    public SsoService(IOidcProviderClient oidc, ISsoAccountMatcher matcher, IAuthService auth, IMemoryCache cache, IOptions<SsoOptions> options)
    {
        _oidc = oidc;
        _matcher = matcher;
        _auth = auth;
        _cache = cache;
        _options = options;
    }

    /// <summary>Mục trong cache dùng đúng 1 lần (Interlocked) — 2 callback cùng state chỉ 1 cái thắng.</summary>
    private sealed class OneTime<T>
    {
        private int _used;
        public OneTime(T value) => Value = value;
        public T Value { get; }
        public bool TryClaim() => Interlocked.Exchange(ref _used, 1) == 0;
    }

    private sealed record PendingAuth(string Provider, string Nonce, string CodeVerifier, string RedirectUri, Guid? LinkUserId, string? BindHash);
    private sealed record LoginTicket(Guid UserId, string BindHash);
    private sealed record LinkTicket(Guid UserId, SsoIdentity Identity);
    private const int MinBindLength = 16;

    public IReadOnlyList<SsoProviderInfoDto> GetProviders()
    {
        var options = _options.Value;
        return SsoProviders.All.Where(options.IsEnabled)
            .Select(p => new SsoProviderInfoDto { Provider = p, DisplayName = options.Get(p)!.DisplayName })
            .ToList();
    }

    public async Task<Result<string>> StartAsync(string provider, string requestBaseUrl, Guid? linkUserId, string? bind, CancellationToken ct = default)
    {
        var name = SsoProviders.Normalize(provider);
        var options = _options.Value;
        if (name is null || !options.IsEnabled(name))
            return Result<string>.Fail(SsoErrorCodes.ProviderDisabled, "Đăng nhập bằng nhà cung cấp này chưa được bật.");
        // Đăng nhập phải gắn với tab trình duyệt đã bấm nút (review đợt 3 — login CSRF)
        if (linkUserId is null && (bind is null || bind.Length < MinBindLength))
            return Result<string>.Fail(SsoErrorCodes.StateInvalid, "Thiếu thông tin phiên trình duyệt. Vui lòng bấm lại nút đăng nhập.");

        var baseUrl = (string.IsNullOrWhiteSpace(options.ApiBaseUrl) ? requestBaseUrl : options.ApiBaseUrl).TrimEnd('/');
        var redirectUri = $"{baseUrl}/api/v1/auth/sso/{name}/callback";
        var state = RandomToken();
        var nonce = RandomToken();
        var verifier = RandomToken();
        var challenge = Base64UrlEncoder.Encode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));

        string url;
        try
        {
            url = await _oidc.BuildAuthorizationUrlAsync(name, redirectUri, state, nonce, challenge, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidOperationException or System.Text.Json.JsonException)
        {
            return Result<string>.Fail(SsoErrorCodes.ProviderError, "Không kết nối được nhà cung cấp đăng nhập. Vui lòng thử lại.");
        }

        _cache.Set(StateKey(state), new OneTime<PendingAuth>(new PendingAuth(name, nonce, verifier, redirectUri, linkUserId, linkUserId is null ? Hash(bind!) : null)), StateTtl);
        return Result<string>.Ok(url);
    }

    public async Task<string> CallbackAsync(string provider, string? code, string? state, string? error, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(state)
            || !_cache.TryGetValue(StateKey(state), out OneTime<PendingAuth>? entry) || entry is null
            || !entry.TryClaim())
            return ErrorRedirect(SsoErrorCodes.StateInvalid);
        _cache.Remove(StateKey(state));

        var pending = entry.Value;
        var linkMode = pending.LinkUserId.HasValue;
        if (!string.Equals(SsoProviders.Normalize(provider), pending.Provider, StringComparison.Ordinal))
            return ErrorRedirect(SsoErrorCodes.StateInvalid, linkMode);
        if (!string.IsNullOrEmpty(error))
            return ErrorRedirect(error is "access_denied" or "consent_required" or "interaction_required" ? SsoErrorCodes.Cancelled : SsoErrorCodes.ProviderError, linkMode);
        if (string.IsNullOrWhiteSpace(code))
            return ErrorRedirect(SsoErrorCodes.ProviderError, linkMode);

        var identity = await _oidc.ExchangeCodeAsync(pending.Provider, code, pending.RedirectUri, pending.CodeVerifier, pending.Nonce, ct);
        if (!identity.Success || identity.Data is null)
            return ErrorRedirect(identity.ErrorCode ?? SsoErrorCodes.TokenInvalid, linkMode);

        // Chế độ liên kết: KHÔNG lưu ở đây — callback không biết ai đang cầm trình duyệt. Trả mã dùng 1 lần,
        // frontend gửi kèm token của người đang đăng nhập để xác nhận (review đợt 3 Important 1).
        if (linkMode)
        {
            var linkCode = RandomToken();
            _cache.Set(LinkKey(linkCode), new OneTime<LinkTicket>(new LinkTicket(pending.LinkUserId!.Value, identity.Data)), CodeTtl);
            return Redirect(("linkCode", linkCode), ("mode", "link"));
        }

        var match = await _matcher.MatchAsync(identity.Data, null, ct);
        if (!match.Success || match.Data is null)
            return ErrorRedirect(match.ErrorCode ?? SsoErrorCodes.NoMatch);

        var loginCode = RandomToken();
        _cache.Set(CodeKey(loginCode), new OneTime<LoginTicket>(new LoginTicket(match.Data.UserId, pending.BindHash!)), CodeTtl);
        return Redirect(("code", loginCode));
    }

    public async Task<Result<LoginResponse>> ExchangeAsync(string code, string? bind, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(code)
            || !_cache.TryGetValue(CodeKey(code), out OneTime<LoginTicket>? entry) || entry is null
            || !entry.TryClaim())
            return Result<LoginResponse>.Fail(SsoErrorCodes.CodeInvalid, "Phiên đăng nhập SSO đã hết hạn hoặc đã được dùng. Vui lòng đăng nhập lại.");
        _cache.Remove(CodeKey(code));
        // Mã do tab khác / trình duyệt khác bắt đầu → từ chối (mã đã bị tiêu, không thử lại được)
        if (string.IsNullOrEmpty(bind) || !FixedTimeEquals(Hash(bind), entry.Value.BindHash))
            return Result<LoginResponse>.Fail(SsoErrorCodes.CodeInvalid, "Phiên đăng nhập SSO không khớp trình duyệt này. Vui lòng đăng nhập lại.");
        return await _auth.IssueSsoSessionAsync(entry.Value.UserId, ct);
    }

    public async Task<Result<string>> ConfirmLinkAsync(string code, Guid currentUserId, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(code)
            || !_cache.TryGetValue(LinkKey(code), out OneTime<LinkTicket>? entry) || entry is null
            || !entry.TryClaim())
            return Result<string>.Fail(SsoErrorCodes.CodeInvalid, "Phiên liên kết đã hết hạn hoặc đã được dùng. Vui lòng thử lại.");
        _cache.Remove(LinkKey(code));
        if (entry.Value.UserId != currentUserId)
            return Result<string>.Fail(SsoErrorCodes.CodeInvalid, "Phiên liên kết không thuộc tài khoản đang đăng nhập.");

        var match = await _matcher.MatchAsync(entry.Value.Identity, currentUserId, ct);
        return match.Success
            ? Result<string>.Ok(entry.Value.Identity.Provider, $"Đã liên kết tài khoản {entry.Value.Identity.Provider}.")
            : Result<string>.Fail(match.ErrorCode ?? SsoErrorCodes.NoMatch, match.Message ?? "Không liên kết được.");
    }

    public string ErrorRedirect(string errorCode, bool linkMode = false) =>
        linkMode ? Redirect(("error", errorCode), ("mode", "link")) : Redirect(("error", errorCode));

    private string Redirect(params (string Key, string Value)[] fragment)
    {
        var baseUrl = _options.Value.FrontendCallbackUrl ?? "/login/sso-callback";
        return $"{baseUrl}#{string.Join("&", fragment.Select(f => $"{f.Key}={Uri.EscapeDataString(f.Value)}"))}";
    }

    private static string StateKey(string state) => $"sso:state:{state}";
    private static string CodeKey(string code) => $"sso:code:{code}";
    private static string LinkKey(string code) => $"sso:link:{code}";
    private static string Hash(string value) => Base64UrlEncoder.Encode(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    private static bool FixedTimeEquals(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(a), Encoding.ASCII.GetBytes(b));
    private static string RandomToken() => Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));
}
