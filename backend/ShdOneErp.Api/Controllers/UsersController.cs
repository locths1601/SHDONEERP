using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Identity.Accounts;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Quản trị tài khoản người dùng. Policy ở đây là cổng thứ nhất; service kiểm tiếp quyền phạm vi Global,
/// quy tắc admin và chống tự khóa (thiết kế 2026-11-27 §5.3).
/// </summary>
[Route("api/v1/identity/users")]
[Authorize]
public class UsersController : ApiControllerBase
{
    private readonly IUserAccountReadService _read;
    private readonly IUserAccountWriteService _write;

    public UsersController(IUserAccountReadService read, IUserAccountWriteService write)
    {
        _read = read;
        _write = write;
    }

    [HttpGet]
    [Authorize(Policy = "Permission:identity.user.view")]
    public async Task<IActionResult> GetPaged([FromQuery] UserAccountFilterQuery query, CancellationToken ct) =>
        ApiOk(await _read.GetPagedAsync(query, ct));

    [HttpGet("lookup")]
    public async Task<IActionResult> Lookup([FromQuery] string? q, [FromQuery] int top = 20, CancellationToken ct = default) =>
        ApiOk(await _read.LookupAsync(q, top, ct));

    [HttpGet("bulk-candidates")]
    [Authorize(Policy = "Permission:identity.user.create")]
    public async Task<IActionResult> GetBulkCandidates([FromQuery] BulkCandidateQuery query, CancellationToken ct) =>
        ApiOk(await _read.GetBulkCandidatesAsync(query, ct));

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:identity.user.view")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var user = await _read.GetByIdAsync(id, ct);
        return user is null ? ApiError("NOT_FOUND", "Không tìm thấy tài khoản.", StatusCodes.Status404NotFound) : ApiOk(user);
    }

    [HttpPost]
    [Authorize(Policy = "Permission:identity.user.create")]
    public async Task<IActionResult> Create([FromBody] CreateUserAccountRequest request, CancellationToken ct)
    {
        var result = await _write.CreateAsync(request, ct);
        return result.Success
            ? ApiCreated($"/api/v1/identity/users/{result.Data!.UserId}", result.Data, result.Message)
            : FromResult(result);
    }

    [HttpPost("bulk-create")]
    [Authorize(Policy = "Permission:identity.user.create")]
    public async Task<IActionResult> BulkCreate([FromBody] BulkCreateAccountsRequest request, CancellationToken ct) =>
        FromResult(await _write.BulkCreateAsync(request, ct));

    [HttpPut("{id:guid}")]
    [Authorize(Policy = "Permission:identity.user.edit")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateUserAccountRequest request, CancellationToken ct) =>
        FromResult(await _write.UpdateAsync(id, request, ct));

    [HttpPut("{id:guid}/employee-links")]
    [Authorize(Policy = "Permission:identity.user.edit")]
    public async Task<IActionResult> SetEmployeeLinks(Guid id, [FromBody] SetEmployeeLinksRequest request, CancellationToken ct) =>
        FromResult(await _write.SetEmployeeLinksAsync(id, request, ct));

    [HttpPost("{id:guid}/lock")]
    [Authorize(Policy = "Permission:identity.user.manage")]
    public async Task<IActionResult> Lock(Guid id, [FromBody] LockUserRequest request, CancellationToken ct) =>
        FromResult(await _write.LockAsync(id, request, ct));

    [HttpPost("{id:guid}/unlock")]
    [Authorize(Policy = "Permission:identity.user.manage")]
    public async Task<IActionResult> Unlock(Guid id, CancellationToken ct) =>
        FromResult(await _write.UnlockAsync(id, ct));

    [HttpPost("{id:guid}/reset-password")]
    [Authorize(Policy = "Permission:identity.user.manage")]
    public async Task<IActionResult> ResetPassword(Guid id, CancellationToken ct) =>
        FromResult(await _write.ResetPasswordAsync(id, ct));

    /// <summary>Gỡ liên kết đăng nhập Microsoft / Google của tài khoản (đợt 3 SSO).</summary>
    [HttpDelete("{id:guid}/external-logins/{externalLoginId:guid}")]
    [Authorize(Policy = "Permission:identity.user.manage")]
    public async Task<IActionResult> RemoveExternalLogin(Guid id, Guid externalLoginId, CancellationToken ct) =>
        FromResult(await _write.RemoveExternalLoginAsync(id, externalLoginId, ct));
}
