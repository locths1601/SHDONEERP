using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Đơn giải trình công — đường HR (TA_CORE_SPEC_V1 §3.4, §6, gói TA-4, T28): xem danh sách, lập thay nhân viên, duyệt (tạo log
/// nguồn Explanation) / từ chối / hủy thay (hủy log của đơn). Mỗi endpoint có policy quyền riêng; service và SP kiểm lại quyền theo
/// pháp nhân của nhân viên / của đơn. Nhân viên và người duyệt được giao dùng <see cref="MyTaRequestsController"/>.
/// </summary>
[Route("api/v1/ta/explanations")]
[Authorize]
public class TaExplanationsController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.explanation.view";
    private const string CreatePolicy = "Permission:ta.explanation.create";
    private const string ApprovePolicy = "Permission:ta.explanation.approve";

    private readonly ITaExplanationReadService _read;
    private readonly ITaExplanationService _write;

    public TaExplanationsController(ITaExplanationReadService read, ITaExplanationService write)
    {
        _read = read;
        _write = write;
    }

    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPaged([FromQuery] TaExplanationQuery q, CancellationToken ct)
        => ApiOk(await _read.GetPagedAsync(q, ct));

    [HttpGet("{id:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var detail = await _read.GetByIdAsync(id, TaRequestActor.Hr, ct);
        return detail == null ? ApiError("NOT_FOUND", "Không tìm thấy đơn giải trình.", StatusCodes.Status404NotFound) : ApiOk(detail);
    }

    [HttpPost]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> Create([FromBody] CreateTaExplanationRequest r, CancellationToken ct)
    {
        var result = await _write.CreateForEmployeeAsync(r, ct);
        return result.Success ? ApiCreated($"/api/v1/ta/explanations/{result.Data!.Id}", result.Data, result.Message) : FromResult(result);
    }

    [HttpPost("{id:guid}/submit")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> Submit(Guid id, [FromBody] TaRequestSubmitRequest r, CancellationToken ct)
        => FromResult(await _write.SubmitAsync(id, TaRequestActor.Hr, r, ct));

    /// <summary>Duyệt thay: tạo log chấm công nguồn Explanation cho mỗi giờ đề xuất, cùng transaction với việc đổi trạng thái.</summary>
    [HttpPost("{id:guid}/approve")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> Approve(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _write.ApproveAsync(id, r, ct));

    [HttpPost("{id:guid}/reject")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> Reject(Guid id, [FromBody] TaRequestDecisionRequest r, CancellationToken ct)
        => FromResult(await _write.RejectAsync(id, r, ct));

    /// <summary>HR hủy thay (nháp, đang chờ hoặc đã duyệt — khi đã duyệt thì hủy luôn các log của đơn); cần quyền duyệt thay và lý do.</summary>
    [HttpPost("{id:guid}/cancel")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> Cancel(Guid id, [FromBody] TaRequestCancelRequest r, CancellationToken ct)
        => FromResult(await _write.CancelAsync(id, TaRequestActor.Hr, r, ct));
}
