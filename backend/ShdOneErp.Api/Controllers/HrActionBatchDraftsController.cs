using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.Actions;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Bản nháp đợt biến động hàng loạt (HRM_BULK_ACTION_P0_SPEC §3). Chỉ người tạo đọc / ghi —
/// nháp của người khác trả 404. Cùng tiền tố <c>api/v1/hrm/actions/bulk</c> với <see cref="HrActionsController"/>.
/// </summary>
[Route("api/v1/hrm/actions/bulk/drafts")]
[Authorize(Policy = CreatePolicy)]
public class HrActionBatchDraftsController : ApiControllerBase
{
    private const string CreatePolicy = "Permission:hrm.action.create";

    private readonly IHrActionBatchDraftService _service;

    public HrActionBatchDraftsController(IHrActionBatchDraftService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> ListMine(CancellationToken ct)
        => ApiOk(await _service.ListMineAsync(ct));

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get([FromRoute] Guid id, CancellationToken ct)
        => FromResult(await _service.GetAsync(id, ct));

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SaveHrActionBatchDraftRequest request, CancellationToken ct)
    {
        var result = await _service.CreateAsync(request, ct);
        return result.Success
            ? ApiCreated($"/api/v1/hrm/actions/bulk/drafts/{result.Data!.Id}", result.Data, result.Message)
            : FromResult(result);
    }

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update([FromRoute] Guid id, [FromBody] UpdateHrActionBatchDraftRequest request, CancellationToken ct)
        => FromResult(await _service.UpdateAsync(id, request, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete([FromRoute] Guid id, CancellationToken ct)
    {
        var result = await _service.DeleteAsync(id, ct);
        return result.Success ? NoContent() : FromResult(result);
    }
}
