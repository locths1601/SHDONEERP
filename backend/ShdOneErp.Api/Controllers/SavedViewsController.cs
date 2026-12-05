using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.SavedViews;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Góc nhìn đã lưu dùng chung (CR-SYS-01). Quyền được kiểm theo workspace ở tầng service
/// (xem SavedViewWorkspaces): xem = quyền xem của màn hình; chia sẻ = quyền chia sẻ trong đúng phạm vi.
/// </summary>
[Route("api/v1/system/saved-views")]
[Authorize]
public class SavedViewsController : ApiControllerBase
{
    private readonly ISavedViewService _service;

    public SavedViewsController(ISavedViewService service)
    {
        _service = service;
    }

    /// <summary>Góc nhìn người dùng hiện tại thấy được: của mình + được chia sẻ trong phạm vi.</summary>
    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] string workspaceKey,
        [FromQuery] Guid? contextId,
        CancellationToken cancellationToken)
    {
        return FromResult(await _service.ListAsync(workspaceKey, contextId, cancellationToken));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] SaveSavedViewRequest request, CancellationToken cancellationToken)
    {
        var result = await _service.CreateAsync(request, cancellationToken);
        if (!result.Success)
            return FromResult(result);

        return ApiCreated($"/api/v1/system/saved-views/{result.Data!.Id}", result.Data, result.Message);
    }

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update([FromRoute] Guid id, [FromBody] SaveSavedViewRequest request, CancellationToken cancellationToken)
    {
        return FromResult(await _service.UpdateAsync(id, request, cancellationToken));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        return FromResult(await _service.DeleteAsync(id, cancellationToken));
    }
}
