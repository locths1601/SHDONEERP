using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// CRM — Chương trình &amp; kỳ nhập học (FEAT-28). Phân quyền chi tiết ở ICrmProgramService:
/// xem = crm.program.view / crm.lead.view / crm.lead.own; quản trị chương trình = crm.program.manage Global;
/// quản trị kỳ = crm.program.manage trong khối sở hữu chương trình.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/crm")]
public class CrmProgramsController : ApiControllerBase
{
    private readonly ICrmProgramService _service;

    public CrmProgramsController(ICrmProgramService service)
    {
        _service = service;
    }

    [HttpGet("programs")]
    public async Task<IActionResult> ListPrograms([FromQuery] string? status, [FromQuery] Guid? businessUnitId, CancellationToken ct) =>
        FromResult(await _service.ListProgramsAsync(status, businessUnitId, ct));

    [HttpGet("programs/{id:guid}")]
    public async Task<IActionResult> GetProgram(Guid id, CancellationToken ct) =>
        FromResult(await _service.GetProgramAsync(id, ct));

    [HttpPost("programs")]
    public async Task<IActionResult> CreateProgram([FromBody] SaveCrmProgramRequest request, CancellationToken ct)
    {
        var result = await _service.CreateProgramAsync(request, ct);
        return result.Success
            ? ApiCreated($"/api/v1/crm/programs/{result.Data!.Id}", result.Data, "Đã tạo chương trình.")
            : FromResult(result);
    }

    [HttpPut("programs/{id:guid}")]
    public async Task<IActionResult> UpdateProgram(Guid id, [FromBody] SaveCrmProgramRequest request, CancellationToken ct) =>
        FromResult(await _service.UpdateProgramAsync(id, request, ct));

    [HttpGet("programs/{id:guid}/intakes")]
    public async Task<IActionResult> ListIntakes(Guid id, [FromQuery] bool selectableOnly, CancellationToken ct) =>
        FromResult(await _service.ListIntakesAsync(id, selectableOnly, ct));

    [HttpPost("programs/{id:guid}/intakes")]
    public async Task<IActionResult> CreateIntake(Guid id, [FromBody] SaveCrmIntakeRequest request, CancellationToken ct)
    {
        var result = await _service.CreateIntakeAsync(id, request, ct);
        return result.Success
            ? ApiCreated($"/api/v1/crm/intakes/{result.Data!.Id}", result.Data, "Đã tạo kỳ nhập học.")
            : FromCrmResult(result);
    }

    [HttpPut("intakes/{id:guid}")]
    public async Task<IActionResult> UpdateIntake(Guid id, [FromBody] SaveCrmIntakeRequest request, CancellationToken ct) =>
        FromCrmResult(await _service.UpdateIntakeAsync(id, request, ct));

    [HttpPost("intakes/{id:guid}/status")]
    public async Task<IActionResult> ChangeIntakeStatus(Guid id, [FromBody] ChangeCrmIntakeStatusRequest request, CancellationToken ct) =>
        FromCrmResult(await _service.ChangeIntakeStatusAsync(id, request, ct));

    private IActionResult FromCrmResult<T>(ShdOneErp.Application.Common.Models.Result<T> result) =>
        result.ErrorCode == "CRM_INTAKE_DUPLICATE"
            ? ApiError(result.ErrorCode, result.Message ?? "Trùng kỳ nhập học.", StatusCodes.Status409Conflict)
            : FromResult(result);
}
