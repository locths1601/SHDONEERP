using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Api.Authorization;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Thiết bị chấm công (TA_CORE_SPEC_V1 §3.3 TA-DEC-05, ticket T08): HR khai báo máy và cấp khóa API (hiện một lần) để máy /
/// middleware đẩy log. Quản lý dùng quyền <c>ta.log.create</c> (Q-PERM-1, TBD – default applied); service xét lại quyền tại
/// pháp nhân của thiết bị.
/// </summary>
[Route("api/v1/ta/logs/devices")]
[Authorize]
public class TaDevicesController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.log.view";
    private const string ManagePolicy = "Permission:ta.log.create";

    private readonly ITaLogsReadService _read;
    private readonly ITaLogsDeviceService _devices;

    public TaDevicesController(ITaLogsReadService read, ITaLogsDeviceService devices)
    {
        _read = read;
        _devices = devices;
    }

    /// <summary>Thiết bị trong các pháp nhân người dùng được xem log. Không bao giờ chứa khóa hay hash của khóa.</summary>
    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDevices([FromQuery] TaDeviceQuery q, CancellationToken ct)
        => ApiOk(await _read.GetDevicesAsync(q, ct));

    /// <summary>Khai báo thiết bị; phản hồi chứa khóa API — lần duy nhất khóa được trả về.</summary>
    [HttpPost]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateDevice([FromBody] CreateTaDeviceRequest r, CancellationToken ct)
        => FromResult(await _devices.CreateAsync(r, ct));

    [HttpPut("{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateDevice(Guid id, [FromBody] UpdateTaDeviceRequest r, CancellationToken ct)
        => FromResult(await _devices.UpdateAsync(id, r, ct));

    /// <summary>Cấp khóa mới (hiện một lần); khóa cũ hết hiệu lực ngay.</summary>
    [HttpPost("{id:guid}/regenerate-key")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> RegenerateKey(Guid id, [FromBody] ChangeTaDeviceKeyRequest r, CancellationToken ct)
        => FromResult(await _devices.RegenerateKeyAsync(id, r, ct));

    /// <summary>Ngừng dùng / dùng lại thiết bị. Thiết bị ngừng dùng bị từ chối khi đẩy log.</summary>
    [HttpPost("{id:guid}/status")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> SetStatus(Guid id, [FromBody] SetTaDeviceActiveRequest r, CancellationToken ct)
        => FromResult(await _devices.SetActiveAsync(id, r, ct));
}

/// <summary>
/// Máy chấm công / middleware đẩy log (spec §7 <c>POST logs/device-push</c>, T08). Không có phiên người dùng: thiết bị xác thực
/// bằng khóa API trong header <c>X-Device-Key</c> qua <see cref="TaDeviceKeyAuthorizationFilter"/> (chạy trước khi đọc nội dung).
/// Đây là endpoint ẩn danh duy nhất của TA — lý do ghi ở <c>ControllerActionPolicyGuardTests.AnonymousByDesign</c>.
/// </summary>
[Route("api/v1/ta/logs/device-push")]
public class TaDevicePushController : ApiControllerBase
{
    /// <summary>1.000 log JSON ≈ 80 KB; 1 MB chặn nội dung bất thường mà không chặn lô hợp lệ.</summary>
    private const long MaxRequestBytes = 1024 * 1024;

    private readonly ITaLogsDevicePushService _push;

    public TaDevicePushController(ITaLogsDevicePushService push) => _push = push;

    /// <summary>
    /// Nhận một lô log; trả số log theo từng kết quả. Log trùng (nhân viên, phút) chỉ bị bỏ qua nên đẩy lại cùng lô là an toàn.
    /// Khóa sai / thiếu / thiết bị ngừng dùng → 401 không kèm chi tiết.
    /// </summary>
    [HttpPost]
    [AllowAnonymous]
    [TypeFilter(typeof(TaDeviceKeyAuthorizationFilter))]
    [RequestSizeLimit(MaxRequestBytes)]
    public async Task<IActionResult> Push([FromBody] TaDevicePushRequest r, CancellationToken ct)
    {
        // Phòng thủ thêm: không qua bộ lọc thì không có thiết bị — từ chối như khóa sai.
        if (TaDeviceKeyAuthorizationFilter.DeviceOf(HttpContext) is not { } device) return TaDeviceKeyAuthorizationFilter.Refused(HttpContext);
        var result = await _push.PushAsync(device, r, ct);
        return result.ErrorCode == "UNAUTHORIZED" ? TaDeviceKeyAuthorizationFilter.Refused(HttpContext) : FromResult(result);
    }
}
