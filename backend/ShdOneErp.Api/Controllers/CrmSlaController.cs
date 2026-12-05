using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Api.Controllers;

/// <summary>CRM Phase B — B2 (FEAT-15): SLA phản hồi lead, nhóm phân bổ vòng tròn, báo cáo vi phạm (SCR-CRM-13).</summary>
[ApiController]
[Authorize]
[Route("api/v1/crm")]
public class CrmSlaController : ApiControllerBase
{
    private readonly ICrmSlaReadService _read;
    private readonly ICrmSlaAdminService _admin;

    public CrmSlaController(ICrmSlaReadService read, ICrmSlaAdminService admin)
    {
        _read = read;
        _admin = admin;
    }

    /// <summary>Dải SLA trên trang lead (lead xem được — lọc trong SP).</summary>
    [HttpGet("leads/{leadId:guid}/sla")]
    public async Task<IActionResult> LeadSla(Guid leadId, CancellationToken ct) => FromResult(await _admin.GetLeadSlaAsync(leadId, ct));

    [HttpGet("sla/policies")]
    [Authorize(Policy = "Permission:" + CrmSlaPermissions.View)]
    public async Task<IActionResult> Policies(CancellationToken ct) => ApiOk(await _read.GetPoliciesAsync(ct));

    [HttpPut("sla/policies")]
    [Authorize(Policy = "Permission:" + CrmSlaPermissions.Manage)]
    public async Task<IActionResult> SavePolicy([FromBody] CrmSlaPolicyDto request, CancellationToken ct) =>
        FromResult(await _admin.SavePolicyAsync(request, ct));

    [HttpGet("sla/pools")]
    [Authorize(Policy = "Permission:" + CrmSlaPermissions.View)]
    public async Task<IActionResult> Pools([FromQuery] Guid? businessUnitId, CancellationToken ct) => ApiOk(await _read.GetPoolsAsync(businessUnitId, ct));

    [HttpGet("sla/pools/{id:guid}")]
    [Authorize(Policy = "Permission:" + CrmSlaPermissions.View)]
    public async Task<IActionResult> Pool(Guid id, CancellationToken ct)
    {
        var pool = await _read.GetPoolAsync(id, ct);
        return pool is null ? ApiError("NOT_FOUND", "Không tìm thấy nhóm phân bổ.", StatusCodes.Status404NotFound) : ApiOk(pool);
    }

    [HttpPost("sla/pools")]
    [Authorize(Policy = "Permission:" + CrmSlaPermissions.Manage)]
    public async Task<IActionResult> CreatePool([FromBody] CrmAssignmentPoolDto request, CancellationToken ct)
    {
        var r = await _admin.SavePoolAsync(null, request, ct);
        return r.Success ? ApiOk(await _read.GetPoolAsync(r.Data, ct), r.Message) : FromResult(r);
    }

    [HttpPut("sla/pools/{id:guid}")]
    [Authorize(Policy = "Permission:" + CrmSlaPermissions.Manage)]
    public async Task<IActionResult> UpdatePool(Guid id, [FromBody] CrmAssignmentPoolDto request, CancellationToken ct)
    {
        var r = await _admin.SavePoolAsync(id, request, ct);
        return r.Success ? ApiOk(await _read.GetPoolAsync(id, ct), r.Message) : FromResult(r);
    }

    [HttpGet("sla/violations")]
    [Authorize(Policy = "Permission:" + CrmSlaPermissions.View)]
    public async Task<IActionResult> Violations([FromQuery] CrmSlaViolationReportQuery query, CancellationToken ct) =>
        ApiOk(await _read.GetViolationReportAsync(query, ct));
}
