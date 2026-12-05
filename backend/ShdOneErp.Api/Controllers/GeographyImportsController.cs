using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;
using ShdOneErp.Application.Modules.SystemGeography.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Import dữ liệu địa lý hàng loạt: preview (staging + validate theo dòng) rồi commit.
/// AC04: file có lỗi => báo lỗi theo dòng và không ghi dữ liệu sai.
/// </summary>
[Route("api/v1/system/geography/imports")]
[Authorize]
public class GeographyImportsController : ApiControllerBase
{
    private const int MaxFileSizeBytes = 5 * 1024 * 1024; // 5 MB

    private readonly IGeographyReadService _readService;
    private readonly IGeographyImportService _importService;

    public GeographyImportsController(
        IGeographyReadService readService,
        IGeographyImportService importService)
    {
        _readService = readService;
        _importService = importService;
    }

    [HttpGet]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetPaged([FromQuery] GeographyImportFilterQuery query, CancellationToken cancellationToken)
    {
        var result = await _readService.GetImportBatchesPagedAsync(query, cancellationToken);
        return ApiOk(result);
    }

    /// <summary>
    /// Chi tiết batch import kèm từng dòng và lỗi theo dòng.
    /// </summary>
    [HttpGet("{batchId:guid}")]
    [Authorize(Policy = "Permission:system.geography.view")]
    public async Task<IActionResult> GetById([FromRoute] Guid batchId, CancellationToken cancellationToken)
    {
        var batch = await _readService.GetImportBatchByIdAsync(batchId, cancellationToken);
        if (batch is null)
            return ApiError("NOT_FOUND", "Không tìm thấy batch import.", StatusCodes.Status404NotFound);

        return ApiOk(batch);
    }

    /// <summary>
    /// Preview: nhận tệp CSV (multipart/form-data), validate và ghi staging — KHÔNG ghi dữ liệu nghiệp vụ.
    /// </summary>
    [HttpPost("preview")]
    [Authorize(Policy = "Permission:system.geography.import")]
    [RequestSizeLimit(MaxFileSizeBytes)]
    public async Task<IActionResult> Preview(
        IFormFile file,
        [FromForm] Guid? sourceId,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            return ApiError("VALIDATION_ERROR", "Tệp import không được để trống.", StatusCodes.Status400BadRequest);

        if (file.Length > MaxFileSizeBytes)
            return ApiError("FILE_TOO_LARGE", "Kích thước tệp import vượt quá giới hạn 5 MB.", StatusCodes.Status400BadRequest);

        if (!string.Equals(Path.GetExtension(file.FileName), ".csv", StringComparison.OrdinalIgnoreCase))
            return ApiError("INVALID_FILE_TYPE", "Chỉ chấp nhận tệp CSV.", StatusCodes.Status400BadRequest);

        string content;
        using (var reader = new StreamReader(file.OpenReadStream()))
        {
            content = await reader.ReadToEndAsync(cancellationToken);
        }

        var request = new GeographyImportPreviewRequest
        {
            FileName = Path.GetFileName(file.FileName),
            Content = content,
            SourceId = sourceId
        };

        var result = await _importService.PreviewAsync(request, cancellationToken);
        if (!result.Success)
            return FromResult(result);

        return ApiOk(result.Data, result.Message);
    }

    /// <summary>
    /// Commit: ghi dữ liệu cho batch đã preview và không còn dòng lỗi. Retry cùng batch là an toàn.
    /// </summary>
    [HttpPost("{batchId:guid}/commit")]
    [Authorize(Policy = "Permission:system.geography.import")]
    public async Task<IActionResult> Commit([FromRoute] Guid batchId, CancellationToken cancellationToken)
    {
        var result = await _importService.CommitAsync(batchId, cancellationToken);
        if (!result.Success)
            return FromResult(result);

        return ApiOk(result.Data, result.Message);
    }
}
