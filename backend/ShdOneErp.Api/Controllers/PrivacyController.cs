using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Privacy;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Module PRIVACY (CR-PRV-01, FEAT-22) — sổ đồng ý, mục đích, thông báo bảo mật có phiên bản.
/// Không có endpoint sửa / xóa sự kiện đồng ý (append-only; DB chặn UPDATE / DELETE).
/// Quyền: privacy.consent.admin (quản trị, tra cứu theo điểm liên lạc / chủ thể), privacy.consent.export (xuất bằng chứng),
/// crm.consent.view (danh mục mục đích, tra trạng thái, báo cáo đối soát — dữ liệu lead lọc theo phạm vi).
/// Thông báo theo pháp nhân: service kiểm thêm phạm vi pháp nhân.
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/privacy")]
public class PrivacyController : ApiControllerBase
{
    private readonly IPrivacyAdminService _admin;
    private readonly IPrivacyReadService _read;

    public PrivacyController(IPrivacyAdminService admin, IPrivacyReadService read)
    {
        _admin = admin;
        _read = read;
    }

    // ------------------------------------------------------------------ mục đích

    /// <summary>Danh mục mục đích là cấu hình không nhạy cảm (form tạo lead, màn quản trị) — mọi người dùng đã đăng nhập.</summary>
    [HttpGet("purposes")]
    public async Task<IActionResult> Purposes([FromQuery] bool includeInactive, CancellationToken ct) =>
        ApiOk(await _read.GetPurposesAsync(includeInactive, ct));

    [HttpPost("purposes")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> CreatePurpose([FromBody] SaveConsentPurposeRequest request, CancellationToken ct) =>
        FromPrivacyResult(await _admin.CreatePurposeAsync(request, ct));

    [HttpPut("purposes/{id:guid}")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> UpdatePurpose(Guid id, [FromBody] SaveConsentPurposeRequest request, CancellationToken ct) =>
        FromPrivacyResult(await _admin.UpdatePurposeAsync(id, request, ct));

    // ------------------------------------------------------------------ thông báo bảo mật

    [HttpGet("notices")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> Notices([FromQuery] Guid? legalEntityId, [FromQuery] string? status, CancellationToken ct) =>
        ApiOk(await _read.GetNoticesAsync(legalEntityId, status, ct));

    [HttpPost("notices")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> CreateNotice([FromBody] SavePrivacyNoticeRequest request, CancellationToken ct) =>
        FromPrivacyResult(await _admin.CreateNoticeAsync(request, ct));

    [HttpPut("notices/{id:guid}")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> UpdateNotice(Guid id, [FromBody] SavePrivacyNoticeRequest request, CancellationToken ct) =>
        FromPrivacyResult(await _admin.UpdateNoticeAsync(id, request, ct));

    [HttpPost("notices/{id:guid}/publish")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> PublishNotice(Guid id, [FromBody] PrivacyRowVersionRequest request, CancellationToken ct) =>
        FromPrivacyResult(await _admin.PublishNoticeAsync(id, request.RowVersion, ct));

    // ------------------------------------------------------------------ sổ đồng ý

    /// <summary>Tra cứu theo điểm liên lạc: ?type=Phone&amp;value=0912345678.</summary>
    [HttpGet("consents")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> ByContactPoint([FromQuery] string type, [FromQuery] string value, CancellationToken ct) =>
        ApiOk(await _read.GetByContactPointAsync(type, value, ct));

    [HttpGet("consents/subjects/{subjectType}/{subjectId:guid}")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> BySubject(string subjectType, Guid subjectId, CancellationToken ct) =>
        ApiOk(await _read.GetBySubjectAsync(subjectType, subjectId, ct));

    /// <summary>Xuất bằng chứng đồng ý của một chủ thể (JSON) theo yêu cầu của chủ thể dữ liệu.</summary>
    [HttpGet("consents/subjects/{subjectType}/{subjectId:guid}/evidence-export")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Export)]
    public async Task<IActionResult> ExportEvidence(string subjectType, Guid subjectId, CancellationToken ct)
    {
        var events = await _read.GetBySubjectAsync(subjectType, subjectId, ct);
        var json = JsonSerializer.Serialize(new
        {
            subjectType,
            subjectId,
            exportedAtUtc = DateTime.UtcNow,
            exportedBy = User.Identity?.Name,
            events
        }, new JsonSerializerOptions { WriteIndented = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
        return File(Encoding.UTF8.GetBytes(json), "application/json", $"consent-evidence-{subjectType}-{subjectId:N}.json");
    }

    [HttpPost("consents/events")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> RecordEvents([FromBody] RecordConsentEventsRequest request, CancellationToken ct) =>
        FromPrivacyResult(await _admin.RecordEventsAsync(request, ct));

    /// <summary>Phase B gọi trước mọi tin gửi khách: ?type=Phone&amp;value=…&amp;purpose=…&amp;channel=…&amp;brand=…</summary>
    [HttpGet("consents/check")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.CrmConsentView)]
    public async Task<IActionResult> Check([FromQuery] string type, [FromQuery] string value, [FromQuery] string purpose,
        [FromQuery] string? channel, [FromQuery] string? brand, CancellationToken ct) =>
        ApiOk(await _read.CheckAsync(type, value, purpose, channel, brand, ct));

    [HttpGet("reports/reconciliation")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.CrmConsentView)]
    public async Task<IActionResult> Reconciliation([FromQuery] ConsentReconciliationQuery query, CancellationToken ct) =>
        ApiOk(await _read.GetReconciliationAsync(query, ct));

    // ------------------------------------------------------------------ thiết lập

    [HttpGet("settings")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> Settings(CancellationToken ct) => ApiOk(await _read.GetSettingsAsync(ct));

    [HttpPut("settings")]
    [Authorize(Policy = "Permission:" + PrivacyPermissions.Admin)]
    public async Task<IActionResult> SaveSetting([FromBody] PrivacySettingDto request, CancellationToken ct) =>
        FromPrivacyResult(await _admin.SetMinorAgeThresholdAsync(request, ct));

    private IActionResult FromPrivacyResult<T>(ShdOneErp.Application.Common.Models.Result<T> result) => result.ErrorCode switch
    {
        "PRIVACY_PURPOSE_DUPLICATE" or "PRIVACY_NOTICE_DRAFT_EXISTS"
            => ApiError(result.ErrorCode!, result.Message ?? "Đã tồn tại.", StatusCodes.Status409Conflict),
        "PRIVACY_NOTICE_IMMUTABLE" or "PRIVACY_NOTICE_NOT_DRAFT" or "PRIVACY_GUARDIAN_REQUIRED" or "PRIVACY_BRAND_REQUIRED"
            or "PRIVACY_NOTICE_REQUIRED" or "PRIVACY_EVIDENCE_REQUIRED" or "PRIVACY_PURPOSE_NOT_FOUND" or "PRIVACY_NOTICE_NOT_FOUND"
            => ApiError(result.ErrorCode!, result.Message ?? "Thao tác không hợp lệ.", StatusCodes.Status422UnprocessableEntity),
        _ => FromResult(result)
    };
}

public class PrivacyRowVersionRequest
{
    public string? RowVersion { get; set; }
}
