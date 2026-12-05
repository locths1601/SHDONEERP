using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// CRM Phase A5 — gia đình học sinh (FEAT-23), đồng ý liên lạc trên lead (FEAT-22), hiện thực hóa Party khi chốt,
/// chuyển cơ hội sang phiên bản pipeline mới (FEAT-12 A2 / CR-FND03-02). Quyền chi tiết ở service (theo phạm vi lead / cơ hội / pipeline).
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/crm")]
public class CrmHouseholdController : ApiControllerBase
{
    private readonly ICrmHouseholdService _household;
    private readonly ICrmPipelineMigrationService _migrations;

    public CrmHouseholdController(ICrmHouseholdService household, ICrmPipelineMigrationService migrations)
    {
        _household = household;
        _migrations = migrations;
    }

    // ------------------------------------------------------------------ gia đình

    [HttpGet("leads/{leadId:guid}/participants")]
    public async Task<IActionResult> Household(Guid leadId, CancellationToken ct) =>
        FromHouseholdResult(await _household.GetAsync(leadId, ct));

    [HttpPost("leads/{leadId:guid}/participants")]
    public async Task<IActionResult> AddParticipant(Guid leadId, [FromBody] SaveCrmParticipantRequest request, CancellationToken ct) =>
        FromHouseholdResult(await _household.AddParticipantAsync(leadId, request, ct));

    [HttpPut("leads/{leadId:guid}/participants/{participantId:guid}")]
    public async Task<IActionResult> UpdateParticipant(Guid leadId, Guid participantId, [FromBody] SaveCrmParticipantRequest request, CancellationToken ct) =>
        FromHouseholdResult(await _household.UpdateParticipantAsync(leadId, participantId, request, ct));

    [HttpDelete("leads/{leadId:guid}/participants/{participantId:guid}")]
    public async Task<IActionResult> RemoveParticipant(Guid leadId, Guid participantId, [FromQuery] string? rowVersion, CancellationToken ct) =>
        FromHouseholdResult(await _household.RemoveParticipantAsync(leadId, participantId, rowVersion, ct));

    // ------------------------------------------------------------------ đồng ý

    [HttpGet("leads/{leadId:guid}/consents")]
    public async Task<IActionResult> Consents(Guid leadId, CancellationToken ct) =>
        FromHouseholdResult(await _household.GetConsentsAsync(leadId, ct));

    [HttpPost("leads/{leadId:guid}/consents")]
    public async Task<IActionResult> RecordConsents(Guid leadId, [FromBody] RecordCrmConsentRequest request, CancellationToken ct) =>
        FromHouseholdResult(await _household.RecordConsentsAsync(leadId, request, ct));

    /// <summary>Ảnh / bản scan phiếu đồng ý giấy (PaperForm) — multipart field "file".</summary>
    [HttpPost("leads/{leadId:guid}/consents/evidence")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> UploadEvidence(Guid leadId, IFormFile? file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            return ApiError("INVALID_FILE", "Không có tệp nào được tải lên.");
        await using var stream = file.OpenReadStream();
        var contentType = string.IsNullOrWhiteSpace(file.ContentType) ? "application/octet-stream" : file.ContentType;
        return FromHouseholdResult(await _household.UploadConsentEvidenceAsync(leadId, stream, file.FileName, contentType, file.Length, ct));
    }

    // ------------------------------------------------------------------ hiện thực hóa Party

    [HttpGet("opportunities/{id:guid}/realize-parties")]
    public async Task<IActionResult> PreviewRealize(Guid id, CancellationToken ct) =>
        FromHouseholdResult(await _household.PreviewRealizeAsync(id, ct));

    [HttpPost("opportunities/{id:guid}/realize-parties")]
    public async Task<IActionResult> Realize(Guid id, [FromBody] CrmRealizePartiesRequest request, CancellationToken ct) =>
        FromHouseholdResult(await _household.RealizeAsync(id, request, ct));

    // ------------------------------------------------------------------ chuyển phiên bản pipeline

    [HttpGet("pipelines/{pipelineId:guid}/migrations")]
    public async Task<IActionResult> MigrationSources(Guid pipelineId, CancellationToken ct) =>
        FromHouseholdResult(await _migrations.GetSourcesAsync(pipelineId, ct));

    [HttpPost("pipelines/{pipelineId:guid}/migrations")]
    public async Task<IActionResult> Migrate(Guid pipelineId, [FromBody] CrmPipelineMigrationRequest request, CancellationToken ct) =>
        FromHouseholdResult(await _migrations.MigrateAsync(pipelineId, request, ct));

    private IActionResult FromHouseholdResult<T>(Result<T> result) => result.ErrorCode switch
    {
        "CRM_HOUSEHOLD_INVALID" or "CRM_PARTY_DECISION_REQUIRED" or "CRM_PARTY_DATA_REQUIRED" or "DUPLICATE_REASON_REQUIRED"
            or "CRM_MIGRATION_MAP_INCOMPLETE" or "PRIVACY_GUARDIAN_REQUIRED" or "PRIVACY_BRAND_REQUIRED" or "PRIVACY_NOTICE_REQUIRED"
            or "PRIVACY_EVIDENCE_REQUIRED" or "PRIVACY_PURPOSE_NOT_FOUND" or "PRIVACY_NOTICE_NOT_FOUND"
            => ApiError(result.ErrorCode!, result.Message ?? "Thao tác không hợp lệ.", StatusCodes.Status422UnprocessableEntity, result.Details),
        _ => FromResult(result)
    };
}
