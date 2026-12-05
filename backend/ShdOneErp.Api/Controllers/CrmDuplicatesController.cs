using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// CRM — trùng lặp &amp; hợp nhất lead (FEAT-34, Phase A4). Quyền chi tiết ở ICrmDuplicateService
/// (crm.lead.view / crm.lead.own để xem, crm.lead.merge để hợp nhất, quyền vượt của quy tắc để tạo dù bị chặn).
/// Đặc tả ghi <c>duplicates:check</c>; route dùng <c>duplicates/check</c> cho thống nhất với các API khác.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/crm/leads")]
public class CrmDuplicatesController : ApiControllerBase
{
    private readonly ICrmDuplicateService _duplicates;

    public CrmDuplicatesController(ICrmDuplicateService duplicates) => _duplicates = duplicates;

    [HttpPost("duplicates/check")]
    public async Task<IActionResult> Check([FromBody] CrmDuplicateCheckRequest request, CancellationToken ct) =>
        FromDuplicateResult(await _duplicates.CheckAsync(request, ct));

    [HttpGet("{id:guid}/duplicates")]
    public async Task<IActionResult> LeadDuplicates(Guid id, CancellationToken ct) =>
        FromDuplicateResult(await _duplicates.GetLeadDuplicatesAsync(id, ct));

    [HttpPost("merge/preview")]
    public async Task<IActionResult> PreviewMerge([FromBody] CrmLeadMergePreviewRequest request, CancellationToken ct) =>
        FromDuplicateResult(await _duplicates.PreviewMergeAsync(request, ct));

    [HttpPost("merge")]
    public async Task<IActionResult> Merge([FromBody] CrmLeadMergeRequest request, CancellationToken ct) =>
        FromDuplicateResult(await _duplicates.MergeAsync(request, ct));

    private IActionResult FromDuplicateResult<T>(Result<T> result) => result.ErrorCode switch
    {
        "CRM_MERGE_DIFFERENT_BU" or "CRM_MERGE_CONVERTED_NOT_SURVIVOR" or "CRM_MERGE_CONFLICT_OPEN_OPPORTUNITY"
            or "CRM_MERGE_SELF" or "CRM_MERGE_ALREADY_MERGED"
            => ApiError(result.ErrorCode!, result.Message ?? "Không hợp nhất được.", StatusCodes.Status422UnprocessableEntity),
        _ => FromResult(result)
    };
}
