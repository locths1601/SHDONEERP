using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Hrm.Offboarding;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// E5 — Nghỉ việc (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md).
/// Nhân viên tự phục vụ và người duyệt (quản lý trực tiếp, trưởng đơn vị…) không cần quyền HRM riêng — service kiểm tra theo từng hồ sơ.
/// </summary>
[Route("api/v1/hrm")]
[Authorize]
public class HrmOffboardingController : ApiControllerBase
{
    private readonly IOffboardingService _service;
    private readonly IApprovalChainService _chains;
    private readonly IOffboardingImportService _import;

    public HrmOffboardingController(IOffboardingService service, IApprovalChainService chains, IOffboardingImportService import)
    {
        _service = service;
        _chains = chains;
        _import = import;
    }

    // ------------------------------------------------------------------ Của tôi

    [HttpGet("me/offboarding")]
    public async Task<IActionResult> GetMine(CancellationToken ct) => FromResult(await _service.GetMyContextAsync(ct));

    [HttpPost("me/offboarding")]
    public async Task<IActionResult> CreateMine([FromBody] SaveMyOffboardingRequest request, CancellationToken ct)
        => FromResult(await _service.SaveMyAsync(null, request, ct));

    [HttpPut("me/offboarding/{id:guid}")]
    public async Task<IActionResult> UpdateMine([FromRoute] Guid id, [FromBody] SaveMyOffboardingRequest request, CancellationToken ct)
        => FromResult(await _service.SaveMyAsync(id, request, ct));

    [HttpPost("me/offboarding/{id:guid}/withdraw")]
    public async Task<IActionResult> WithdrawMine([FromRoute] Guid id, [FromBody] WithdrawRequest request, CancellationToken ct)
        => FromResult(await _service.WithdrawMyAsync(id, request.Reason, ct));

    // ------------------------------------------------------------------ Hồ sơ nghỉ việc

    [HttpGet("offboarding/inbox")]
    public async Task<IActionResult> Inbox(CancellationToken ct) => FromResult(await _service.GetInboxAsync(ct));

    [HttpGet("offboarding")]
    [Authorize(Policy = "Permission:hrm.offboarding.view")]
    public async Task<IActionResult> List([FromQuery] OffboardingListQuery query, CancellationToken ct) => FromResult(await _service.ListAsync(query, ct));

    [HttpGet("offboarding/reasons")]
    public async Task<IActionResult> Reasons([FromQuery] Guid? legalEntityId, [FromQuery] Guid? employeeId, [FromQuery] bool voluntaryOnly, CancellationToken ct)
        => employeeId.HasValue
            ? FromResult(await _service.GetReasonsForEmployeeAsync(employeeId.Value, ct))
            : legalEntityId.HasValue
                ? FromResult(await _service.GetReasonsAsync(legalEntityId.Value, voluntaryOnly, ct))
                : ApiError("LEGAL_ENTITY_REQUIRED", "Thiếu pháp nhân hoặc nhân sự.");

    [HttpGet("offboarding/{id:guid}")]
    public async Task<IActionResult> Get([FromRoute] Guid id, CancellationToken ct) => FromResult(await _service.GetAsync(id, ct));

    /// <summary>HR ghi nhận nghỉ việc trực tiếp (không qua duyệt).</summary>
    [HttpPost("offboarding")]
    [Authorize(Policy = "Permission:hrm.offboarding.manage")]
    public async Task<IActionResult> CreateDirect([FromBody] CreateOffboardingDirectRequest request, CancellationToken ct)
        => FromResult(await _service.CreateDirectAsync(request, ct));

    [HttpPost("offboarding/{id:guid}/approve")]
    public async Task<IActionResult> Approve([FromRoute] Guid id, [FromBody] DecideOffboardingRequest request, CancellationToken ct)
        => FromResult(await _service.ApproveAsync(id, request, ct));

    [HttpPost("offboarding/{id:guid}/reject")]
    public async Task<IActionResult> Reject([FromRoute] Guid id, [FromBody] DecideOffboardingRequest request, CancellationToken ct)
        => FromResult(await _service.RejectAsync(id, request, ct));

    [HttpPost("offboarding/{id:guid}/letter")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> UploadLetter([FromRoute] Guid id, IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _service.AttachLetterAsync(id, new FormFileUpload(file), ct));

    /// <summary>E5.2 — Hủy nghỉ việc đã ghi nhận (trước ngày làm việc cuối).</summary>
    [HttpPost("offboarding/{id:guid}/cancel")]
    [Authorize(Policy = "Permission:hrm.offboarding.manage")]
    public async Task<IActionResult> Cancel([FromRoute] Guid id, [FromBody] CancelOffboardingRequest request, CancellationToken ct)
        => FromResult(await _service.CancelRecordedAsync(id, request, ct));

    /// <summary>E5.2 — Đổi người duyệt bước chưa xử lý.</summary>
    [HttpPost("offboarding/{id:guid}/reassign")]
    [Authorize(Policy = "Permission:hrm.offboarding.manage")]
    public async Task<IActionResult> Reassign([FromRoute] Guid id, [FromBody] ReassignApprovalRequest request, CancellationToken ct)
        => FromResult(await _service.ReassignAsync(id, request, ct));

    // ------------------------------------------------------------------ Nhập Excel (E5.2)

    [HttpGet("offboarding/import/template")]
    [Authorize(Policy = "Permission:hrm.offboarding.import")]
    public async Task<IActionResult> ImportTemplate(CancellationToken ct)
    {
        var result = await _import.TemplateAsync(ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    [HttpPost("offboarding/import/preview")]
    [Authorize(Policy = "Permission:hrm.offboarding.import")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<IActionResult> ImportPreview(IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _import.PreviewAsync(new FormFileUpload(file), ct));

    [HttpPost("offboarding/import/commit")]
    [Authorize(Policy = "Permission:hrm.offboarding.import")]
    public async Task<IActionResult> ImportCommit([FromBody] OffboardingImportCommitRequest request, CancellationToken ct)
        => FromResult(await _import.CommitAsync(request, ct));

    [HttpGet("offboarding/{id:guid}/letter")]
    public async Task<IActionResult> DownloadLetter([FromRoute] Guid id, CancellationToken ct)
    {
        var result = await _service.GetLetterAsync(id, ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    // ------------------------------------------------------------------ Chuỗi duyệt

    [HttpGet("approval-chains/{processCode}")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> GetChain([FromRoute] string processCode, [FromQuery] Guid? legalEntityId, CancellationToken ct)
        => FromResult(await _chains.GetAsync(processCode.ToUpperInvariant(), legalEntityId, ct));

    [HttpPut("approval-chains/{processCode}")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> SaveChain([FromRoute] string processCode, [FromBody] SaveApprovalChainRequest request, CancellationToken ct)
        => FromResult(await _chains.SaveAsync(processCode.ToUpperInvariant(), request, ct));

    [HttpDelete("approval-chains/{processCode}")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> DeleteChain([FromRoute] string processCode, [FromQuery] Guid legalEntityId, CancellationToken ct)
        => FromResult(await _chains.DeleteOwnAsync(processCode.ToUpperInvariant(), legalEntityId, ct));

    [HttpGet("approval-chains/{processCode}/preview")]
    [Authorize(Policy = "Permission:hrm.offboarding.config")]
    public async Task<IActionResult> PreviewChain([FromRoute] string processCode, [FromQuery] Guid employeeId, CancellationToken ct)
        => FromResult(await _chains.PreviewAsync(processCode.ToUpperInvariant(), employeeId, ct));

    public sealed class WithdrawRequest
    {
        public string? Reason { get; set; }
    }

    private sealed class FormFileUpload : IUploadedFile
    {
        private readonly IFormFile _file;
        public FormFileUpload(IFormFile file) => _file = file;
        public string FileName => _file.FileName;
        public string ContentType => string.IsNullOrWhiteSpace(_file.ContentType) ? "application/octet-stream" : _file.ContentType;
        public long Length => _file.Length;
        public Stream OpenReadStream() => _file.OpenReadStream();
    }
}
