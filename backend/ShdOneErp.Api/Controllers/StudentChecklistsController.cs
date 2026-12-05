using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Cấu hình checklist hồ sơ học viên (bộ checklist, giai đoạn, hạng mục, hiệu lực).
/// Controller mỏng — business logic & kiểm tra quyền fail-closed nằm ở Application service.
///   Đọc     : Permission:student.checklist_template.view
///   Soạn    : Permission:student.checklist_template.manage
///   Ban hành: Permission:student.checklist_template.approve
/// </summary>
[Route("api/v1/students/checklist-templates")]
[Authorize]
public class StudentChecklistTemplatesController : ApiControllerBase
{
    private readonly IStudentChecklistReadService _readService;
    private readonly IStudentChecklistWriteService _writeService;

    public StudentChecklistTemplatesController(IStudentChecklistReadService readService, IStudentChecklistWriteService writeService)
    {
        _readService = readService;
        _writeService = writeService;
    }

    [HttpGet]
    [Authorize(Policy = "Permission:student.checklist_template.view")]
    public async Task<IActionResult> GetList([FromQuery] string? searchTerm, [FromQuery] string? status, CancellationToken cancellationToken)
    {
        return ApiOk(await _readService.GetTemplatesAsync(searchTerm, status, cancellationToken));
    }

    [HttpGet("{id:guid}")]
    [Authorize(Policy = "Permission:student.checklist_template.view")]
    public async Task<IActionResult> GetById([FromRoute] Guid id, CancellationToken cancellationToken)
    {
        var result = await _readService.GetTemplateByIdAsync(id, cancellationToken);
        return result is null
            ? ApiError("NOT_FOUND", "Không tìm thấy bộ checklist.", StatusCodes.Status404NotFound)
            : ApiOk(result);
    }

    [HttpPost]
    [Authorize(Policy = "Permission:student.checklist_template.manage")]
    public async Task<IActionResult> Create([FromBody] SaveChecklistTemplateRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.CreateTemplateAsync(request, cancellationToken));

    [HttpPut("{id:guid}")]
    [Authorize(Policy = "Permission:student.checklist_template.manage")]
    public async Task<IActionResult> Update([FromRoute] Guid id, [FromBody] SaveChecklistTemplateRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.UpdateTemplateAsync(id, request, cancellationToken));

    [HttpPost("{id:guid}/new-version")]
    [Authorize(Policy = "Permission:student.checklist_template.manage")]
    public async Task<IActionResult> NewVersion([FromRoute] Guid id, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.CreateNewVersionAsync(id, cancellationToken));

    [HttpPost("{id:guid}/copy")]
    [Authorize(Policy = "Permission:student.checklist_template.manage")]
    public async Task<IActionResult> Copy([FromRoute] Guid id, [FromBody] CopyChecklistTemplateRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.CopyTemplateAsync(id, request, cancellationToken));

    [HttpPost("{id:guid}/publish")]
    [Authorize(Policy = "Permission:student.checklist_template.approve")]
    public async Task<IActionResult> Publish([FromRoute] Guid id, [FromBody] ChecklistTemplateActionRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.PublishTemplateAsync(id, request, cancellationToken));

    [HttpPost("{id:guid}/retire")]
    [Authorize(Policy = "Permission:student.checklist_template.approve")]
    public async Task<IActionResult> Retire([FromRoute] Guid id, [FromBody] ChecklistTemplateActionRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.RetireTemplateAsync(id, request, cancellationToken));

    [HttpPost("{id:guid}/delete")]
    [Authorize(Policy = "Permission:student.checklist_template.manage")]
    public async Task<IActionResult> Delete([FromRoute] Guid id, [FromBody] ChecklistTemplateActionRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.DeleteTemplateAsync(id, request, cancellationToken));

    private IActionResult ChecklistResult<T>(Result<T> result) =>
        result.Success
            ? ApiOk(result.Data, result.Message)
            : ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Đã xảy ra lỗi.", ChecklistErrorStatus.Map(result.ErrorCode), result.Details);
}

/// <summary>
/// Checklist hồ sơ của từng học viên: xem tiến độ, áp checklist (thủ công), cập nhật hạng mục, ngày nhập học.
///   Đọc : Permission:student.directory.view (+ Data Scope trong SP)
///   Ghi : Permission:student.directory.manage (+ Data Scope ở service)
/// </summary>
[Route("api/v1/students")]
[Authorize]
public class StudentChecklistsController : ApiControllerBase
{
    private readonly IStudentChecklistReadService _readService;
    private readonly IStudentChecklistWriteService _writeService;

    public StudentChecklistsController(IStudentChecklistReadService readService, IStudentChecklistWriteService writeService)
    {
        _readService = readService;
        _writeService = writeService;
    }

    [HttpGet("{partyId:guid}/checklist")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetChecklist([FromRoute] Guid partyId, CancellationToken cancellationToken)
    {
        var result = await _readService.GetStudentChecklistAsync(partyId, cancellationToken);
        return result is null
            ? ApiError("NOT_FOUND", "Không tìm thấy học viên hoặc học viên ngoài phạm vi được cấp quyền.", StatusCodes.Status404NotFound)
            : ApiOk(result);
    }

    [HttpGet("{partyId:guid}/checklist/applicable-templates")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetApplicableTemplates([FromRoute] Guid partyId, [FromQuery] DateTime? asOfDate, CancellationToken cancellationToken)
    {
        return ApiOk(await _readService.GetApplicableTemplatesAsync(partyId, asOfDate, cancellationToken));
    }

    [HttpPost("{partyId:guid}/checklist")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> Apply([FromRoute] Guid partyId, [FromBody] ApplyStudentChecklistRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.ApplyToStudentAsync(partyId, request, cancellationToken));

    [HttpPost("checklists/bulk-apply")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> BulkApply([FromBody] BulkApplyStudentChecklistRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.BulkApplyAsync(request, cancellationToken));

    [HttpPut("checklist-items/{itemId:guid}")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> UpdateItem([FromRoute] Guid itemId, [FromBody] UpdateStudentChecklistItemRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.UpdateItemAsync(itemId, request, cancellationToken));

    [HttpPut("{partyId:guid}/enrollment-date")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> UpdateEnrollmentDate([FromRoute] Guid partyId, [FromBody] UpdateEnrollmentDateRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.UpdateEnrollmentDateAsync(partyId, request, cancellationToken));

    /// <summary>Gắn bản scan cho một hạng mục checklist (multipart, field "file").</summary>
    [HttpPost("checklist-items/{itemId:guid}/document")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> AttachItemDocument([FromRoute] Guid itemId, IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            return ApiError("INVALID_FILE", "Không có tệp nào được tải lên.");
        return ChecklistResult(await _writeService.AttachItemDocumentAsync(itemId, new FormFileStudentDocumentUpload(file), cancellationToken));
    }

    // ---------------- Trạng thái học viên & mốc tiến độ hồ sơ (migration 0039) ----------------

    [HttpGet("{partyId:guid}/dossier-tracking")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetDossierTracking([FromRoute] Guid partyId, CancellationToken cancellationToken)
    {
        var result = await _readService.GetDossierTrackingAsync(partyId, cancellationToken);
        return result is null
            ? ApiError("NOT_FOUND", "Không tìm thấy học viên hoặc học viên ngoài phạm vi được cấp quyền.", StatusCodes.Status404NotFound)
            : ApiOk(result);
    }

    /// <summary>Phễu KPI hồ sơ theo mốc / trạng thái (Excel SHD › Dashboard).</summary>
    [HttpGet("dossier-funnel")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetDossierFunnel([FromQuery] Guid? legalEntityId, [FromQuery] Guid? businessUnitId, [FromQuery] Guid? branchId, CancellationToken cancellationToken)
        => ApiOk(await _readService.GetDossierFunnelAsync(legalEntityId, businessUnitId, branchId, cancellationToken));

    [HttpPut("{partyId:guid}/dossier-milestone")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> ChangeDossierMilestone([FromRoute] Guid partyId, [FromBody] ChangeDossierMilestoneRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.ChangeDossierMilestoneAsync(partyId, request, cancellationToken));

    [HttpPost("dossier-milestones/bulk")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> BulkChangeDossierMilestone([FromBody] BulkChangeDossierMilestoneRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.BulkChangeDossierMilestoneAsync(request, cancellationToken));

    [HttpPut("{partyId:guid}/training-status")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> ChangeTrainingStatus([FromRoute] Guid partyId, [FromBody] ChangeTrainingStatusRequest request, CancellationToken cancellationToken)
        => ChecklistResult(await _writeService.ChangeTrainingStatusAsync(partyId, request, cancellationToken));

    private IActionResult ChecklistResult<T>(Result<T> result) =>
        result.Success
            ? ApiOk(result.Data, result.Message)
            : ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Đã xảy ra lỗi.", ChecklistErrorStatus.Map(result.ErrorCode), result.Details);
}

internal static class ChecklistErrorStatus
{
    public static int Map(string? errorCode) => errorCode switch
    {
        "NOT_FOUND" or "LEGAL_ENTITY_NOT_FOUND" => StatusCodes.Status404NotFound,
        "UNAUTHORIZED" => StatusCodes.Status401Unauthorized,
        "FORBIDDEN" or "UNAUTHORIZED_SCOPE" => StatusCodes.Status403Forbidden,
        "CONCURRENCY_CONFLICT" or "DUPLICATE_CODE" or "DRAFT_EXISTS" or "TEMPLATE_PERIOD_OVERLAP"
            or "CHECKLIST_ALREADY_APPLIED" or "TEMPLATE_NOT_EDITABLE" or "INVALID_STATUS" or "MILESTONE_UNCHANGED" or "INVOICE_LOCKED" or "DUPLICATE_INVOICE" => StatusCodes.Status409Conflict,
        _ => StatusCodes.Status400BadRequest
    };
}
