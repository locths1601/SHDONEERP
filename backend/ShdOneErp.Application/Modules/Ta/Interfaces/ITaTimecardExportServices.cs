using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Đọc tổng hợp công của một kỳ qua <c>sp_Ta_Timecard_PeriodSummary_Get</c> (migration 20261205_0171). Thủ tục tự fail-closed:
/// dòng nhân viên / OT chỉ có khi người gọi có <c>ta.timecard.export</c> tại pháp nhân của kỳ (quyền xem KHÔNG đủ — rule 40), và
/// không có dòng nào khi số nhân viên vượt <paramref name="maxRows"/>. <c>null</c> = kỳ không tồn tại.
/// </summary>
public interface ITaTimecardExportReader
{
    Task<TaTimecardSummaryData?> ReadAsync(Guid periodId, int maxRows, CancellationToken ct = default);
}

/// <summary>
/// Tổng hợp công theo nhân viên của một kỳ (T36): tệp Excel cho HR và payroll-feed cho lương, cùng một nội dung. Quyền
/// <c>ta.timecard.export</c> độc lập với xem, xét lại tại pháp nhân của kỳ. Lỗi: <c>UNAUTHORIZED</c>, <c>NOT_FOUND</c>,
/// <c>FORBIDDEN</c>, <c>EXPORT_TOO_LARGE</c>, và riêng payroll-feed <c>TA_PERIOD_NOT_LOCKED</c>.
/// </summary>
public interface ITaTimecardExportService
{
    /// <summary>Payroll-feed: chỉ kỳ đã khóa (<c>Locked</c>); kỳ chưa khóa → <c>TA_PERIOD_NOT_LOCKED</c>, không trả số liệu.</summary>
    Task<Result<TaPayrollFeedDto>> GetPayrollFeedAsync(Guid periodId, CancellationToken ct = default);

    /// <summary>Tệp Excel của kỳ ở mọi trạng thái (kỳ chưa khóa ghi rõ "số liệu tạm" trong sheet Thông tin).</summary>
    Task<Result<DownloadedFile>> ExportExcelAsync(Guid periodId, CancellationToken ct = default);
}
