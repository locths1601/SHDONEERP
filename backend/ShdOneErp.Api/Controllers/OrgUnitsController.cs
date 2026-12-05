using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Organization.DTOs;
using ShdOneErp.Application.Modules.Organization.Interfaces;

namespace ShdOneErp.Api.Controllers;

[Route("api/v1/organization/units")]
[Authorize]
public class OrgUnitsController : ApiControllerBase
{
    private readonly IOrgUnitReadService _readService;
    private readonly IOrgUnitWriteService _writeService;

    public OrgUnitsController(
        IOrgUnitReadService readService,
        IOrgUnitWriteService writeService)
    {
        _readService = readService;
        _writeService = writeService;
    }

    /// <summary>
    /// Lấy Cây Sơ đồ Tổ chức (Org Chart Tree) theo Pháp nhân qua Stored Procedure
    /// </summary>
    [HttpGet("tree")]
    [Authorize(Policy = "Permission:org.unit.view")]
    public async Task<IActionResult> GetTree(
        [FromQuery] Guid? legalEntityId,
        [FromQuery] bool includeInactive = false,
        CancellationToken cancellationToken = default)
    {
        var result = await _readService.GetTreeAsync(legalEntityId, includeInactive, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>
    /// Lấy danh sách Đơn vị tổ chức phục vụ Dropdown / Combobox
    /// </summary>
    [HttpGet("lookup")]
    [Authorize(Policy = "Permission:org.unit.view")]
    public async Task<IActionResult> GetLookup(
        [FromQuery] Guid? legalEntityId = null,
        [FromQuery] bool onlyActive = true,
        CancellationToken cancellationToken = default)
    {
        var result = await _readService.GetLookupAsync(legalEntityId, onlyActive, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>
    /// Lấy chi tiết Đơn vị tổ chức kèm Lịch sử phân cấp theo ID
    /// </summary>
    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:org.unit.view")]
    public async Task<IActionResult> GetById([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        var unit = await _readService.GetByIdAsync(id, cancellationToken);
        if (unit == null)
            return ApiError("NOT_FOUND", $"Không tìm thấy đơn vị tổ chức với ID '{id}'.", StatusCodes.Status404NotFound);

        return ApiOk(unit);
    }

    /// <summary>
    /// Tạo mới một Đơn vị tổ chức trong sơ đồ phân cấp Org Chart
    /// </summary>
    [HttpPost]
    [Authorize(Policy = "Permission:org.unit.manage")]
    public async Task<IActionResult> Create([FromBody] CreateOrgUnitRequest request, CancellationToken cancellationToken)
    {
        var result = await _writeService.CreateAsync(request, cancellationToken);
        if (!result.Success)
            return FromResult(result);

        return ApiCreated($"/api/v1/organization/units/{result.Data}", new { id = result.Data }, result.Message);
    }

    /// <summary>
    /// Cập nhật thông tin chi tiết một Đơn vị tổ chức (kèm Concurrency Control)
    /// </summary>
    [HttpPut("{id:guid}")]
    [Authorize(Policy = "Permission:org.unit.manage")]
    public async Task<IActionResult> Update(
        [FromRoute] Guid id,
        [FromBody] UpdateOrgUnitRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.UpdateAsync(id, request, cancellationToken);
        return FromResult(result);
    }

    /// <summary>
    /// Điều chuyển Đơn vị tổ chức sang Đơn vị cấp trên mới (Reparenting kèm kiểm soát chống vòng lặp)
    /// </summary>
    [HttpPost("{id:guid}/move")]
    [Authorize(Policy = "Permission:org.unit.manage")]
    public async Task<IActionResult> Move(
        [FromRoute] Guid id,
        [FromBody] MoveOrgUnitRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.MoveAsync(id, request, cancellationToken);
        return FromResult(result);
    }

    /// <summary>
    /// Xóa một Đơn vị tổ chức khỏi cơ cấu (chỉ khi không có đơn vị con và không có nhân sự công tác)
    /// </summary>
    [HttpDelete("{id:guid}")]
    [Authorize(Policy = "Permission:org.unit.manage")]
    public async Task<IActionResult> Delete([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        var result = await _writeService.DeleteAsync(id, cancellationToken);
        return FromResult(result);
    }
}
