using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.Accounts;
using ShdOneErp.Application.Modules.Identity.Sso;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Đăng nhập SSO Microsoft Entra ID / Google Workspace (thiết kế §5.6, hướng A — backend xử lý OIDC).
/// start / callback là điều hướng trình duyệt (302), exchange / link là API JSON.
/// </summary>
[Route("api/v1/auth/sso")]
public class SsoController : ApiControllerBase
{
    private readonly ISsoService _sso;
    private readonly ICurrentUser _currentUser;
    private readonly IUserAccountReadService _accounts;

    public SsoController(ISsoService sso, ICurrentUser currentUser, IUserAccountReadService accounts)
    {
        _sso = sso;
        _currentUser = currentUser;
        _accounts = accounts;
    }

    /// <summary>Liên kết Microsoft / Google của chính người đang đăng nhập (trang Tài khoản của tôi).</summary>
    [HttpGet("my-links")]
    [Authorize]
    public async Task<IActionResult> MyLinks(CancellationToken ct) =>
        FromResult(Result<IReadOnlyList<UserExternalLoginDto>>.Ok(await _accounts.GetMyExternalLoginsAsync(ct)));

    /// <summary>Nhà cung cấp đang bật — trang đăng nhập chỉ hiện nút của các nhà cung cấp này.</summary>
    [HttpGet("providers")]
    [AllowAnonymous]
    public IActionResult Providers() => FromResult(Result<IReadOnlyList<SsoProviderInfoDto>>.Ok(_sso.GetProviders()));

    /// <summary>Bắt đầu đăng nhập: chuyển trình duyệt sang trang đăng nhập của nhà cung cấp.</summary>
    [HttpGet("{provider}/start")]
    [AllowAnonymous]
    public async Task<IActionResult> Start(string provider, [FromQuery] string? bind, CancellationToken ct)
    {
        var result = await _sso.StartAsync(provider, RequestBaseUrl(), null, bind, ct);
        return Redirect(result.Success ? result.Data! : _sso.ErrorRedirect(result.ErrorCode ?? SsoErrorCodes.ProviderError));
    }

    /// <summary>Người dùng đang đăng nhập tự liên kết Microsoft / Google vào tài khoản của mình — trả URL để frontend chuyển hướng.</summary>
    [HttpPost("{provider}/link")]
    [Authorize]
    public async Task<IActionResult> Link(string provider, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } userId)
            return FromResult(Result.Fail("UNAUTHORIZED", "Người dùng chưa đăng nhập."));
        var result = await _sso.StartAsync(provider, RequestBaseUrl(), userId, null, ct);
        return FromResult(result.Success
            ? Result<SsoLinkStartResponse>.Ok(new SsoLinkStartResponse { Url = result.Data! })
            : Result<SsoLinkStartResponse>.Fail(result.ErrorCode!, result.Message!));
    }

    /// <summary>Nhà cung cấp gọi lại sau khi người dùng đăng nhập — chuyển về frontend kèm mã dùng 1 lần hoặc mã lỗi.</summary>
    [HttpGet("{provider}/callback")]
    [AllowAnonymous]
    public async Task<IActionResult> Callback(string provider, [FromQuery] string? code, [FromQuery] string? state, [FromQuery] string? error, CancellationToken ct) =>
        Redirect(await _sso.CallbackAsync(provider, code, state, error, ct));

    /// <summary>Đổi mã dùng 1 lần (60 giây) lấy access token + refresh token như đăng nhập mật khẩu.</summary>
    [HttpPost("exchange")]
    [AllowAnonymous]
    public async Task<IActionResult> Exchange([FromBody] SsoExchangeRequest request, CancellationToken ct) =>
        FromResult(await _sso.ExchangeAsync(request?.Code ?? string.Empty, request?.Bind, ct));

    /// <summary>Xác nhận liên kết sau khi quay về từ nhà cung cấp — chỉ đúng người đã bắt đầu liên kết.</summary>
    [HttpPost("link/confirm")]
    [Authorize]
    public async Task<IActionResult> ConfirmLink([FromBody] SsoLinkConfirmRequest request, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } userId)
            return FromResult(Result.Fail("UNAUTHORIZED", "Người dùng chưa đăng nhập."));
        var result = await _sso.ConfirmLinkAsync(request?.Code ?? string.Empty, userId, ct);
        return FromResult(result.Success
            ? Result<SsoLinkConfirmResponse>.Ok(new SsoLinkConfirmResponse { Provider = result.Data! }, result.Message)
            : Result<SsoLinkConfirmResponse>.Fail(result.ErrorCode!, result.Message!));
    }

    private string RequestBaseUrl() => $"{Request.Scheme}://{Request.Host}{Request.PathBase}";
}
