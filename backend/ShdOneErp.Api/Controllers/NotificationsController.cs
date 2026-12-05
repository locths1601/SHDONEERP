using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Notifications;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// FND-NTF (CRM Phase B — B1): hộp thư thông báo của người dùng hiện tại + tùy chọn nhận.
/// Danh mục sự kiện: <c>system.notification.manage</c>.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1")]
public class NotificationsController : ApiControllerBase
{
    private readonly INotificationReadService _read;
    private readonly INotificationInboxService _inbox;
    private readonly INotificationDeliveryReadService _deliveries;

    public NotificationsController(INotificationReadService read, INotificationInboxService inbox, INotificationDeliveryReadService deliveries)
    {
        _read = read;
        _inbox = inbox;
        _deliveries = deliveries;
    }

    [HttpGet("notifications")]
    public async Task<IActionResult> Mine([FromQuery] NotificationQuery query, CancellationToken ct) => ApiOk(await _read.GetMineAsync(query, ct));

    [HttpGet("notifications/counts")]
    public async Task<IActionResult> Counts(CancellationToken ct) => ApiOk(await _read.GetCountsAsync(ct));

    [HttpPost("notifications/{id:guid}/read")]
    public async Task<IActionResult> Read(Guid id, CancellationToken ct) => FromResult(await _inbox.MarkReadAsync(id, ct));

    [HttpPost("notifications/read-all")]
    public async Task<IActionResult> ReadAll([FromQuery] string? module, CancellationToken ct) => FromResult(await _inbox.MarkAllReadAsync(module, ct));

    [HttpPost("notifications/{id:guid}/archive")]
    public async Task<IActionResult> Archive(Guid id, CancellationToken ct) => FromResult(await _inbox.ArchiveAsync(id, ct));

    [HttpGet("notifications/preferences")]
    public async Task<IActionResult> Preferences(CancellationToken ct) => FromResult(await _inbox.GetPreferencesAsync(ct));

    [HttpPut("notifications/preferences")]
    public async Task<IActionResult> SavePreferences([FromBody] SaveNotificationPreferencesRequest request, CancellationToken ct)
    {
        var result = await _inbox.SavePreferencesAsync(request, ct);
        return result.ErrorCode == "NTF_MANDATORY"
            ? ApiError(result.ErrorCode, result.Message ?? "Thông báo bắt buộc.", StatusCodes.Status422UnprocessableEntity)
            : FromResult(result);
    }

    [HttpGet("system/notification-events")]
    [Authorize(Policy = "Permission:" + NotificationPermissions.Manage)]
    public async Task<IActionResult> Events(CancellationToken ct) => ApiOk(await _read.GetEventDefinitionsAsync(ct));

    /// <summary>B3 — nhật ký gửi (SCR-SYS-NTF).</summary>
    [HttpGet("system/notification-deliveries")]
    [Authorize(Policy = "Permission:" + NotificationPermissions.Manage)]
    public async Task<IActionResult> Deliveries([FromQuery] NotificationDeliveryQuery query, CancellationToken ct) =>
        ApiOk(await _deliveries.GetDeliveriesAsync(query, ct));

    [HttpPut("system/notification-events/{code}")]
    [Authorize(Policy = "Permission:" + NotificationPermissions.Manage)]
    public async Task<IActionResult> UpdateEvent(string code, [FromBody] NotificationEventDefinitionDto request, CancellationToken ct) =>
        FromResult(await _inbox.UpdateEventDefinitionAsync(code.Trim().ToUpperInvariant(), request, ct));
}
