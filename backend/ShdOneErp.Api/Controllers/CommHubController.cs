using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Communication;

namespace ShdOneErp.Api.Controllers;

/// <summary>CRM Phase B — B5 (FEAT-17): Communication Hub — gửi 1-1, nhật ký gửi (SCR-CRM-16), hộp thư khách (SCR-CRM-15), quota.</summary>
[ApiController]
[Authorize]
[Route("api/v1/comm")]
public class CommHubController : ApiControllerBase
{
    private readonly ICommHubService _hub;
    private readonly ICommHubReadService _read;
    private readonly ICommInboxService _inbox;

    public CommHubController(ICommHubService hub, ICommHubReadService read, ICommInboxService inbox)
    {
        _hub = hub;
        _read = read;
        _inbox = inbox;
    }

    /// <summary>Người nhận trong gia đình, mẫu đã duyệt theo thương hiệu, trạng thái cửa sổ OA.</summary>
    [HttpGet("send-options")]
    public async Task<IActionResult> SendOptions([FromQuery] Guid? leadId, [FromQuery] Guid? opportunityId, [FromQuery] string? channel, CancellationToken ct) =>
        FromResult(await _hub.GetSendOptionsAsync(leadId, opportunityId, channel, ct));

    /// <summary>Xem trước + kết quả kiểm tra từng bước (không lưu).</summary>
    [HttpPost("messages/preview")]
    public async Task<IActionResult> Preview([FromBody] CommSendRequest request, CancellationToken ct) => FromResult(await _hub.PreviewAsync(request, ct));

    [HttpPost("messages")]
    [Authorize(Policy = "Permission:" + CommHubPermissions.Send)]
    public async Task<IActionResult> Send([FromBody] CommSendRequest request, CancellationToken ct) => FromResult(await _hub.SendAsync(request, ct));

    /// <summary>Tin của một lead (lead xem được — lọc trong SP).</summary>
    [HttpGet("leads/{leadId:guid}/messages")]
    public async Task<IActionResult> LeadMessages(Guid leadId, [FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default) =>
        ApiOk(await _read.GetMessagesAsync(new CommMessageQuery { LeadId = leadId, PageNumber = pageNumber, PageSize = pageSize }, ct));

    [HttpGet("messages")]
    [Authorize(Policy = "Permission:" + CommHubPermissions.LogView)]
    public async Task<IActionResult> Messages([FromQuery] CommMessageQuery query, CancellationToken ct) => ApiOk(await _read.GetMessagesAsync(query, ct));

    [HttpGet("messages/{id:guid}")]
    public async Task<IActionResult> Message(Guid id, CancellationToken ct)
    {
        var m = await _read.GetMessageAsync(id, ct);
        return m is null ? ApiError("NOT_FOUND", "Không tìm thấy tin hoặc bạn không có quyền xem.", StatusCodes.Status404NotFound) : ApiOk(m);
    }

    // ------------------------------------------------------------ hộp thư khách (Zalo OA)

    [HttpGet("conversations")]
    [Authorize(Policy = "Permission:" + CommHubPermissions.InboxView)]
    public async Task<IActionResult> Conversations([FromQuery] CommConversationQuery query, CancellationToken ct) => ApiOk(await _read.GetConversationsAsync(query, ct));

    [HttpGet("conversations/{id:guid}/messages")]
    [Authorize(Policy = "Permission:" + CommHubPermissions.InboxView)]
    public async Task<IActionResult> ConversationMessages(Guid id, CancellationToken ct) => ApiOk(await _read.GetConversationMessagesAsync(id, ct));

    [HttpPost("conversations/{id:guid}/read")]
    [Authorize(Policy = "Permission:" + CommHubPermissions.InboxView)]
    public async Task<IActionResult> ConversationRead(Guid id, CancellationToken ct) => FromResult(await _inbox.MarkConversationReadAsync(id, ct));

    [HttpPost("conversations/{id:guid}/assign")]
    [Authorize(Policy = "Permission:" + CommHubPermissions.InboxManage)]
    public async Task<IActionResult> Assign(Guid id, [FromBody] AssignConversationRequest request, CancellationToken ct) =>
        FromResult(await _inbox.AssignConversationAsync(id, request.LeadId, ct));

    // ------------------------------------------------------------ quota

    [HttpGet("quotas")]
    [Authorize(Policy = "Permission:" + CommHubPermissions.LogView)]
    public async Task<IActionResult> Quotas(CancellationToken ct) => ApiOk(await _read.GetQuotasAsync(ct));

    [HttpPut("quotas")]
    [Authorize(Policy = "Permission:" + CommHubPermissions.QuotaManage)]
    public async Task<IActionResult> SaveQuota([FromBody] CommQuotaDto request, CancellationToken ct) => FromResult(await _inbox.SaveQuotaAsync(request, ct));
}

/// <summary>Endpoint công khai (không đăng nhập): webhook nhà cung cấp, hủy đăng ký một chạm (SCR-PUB-01).</summary>
[ApiController]
[AllowAnonymous]
[Route("api/v1")]
public class CommPublicController : ApiControllerBase
{
    private readonly ICommWebhookService _webhooks;
    private readonly IUnsubscribeService _unsubscribe;

    public CommPublicController(ICommWebhookService webhooks, IUnsubscribeService unsubscribe)
    {
        _webhooks = webhooks;
        _unsubscribe = unsubscribe;
    }

    /// <summary>Webhook trạng thái / tin đến — xác thực chữ ký do adapter thực hiện; idempotent.</summary>
    [HttpPost("comm/webhooks/{providerCode}")]
    public async Task<IActionResult> Webhook(string providerCode, CancellationToken ct)
    {
        using var reader = new StreamReader(Request.Body);
        var body = await reader.ReadToEndAsync(ct);
        var headers = Request.Headers.ToDictionary(h => h.Key, h => h.Value.ToString(), StringComparer.OrdinalIgnoreCase);
        var result = await _webhooks.HandleAsync(providerCode, body, headers, ct);
        if (!result.Success && result.ErrorCode == "UNAUTHORIZED") return ApiError("UNAUTHORIZED", result.Message ?? "Chữ ký không hợp lệ.", StatusCodes.Status401Unauthorized);
        return FromResult(result);
    }

    [HttpGet("public/unsubscribe/{token}")]
    public async Task<IActionResult> UnsubscribeInfo(string token, CancellationToken ct) => ApiOk(await _unsubscribe.GetAsync(token, ct));

    [HttpPost("public/unsubscribe/{token}")]
    public async Task<IActionResult> Unsubscribe(string token, [FromBody] UnsubscribeConfirmRequest request, CancellationToken ct) =>
        FromResult(await _unsubscribe.ConfirmAsync(token, request ?? new UnsubscribeConfirmRequest(),
            HttpContext.Connection.RemoteIpAddress?.ToString(), Request.Headers.UserAgent.ToString(), ct));
}
