using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Identity.AccessMatrix;

namespace ShdOneErp.Api.Controllers;

/// <summary>Ma trận phân quyền: nhóm × quyền (chức năng / nghiệp vụ) và người dùng × nhóm (phạm vi dữ liệu).</summary>
[Route("api/v1/identity/access-matrix")]
[Authorize]
public class AccessMatrixController : ApiControllerBase
{
    private readonly IAccessMatrixReadService _read;
    private readonly IAccessMatrixWriteService _write;

    public AccessMatrixController(IAccessMatrixReadService read, IAccessMatrixWriteService write)
    {
        _read = read;
        _write = write;
    }

    [HttpGet]
    [Authorize(Policy = "Permission:identity.permission.view")]
    public async Task<IActionResult> Get(CancellationToken ct) => ApiOk(await _read.GetAsync(ct));

    [HttpGet("memberships")]
    [Authorize(Policy = "Permission:identity.group.view")]
    public async Task<IActionResult> GetMemberships([FromQuery] MembershipMatrixQuery query, CancellationToken ct) =>
        ApiOk(await _read.GetMembershipsAsync(query, ct));

    [HttpGet("permissions/{permissionId:guid}/holders")]
    [Authorize(Policy = "Permission:identity.permission.view")]
    public async Task<IActionResult> GetHolders(Guid permissionId, CancellationToken ct) =>
        ApiOk(await _read.GetHoldersAsync(permissionId, ct));

    [HttpPut]
    [Authorize(Policy = "Permission:identity.permission.assign")]
    public async Task<IActionResult> Save([FromBody] SaveAccessMatrixRequest request, CancellationToken ct) =>
        FromResult(await _write.SaveAsync(request, ct));
}
