using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.SystemForms.DTOs;
using ShdOneErp.Application.Modules.SystemForms.Interfaces;

namespace ShdOneErp.Api.Controllers;

[Route("api/v1/system/form-runtime")]
[Authorize]
public class SystemFormRuntimeController : ApiControllerBase
{
    private readonly ISystemFormReadService _readService;
    private readonly ISystemFormRuntimeService _runtimeService;
    private readonly ISystemFormCollectionService _collectionService;

    public SystemFormRuntimeController(
        ISystemFormReadService readService,
        ISystemFormRuntimeService runtimeService,
        ISystemFormCollectionService collectionService)
    {
        _readService = readService;
        _runtimeService = runtimeService;
        _collectionService = collectionService;
    }

    [HttpGet("{formCode}/schema")]
    public async Task<IActionResult> GetPublishedSchema(string formCode, CancellationToken cancellationToken)
    {
        var schema = await _readService.GetPublishedSchemaAsync(formCode, cancellationToken);
        return schema is null
            ? ApiError("SCHEMA_NOT_FOUND", $"Không tìm thấy lược đồ xuất bản của biểu mẫu '{formCode}'.", StatusCodes.Status404NotFound)
            : ApiOk(schema);
    }

    [HttpGet("{formCode}/grid-schema")]
    public async Task<IActionResult> GetGridPublishedSchema(
        string formCode,
        [FromQuery] string gridKey = "STUDENT_QUICK_ENTRY",
        CancellationToken cancellationToken = default)
    {
        var schema = await _readService.GetGridPublishedSchemaAsync(formCode, gridKey, cancellationToken);
        return schema is null
            ? ApiError("GRID_SCHEMA_NOT_FOUND", $"Không tìm thấy lược đồ lưới '{gridKey}' của biểu mẫu '{formCode}'.", StatusCodes.Status404NotFound)
            : ApiOk(schema);
    }

    [HttpGet("{formCode}/records/{recordId:guid}/values")]
    public async Task<IActionResult> GetRecordValues(
        string formCode,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        // TargetType mặc định theo formCode (e.g. STUDENT_PROFILE)
        var values = await _readService.GetFieldValuesByRecordAsync(formCode, recordId, cancellationToken);
        return ApiOk(values);
    }

    [HttpPut("{formCode}/records/{recordId:guid}/values")]
    public async Task<IActionResult> SaveRecordValues(
        string formCode,
        Guid recordId,
        [FromBody] SaveCustomFieldValuesRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _runtimeService.SaveCustomValuesAsync(
            formCode,
            recordId,
            request.Values,
            request.SchemaVersion,
            cancellationToken);

        if (!result.Success)
        {
            return ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Lưu giá trị trường tùy chỉnh thất bại.");
        }

        return ApiOk("Lưu giá trị trường tùy chỉnh thành công.");
    }

    [HttpPost("{formCode}/grid-values/query")]
    public async Task<IActionResult> QueryGridValues(
        string formCode,
        [FromBody] BulkQueryRecordsRequest request,
        CancellationToken cancellationToken)
    {
        var values = await _readService.GetFieldValuesByRecordsAsync(formCode, request.RecordIds, cancellationToken);
        return ApiOk(values);
    }

    [HttpGet("{formCode}/collections/{groupCode}/schema")]
    public async Task<IActionResult> GetCollectionSchema(
        string formCode,
        string groupCode,
        CancellationToken cancellationToken)
    {
        var schema = await _readService.GetCollectionPublishedSchemaAsync(formCode, groupCode, cancellationToken);
        return schema is null
            ? ApiError("COLLECTION_SCHEMA_NOT_FOUND", $"Không tìm thấy lược đồ nhóm lặp '{groupCode}'.", StatusCodes.Status404NotFound)
            : ApiOk(schema);
    }

    [HttpGet("{formCode}/records/{recordId:guid}/collections/{groupCode}")]
    public async Task<IActionResult> GetCollectionRows(
        string formCode,
        Guid recordId,
        string groupCode,
        CancellationToken cancellationToken)
    {
        var rows = await _readService.GetCustomCollectionRowsAsync(formCode, recordId, groupCode, cancellationToken);
        return ApiOk(rows);
    }

    [HttpPut("{formCode}/records/{recordId:guid}/collections/{groupCode}/rows")]
    public async Task<IActionResult> SaveCollectionRows(
        string formCode,
        Guid recordId,
        string groupCode,
        [FromBody] SaveCustomCollectionRowsRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _collectionService.SaveCustomCollectionRowsAsync(
            formCode,
            recordId,
            groupCode,
            request,
            cancellationToken);

        if (!result.Success)
        {
            return ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Lưu nhóm lặp thất bại.");
        }

        return ApiOk("Lưu nhóm lặp thành công.");
    }

    [HttpPost("{formCode}/collections/{groupCode}/summaries/query")]
    public async Task<IActionResult> QueryCollectionSummaries(
        string formCode,
        string groupCode,
        [FromBody] BulkQueryRecordsRequest request,
        CancellationToken cancellationToken)
    {
        var summaries = await _readService.GetCollectionSummariesAsync(
            formCode,
            request.RecordIds,
            groupCode,
            cancellationToken);

        return ApiOk(summaries);
    }
}
