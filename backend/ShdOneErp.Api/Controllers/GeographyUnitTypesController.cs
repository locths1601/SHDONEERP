using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;
using ShdOneErp.Application.Modules.SystemGeography.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Quản lý loại đơn vị hành chính (taxonomy cấp). Không hardcode 3 cấp:
/// loại cấp quốc gia là loại có ParentTypeId = NULL.
/// </summary>
[Route("api/v1/system/geography/unit-types")]
[Authorize]
public class GeographyUnitTypesController : ApiControllerBase
{
    private readonly IGeographyReadService _readService;
    private readonly IGeographyWriteService _writeService;

    public GeographyUnitTypesController(
        IGeographyReadService readService,
        IGeographyWriteService writeService)
    {
        _readService = readService;
        _writeService = writeService;
    }

    [HttpGet]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetPaged([FromQuery] GeographyUnitTypeFilterQuery query, CancellationToken cancellationToken)
    {
        var result = await _readService.GetUnitTypesPagedAsync(query, cancellationToken);
        return ApiOk(result);
    }

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetById([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        var unitType = await _readService.GetUnitTypeByIdAsync(id, cancellationToken);
        if (unitType is null)
            return ApiError("NOT_FOUND", "Không tìm thấy loại đơn vị địa lý.", StatusCodes.Status404NotFound);

        return ApiOk(unitType);
    }

    [HttpPost]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Create([FromBody] CreateGeographyUnitTypeRequest request, CancellationToken cancellationToken)
    {
        var result = await _writeService.CreateUnitTypeAsync(request, cancellationToken);
        if (result.Success)
            return ApiCreated($"/api/v1/system/geography/unit-types/{result.Data}", result.Data, result.Message);

        return FromResult(result);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Update(
        [FromRoute] Guid id,
        [FromBody] UpdateGeographyUnitTypeRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.UpdateUnitTypeAsync(id, request, cancellationToken);
        return FromResult(result);
    }

    [HttpPut("{id:guid}/activate")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Activate(
        [FromRoute] Guid id,
        [FromBody] ChangeGeographyUnitTypeStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.ActivateUnitTypeAsync(id, request, cancellationToken);
        return FromResult(result);
    }

    [HttpPut("{id:guid}/deactivate")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Deactivate(
        [FromRoute] Guid id,
        [FromBody] ChangeGeographyUnitTypeStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.DeactivateUnitTypeAsync(id, request, cancellationToken);
        return FromResult(result);
    }
}
