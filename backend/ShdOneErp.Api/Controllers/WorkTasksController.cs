using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.WorkTasks.DTOs;
using ShdOneErp.Application.Modules.WorkTasks.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Module Quản lý công việc (TASK). Controller chỉ điều phối — nghiệp vụ & kiểm tra vai trò ở tầng Application.
/// Tài liệu: docs/task/TASK_MODULE_BUSINESS_ANALYSIS_V1.md (mục 10).
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/tasks")]
public class WorkTasksController : ApiControllerBase
{
    private readonly IWorkTaskReadService _read;
    private readonly IWorkTaskWriteService _write;
    private readonly IWorkTaskRecurrenceService _recurrence;
    private readonly IWorkTaskReviewRuleService _reviewRules;

    public WorkTasksController(
        IWorkTaskReadService read,
        IWorkTaskWriteService write,
        IWorkTaskRecurrenceService recurrence,
        IWorkTaskReviewRuleService reviewRules)
    {
        _read = read;
        _write = write;
        _recurrence = recurrence;
        _reviewRules = reviewRules;
    }

    // ===================================================================== CÔNG VIỆC

    [HttpGet]
    [Authorize(Policy = "Permission:task.item.view")]
    public async Task<IActionResult> GetPaged([FromQuery] WorkTaskQuery query, CancellationToken ct) =>
        ApiOk(await _read.GetPagedAsync(query, ct));

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:task.item.view")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var task = await _read.GetByIdAsync(id, ct);
        if (task is null)
            return ApiError("NOT_FOUND", "Không tìm thấy công việc hoặc bạn không có quyền xem.", StatusCodes.Status404NotFound);
        task.Capabilities = await _write.GetCapabilitiesAsync(id, ct);
        return ApiOk(task);
    }

    /// <summary>"Hôm nay của tôi" — đồng thời sinh các lần định kỳ đến hạn của tôi (idempotent).</summary>
    [HttpGet("my-day")]
    [Authorize(Policy = "Permission:task.item.view")]
    public async Task<IActionResult> GetMyDay([FromQuery] DateTime? date, CancellationToken ct)
    {
        await _recurrence.GenerateForCurrentUserAsync(ct);
        return ApiOk(await _read.GetMyDayAsync(date, ct));
    }

    /// <summary>Nhắc việc "Cần chú ý": của tôi, chờ tôi duyệt, nhóm của tôi — xếp theo mức độ.</summary>
    [HttpGet("attention")]
    [Authorize(Policy = "Permission:task.item.view")]
    public async Task<IActionResult> GetAttention(CancellationToken ct) =>
        ApiOk(await _read.GetAttentionAsync(ct));

    [HttpGet("review-flow-preview")]
    [Authorize(Policy = "Permission:task.item.view")]
    public async Task<IActionResult> PreviewReviewFlow([FromQuery] Guid? assigneeUserId, [FromQuery] Guid? orgUnitId, [FromQuery] string? priority, CancellationToken ct) =>
        FromResult(await _write.PreviewReviewFlowAsync(assigneeUserId, orgUnitId, priority, ct));

    [HttpPost]
    [Authorize(Policy = "Permission:task.item.create")]
    public async Task<IActionResult> Create([FromBody] SaveWorkTaskRequest request, CancellationToken ct)
    {
        var result = await _write.CreateAsync(request, ct);
        if (!result.Success) return FromResult(result);
        return ApiCreated($"/api/v1/tasks/{result.Data}", result.Data, result.Message);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> Update(Guid id, [FromBody] SaveWorkTaskRequest request, CancellationToken ct) =>
        FromResult(await _write.UpdateAsync(id, request, ct));

    [HttpPost("{id:guid}/start")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> Start(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _write.StartAsync(id, request, ct));

    [HttpPost("{id:guid}/block")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> Block(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _write.BlockAsync(id, request, ct));

    [HttpPost("{id:guid}/unblock")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> Unblock(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _write.UnblockAsync(id, request, ct));

    [HttpPost("{id:guid}/submit")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> Submit(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _write.SubmitAsync(id, request, ct));

    [HttpPost("{id:guid}/review")]
    [Authorize(Policy = "Permission:task.item.approve")]
    public async Task<IActionResult> Review(Guid id, [FromBody] WorkTaskDecisionRequest request, CancellationToken ct) =>
        FromResult(await _write.ReviewAsync(id, request, ct));

    [HttpPost("{id:guid}/approve")]
    [Authorize(Policy = "Permission:task.item.approve")]
    public async Task<IActionResult> Approve(Guid id, [FromBody] WorkTaskDecisionRequest request, CancellationToken ct) =>
        FromResult(await _write.ApproveAsync(id, request, ct));

    [HttpPost("{id:guid}/cancel")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> Cancel(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _write.CancelAsync(id, request, ct));

    [HttpPost("{id:guid}/reopen")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> Reopen(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _write.ReopenAsync(id, request, ct));

    [HttpPost("{id:guid}/delete")]
    [Authorize(Policy = "Permission:task.item.delete")]
    public async Task<IActionResult> Delete(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _write.DeleteAsync(id, request, ct));

    [HttpPost("{id:guid}/work-logs")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> AddWorkLog(Guid id, [FromBody] AddWorkLogRequest request, CancellationToken ct) =>
        FromResult(await _write.AddWorkLogAsync(id, request, ct));

    // ===================================================================== ĐẦU MỐI / LIÊN KẾT

    [HttpGet("relation-types")]
    [Authorize(Policy = "Permission:task.item.view")]
    public async Task<IActionResult> GetRelationTypes(CancellationToken ct) =>
        ApiOk(await _read.GetRelationTypesAsync(ct));

    [HttpGet("relation-targets")]
    [Authorize(Policy = "Permission:task.item.view")]
    public async Task<IActionResult> SearchRelationTargets([FromQuery] string entityType, [FromQuery] string? q, [FromQuery] int top = 20, CancellationToken ct = default) =>
        ApiOk(await _read.SearchRelationTargetsAsync(entityType, q, top, ct));

    // ===================================================================== ĐỊNH KỲ

    [HttpGet("recurrences")]
    [Authorize(Policy = "Permission:task.item.view")]
    public async Task<IActionResult> GetRecurrences([FromQuery] string? searchTerm, [FromQuery] bool? isActive, [FromQuery] Guid? assigneeUserId, CancellationToken ct) =>
        ApiOk(await _read.GetRecurrencesAsync(searchTerm, isActive, assigneeUserId, ct));

    [HttpGet("recurrences/{id:guid}")]
    [Authorize(Policy = "Permission:task.item.view")]
    public async Task<IActionResult> GetRecurrence(Guid id, CancellationToken ct)
    {
        var r = await _read.GetRecurrenceByIdAsync(id, ct);
        return r is null
            ? ApiError("NOT_FOUND", "Không tìm thấy mẫu công việc định kỳ.", StatusCodes.Status404NotFound)
            : ApiOk(r);
    }

    [HttpPost("recurrences/preview")]
    [Authorize(Policy = "Permission:task.item.view")]
    public IActionResult PreviewRecurrence([FromBody] SaveRecurrenceRequest request, [FromQuery] int days = 31) =>
        FromResult(_recurrence.Preview(request, days));

    [HttpPost("recurrences")]
    [Authorize(Policy = "Permission:task.item.create")]
    public async Task<IActionResult> CreateRecurrence([FromBody] SaveRecurrenceRequest request, CancellationToken ct)
    {
        var result = await _recurrence.CreateAsync(request, ct);
        if (!result.Success) return FromResult(result);
        return ApiCreated($"/api/v1/tasks/recurrences/{result.Data}", result.Data, result.Message);
    }

    [HttpPut("recurrences/{id:guid}")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> UpdateRecurrence(Guid id, [FromBody] SaveRecurrenceRequest request, CancellationToken ct) =>
        FromResult(await _recurrence.UpdateAsync(id, request, ct));

    [HttpPost("recurrences/{id:guid}/pause")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> PauseRecurrence(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _recurrence.SetActiveAsync(id, false, request.RowVersion, ct));

    [HttpPost("recurrences/{id:guid}/resume")]
    [Authorize(Policy = "Permission:task.item.edit")]
    public async Task<IActionResult> ResumeRecurrence(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _recurrence.SetActiveAsync(id, true, request.RowVersion, ct));

    [HttpPost("recurrences/{id:guid}/generate")]
    [Authorize(Policy = "Permission:task.item.create")]
    public async Task<IActionResult> GenerateRecurrence(Guid id, CancellationToken ct) =>
        FromResult(await _recurrence.GenerateForRecurrenceAsync(id, ct));

    [HttpPost("recurrences/{id:guid}/delete")]
    [Authorize(Policy = "Permission:task.item.delete")]
    public async Task<IActionResult> DeleteRecurrence(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _recurrence.DeleteAsync(id, request.RowVersion, ct));

    // ===================================================================== CẤU HÌNH RÀ SOÁT / PHÊ DUYỆT

    [HttpGet("review-rules")]
    [Authorize(Policy = "Permission:task.config.manage")]
    public async Task<IActionResult> GetReviewRules([FromQuery] string? searchTerm, CancellationToken ct) =>
        ApiOk(await _read.GetReviewRulesAsync(searchTerm, ct));

    [HttpPost("review-rules")]
    [Authorize(Policy = "Permission:task.config.manage")]
    public async Task<IActionResult> CreateReviewRule([FromBody] SaveReviewRuleRequest request, CancellationToken ct)
    {
        var result = await _reviewRules.CreateAsync(request, ct);
        if (!result.Success) return FromResult(result);
        return ApiCreated($"/api/v1/tasks/review-rules/{result.Data}", result.Data, result.Message);
    }

    [HttpPut("review-rules/{id:guid}")]
    [Authorize(Policy = "Permission:task.config.manage")]
    public async Task<IActionResult> UpdateReviewRule(Guid id, [FromBody] SaveReviewRuleRequest request, CancellationToken ct) =>
        FromResult(await _reviewRules.UpdateAsync(id, request, ct));

    [HttpPost("review-rules/{id:guid}/delete")]
    [Authorize(Policy = "Permission:task.config.manage")]
    public async Task<IActionResult> DeleteReviewRule(Guid id, [FromBody] WorkTaskActionRequest request, CancellationToken ct) =>
        FromResult(await _reviewRules.DeleteAsync(id, request.RowVersion, ct));

    // ===================================================================== WORKLOAD & BÁO CÁO

    [HttpGet("workload")]
    [Authorize(Policy = "Permission:task.report.view")]
    public async Task<IActionResult> GetWorkload([FromQuery] DateTime? from, [FromQuery] DateTime? to, [FromQuery] Guid? orgUnitId, [FromQuery] string? searchTerm, CancellationToken ct) =>
        ApiOk(await _read.GetWorkloadAsync(from, to, orgUnitId, searchTerm, ct));

    [HttpGet("reports/period")]
    [Authorize(Policy = "Permission:task.report.view")]
    public async Task<IActionResult> GetPeriodReport([FromQuery] string? periodType, [FromQuery] DateTime? anchorDate, [FromQuery] Guid? orgUnitId, [FromQuery] Guid? userId, CancellationToken ct) =>
        ApiOk(await _read.GetPeriodReportAsync(periodType, anchorDate, orgUnitId, userId, ct));

    [HttpGet("reports/trend")]
    [Authorize(Policy = "Permission:task.report.view")]
    public async Task<IActionResult> GetPeriodTrend([FromQuery] string? periodType, [FromQuery] DateTime? anchorDate, [FromQuery] Guid? orgUnitId, [FromQuery] Guid? userId, [FromQuery] int? periods, CancellationToken ct) =>
        ApiOk(await _read.GetPeriodTrendAsync(periodType, anchorDate, orgUnitId, userId, periods, ct));

    [HttpGet("reports/period/users/{userId:guid}")]
    [Authorize(Policy = "Permission:task.report.view")]
    public async Task<IActionResult> GetPeriodUserDetail(Guid userId, [FromQuery] string? periodType, [FromQuery] DateTime? anchorDate, CancellationToken ct) =>
        ApiOk(await _read.GetPeriodUserDetailAsync(userId, periodType, anchorDate, ct));
}
