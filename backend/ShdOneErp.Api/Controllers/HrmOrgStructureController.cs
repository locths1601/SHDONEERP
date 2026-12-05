using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Chức vụ theo bộ phận, bộ chức vụ mẫu, thang cấp bậc (HRM-SETUP-001 / S3).
/// Đọc: <c>hrm.setup_catalog.view</c> (hoặc quyền tạo / sửa nhân sự để chọn khi phân công).
/// Ghi: <c>hrm.setup.position</c> / <c>hrm.setup.grade</c>, phạm vi kiểm tra ở service.
/// </summary>
[Route("api/v1/hrm/org-structure")]
[Authorize]
public class HrmOrgStructureController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:hrm.setup_catalog.view";
    private const string PositionPolicy = "Permission:hrm.setup.position";
    private const string GradePolicy = "Permission:hrm.setup.grade";
    private const string SalaryViewPermission = "hrm.compensation.view";

    /// <summary>Người tiếp nhận / ghi nhận thay đổi cần đọc danh sách chức vụ, thang bậc dù không có quyền xem màn thiết lập.</summary>
    private static readonly string[] PickerPermissions = { "hrm.setup_catalog.view", "hrm.employee.create", "hrm.employee.edit" };

    private readonly IHrmOrgStructureReadService _readService;
    private readonly IHrmOrgStructureWriteService _writeService;
    private readonly IAssignmentCatalogResolver _resolver;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public HrmOrgStructureController(
        IHrmOrgStructureReadService readService,
        IHrmOrgStructureWriteService writeService,
        IAssignmentCatalogResolver resolver,
        ICurrentUser currentUser,
        IPermissionResolver permissionResolver)
    {
        _readService = readService;
        _writeService = writeService;
        _resolver = resolver;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    // ---------------------------------------------------------------- Chức vụ theo bộ phận

    [HttpGet("positions")]
    public async Task<IActionResult> GetPositions([FromQuery] OrgUnitPositionListQuery query, CancellationToken ct)
    {
        if (!await CanPickAsync(ct)) return PickForbidden();
        return ApiOk(await _readService.GetPositionsAsync(query, ct));
    }

    [HttpGet("positions/{id:guid}/suggested-manager")]
    public async Task<IActionResult> GetSuggestedManager([FromRoute] Guid id, [FromQuery] DateTime? asOfDate, [FromQuery] Guid? excludeEmployeeId, CancellationToken ct)
    {
        if (!await CanPickAsync(ct)) return PickForbidden();
        return ApiOk(await _resolver.SuggestManagerAsync(id, asOfDate ?? DateTime.UtcNow.Date, excludeEmployeeId, ct));
    }

    [HttpPost("positions")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> CreatePosition([FromBody] CreateOrgUnitPositionRequest request, CancellationToken ct)
        => Created("positions", await _writeService.CreatePositionAsync(request, ct));

    [HttpPut("positions/{id:guid}")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> UpdatePosition([FromRoute] Guid id, [FromBody] UpdateOrgUnitPositionRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdatePositionAsync(id, request, ct));

    [HttpPost("positions/{id:guid}/activate")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> ActivatePosition([FromRoute] Guid id, [FromBody] ChangeOrgStructureStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangePositionStatusAsync(id, true, request, ct));

    [HttpPost("positions/{id:guid}/deactivate")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> DeactivatePosition([FromRoute] Guid id, [FromBody] ChangeOrgStructureStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangePositionStatusAsync(id, false, request, ct));

    [HttpPost("org-units/{orgUnitId:guid}/positions/generate")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> GeneratePositions([FromRoute] Guid orgUnitId, CancellationToken ct)
        => FromResult(await _writeService.GeneratePositionsFromTemplateAsync(orgUnitId, ct));

    // ---------------------------------------------------------------- Bộ chức vụ mẫu

    [HttpGet("position-templates")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPositionTemplates([FromQuery] bool includeInactive, CancellationToken ct)
        => ApiOk(await _readService.GetPositionTemplatesAsync(includeInactive, ct));

    [HttpPost("position-templates")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> CreatePositionTemplate([FromBody] CreatePositionTemplateRequest request, CancellationToken ct)
        => Created("position-templates", await _writeService.CreatePositionTemplateAsync(request, ct));

    [HttpPut("position-templates/{id:guid}")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> UpdatePositionTemplate([FromRoute] Guid id, [FromBody] UpdatePositionTemplateRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdatePositionTemplateAsync(id, request, ct));

    [HttpPost("position-templates/{id:guid}/activate")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> ActivatePositionTemplate([FromRoute] Guid id, [FromBody] ChangeOrgStructureStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangePositionTemplateStatusAsync(id, true, request, ct));

    [HttpPost("position-templates/{id:guid}/deactivate")]
    [Authorize(Policy = PositionPolicy)]
    public async Task<IActionResult> DeactivatePositionTemplate([FromRoute] Guid id, [FromBody] ChangeOrgStructureStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangePositionTemplateStatusAsync(id, false, request, ct));

    // ---------------------------------------------------------------- Thang cấp bậc

    [HttpGet("grade-scales")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetGradeScales([FromQuery] bool includeInactive, CancellationToken ct)
        => ApiOk(await _readService.GetGradeScalesAsync(includeInactive, ct));

    [HttpGet("grade-scales/{id:guid}/grades")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetGrades([FromRoute] Guid id, [FromQuery] bool includeInactive, CancellationToken ct)
        => ApiOk(await _readService.GetGradesAsync(id, includeInactive, await CanViewSalaryAsync(ct), ct));

    [HttpGet("org-units/{orgUnitId:guid}/grade-scale")]
    public async Task<IActionResult> ResolveGradeScale([FromRoute] Guid orgUnitId, CancellationToken ct)
    {
        if (!await CanPickAsync(ct)) return PickForbidden();
        return ApiOk(await _readService.ResolveGradeScaleAsync(orgUnitId, await CanViewSalaryAsync(ct), ct));
    }

    [HttpPost("grade-scales")]
    [Authorize(Policy = GradePolicy)]
    public async Task<IActionResult> CreateGradeScale([FromBody] CreateGradeScaleRequest request, CancellationToken ct)
        => Created("grade-scales", await _writeService.CreateGradeScaleAsync(request, ct));

    [HttpPut("grade-scales/{id:guid}")]
    [Authorize(Policy = GradePolicy)]
    public async Task<IActionResult> UpdateGradeScale([FromRoute] Guid id, [FromBody] UpdateGradeScaleRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateGradeScaleAsync(id, request, ct));

    [HttpPost("grade-scales/{id:guid}/activate")]
    [Authorize(Policy = GradePolicy)]
    public async Task<IActionResult> ActivateGradeScale([FromRoute] Guid id, [FromBody] ChangeOrgStructureStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangeGradeScaleStatusAsync(id, true, request, ct));

    [HttpPost("grade-scales/{id:guid}/deactivate")]
    [Authorize(Policy = GradePolicy)]
    public async Task<IActionResult> DeactivateGradeScale([FromRoute] Guid id, [FromBody] ChangeOrgStructureStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangeGradeScaleStatusAsync(id, false, request, ct));

    [HttpPost("grade-scales/{id:guid}/grades")]
    [Authorize(Policy = GradePolicy)]
    public async Task<IActionResult> CreateGrade([FromRoute] Guid id, [FromBody] CreateGradeRequest request, CancellationToken ct)
        => Created("grades", await _writeService.CreateGradeAsync(id, request, ct));

    [HttpPut("grades/{id:guid}")]
    [Authorize(Policy = GradePolicy)]
    public async Task<IActionResult> UpdateGrade([FromRoute] Guid id, [FromBody] UpdateGradeRequest request, CancellationToken ct)
        => FromResult(await _writeService.UpdateGradeAsync(id, request, ct));

    [HttpPost("grades/{id:guid}/activate")]
    [Authorize(Policy = GradePolicy)]
    public async Task<IActionResult> ActivateGrade([FromRoute] Guid id, [FromBody] ChangeOrgStructureStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangeGradeStatusAsync(id, true, request, ct));

    [HttpPost("grades/{id:guid}/deactivate")]
    [Authorize(Policy = GradePolicy)]
    public async Task<IActionResult> DeactivateGrade([FromRoute] Guid id, [FromBody] ChangeOrgStructureStatusRequest request, CancellationToken ct)
        => FromResult(await _writeService.ChangeGradeStatusAsync(id, false, request, ct));

    // ---------------------------------------------------------------- Helpers

    private async Task<bool> CanPickAsync(CancellationToken ct)
    {
        if (!_currentUser.UserId.HasValue) return false;
        foreach (var permission in PickerPermissions)
        {
            if (await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, permission, ct)) return true;
        }
        return false;
    }

    private IActionResult PickForbidden()
        => ApiError("FORBIDDEN", "Bạn cần quyền xem danh mục nhân sự hoặc quyền tạo / sửa hồ sơ nhân sự.", StatusCodes.Status403Forbidden);

    private async Task<bool> CanViewSalaryAsync(CancellationToken ct)
        => _currentUser.UserId.HasValue && await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, SalaryViewPermission, ct);

    private IActionResult Created(string resource, Result<Guid> result)
        => result.Success
            ? ApiCreated($"/api/v1/hrm/org-structure/{resource}/{result.Data}", new { id = result.Data }, result.Message)
            : FromResult(result);
}
