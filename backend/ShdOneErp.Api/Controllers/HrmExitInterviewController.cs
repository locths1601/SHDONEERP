using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.Offboarding;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// E5.3 — Phỏng vấn nghỉ việc (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md mục 6).
/// Nhân viên tự điền phiếu của chính mình (service kiểm tra chủ phiếu); HR xem / xử lý theo quyền tại pháp nhân.
/// </summary>
[Route("api/v1/hrm")]
[Authorize]
public class HrmExitInterviewController : ApiControllerBase
{
    private readonly IExitInterviewService _service;
    private readonly IExitInterviewSetupService _setup;

    public HrmExitInterviewController(IExitInterviewService service, IExitInterviewSetupService setup)
    {
        _service = service;
        _setup = setup;
    }

    // ------------------------------------------------------------------ Nhân viên tự điền

    [HttpGet("me/exit-interviews")]
    public async Task<IActionResult> GetMine(CancellationToken ct) => FromResult(await _service.GetMineAsync(ct));

    [HttpGet("me/exit-interviews/{id:guid}")]
    public async Task<IActionResult> GetMy([FromRoute] Guid id, CancellationToken ct) => FromResult(await _service.GetMyAsync(id, ct));

    [HttpPost("me/exit-interviews/{id:guid}/submit")]
    public async Task<IActionResult> Submit([FromRoute] Guid id, [FromBody] SubmitExitInterviewRequest request, CancellationToken ct)
        => FromResult(await _service.SubmitAsync(id, request, ct));

    [HttpPost("me/exit-interviews/{id:guid}/decline")]
    public async Task<IActionResult> Decline([FromRoute] Guid id, [FromBody] ExitInterviewReasonRequest request, CancellationToken ct)
        => FromResult(await _service.DeclineAsync(id, request, ct));

    // ------------------------------------------------------------------ HR

    [HttpGet("exit-interviews")]
    [Authorize(Policy = "Permission:hrm.exit_interview.view")]
    public async Task<IActionResult> List([FromQuery] ExitInterviewListQuery query, CancellationToken ct) => FromResult(await _service.ListAsync(query, ct));

    [HttpGet("exit-interviews/report")]
    [Authorize(Policy = "Permission:hrm.exit_interview.view")]
    public async Task<IActionResult> Report([FromQuery] ExitInterviewReportQuery query, CancellationToken ct) => FromResult(await _service.ReportAsync(query, ct));

    [HttpGet("exit-interviews/{id:guid}")]
    [Authorize(Policy = "Permission:hrm.exit_interview.view")]
    public async Task<IActionResult> Get([FromRoute] Guid id, CancellationToken ct) => FromResult(await _service.GetAsync(id, ct));

    [HttpPost("exit-interviews/{id:guid}/remind")]
    [Authorize(Policy = "Permission:hrm.exit_interview.conduct")]
    public async Task<IActionResult> Remind([FromRoute] Guid id, CancellationToken ct) => FromResult(await _service.RemindAsync(id, ct));

    [HttpPost("exit-interviews/{id:guid}/extend")]
    [Authorize(Policy = "Permission:hrm.exit_interview.conduct")]
    public async Task<IActionResult> Extend([FromRoute] Guid id, [FromBody] ExtendExitInterviewRequest request, CancellationToken ct)
        => FromResult(await _service.ExtendAsync(id, request, ct));

    [HttpPost("exit-interviews/{id:guid}/waive")]
    [Authorize(Policy = "Permission:hrm.exit_interview.conduct")]
    public async Task<IActionResult> Waive([FromRoute] Guid id, [FromBody] ExitInterviewReasonRequest request, CancellationToken ct)
        => FromResult(await _service.WaiveAsync(id, request, ct));

    [HttpPost("exit-interviews/{id:guid}/complete")]
    [Authorize(Policy = "Permission:hrm.exit_interview.conduct")]
    public async Task<IActionResult> Complete([FromRoute] Guid id, [FromBody] ExitInterviewNoteRequest request, CancellationToken ct)
        => FromResult(await _service.CompleteAsync(id, request, ct));

    [HttpPut("exit-interviews/{id:guid}/note")]
    [Authorize(Policy = "Permission:hrm.exit_interview.conduct")]
    public async Task<IActionResult> SaveNote([FromRoute] Guid id, [FromBody] ExitInterviewNoteRequest request, CancellationToken ct)
        => FromResult(await _service.SaveNoteAsync(id, request, ct));

    // ------------------------------------------------------------------ Thiết lập mẫu / chỉ tiêu

    [HttpGet("exit-interview-setup/templates")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> Templates(CancellationToken ct) => FromResult(await _setup.GetTemplatesAsync(ct));

    [HttpPost("exit-interview-setup/templates")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> CreateTemplate([FromBody] SaveExitInterviewTemplateRequest request, CancellationToken ct)
        => FromResult(await _setup.SaveTemplateAsync(null, request, ct));

    [HttpPut("exit-interview-setup/templates/{id:guid}")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> UpdateTemplate([FromRoute] Guid id, [FromBody] SaveExitInterviewTemplateRequest request, CancellationToken ct)
        => FromResult(await _setup.SaveTemplateAsync(id, request, ct));

    [HttpGet("exit-interview-setup/metrics")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> Metrics(CancellationToken ct) => FromResult(await _setup.GetMetricsAsync(ct));

    [HttpPost("exit-interview-setup/metrics")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> CreateMetric([FromBody] SaveExitInterviewMetricRequest request, CancellationToken ct)
        => FromResult(await _setup.SaveMetricAsync(null, request, ct));

    [HttpPut("exit-interview-setup/metrics/{id:guid}")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> UpdateMetric([FromRoute] Guid id, [FromBody] SaveExitInterviewMetricRequest request, CancellationToken ct)
        => FromResult(await _setup.SaveMetricAsync(id, request, ct));

    [HttpGet("exit-interview-setup/catalogs")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> Catalogs(CancellationToken ct) => FromResult(await _setup.GetChoiceCatalogsAsync(ct));
}
