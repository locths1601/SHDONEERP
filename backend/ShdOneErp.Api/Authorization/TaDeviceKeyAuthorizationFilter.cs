using System.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;

namespace ShdOneErp.Api.Authorization;

/// <summary>
/// Xác thực máy chấm công bằng khóa API (T08) cho endpoint máy đẩy log — endpoint không có phiên người dùng. Chạy như bộ lọc
/// phân quyền, tức là TRƯỚC khi đọc nội dung yêu cầu: khóa thiếu, lạ, đã đổi hay thiết bị ngừng dùng đều nhận cùng một 401
/// không kèm chi tiết. Khóa không được ghi log, không được trả lại; chỉ hash của nó được so.
/// </summary>
public sealed class TaDeviceKeyAuthorizationFilter : IAsyncAuthorizationFilter
{
    private const string ItemKey = "ShdOneErp.Ta.AuthenticatedDevice";
    public const string RefusedMessage = "Khóa thiết bị không hợp lệ.";

    private readonly ITaLogsDevicePushService _push;

    public TaDeviceKeyAuthorizationFilter(ITaLogsDevicePushService push) => _push = push;

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        var http = context.HttpContext;
        var presented = http.Request.Headers.TryGetValue(TaDeviceApiKey.HeaderName, out var values) && values.Count == 1 ? values[0] : null;
        var device = await _push.AuthenticateAsync(presented, http.RequestAborted);
        if (device == null)
        {
            context.Result = Refused(http);
            return;
        }
        http.Items[ItemKey] = device;
    }

    /// <summary>Thiết bị bộ lọc đã xác thực cho yêu cầu này; null khi chưa qua bộ lọc.</summary>
    public static TaAuthenticatedDevice? DeviceOf(HttpContext http)
        => http.Items.TryGetValue(ItemKey, out var value) ? value as TaAuthenticatedDevice : null;

    /// <summary>Một câu trả lời cho mọi lý do từ chối — không cho biết thiết bị có tồn tại, đã đổi khóa hay đã ngừng.</summary>
    public static IActionResult Refused(HttpContext http) => new ObjectResult(new
    {
        success = false,
        error = new { code = "UNAUTHORIZED", message = RefusedMessage, details = (object?)null },
        traceId = Activity.Current?.Id ?? http.TraceIdentifier,
    })
    { StatusCode = StatusCodes.Status401Unauthorized };
}
