using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;
using ShdOneErp.Application.Modules.SystemGeography.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Quản lý nguồn dữ liệu địa lý (PO-005). Nguồn là đơn vị được gắn vào từng phiên bản địa lý.
/// </summary>
[Route("api/v1/system/geography/sources")]
[Authorize]
public class GeographySourcesController : ApiControllerBase
{
    private readonly IGeographyReadService _readService;
    private readonly IGeographyWriteService _writeService;

    public GeographySourcesController(
        IGeographyReadService readService,
        IGeographyWriteService writeService)
    {
        _readService = readService;
        _writeService = writeService;
    }

    [HttpGet]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetPaged([FromQuery] GeographySourceFilterQuery query, CancellationToken cancellationToken)
    {
        var result = await _readService.GetSourcesPagedAsync(query, cancellationToken);
        return ApiOk(result);
    }

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetById([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        var source = await _readService.GetSourceByIdAsync(id, cancellationToken);
        if (source is null)
            return ApiError("NOT_FOUND", "Không tìm thấy nguồn dữ liệu địa lý.", StatusCodes.Status404NotFound);

        return ApiOk(source);
    }

    [HttpPost]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Create([FromBody] CreateGeographySourceRequest request, CancellationToken cancellationToken)
    {
        var result = await _writeService.CreateSourceAsync(request, cancellationToken);
        if (result.Success)
            return ApiCreated($"/api/v1/system/geography/sources/{result.Data}", result.Data, result.Message);

        return FromResult(result);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Update(
        [FromRoute] Guid id,
        [FromBody] UpdateGeographySourceRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.UpdateSourceAsync(id, request, cancellationToken);
        return FromResult(result);
    }

    [HttpPut("{id:guid}/activate")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Activate(
        [FromRoute] Guid id,
        [FromBody] ChangeGeographySourceStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.ActivateSourceAsync(id, request, cancellationToken);
        return FromResult(result);
    }

    [HttpPut("{id:guid}/deactivate")]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Deactivate(
        [FromRoute] Guid id,
        [FromBody] ChangeGeographySourceStatusRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _writeService.DeactivateSourceAsync(id, request, cancellationToken);
        return FromResult(result);
    }
}
