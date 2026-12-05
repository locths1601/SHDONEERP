using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.DTOs;

namespace ShdOneErp.Application.Modules.Identity.Sso;

/// <summary>
/// Định danh đã kiểm từ id_token của nhà cung cấp (chữ ký, issuer, audience, nonce, hạn, tenant / domain).
/// Subject: Microsoft "tid:oid", Google "sub". Email chữ thường, có thể null.
/// </summary>
public sealed record SsoIdentity(string Provider, string Subject, string? Email);

/// <summary>Mã lỗi SSO — frontend dịch sang thông điệp (callback chỉ mang mã trên URL).</summary>
public static class SsoErrorCodes
{
    public const string ProviderDisabled = "SSO_PROVIDER_DISABLED";
    public const string ProviderError = "SSO_PROVIDER_ERROR";
    public const string TokenInvalid = "SSO_TOKEN_INVALID";
    public const string TenantNotAllowed = "SSO_TENANT_NOT_ALLOWED";
    public const string DomainNotAllowed = "SSO_DOMAIN_NOT_ALLOWED";
    public const string EmailNotVerified = "SSO_EMAIL_NOT_VERIFIED";
    public const string StateInvalid = "SSO_STATE_INVALID";
    public const string CodeInvalid = "SSO_CODE_INVALID";
    public const string Cancelled = "SSO_CANCELLED";
    public const string NoMatch = "SSO_NO_MATCH";
    public const string AdminMustLink = "SSO_ADMIN_MUST_LINK";
    public const string LinkedToOther = "SSO_LINKED_TO_OTHER";
    public const string ProviderAlreadyLinked = "SSO_PROVIDER_ALREADY_LINKED";
    public const string UserInactive = "USER_INACTIVE";
}

/// <summary>Giao thức OIDC với nhà cung cấp (Infrastructure cài đặt).</summary>
public interface IOidcProviderClient
{
    /// <summary>URL authorize (authorization code + PKCE S256, response_mode=query).</summary>
    Task<string> BuildAuthorizationUrlAsync(string provider, string redirectUri, string state, string nonce, string codeChallenge, CancellationToken ct = default);

    /// <summary>Đổi code lấy id_token và kiểm toàn bộ; trả định danh hoặc lỗi <see cref="SsoErrorCodes"/>.</summary>
    Task<Result<SsoIdentity>> ExchangeCodeAsync(string provider, string code, string redirectUri, string codeVerifier, string expectedNonce, CancellationToken ct = default);
}

public sealed class SsoMatchResult
{
    public Guid UserId { get; init; }
    /// <summary>Vừa tạo tài khoản mới từ hồ sơ nhân sự.</summary>
    public bool Created { get; init; }
    /// <summary>Vừa tạo liên kết SSO mới.</summary>
    public bool Linked { get; init; }
}

/// <summary>Luật khớp tài khoản SSO (thiết kế §5.6). Có SaveChanges.</summary>
public interface ISsoAccountMatcher
{
    /// <param name="linkUserId">Có giá trị khi người dùng đang đăng nhập tự liên kết tài khoản của mình.</param>
    Task<Result<SsoMatchResult>> MatchAsync(SsoIdentity identity, Guid? linkUserId, CancellationToken ct = default);
}

public sealed class SsoProviderInfoDto
{
    public string Provider { get; init; } = string.Empty;
    public string DisplayName { get; init; } = string.Empty;
}

public sealed class SsoExchangeRequest
{
    public string Code { get; set; } = string.Empty;
    /// <summary>Giá trị bind đã gửi lúc bắt đầu (sessionStorage của tab).</summary>
    public string? Bind { get; set; }
}

public sealed class SsoLinkConfirmRequest
{
    public string Code { get; set; } = string.Empty;
}

public sealed class SsoLinkConfirmResponse
{
    public string Provider { get; init; } = string.Empty;
}

public sealed class SsoLinkStartResponse
{
    public string Url { get; init; } = string.Empty;
}

/// <summary>
/// Điều phối luồng SSO (thiết kế §5.6): start → nhà cung cấp → callback → mã dùng 1 lần → exchange.
/// State / nonce / PKCE verifier giữ trong bộ nhớ 10 phút, mã đổi token 60 giây, mỗi thứ dùng đúng 1 lần.
/// </summary>
public interface ISsoService
{
    IReadOnlyList<SsoProviderInfoDto> GetProviders();

    /// <param name="provider">Tên trên URL (không phân biệt hoa thường).</param>
    /// <param name="requestBaseUrl">scheme://host của request — dùng khi không cấu hình ApiBaseUrl.</param>
    /// <param name="linkUserId">Người dùng đang đăng nhập tự liên kết; null = đăng nhập.</param>
    /// <param name="bind">
    /// Chế độ đăng nhập: giá trị ngẫu nhiên (≥ 16 ký tự) frontend giữ trong sessionStorage của tab bấm nút —
    /// mã đăng nhập chỉ đổi được khi gửi lại đúng giá trị này (chống login CSRF). Chế độ liên kết bỏ qua.
    /// </param>
    /// <returns>URL authorize của nhà cung cấp.</returns>
    Task<Result<string>> StartAsync(string provider, string requestBaseUrl, Guid? linkUserId, string? bind, CancellationToken ct = default);

    /// <returns>URL frontend để chuyển hướng: <c>#code=</c> | <c>#linkCode=</c> | <c>#error=</c>.</returns>
    Task<string> CallbackAsync(string provider, string? code, string? state, string? error, CancellationToken ct = default);

    Task<Result<LoginResponse>> ExchangeAsync(string code, string? bind, CancellationToken ct = default);

    /// <summary>
    /// Xác nhận liên kết bằng mã dùng 1 lần từ callback, gửi kèm token của người đang đăng nhập.
    /// Chỉ thành công khi đúng người đã bắt đầu liên kết (chống liên kết giả mạo). Trả tên nhà cung cấp.
    /// </summary>
    Task<Result<string>> ConfirmLinkAsync(string code, Guid currentUserId, CancellationToken ct = default);

    /// <summary>URL frontend báo lỗi (dùng khi start thất bại trên trình duyệt).</summary>
    string ErrorRedirect(string errorCode, bool linkMode = false);
}
