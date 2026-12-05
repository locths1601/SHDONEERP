using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// CRM — Cấu hình đa pipeline (FEAT-12, Phase A2). Quyền kiểm theo khối của pipeline ở ICrmPipelineService:
/// xem = crm.pipeline.view; soạn/gửi duyệt = crm.pipeline.configure; xuất bản/từ chối = crm.pipeline.publish.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/crm")]
public class CrmPipelinesController : ApiControllerBase
{
    private readonly ICrmPipelineService _service;

    public CrmPipelinesController(ICrmPipelineService service)
    {
        _service = service;
    }

    [HttpGet("pipeline-templates")]
    public IActionResult GetTemplates() => ApiOk(_service.GetTemplates());

    [HttpGet("pipelines")]
    public async Task<IActionResult> List([FromQuery] Guid? businessUnitId, [FromQuery] string? status, CancellationToken ct) =>
        FromPipelineResult(await _service.ListAsync(businessUnitId, status, ct));

    [HttpGet("pipelines/{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct) =>
        FromPipelineResult(await _service.GetAsync(id, ct));

    [HttpPost("pipelines")]
    public async Task<IActionResult> Create([FromBody] CreateCrmPipelineRequest request, CancellationToken ct)
    {
        var result = await _service.CreateAsync(request, ct);
        return result.Success
            ? ApiCreated($"/api/v1/crm/pipelines/{result.Data!.Id}", result.Data, "Đã tạo pipeline.")
            : FromPipelineResult(result);
    }

    [HttpPut("pipelines/{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateCrmPipelineRequest request, CancellationToken ct) =>
        FromPipelineResult(await _service.UpdateAsync(id, request, ct));

    [HttpPost("pipelines/{id:guid}/drafts")]
    public async Task<IActionResult> CreateDraft(Guid id, CancellationToken ct)
    {
        var result = await _service.CreateDraftAsync(id, ct);
        return result.Success
            ? ApiCreated($"/api/v1/crm/pipeline-versions/{result.Data!.VersionId}", result.Data, "Đã tạo bản nháp.")
            : FromPipelineResult(result);
    }

    [HttpGet("pipeline-versions/{versionId:guid}")]
    public async Task<IActionResult> GetVersion(Guid versionId, CancellationToken ct) =>
        FromPipelineResult(await _service.GetVersionAsync(versionId, ct));

    [HttpPut("pipeline-versions/{versionId:guid}")]
    public async Task<IActionResult> SaveVersion(Guid versionId, [FromBody] SaveCrmPipelineVersionRequest request, CancellationToken ct) =>
        FromPipelineResult(await _service.SaveVersionAsync(versionId, request, ct));

    [HttpDelete("pipeline-versions/{versionId:guid}")]
    public async Task<IActionResult> DiscardDraft(Guid versionId, CancellationToken ct) =>
        FromResult(await _service.DiscardDraftAsync(versionId, ct));

    [HttpPost("pipeline-versions/{versionId:guid}/validate")]
    public async Task<IActionResult> Validate(Guid versionId, CancellationToken ct) =>
        FromPipelineResult(await _service.ValidateAsync(versionId, ct));

    [HttpPost("pipeline-versions/{versionId:guid}/submit")]
    public async Task<IActionResult> Submit(Guid versionId, [FromBody] CrmPipelineVersionActionRequest request, CancellationToken ct) =>
        FromPipelineResult(await _service.SubmitAsync(versionId, request, ct));

    [HttpPost("pipeline-versions/{versionId:guid}/reject")]
    public async Task<IActionResult> Reject(Guid versionId, [FromBody] CrmPipelineVersionActionRequest request, CancellationToken ct) =>
        FromPipelineResult(await _service.RejectAsync(versionId, request, ct));

    [HttpPost("pipeline-versions/{versionId:guid}/publish")]
    public async Task<IActionResult> Publish(Guid versionId, [FromBody] CrmPipelineVersionActionRequest request, CancellationToken ct) =>
        FromPipelineResult(await _service.PublishAsync(versionId, request, ct));

    [HttpGet("pipeline-versions/{versionId:guid}/diff")]
    public async Task<IActionResult> Diff(Guid versionId, [FromQuery] Guid? against, CancellationToken ct) =>
        FromPipelineResult(await _service.DiffAsync(versionId, against, ct));

    private IActionResult FromPipelineResult<T>(Result<T> result) => result.ErrorCode switch
    {
        "CRM_PIPELINE_INVALID" => ApiError(result.ErrorCode, result.Message ?? "Cấu hình pipeline chưa hợp lệ.", StatusCodes.Status422UnprocessableEntity, result.Details),
        "CRM_PIPELINE_DRAFT_EXISTS" or "CRM_PIPELINE_LIMIT" => ApiError(result.ErrorCode!, result.Message ?? "Xung đột trạng thái pipeline.", StatusCodes.Status409Conflict),
        "VERSION_NOT_EDITABLE" or "INVALID_VERSION_STATUS" or "COMMENT_REQUIRED" => ApiError(result.ErrorCode!, result.Message ?? "Thao tác không hợp lệ.", StatusCodes.Status422UnprocessableEntity),
        _ => FromResult(result)
    };
}
