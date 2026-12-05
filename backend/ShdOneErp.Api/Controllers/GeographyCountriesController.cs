using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;
using ShdOneErp.Application.Modules.SystemGeography.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Quốc gia là các đơn vị địa lý cấp gốc (CountryId = NULL).
/// Mỗi quốc gia dùng một loại đơn vị có ParentTypeId = NULL (cấp quốc gia).
/// </summary>
[Route("api/v1/system/geography/countries")]
[Authorize]
public class GeographyCountriesController : ApiControllerBase
{
    private readonly IGeographyReadService _readService;
    private readonly IGeographyWriteService _writeService;

    public GeographyCountriesController(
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
        var result = await _readService.GetCountriesPagedAsync(query, cancellationToken);
        return ApiOk(result);
    }

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetById([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        var country = await _readService.GetCountryByIdAsync(id, cancellationToken);
        if (country is null)
            return ApiError("NOT_FOUND", "Không tìm thấy quốc gia.", StatusCodes.Status404NotFound);

        return ApiOk(country);
    }

    /// <summary>
    /// Tạo mới quốc gia. Quốc gia là đơn vị cấp gốc nên CountryId và ParentUnitId luôn NULL.
    /// </summary>
    [HttpPost]
    [Authorize(Policy = "Permission:system.geography.manage")]
    public async Task<IActionResult> Create([FromBody] CreateGeographyUnitRequest request, CancellationToken cancellationToken)
    {
        request.CountryId = null;
        request.ParentUnitId = null;

        var result = await _writeService.CreateUnitAsync(request, cancellationToken);
        if (result.Success)
            return ApiCreated($"/api/v1/system/geography/countries/{result.Data}", result.Data, result.Message);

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
