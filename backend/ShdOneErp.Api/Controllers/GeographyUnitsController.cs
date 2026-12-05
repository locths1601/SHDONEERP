using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;
using ShdOneErp.Application.Modules.SystemGeography.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Quản lý đơn vị địa lý phân cấp (cấp quốc gia và các cấp đơn vị hành chính).
/// Lịch sử tên được giữ theo phiên bản hiệu lực, không sửa dòng cũ (AC02).
/// </summary>
[Route("api/v1/system/geography/units")]
[Authorize]
public class GeographyUnitsController : ApiControllerBase
{
    private readonly IGeographyReadService _readService;
    private readonly IGeographyWriteService _writeService;

    public GeographyUnitsController(
        IGeographyReadService readService,
        IGeographyWriteService writeService)
    {
        _readService = readService;
        _writeService = writeService;
    }

    [HttpGet]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetPaged([FromQuery] GeographyUnitFilterQuery query, CancellationToken cancellationToken)
    {
        var result = await _readService.GetUnitsPagedAsync(query, cancellationToken);
        return ApiOk(result);
    }

    [HttpGet("tree")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetTree(
        [FromQuery] Guid? countryId,
        [FromQuery] DateTime? asOf,
        CancellationToken cancellationToken)
    {
        var result = await _readService.GetTreeAsync(countryId, asOf, cancellationToken);
        return ApiOk(result);
    }

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetById([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        var unit = await _readService.GetUnitByIdAsync(id, cancellationToken);
        if (unit is null)
            return ApiError("NOT_FOUND", "Không tìm thấy đơn vị địa lý.", StatusCodes.Status404NotFound);

        return ApiOk(unit);
    }

    /// <summary>
    /// AC01: truy vấn đơn vị con trực tiếp của một đơn vị (kể cả quốc gia) theo thời điểm hiệu lực.
    /// </summary>
    [HttpGet("{id:guid}/children")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetChildren(
        [FromRoute] Guid id,
        [FromQuery] DateTime? asOf,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 100,
        CancellationToken cancellationToken = default)
    {
        var result = await _readService.GetChildrenAsync(null, id, asOf, page, pageSize, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>
    /// AC01: truy vấn toàn bộ đơn vị thuộc một quốc gia theo thời điểm hiệu lực.
    /// </summary>
    [HttpGet("by-country/{countryId:guid}")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetByCountry(
        [FromRoute] Guid countryId,
        [FromQuery] DateTime? asOf,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 100,
        CancellationToken cancellationToken = default)
    {
        var result = await _readService.GetChildrenAsync(countryId, null, asOf, page, pageSize, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>
    /// AC02: lịch sử các phiên bản hiệu lực của đơn vị (đổi tên / sáp nhập).
    /// </summary>
    [HttpGet("{id:guid}/history")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetHistory(
        [FromRoute] Guid id,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var result = await _readService.GetHistoryAsync(id, page, pageSize, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>
    /// Giải quyết tên của đơn vị tại một thời điểm => giữ được ngữ cảnh địa chỉ lịch sử.
    /// </summary>
    [HttpGet("{id:guid}/resolve")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> ResolveAsOf(
        [FromRoute] Guid id,
        [FromQuery] DateTime? asOf,
        CancellationToken cancellationToken)
    {
        var result = await _readService.ResolveAsOfAsync(id, asOf, cancellationToken);
        if (result is null)
            return ApiError("NOT_FOUND", "Không tìm thấy đơn vị địa lý.", StatusCodes.Status404NotFound);

        return ApiOk(result);
    }

    [HttpPost]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Create([FromBody] CreateGeographyUnitRequest request, CancellationToken cancellationToken)
    {
        var result = await _writeService.CreateUnitAsync(request, cancellationToken);
        if (result.Success)
            return ApiCreated($"/api/v1/system/geography/units/{result.Data}", result.Data, result.Message);

        return FromResult(result);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Update(
        [FromRoute] Guid id,
        [FromBody] UpdateGeographyUnitRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.UpdateUnitAsync(id, request, cancellationToken);
        return FromResult(result);
    }

    /// <summary>
    /// Sáp nhập đơn vị: không xóa bản ghi gốc, chỉ đóng version hiện hành và tạo version mới (AC02).
    /// </summary>
    [HttpPost("{id:guid}/merge")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Merge(
        [FromRoute] Guid id,
        [FromBody] MergeGeographyUnitRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.MergeUnitAsync(id, request, cancellationToken);
        return FromResult(result);
    }

    [HttpPut("{id:guid}/activate")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Activate(
        [FromRoute] Guid id,
        [FromBody] ChangeGeographyUnitStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.ActivateUnitAsync(id, request, cancellationToken);
        return FromResult(result);
    }

    [HttpPut("{id:guid}/deactivate")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Deactivate(
        [FromRoute] Guid id,
        [FromBody] ChangeGeographyUnitStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.DeactivateUnitAsync(id, request, cancellationToken);
        return FromResult(result);
    }
}
