using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.Accounts;
using ShdOneErp.Application.Modules.Identity.Accounts;

namespace ShdOneErp.Api.Controllers;

/// <summary>Tài khoản đăng nhập + email công việc của một hồ sơ nhân sự (phạm vi pháp nhân kiểm ở service).</summary>
[Route("api/v1/hrm/employees/{id:guid}")]
[Authorize]
public class EmployeeAccountController : ApiControllerBase
{
    private readonly IEmployeeAccountService _service;

    public EmployeeAccountController(IEmployeeAccountService service) => _service = service;

    [HttpGet("account")]
    [Authorize(Policy = "Permission:hrm.employee.view")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct) => FromResult(await _service.GetAsync(id, ct));

    [HttpPut("work-email")]
    [Authorize(Policy = "Permission:hrm.employee.edit")]
    public async Task<IActionResult> SetWorkEmail(Guid id, [FromBody] SetWorkEmailRequest request, CancellationToken ct) =>
        FromResult(await _service.SetWorkEmailAsync(id, request, ct));

    [HttpPut("work-phone")]
    [Authorize(Policy = "Permission:hrm.employee.edit")]
    public async Task<IActionResult> SetWorkPhone(Guid id, [FromBody] SetWorkPhoneRequest request, CancellationToken ct) =>
        FromResult(await _service.SetWorkPhoneAsync(id, request, ct));
}
