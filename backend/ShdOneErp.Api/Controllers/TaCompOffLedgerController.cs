using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Sổ nghỉ bù — đường HR (TA_CORE_SPEC_V1 §3.4, §6, §7 "GET comp-off-ledger"; ticket T26). Quyền độc lập
/// <c>ta.leave_balance.view</c> (xem) và <c>ta.leave_balance.edit</c> (điều chỉnh): mỗi endpoint có policy riêng và service kiểm lại quyền
/// tại pháp nhân của nhân viên. Dòng OT / dùng nghỉ bù do tính công ghi, không có endpoint ghi tay. Nhân viên xem sổ của mình qua
/// <see cref="MyTaCompOffLedgerController"/>.
/// </summary>
[Route("api/v1/ta/comp-off-ledger")]
[Authorize]
public class TaCompOffLedgerController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.leave_balance.view";
    private const string EditPolicy = "Permission:ta.leave_balance.edit";

    private readonly ITaCompOffLedgerService _service;

    public TaCompOffLedgerController(ITaCompOffLedgerService service) => _service = service;

    /// <summary>Số dư nghỉ bù theo nhân viên trong các pháp nhân được xem.</summary>
    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPaged([FromQuery] TaCompOffBalanceQuery q, CancellationToken ct)
        => FromResult(await _service.GetPagedAsync(q, ct)); // Kiểm tra đầu vào: TaCompOffBalanceQueryValidator

    /// <summary>Tổng + các dòng sổ của một nhân viên.</summary>
    [HttpGet("{employeeId:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLedger(Guid employeeId, CancellationToken ct)
        => FromResult(await _service.GetLedgerAsync(employeeId, ct));

    /// <summary>HR điều chỉnh (+ / −), bắt buộc ghi chú.</summary>
    [HttpPost("adjustments")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> Adjust([FromBody] CreateTaCompOffAdjustmentRequest r, CancellationToken ct)
        => FromResult(await _service.AdjustAsync(r, ct)); // Kiểm tra đầu vào: CreateTaCompOffAdjustmentValidator
}

/// <summary>
/// Sổ nghỉ bù của tôi — tự phục vụ (TA_CORE_SPEC_V1 §6): chỉ cần đăng nhập. Endpoint không nhận mã nhân viên: stored procedure suy ra
/// nhân viên từ tài khoản đăng nhập nên chỉ trả sổ của chính người gọi.
/// </summary>
[Route("api/v1/me/ta")]
[Authorize]
public class MyTaCompOffLedgerController : ApiControllerBase
{
    private readonly ITaCompOffLedgerReadService _read;

    public MyTaCompOffLedgerController(ITaCompOffLedgerReadService read) => _read = read;

    /// <summary>Tài khoản không gắn nhân viên → <c>null</c> (màn hình hiện trạng thái trống).</summary>
    [HttpGet("comp-off-ledger")]
    public async Task<IActionResult> GetMyCompOffLedger(CancellationToken ct)
        => ApiOk(await _read.GetMineAsync(ct));
}
