using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Email;

namespace ShdOneErp.Api.Controllers;

/// <summary>Quản trị hàng đợi email hệ thống (migration 20261127_0067). Service kiểm thêm quyền phải ở phạm vi toàn hệ thống.</summary>
[Route("api/v1/system/email-messages")]
[Authorize]
public class SystemEmailController : ApiControllerBase
{
    private readonly IEmailAdminService _service;

    public SystemEmailController(IEmailAdminService service) => _service = service;

    [HttpGet]
    [Authorize(Policy = "Permission:system.email.view")]
    public async Task<IActionResult> List([FromQuery] EmailMessageListQuery query, CancellationToken ct) => FromResult(await _service.ListAsync(query, ct));

    [HttpGet("summary")]
    [Authorize(Policy = "Permission:system.email.view")]
    public async Task<IActionResult> Summary(CancellationToken ct) => FromResult(await _service.SummaryAsync(ct));

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:system.email.view")]
    public async Task<IActionResult> Get([FromRoute] Guid id, CancellationToken ct) => FromResult(await _service.GetAsync(id, ct));

    [HttpPost("resend")]
    [Authorize(Policy = "Permission:system.email.manage")]
    public async Task<IActionResult> Resend([FromBody] ResendEmailsRequest request, CancellationToken ct) => FromResult(await _service.ResendAsync(request, ct));

    [HttpPost("{id:guid}/cancel")]
    [Authorize(Policy = "Permission:system.email.manage")]
    public async Task<IActionResult> Cancel([FromRoute] Guid id, [FromBody] CancelEmailRequest request, CancellationToken ct)
        => FromResult(await _service.CancelAsync(id, request, ct));
}
