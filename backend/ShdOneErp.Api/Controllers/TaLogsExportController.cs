using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Xuất log chấm công ra Excel (T09, spec §6: <c>ta.log.export</c>). Rule 40: quyền xuất độc lập — xem được log mà không có
/// quyền xuất thì 403; service xét lại quyền xuất tại pháp nhân đã chọn và thủ tục đọc chỉ lấy log của pháp nhân có quyền xuất.
/// </summary>
[Route("api/v1/ta/logs")]
[Authorize]
public class TaLogsExportController : ApiControllerBase
{
    private const string ExportPolicy = "Permission:ta.log.export";

    private readonly ITaLogsExportService _export;

    public TaLogsExportController(ITaLogsExportService export) => _export = export;

    /// <summary>
    /// Tệp .xlsx của danh sách log theo bộ lọc hiện tại (khoảng ngày bắt buộc; tên tệp mang khoảng ngày). Vượt giới hạn số
    /// dòng → 400 <c>EXPORT_TOO_LARGE</c> kèm số log khớp và giới hạn.
    /// </summary>
    [HttpGet("export")]
    [Authorize(Policy = ExportPolicy)]
    public async Task<IActionResult> Export([FromQuery] TaAttendanceLogExportQuery q, CancellationToken ct)
    {
        var result = await _export.ExportAsync(q, ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }
}
