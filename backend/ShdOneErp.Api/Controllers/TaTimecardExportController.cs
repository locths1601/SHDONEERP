using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Tổng hợp công theo nhân viên của một kỳ công (T36; spec §7, TA-DEC-08): tệp Excel cho HR và payroll-feed cho lương, cùng nội dung.
/// Rule 40: quyền <c>ta.timecard.export</c> độc lập — xem được bảng công mà không có quyền xuất thì 403; service xét lại quyền xuất tại
/// pháp nhân của kỳ và thủ tục đọc chỉ trả dòng khi người gọi có quyền đó.
/// </summary>
[Authorize]
public class TaTimecardExportController : ApiControllerBase
{
    private const string ExportPolicy = "Permission:ta.timecard.export";

    private readonly ITaTimecardExportService _export;

    public TaTimecardExportController(ITaTimecardExportService export) => _export = export;

    /// <summary>
    /// Tệp .xlsx tổng hợp công của kỳ (mọi trạng thái; kỳ chưa khóa ghi "số liệu tạm"). Lỗi: 404 kỳ không tồn tại, 403 thiếu quyền,
    /// 400 <c>EXPORT_TOO_LARGE</c>.
    /// </summary>
    [HttpGet("api/v1/ta/timecards/export")]
    [Authorize(Policy = ExportPolicy)]
    public async Task<IActionResult> ExportExcel([FromQuery] Guid periodId, CancellationToken ct)
    {
        var result = await _export.ExportExcelAsync(periodId, ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    /// <summary>Payroll-feed: tổng hợp công của kỳ ĐÃ KHÓA (kỳ chưa khóa → 400 <c>TA_PERIOD_NOT_LOCKED</c>).</summary>
    [HttpGet("api/v1/ta/payroll-feed")]
    [Authorize(Policy = ExportPolicy)]
    public async Task<IActionResult> GetPayrollFeed([FromQuery] Guid periodId, CancellationToken ct)
        => FromResult(await _export.GetPayrollFeedAsync(periodId, ct));
}
