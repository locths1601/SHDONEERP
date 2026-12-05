using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// CRM — Cơ hội, stage gating, checklist, chuyển lead → cơ hội, simulator (Phase A3).
/// Quyền chi tiết ở ICrmOpportunityService / ICrmChecklistTemplateService (theo phạm vi hoặc "cơ hội của mình").
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/crm")]
public class CrmOpportunitiesController : ApiControllerBase
{
    private readonly ICrmOpportunityService _opportunities;
    private readonly ICrmChecklistTemplateService _checklists;
    private readonly ICrmOpportunityViewService _views;

    public CrmOpportunitiesController(ICrmOpportunityService opportunities, ICrmChecklistTemplateService checklists, ICrmOpportunityViewService views)
    {
        _opportunities = opportunities;
        _checklists = checklists;
        _views = views;
    }

    // ------------------------------------------------------------------ board / list (FEAT-26, A4)

    [HttpGet("opportunities/board")]
    public async Task<IActionResult> Board([FromQuery] CrmOpportunityBoardQuery query, CancellationToken ct) =>
        FromCrmResult(await _views.GetBoardAsync(query, ct));

    [HttpGet("opportunities/board-pipelines")]
    public async Task<IActionResult> BoardPipelines(CancellationToken ct) =>
        FromCrmResult(await _views.GetBoardPipelinesAsync(ct));

    [HttpGet("pipelines/{pipelineId:guid}/list-fields")]
    public async Task<IActionResult> ListFields(Guid pipelineId, CancellationToken ct) =>
        FromCrmResult(await _views.GetListFieldsAsync(pipelineId, ct));

    // ------------------------------------------------------------------ cơ hội

    [HttpPost("leads/{leadId:guid}/convert")]
    public async Task<IActionResult> ConvertLead(Guid leadId, [FromBody] ConvertCrmLeadRequest request, CancellationToken ct)
    {
        var result = await _opportunities.ConvertLeadAsync(leadId, request, ct);
        return result.Success
            ? ApiCreated($"/api/v1/crm/opportunities/{result.Data!.Id}", result.Data, "Đã chuyển lead thành cơ hội.")
            : FromCrmResult(result);
    }

    /// <summary>Có leadId → cơ hội của một lead (trang lead); không có → danh sách cơ hội phân trang (FEAT-26).</summary>
    [HttpGet("opportunities")]
    public async Task<IActionResult> List([FromQuery] Guid? leadId, [FromQuery] CrmOpportunityListQuery query, CancellationToken ct) =>
        leadId is { } id
            ? FromCrmResult(await _opportunities.ListByLeadAsync(id, ct))
            : FromCrmResult(await _views.GetListAsync(query, ct));

    [HttpGet("opportunities/{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct) => FromCrmResult(await _opportunities.GetAsync(id, ct));

    [HttpPut("opportunities/{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateCrmOpportunityRequest request, CancellationToken ct) =>
        FromCrmResult(await _opportunities.UpdateAsync(id, request, ct));

    [HttpPost("opportunities/{id:guid}/stage-transitions/preview")]
    public async Task<IActionResult> Preview(Guid id, [FromBody] CrmStageTransitionPreviewRequest request, CancellationToken ct) =>
        FromCrmResult(await _opportunities.PreviewTransitionAsync(id, request, ct));

    [HttpPost("opportunities/{id:guid}/stage-transitions")]
    public async Task<IActionResult> Transition(Guid id, [FromBody] CrmStageTransitionRequest request, CancellationToken ct) =>
        FromCrmResult(await _opportunities.TransitionAsync(id, request, ct));

    [HttpPost("opportunities/{id:guid}/checklist-items")]
    public async Task<IActionResult> UpdateChecklistItem(Guid id, [FromBody] CrmChecklistUpdateDto request, CancellationToken ct) =>
        FromCrmResult(await _opportunities.UpdateChecklistItemAsync(id, request, request.RowVersion, ct));

    [HttpPost("pipeline-versions/{versionId:guid}/simulate")]
    public async Task<IActionResult> Simulate(Guid versionId, [FromBody] CrmPipelineSimulateRequest request, CancellationToken ct) =>
        FromCrmResult(await _opportunities.SimulateAsync(versionId, request, ct));

    // ------------------------------------------------------------------ mẫu checklist

    [HttpGet("checklist-templates")]
    public async Task<IActionResult> ListChecklists([FromQuery] string? status, CancellationToken ct) =>
        FromCrmResult(await _checklists.ListAsync(status, ct));

    [HttpGet("checklist-templates/{id:guid}")]
    public async Task<IActionResult> GetChecklist(Guid id, CancellationToken ct) => FromCrmResult(await _checklists.GetAsync(id, ct));

    [HttpPost("checklist-templates")]
    public async Task<IActionResult> CreateChecklist([FromBody] SaveCrmChecklistTemplateRequest request, CancellationToken ct)
    {
        var result = await _checklists.CreateAsync(request, ct);
        return result.Success
            ? ApiCreated($"/api/v1/crm/checklist-templates/{result.Data!.Id}", result.Data, "Đã tạo mẫu checklist.")
            : FromCrmResult(result);
    }

    [HttpPut("checklist-templates/{id:guid}")]
    public async Task<IActionResult> UpdateChecklist(Guid id, [FromBody] SaveCrmChecklistTemplateRequest request, CancellationToken ct) =>
        FromCrmResult(await _checklists.UpdateAsync(id, request, ct));

    [HttpPost("checklist-templates/{id:guid}/publish")]
    public async Task<IActionResult> PublishChecklist(Guid id, [FromBody] CrmPipelineVersionActionRequest request, CancellationToken ct) =>
        FromCrmResult(await _checklists.PublishAsync(id, request.RowVersion, ct));

    [HttpPost("checklist-templates/{id:guid}/new-version")]
    public async Task<IActionResult> NewChecklistVersion(Guid id, CancellationToken ct) =>
        FromCrmResult(await _checklists.CreateNewVersionAsync(id, ct));

    private IActionResult FromCrmResult<T>(Result<T> result) => result.ErrorCode switch
    {
        "CRM_STAGE_GATE_FAILED" or "CRM_PARTY_DECISION_REQUIRED" or "CRM_PARTY_DATA_REQUIRED" => ApiError(result.ErrorCode, result.Message ?? "Chưa đủ điều kiện chuyển stage.", StatusCodes.Status422UnprocessableEntity, result.Details),
        "INVALID_TRANSITION" or "WORKFLOW_TERMINATED" or "COMMENT_REQUIRED" or "CRM_INTAKE_CLOSED" or "CRM_CHECKLIST_WAIVE_NOT_ALLOWED"
            or "CRM_PIPELINE_REQUIRED" or "CHECKLIST_NOT_EDITABLE" or "CHECKLIST_EMPTY"
            => ApiError(result.ErrorCode!, result.Message ?? "Thao tác không hợp lệ.", StatusCodes.Status422UnprocessableEntity),
        _ => FromResult(result)
    };
}
