using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// CRM — Lead (Phase A, A1). Cổng endpoint chỉ yêu cầu đăng nhập: tư vấn viên làm việc với lead của mình qua
/// crm.lead.own (không có grant theo phạm vi), nên phạm vi và quyền chi tiết được kiểm ở ICrmLeadService và
/// fn_Crm_VisibleLeads.
/// Ingest hiện yêu cầu người dùng có crm.lead.create; webhook công khai bằng API key để sau (TBD-CRM-01).
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/crm")]
public class CrmLeadsController : ApiControllerBase
{
    private readonly ICrmLeadReadService _read;
    private readonly ICrmLeadService _write;
    private readonly IPermissionResolver _permissions;
    private readonly ICurrentUser _currentUser;

    public CrmLeadsController(ICrmLeadReadService read, ICrmLeadService write, IPermissionResolver permissions, ICurrentUser currentUser)
    {
        _read = read;
        _write = write;
        _permissions = permissions;
        _currentUser = currentUser;
    }

    [HttpGet("leads")]
    public async Task<IActionResult> GetPaged([FromQuery] CrmLeadQuery query, CancellationToken ct)
    {
        if (!await CanUseLeadsAsync(ct))
            return ApiError("FORBIDDEN", "Bạn không có quyền xem lead.", StatusCodes.Status403Forbidden);

        var page = await _read.GetPagedAsync(query, ct);
        await _write.MaskListAsync(page.Items, ct);
        return ApiOk(page);
    }

    [HttpGet("leads/{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var detail = await _read.GetByIdAsync(id, ct);
        if (detail is null)
            return ApiError("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.", StatusCodes.Status404NotFound);
        return ApiOk(await _write.DecorateAsync(detail, ct));
    }

    [HttpPost("leads")]
    public async Task<IActionResult> Create([FromBody] CreateCrmLeadRequest request, CancellationToken ct)
    {
        var result = await _write.CreateAsync(request, ct);
        return result.Success
            ? ApiCreated($"/api/v1/crm/leads/{result.Data!.Id}", result.Data, result.Message)
            : FromLeadResult(result);
    }

    [HttpPost("leads/ingest")]
    public async Task<IActionResult> Ingest([FromBody] IngestCrmLeadRequest request, CancellationToken ct)
    {
        var result = await _write.IngestAsync(request, ct);
        if (!result.Success)
            return FromLeadResult(result);
        return result.Data!.IsDuplicate
            ? ApiOk(result.Data, result.Message)
            : ApiCreated($"/api/v1/crm/leads/{result.Data.LeadId}", result.Data, result.Message);
    }

    [HttpPut("leads/{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateCrmLeadRequest request, CancellationToken ct) =>
        FromLeadResult(await _write.UpdateAsync(id, request, ct));

    [HttpPost("leads/{id:guid}/assign")]
    public async Task<IActionResult> Assign(Guid id, [FromBody] AssignCrmLeadRequest request, CancellationToken ct) =>
        FromLeadResult(await _write.AssignAsync(id, request, ct));

    [HttpPost("leads/{id:guid}/actions")]
    public async Task<IActionResult> ExecuteAction(Guid id, [FromBody] CrmLeadActionRequest request, CancellationToken ct) =>
        FromLeadResult(await _write.ExecuteActionAsync(id, request, ct));

    [HttpPost("leads/{id:guid}/consultation-logs")]
    public async Task<IActionResult> AddConsultationLog(Guid id, [FromBody] CreateConsultationLogRequest request, CancellationToken ct)
    {
        var result = await _write.AddConsultationLogAsync(id, request, ct);
        return result.Success
            ? ApiCreated($"/api/v1/crm/leads/{id}", result.Data, result.Message)
            : FromLeadResult(result);
    }

    [HttpGet("leads/assignable-users")]
    public async Task<IActionResult> GetAssignableUsers([FromQuery] Guid businessUnitId, [FromQuery] Guid? branchId, CancellationToken ct)
    {
        if (!await CanUseLeadsAsync(ct))
            return ApiError("FORBIDDEN", "Bạn không có quyền xem lead.", StatusCodes.Status403Forbidden);
        return ApiOk(await _read.GetAssignableUsersAsync(businessUnitId, branchId, ct));
    }

    [HttpGet("lost-reasons")]
    public async Task<IActionResult> GetLostReasons(CancellationToken ct)
    {
        if (!await CanUseLeadsAsync(ct))
            return ApiError("FORBIDDEN", "Bạn không có quyền xem lead.", StatusCodes.Status403Forbidden);
        return ApiOk(await _read.GetLostReasonsAsync(ct));
    }

    private async Task<bool> CanUseLeadsAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && (
            await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.LeadView, ct)
            || await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.LeadOwn, ct)));

    private IActionResult FromLeadResult<T>(Result<T> result) => result.ErrorCode switch
    {
        "DUPLICATE_LEAD" => ApiError(result.ErrorCode, result.Message ?? "Lead đã tồn tại.", StatusCodes.Status409Conflict),
        "CRM_MERGE_DIFFERENT_BU" or "CRM_MERGE_CONVERTED_NOT_SURVIVOR" or "CRM_MERGE_CONFLICT_OPEN_OPPORTUNITY"
            => ApiError(result.ErrorCode!, result.Message ?? "Không hợp nhất được.", StatusCodes.Status422UnprocessableEntity),
        "LEAD_NOT_ASSIGNED" or "INVALID_TRANSITION" or "COMMENT_REQUIRED" or "WORKFLOW_TERMINATED" or "PRIVACY_GUARDIAN_REQUIRED"
            or "PRIVACY_BRAND_REQUIRED" or "PRIVACY_NOTICE_REQUIRED" or "PRIVACY_EVIDENCE_REQUIRED" or "PRIVACY_PURPOSE_NOT_FOUND" or "PRIVACY_NOTICE_NOT_FOUND"
            => ApiError(result.ErrorCode!, result.Message ?? "Thao tác không hợp lệ.", StatusCodes.Status422UnprocessableEntity),
        _ => FromResult(result)
    };
}
