using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.Accounts;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Thẻ liên hệ nhanh: mọi người trong SHD đã đăng nhập (không cần quyền HRM) — chỉ thông tin công việc.
/// SP fail-closed khi tài khoản xem không còn hoạt động.
/// </summary>
[Route("api/v1/hrm/contact-cards")]
[Authorize]
public class EmployeeContactCardController : ApiControllerBase
{
    private readonly IEmployeeContactCardService _service;

    public EmployeeContactCardController(IEmployeeContactCardService service) => _service = service;

    [HttpGet("employees/{employeeId:guid}")]
    public async Task<IActionResult> ByEmployee(Guid employeeId, CancellationToken ct) => FromResult(await _service.GetByEmployeeAsync(employeeId, ct));

    [HttpGet("users/{userId:guid}")]
    public async Task<IActionResult> ByUser(Guid userId, CancellationToken ct) => FromResult(await _service.GetByUserAsync(userId, ct));
}
