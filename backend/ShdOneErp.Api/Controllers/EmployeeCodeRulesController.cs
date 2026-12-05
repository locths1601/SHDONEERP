using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.Services;

namespace ShdOneErp.Api.Controllers;

/// <summary>Công thức sinh mã nhân viên (HRM-EMP-001 mục 4.4, DEC-EMP-01). Quyền theo phạm vi kiểm tra ở service.</summary>
[Route("api/v1/hrm/employee-code")]
[Authorize]
public class EmployeeCodeRulesController : ApiControllerBase
{
    private readonly IEmployeeCodeService _service;

    public EmployeeCodeRulesController(IEmployeeCodeService service)
    {
        _service = service;
    }

    /// <summary>Mã dự kiến cho màn tiếp nhận (không cấp số). Cần quyền tiếp nhận nhân sự.</summary>
    [HttpGet("preview")]
    [Authorize(Policy = "Permission:hrm.employee.create")]
    public async Task<IActionResult> Preview([FromQuery] Guid? legalEntityId, [FromQuery] Guid? branchId, [FromQuery] DateTime? hireDate, CancellationToken ct)
        => ApiOk(await _service.PreviewAsync(legalEntityId, branchId, hireDate, null, ct));

    [HttpGet("rules")]
    [Authorize(Policy = "Permission:hrm.setup_catalog.view")]
    public async Task<IActionResult> ListRules(CancellationToken ct) => ApiOk(await _service.ListRulesAsync(ct));

    /// <summary>Xem trước 3 mã kế tiếp của một công thức đã lưu.</summary>
    [HttpGet("rules/{id:guid}/preview")]
    [Authorize(Policy = "Permission:hrm.setup_catalog.view")]
    public async Task<IActionResult> PreviewRule(Guid id, [FromQuery] Guid? legalEntityId, [FromQuery] DateTime? hireDate, CancellationToken ct)
        => ApiOk(await _service.PreviewAsync(legalEntityId, null, hireDate, id, ct));

    [HttpPost("rules")]
    [Authorize(Policy = "Permission:hrm.setup_catalog.manage")]
    public async Task<IActionResult> CreateRule([FromBody] SaveEmployeeCodeRuleRequest request, CancellationToken ct)
    {
        var result = await _service.CreateRuleAsync(request, ct);
        return result.Success ? ApiCreated($"/api/v1/hrm/employee-code/rules/{result.Data}", new { id = result.Data }, result.Message) : FromResult(result);
    }

    [HttpPut("rules/{id:guid}")]
    [Authorize(Policy = "Permission:hrm.setup_catalog.manage")]
    public async Task<IActionResult> UpdateRule(Guid id, [FromBody] SaveEmployeeCodeRuleRequest request, CancellationToken ct)
        => FromResult(await _service.UpdateRuleAsync(id, request, ct));
}
