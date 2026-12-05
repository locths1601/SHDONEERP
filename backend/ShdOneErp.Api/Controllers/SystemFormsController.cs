using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.SystemForms.DTOs;
using ShdOneErp.Application.Modules.SystemForms.Interfaces;

namespace ShdOneErp.Api.Controllers;

[Route("api/v1/system/forms")]
[Authorize]
public class SystemFormsController : ApiControllerBase
{
    private readonly ISystemFormReadService _readService;
    private readonly ISystemFormService _formService;

    public SystemFormsController(
        ISystemFormReadService readService,
        ISystemFormService formService)
    {
        _readService = readService;
        _formService = formService;
    }

    [HttpGet("configurable-screens")]
    [Authorize(Policy = "Permission:system.form.view")]
    public async Task<IActionResult> GetConfigurableScreens(CancellationToken cancellationToken)
    {
        var screens = await _readService.GetConfigurableScreensAsync(cancellationToken);
        return ApiOk(screens);
    }

    [HttpGet("{formCode}")]
    [Authorize(Policy = "Permission:system.form.view")]
    public async Task<IActionResult> GetDefinition(string formCode, CancellationToken cancellationToken)
    {
        var def = await _readService.GetDefinitionByCodeAsync(formCode, cancellationToken);
        return def is null
            ? ApiError("FORM_NOT_FOUND", $"Không tìm thấy cấu hình biểu mẫu '{formCode}'.", StatusCodes.Status404NotFound)
            : ApiOk(def);
    }

    [HttpGet("{formCode}/draft")]
    [Authorize(Policy = "Permission:system.form.view")]
    public async Task<IActionResult> GetDraft(string formCode, CancellationToken cancellationToken)
    {
        var draft = await _readService.GetDraftDetailsAsync(formCode, cancellationToken);
        return draft is null
            ? ApiError("DRAFT_NOT_FOUND", $"Không tìm thấy bản nháp của biểu mẫu '{formCode}'.", StatusCodes.Status404NotFound)
            : ApiOk(draft);
    }

    [HttpPost]
    [Authorize(Policy = "Permission:system.form.manage")]
    public async Task<IActionResult> CreateDefinition([FromBody] CreateFormDefinitionRequest request, CancellationToken cancellationToken)
    {
        var result = await _formService.CreateDefinitionAsync(request, cancellationToken);
        if (!result.Success)
        {
            return ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Tạo cấu hình biểu mẫu thất bại.");
        }

        return ApiCreated($"/api/v1/system/forms/{request.FormCode}", new { id = result.Data });
    }

    [HttpPost("{formCode}/draft")]
    [Authorize(Policy = "Permission:system.form.manage")]
    public async Task<IActionResult> CreateDraft(string formCode, CancellationToken cancellationToken)
    {
        var result = await _formService.CreateDraftAsync(formCode, cancellationToken);
        if (!result.Success)
        {
            return ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Khởi tạo bản nháp thất bại.");
        }

        return ApiOk(result.Data, "Khởi tạo bản nháp thành công.");
    }

    [HttpPut("{formCode}/draft")]
    [Authorize(Policy = "Permission:system.form.manage")]
    public async Task<IActionResult> UpdateDraft(string formCode, [FromBody] UpdateFormDraftRequest request, CancellationToken cancellationToken)
    {
        var result = await _formService.UpdateDraftAsync(formCode, request, cancellationToken);
        if (!result.Success)
        {
            return ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Cập nhật bản nháp thất bại.");
        }

        return ApiOk(result.Data, "Cập nhật bản nháp thành công.");
    }

    [HttpPost("{formCode}/preview")]
    [Authorize(Policy = "Permission:system.form.manage")]
    public async Task<IActionResult> PreviewDraft(string formCode, CancellationToken cancellationToken)
    {
        var result = await _formService.PreviewDraftAsync(formCode, cancellationToken);
        if (!result.Success)
        {
            return ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Tải bản xem trước thất bại.");
        }

        return ApiOk(result.Data, "Tải bản xem trước thành công.");
    }

    [HttpPost("{formCode}/publish")]
    [Authorize(Policy = "Permission:system.form.publish")]
    public async Task<IActionResult> PublishDraft(string formCode, CancellationToken cancellationToken)
    {
        var result = await _formService.PublishDraftAsync(formCode, cancellationToken);
        if (!result.Success)
        {
            return ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Xuất bản biểu mẫu thất bại.");
        }

        return ApiOk(result.Data, "Xuất bản cấu hình biểu mẫu thành công.");
    }

    [HttpPost("{formCode}/rollback")]
    [Authorize(Policy = "Permission:system.form.publish")]
    public async Task<IActionResult> Rollback(string formCode, [FromQuery] int targetVersion, CancellationToken cancellationToken)
    {
        var result = await _formService.RollbackToVersionAsync(formCode, targetVersion, cancellationToken);
        if (!result.Success)
        {
            return ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Hoàn nguyên biểu mẫu thất bại.");
        }

        return ApiOk(result.Data, $"Hoàn nguyên về phiên bản #{targetVersion} thành công.");
    }
}
