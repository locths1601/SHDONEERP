using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Đọc log để xuất qua stored procedure <c>sp_Ta_Log_Export</c> (migration 20261205_0163). Phạm vi: pháp nhân mà người dùng có
/// <c>ta.log.export</c> — KHÔNG phải quyền xem (rule 40). Quá <paramref name="maxRows"/> log thì không trả dòng nào, chỉ trả tổng số.
/// </summary>
public interface ITaLogsExportReader
{
    Task<TaAttendanceLogExportData> ReadAsync(TaAttendanceLogExportQuery query, int maxRows, CancellationToken ct = default);
}

/// <summary>
/// Xuất danh sách log chấm công đang lọc ra tệp Excel (T09). Quyền <c>ta.log.export</c> độc lập với mọi quyền log khác,
/// xét lại tại pháp nhân đã chọn (hoặc ở ít nhất một pháp nhân khi không chọn). Lỗi: <c>UNAUTHORIZED</c>, <c>FORBIDDEN</c>,
/// <c>DATE_RANGE_REQUIRED</c>, <c>INVALID_DATE_RANGE</c>, <c>EXPORT_TOO_LARGE</c> (vượt giới hạn số dòng, kèm số log khớp và giới hạn).
/// </summary>
public interface ITaLogsExportService
{
    Task<Result<DownloadedFile>> ExportAsync(TaAttendanceLogExportQuery query, CancellationToken ct = default);
}
