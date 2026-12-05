using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Bảng công (TA_CORE_SPEC_V1 §7 — Bảng công, gói TA-3): lưới tháng nhân viên × ngày, chi tiết một ngày, ngày công của một
/// nhân viên, HR tính lại (tức thì cho ít nhân viên, hoặc nền theo lô — T17) và danh sách lần tính.
/// Policy của endpoint chỉ là cổng ngoài; phạm vi pháp nhân được kiểm tra lại ở tầng service / stored procedure.
/// </summary>
[Route("api/v1/ta/timecards")]
[Authorize]
public class TaTimecardController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.timecard.view";
    private const string ManagePolicy = "Permission:ta.timecard.manage";
    private const string EditPolicy = "Permission:ta.timecard.edit";

    private readonly ITaTimecardReadService _read;
    private readonly ITaTimecardViewService _view;
    private readonly ITaTimecardCalculationService _calculation;
    private readonly ITaCalcRunService _runs;
    private readonly ITaTimecardOverrideService _overrides;

    public TaTimecardController(ITaTimecardReadService read, ITaTimecardViewService view, ITaTimecardCalculationService calculation,
        ITaCalcRunService runs, ITaTimecardOverrideService overrides)
    {
        _overrides = overrides;
        _read = read;
        _view = view;
        _calculation = calculation;
        _runs = runs;
    }

    /// <summary>Lưới bảng công: phân trang theo nhân viên, mỗi dòng kèm các ngày trong khoảng (tối đa 62 ngày) và tổng.</summary>
    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetGrid([FromQuery] TaTimecardGridQuery q, CancellationToken ct)
        => FromResult(await _view.GetGridAsync(q, ct)); // Kiểm tra đầu vào: TaTimecardGridQueryValidator

    /// <summary>
    /// Chi tiết một ngày công của một nhân viên. <c>debug=true</c> kèm phần debug và cần thêm quyền <c>ta.timecard.manage</c>
    /// tại pháp nhân của ngày (kiểm tra ở tầng service — thiếu quyền trả 403).
    /// </summary>
    [HttpGet("{employeeId:guid}/{date:datetime}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDay(Guid employeeId, DateTime date, [FromQuery] bool debug = false, CancellationToken ct = default)
        => FromResult(await _view.GetDayAsync(employeeId, DateOnly.FromDateTime(date), debug, ct));

    /// <summary>Ngày công đã lưu của một nhân viên trong khoảng ngày (tối đa 62 ngày).</summary>
    [HttpGet("days")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDays([FromQuery] TaTimecardDayQuery q, CancellationToken ct)
        => ApiOk(await _read.GetDaysAsync(q, ct)); // Kiểm tra đầu vào: TaTimecardDayQueryValidator

    /// <summary>HR tính lại bảng công cho (các) nhân viên trong khoảng ngày; trả về lần chạy vừa thực hiện.</summary>
    [HttpPost("recalculate")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Recalculate([FromBody] RecalculateTaTimecardRequest r, CancellationToken ct)
        => FromResult(await _calculation.RecalculateAsync(r, ct));

    /// <summary>
    /// HR tính lại NỀN cho một pháp nhân (danh sách nhân viên, một đơn vị kèm đơn vị con, hoặc cả pháp nhân) trong khoảng ngày:
    /// trả ngay lần chạy ở trạng thái Queued; worker nền xử lý theo lô 200 nhân viên (T17).
    /// </summary>
    [HttpPost("runs")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> StartRun([FromBody] StartTaCalcRunRequest r, CancellationToken ct)
        => FromResult(await _runs.StartAsync(r, ct)); // Kiểm tra đầu vào: StartTaCalcRunRequestValidator

    /// <summary>Danh sách lần tính công (chờ / đang chạy / xong / lỗi, số lượng, lỗi) của các pháp nhân được quản lý, mới nhất trước.</summary>
    [HttpGet("runs")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> GetRuns([FromQuery] TaCalcRunQuery q, CancellationToken ct)
        => FromResult(await _runs.GetRunsAsync(q, ct)); // Kiểm tra đầu vào: TaCalcRunQueryValidator

    /// <summary>
    /// HR sửa tay một trường số của ngày công (lý do bắt buộc, gửi kèm RowVersion của ngày đang xem). Sửa tay đang hiệu lực trước đó
    /// của trường bị vô hiệu và giữ làm lịch sử; tính lại không ghi đè (D11). Quyền <c>ta.timecard.edit</c> tại pháp nhân của ngày.
    /// </summary>
    [HttpPut("{dayId:guid}/overrides")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> SetOverride(Guid dayId, [FromBody] SetTaTimecardOverrideRequest r, CancellationToken ct)
        => FromResult(await _overrides.SetAsync(dayId, r, ct)); // Kiểm tra đầu vào: SetTaTimecardOverrideRequestValidator + entity

    /// <summary>Gỡ sửa tay đang hiệu lực của một trường: giá trị hiệu lực quay về giá trị bộ tính công.</summary>
    [HttpDelete("{dayId:guid}/overrides/{fieldName}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> RemoveOverride(Guid dayId, string fieldName, [FromQuery] string? rowVersion, CancellationToken ct)
        => FromResult(await _overrides.RemoveAsync(dayId, fieldName, rowVersion, ct));
}
