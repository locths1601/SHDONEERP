using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.Actions;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Ghi nhận thay đổi quá trình công tác qua quyết định nhân sự (HRM-EMP-001 E2).
/// Quyền theo pháp nhân (lập / duyệt / đính chính) được kiểm tra ở service.
/// </summary>
[Route("api/v1/hrm")]
[Authorize]
public class HrActionsController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:hrm.employee.view";
    private const string CreatePolicy = "Permission:hrm.action.create";
    private const string ApprovePolicy = "Permission:hrm.action.approve";
    private const string ImportPolicy = "Permission:hrm.action.import";
    private const string ExportPolicy = "Permission:hrm.action.export";

    private readonly IHrActionService _service;
    private readonly IHrActionBulkService _bulkService;

    public HrActionsController(IHrActionService service, IHrActionBulkService bulkService)
    {
        _service = service;
        _bulkService = bulkService;
    }

    /// <summary>Thông tin hiện tại + loại thay đổi dùng được cho nhân sự (cột "Hiện tại" của màn Ghi nhận thay đổi).</summary>
    [HttpGet("employees/{employeeId:guid}/actions/context")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> GetContext([FromRoute] Guid employeeId, [FromQuery] Guid? employmentId, CancellationToken ct)
        => FromResult(await _service.GetContextAsync(employeeId, employmentId, ct));

    [HttpGet("employees/{employeeId:guid}/timeline")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetTimeline([FromRoute] Guid employeeId, CancellationToken ct)
        => FromResult(await _service.GetTimelineAsync(employeeId, ct));

    [HttpPost("employees/{employeeId:guid}/actions")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> Create([FromRoute] Guid employeeId, [FromBody] CreateHrActionRequest request, CancellationToken ct)
    {
        var result = await _service.CreateAsync(employeeId, request, ct);
        return result.Success ? ApiCreated($"/api/v1/hrm/actions/{result.Data!.Id}", result.Data, result.Message) : FromResult(result);
    }

    /// <summary>Quyết định chờ duyệt mà người dùng duyệt được (hoặc do họ lập).</summary>
    [HttpGet("actions/pending")]
    public async Task<IActionResult> GetPending([FromQuery] Guid? legalEntityId, CancellationToken ct)
        => ApiOk(await _service.GetPendingAsync(legalEntityId, ct));

    [HttpPost("actions/{id:guid}/approve")]
    public async Task<IActionResult> Approve([FromRoute] Guid id, [FromBody] DecideHrActionRequest request, CancellationToken ct)
        => FromResult(await _service.ApproveAsync(id, request, ct));

    [HttpPost("actions/{id:guid}/reject")]
    public async Task<IActionResult> Reject([FromRoute] Guid id, [FromBody] DecideHrActionRequest request, CancellationToken ct)
        => FromResult(await _service.RejectAsync(id, request, ct));

    /// <summary>Chờ duyệt: rút lại. Đã áp dụng: hủy thay đổi (trong ngày, là thay đổi mới nhất).</summary>
    [HttpPost("actions/{id:guid}/cancel")]
    public async Task<IActionResult> Cancel([FromRoute] Guid id, [FromBody] DecideHrActionRequest request, CancellationToken ct)
        => FromResult(await _service.CancelAsync(id, request, ct));

    [HttpPost("actions/{id:guid}/correct")]
    [Authorize(Policy = "Permission:hrm.action.correct")]
    public async Task<IActionResult> Correct([FromRoute] Guid id, [FromBody] CorrectHrActionRequest request, CancellationToken ct)
        => FromResult(await _service.CorrectAsync(id, request, ct));

    // =================================================================================
    // Phương án 3: Quá trình công tác tập trung, Biến động hàng loạt, Tái cơ cấu & Excel
    // =================================================================================

    [HttpGet("work-history")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetWorkHistory([FromQuery] WorkHistoryQuery query, CancellationToken ct)
        => FromResult(await _bulkService.GetWorkHistoryPagedAsync(query, ct));

    [HttpGet("work-history/summary")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetWorkHistorySummary([FromQuery] Guid? legalEntityId, [FromQuery] Guid? orgUnitId, CancellationToken ct)
        => FromResult(await _bulkService.GetWorkHistorySummaryAsync(legalEntityId, orgUnitId, ct));

    [HttpGet("work-history/export")]
    [Authorize(Policy = ExportPolicy)]
    public async Task<IActionResult> ExportWorkHistory([FromQuery] WorkHistoryQuery query, CancellationToken ct)
    {
        var result = await _bulkService.ExportWorkHistoryExcelAsync(query, ct);
        if (!result.Success) return FromResult(result);
        return File(result.Data!, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            $"qua-trinh-cong-tac-{DateTime.UtcNow:yyyyMMdd}.xlsx");
    }

    /// <summary>Kịch bản biến động hàng loạt (spec P0 §1): trường bắt buộc / tùy chọn / ẩn theo SystemAction.</summary>
    [HttpGet("actions/bulk/scenarios")]
    [Authorize(Policy = CreatePolicy)]
    public IActionResult GetBulkScenarios() => ApiOk(_bulkService.GetScenarios());

    [HttpPost("actions/bulk/org-candidates")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> GetOrgRestructureCandidates([FromBody] OrgRestructureCandidatesRequest request, CancellationToken ct)
        => FromResult(await _bulkService.GetOrgRestructureCandidatesAsync(request, ct));

    [HttpPost("actions/bulk/preview")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> PreviewBulk([FromBody] BulkHrActionPreviewRequest request, CancellationToken ct)
        => FromResult(await _bulkService.PreviewAsync(request, ct));

    [HttpPost("actions/bulk")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> CreateBulk([FromBody] BulkHrActionCommitRequest request, CancellationToken ct)
        => FromResult(await _bulkService.CreateBatchAsync(request, ct));

    /// <summary>Mẫu Excel để NHẬP ma trận biến động → thuộc quyền import (Rule 40), không phải export.</summary>
    [HttpPost("actions/bulk/excel-template")]
    [Authorize(Policy = ImportPolicy)]
    public async Task<IActionResult> DownloadExcelTemplate([FromBody] ExcelTemplateRequest request, CancellationToken ct)
    {
        var result = await _bulkService.BuildExcelTemplateAsync(request, ct);
        if (!result.Success) return FromResult(result);
        return File(result.Data!, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            $"mau-bien-dong-hang-loat-{DateTime.UtcNow:yyyyMMdd}.xlsx");
    }

    [HttpPost("actions/bulk/excel-import")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(10 * 1024 * 1024)]
    public async Task<IActionResult> ParseExcelMatrix([FromForm] ExcelMatrixImportForm form, CancellationToken ct)
    {
        if (form.File == null || form.File.Length == 0)
            return ApiError("FILE_REQUIRED", "Hãy chọn tệp Excel (.xlsx / .csv).");

        // Giải mã payloadJson nằm ở service (lỗi JSON → INVALID_PAYLOAD, không âm thầm bỏ qua).
        await using var stream = form.File.OpenReadStream();
        return FromResult(await _bulkService.ParseExcelMatrixAsync(stream, form.File.FileName, form.PayloadJson, ct));
    }

    /// <summary>multipart/form-data: <c>file</c> + <c>payloadJson</c> (BulkHrActionPreviewRequest dạng JSON).</summary>
    public sealed class ExcelMatrixImportForm
    {
        public IFormFile? File { get; set; }
        public string? PayloadJson { get; set; }
    }

    [HttpGet("actions/batches")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetBatches([FromQuery] HrActionBatchQuery query, CancellationToken ct)
        => FromResult(await _bulkService.GetBatchesPagedAsync(query, ct));

    [HttpGet("actions/batches/{batchId:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetBatchDetail([FromRoute] Guid batchId, CancellationToken ct)
        => FromResult(await _bulkService.GetBatchDetailAsync(batchId, ct));

    [HttpPost("actions/batches/{batchId:guid}/approve")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> ApproveBatch([FromRoute] Guid batchId, [FromBody] BatchDecisionRequest request, CancellationToken ct)
        => FromResult(await _bulkService.ApproveBatchAsync(batchId, request, ct));

    [HttpPost("actions/batches/{batchId:guid}/reject")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> RejectBatch([FromRoute] Guid batchId, [FromBody] BatchDecisionRequest request, CancellationToken ct)
        => FromResult(await _bulkService.RejectBatchAsync(batchId, request, ct));

    [HttpPost("actions/batches/{batchId:guid}/cancel")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> CancelBatch([FromRoute] Guid batchId, [FromBody] BatchDecisionRequest request, CancellationToken ct)
        => FromResult(await _bulkService.CancelBatchAsync(batchId, request, ct));
}
