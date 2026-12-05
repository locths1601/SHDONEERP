using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Party360.Duplicates;
using ShdOneErp.Domain.Entities.Party;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Kiểm tra trùng hồ sơ người dùng chung cho các module (HRM-EMP-001 mục 3) và quản trị danh mục quy tắc trùng.
/// </summary>
[Route("api/v1/party")]
[Authorize]
public class PartyDuplicatesController : ApiControllerBase
{
    private static readonly IReadOnlyDictionary<string, string> ContextPermissions = new Dictionary<string, string>
    {
        [DuplicateContexts.HrmOnboard] = "hrm.employee.create",
        [DuplicateContexts.HrmEdit] = "hrm.employee.edit",
    };

    private readonly IPartyDuplicateService _duplicates;
    private readonly IPartyDuplicateRuleService _rules;
    private readonly IPermissionResolver _permissions;
    private readonly ICurrentUser _currentUser;

    public PartyDuplicatesController(IPartyDuplicateService duplicates, IPartyDuplicateRuleService rules, IPermissionResolver permissions, ICurrentUser currentUser)
    {
        _duplicates = duplicates;
        _rules = rules;
        _permissions = permissions;
        _currentUser = currentUser;
    }

    /// <summary>Kiểm tra trùng khi đang nhập. Quyền gọi phụ thuộc ngữ cảnh (vd. tiếp nhận nhân sự cần hrm.employee.create).</summary>
    [HttpPost("duplicate-check")]
    public async Task<IActionResult> Check([FromBody] DuplicateCheckRequest request, CancellationToken ct)
    {
        if (!ContextPermissions.TryGetValue(request.Context ?? string.Empty, out var permission))
            return ApiError("INVALID_CONTEXT", "Ngữ cảnh kiểm tra trùng không hợp lệ.", StatusCodes.Status400BadRequest);
        var userId = _currentUser.UserId;
        if (!userId.HasValue || !await _permissions.HasAnyScopePermissionAsync(userId.Value, permission, ct))
            return ApiError("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.", StatusCodes.Status403Forbidden);

        return FromResult(await _duplicates.CheckAsync(request, ct));
    }

    [HttpGet("duplicate-rules")]
    [Authorize(Policy = "Permission:party.duplicate_rule.view")]
    public async Task<IActionResult> ListRules(CancellationToken ct) => ApiOk(await _rules.ListAsync(ct));

    [HttpPost("duplicate-rules")]
    [Authorize(Policy = "Permission:party.duplicate_rule.manage")]
    public async Task<IActionResult> CreateRule([FromBody] SavePartyDuplicateRuleRequest request, CancellationToken ct)
    {
        var result = await _rules.CreateAsync(request, ct);
        return result.Success ? ApiCreated($"/api/v1/party/duplicate-rules/{result.Data}", new { id = result.Data }, result.Message) : FromResult(result);
    }

    [HttpPut("duplicate-rules/{id:guid}")]
    [Authorize(Policy = "Permission:party.duplicate_rule.manage")]
    public async Task<IActionResult> UpdateRule(Guid id, [FromBody] SavePartyDuplicateRuleRequest request, CancellationToken ct)
        => FromResult(await _rules.UpdateAsync(id, request, ct));

    /// <summary>Mức áp dụng riêng cho một pháp nhân — chỉ được siết (DEC-EMP-02).</summary>
    [HttpPut("duplicate-rules/{id:guid}/override")]
    [Authorize(Policy = "Permission:party.duplicate_rule.manage")]
    public async Task<IActionResult> SetOverride(Guid id, [FromBody] SetDuplicateRuleOverrideRequest request, CancellationToken ct)
        => FromResult(await _rules.SetOverrideAsync(id, request, ct));
}
