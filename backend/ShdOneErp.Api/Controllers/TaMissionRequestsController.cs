using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Đơn công tác / làm việc từ xa — đường HR (TA_CORE_SPEC_V1 §3.4, §6, gói TA-4, T22): xem danh sách, lập thay nhân viên,
/// duyệt / từ chối / hủy thay, xem tệp đính kèm. Mỗi endpoint có policy quyền riêng; service và SP kiểm lại quyền theo pháp
/// nhân của nhân viên / của đơn. Nhân viên và người duyệt được giao dùng <see cref="MyTaRequestsController"/>.
/// </summary>
[Route("api/v1/ta/mission-requests")]
[Authorize]
public class TaMissionRequestsController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.mission_request.view";
    private const string CreatePolicy = "Permission:ta.mission_request.create";
    private const string ApprovePolicy = "Permission:ta.mission_request.approve";

    private readonly ITaMissionRequestReadService _read;
    private readonly ITaMissionRequestService _write;
    private readonly ITaRequestAttachmentService _attachments;

    public TaMissionRequestsController(ITaMissionRequestReadService read, ITaMissionRequestService write, ITaRequestAttachmentService attachments)
    {
        _read = read;
        _write = write;
        _attachments = attachments;
    }

    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPaged([FromQuery] TaMissionRequestQuery q, CancellationToken ct)
        => ApiOk(await _read.GetPagedAsync(q, ct));

    [HttpGet("{id:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var detail = await _read.GetByIdAsync(id, TaRequestActor.Hr, ct);
        return detail == null ? ApiError("NOT_FOUND", "Không tìm thấy đơn công tác.", StatusCodes.Status404NotFound) : ApiOk(detail);
    }

    /// <summary>Tệp đính kèm của đơn — cần quyền xem tại pháp nhân của đơn.</summary>
    [HttpGet("{id:guid}/attachments")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetAttachments(Guid id, CancellationToken ct)
        => ApiOk(await _attachments.ListAsync(TaRequestTypes.Mission, id, TaRequestActor.Hr, ct));

    [HttpGet("{id:guid}/attachments/{documentId:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> DownloadAttachment(Guid id, Guid documentId, CancellationToken ct)
    {
        var file = await _attachments.OpenAsync(TaRequestTypes.Mission, id, documentId, TaRequestActor.Hr, ct);
        return file.Success ? File(file.Data!.Content, file.Data.ContentType, file.Data.FileName) : FromResult(file);
    }

    [HttpPost]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> Create([FromBody] CreateTaMissionRequestRequest r, CancellationToken ct)
    {
        var result = await _write.CreateForEmployeeAsync(r, ct);
        return result.Success ? ApiCreated($"/api/v1/ta/mission-requests/{result.Data!.Id}", result.Data, result.Message) : FromResult(result);
    }

    /// <summary>Tải tệp đính kèm cho đơn sắp lập thay nhân viên (multipart, field "file").</summary>
    [HttpPost("attachments")]
    [Authorize(Policy = CreatePolicy)]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> UploadAttachment([FromQuery] Guid employeeId, IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _attachments.UploadAsync(TaRequestTypes.Mission, TaRequestActor.Hr, employeeId, new TaFormFileUpload(file), ct));

    [HttpPost("{id:guid}/submit")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> Submit(Guid id, [FromBody] TaRequestSubmitRequest r, CancellationToken ct)
        => FromResult(await _write.SubmitAsync(id, TaRequestActor.Hr, r, ct));

    [HttpPost("{id:guid}/approve")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> Approve(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _write.ApproveAsync(id, r, ct));

    [HttpPost("{id:guid}/reject")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> Reject(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _write.RejectAsync(id, r, ct));

    /// <summary>HR hủy thay (đơn nháp, đang chờ hoặc đã duyệt) — cần quyền duyệt thay và lý do.</summary>
    [HttpPost("{id:guid}/cancel")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> Cancel(Guid id, [FromBody] TaRequestCancelRequest r, CancellationToken ct)
        => FromResult(await _write.CancelAsync(id, TaRequestActor.Hr, r, ct));
}
