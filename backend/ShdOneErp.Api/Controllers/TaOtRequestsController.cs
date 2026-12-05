using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Đơn làm thêm giờ — đường HR (TA_CORE_SPEC_V1 §3.4, §6, gói TA-4, T24): xem danh sách, lập thay nhân viên (kể cả đăng ký
/// bổ sung trong hạn), duyệt / từ chối / hủy thay. Mỗi endpoint có policy quyền riêng; service và SP kiểm lại quyền theo pháp
/// nhân của nhân viên / của đơn. Nhân viên và người duyệt được giao dùng <see cref="MyTaRequestsController"/>.
/// </summary>
[Route("api/v1/ta/ot-requests")]
[Authorize]
public class TaOtRequestsController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.ot_request.view";
    private const string CreatePolicy = "Permission:ta.ot_request.create";
    private const string ApprovePolicy = "Permission:ta.ot_request.approve";

    private readonly ITaOtRequestReadService _read;
    private readonly ITaOtRequestService _write;

    public TaOtRequestsController(ITaOtRequestReadService read, ITaOtRequestService write)
    {
        _read = read;
        _write = write;
    }

    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPaged([FromQuery] TaOtRequestQuery q, CancellationToken ct)
        => ApiOk(await _read.GetPagedAsync(q, ct));

    [HttpGet("{id:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var detail = await _read.GetByIdAsync(id, TaRequestActor.Hr, ct);
        return detail == null ? ApiError("NOT_FOUND", "Không tìm thấy đơn làm thêm giờ.", StatusCodes.Status404NotFound) : ApiOk(detail);
    }

    /// <summary>Lựa chọn khi lập thay nhân viên (nghỉ bù, hạn đăng ký bổ sung) — theo pháp nhân của nhân viên.</summary>
    [HttpGet("options")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> GetOptions([FromQuery] Guid employeeId, CancellationToken ct)
        => ApiOk(await _read.GetOptionsAsync(employeeId, ct));

    [HttpPost]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> Create([FromBody] CreateTaOtRequestRequest r, CancellationToken ct)
    {
        var result = await _write.CreateForEmployeeAsync(r, ct);
        return result.Success ? ApiCreated($"/api/v1/ta/ot-requests/{result.Data!.Id}", result.Data, result.Message) : FromResult(result);
    }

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
