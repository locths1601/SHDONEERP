using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Engine tính công: gọi <c>sp_Ta_Timecard_Calculate</c> và trả kết quả, KHÔNG ghi gì (spec §2: engine chỉ tính).
/// Engine tự fail-closed: thiếu người dùng hoặc người dùng không có quyền xem bảng công tại pháp nhân → không có dòng nào.
/// </summary>
public interface ITaTimecardEngine
{
    Task<TaTimecardEngineResult> CalculateAsync(TaTimecardEngineRequest request, CancellationToken ct = default);
}

/// <summary>Đọc bảng công đã lưu qua stored procedure (quyền <c>ta.timecard.view</c>, lọc theo pháp nhân của từng dòng).</summary>
public interface ITaTimecardReadService
{
    /// <summary>Ngày công của một nhân viên trong khoảng ngày (tối đa 62 ngày), theo thứ tự ngày; không gồm dòng đã xoá mềm.</summary>
    Task<IReadOnlyList<TaTimecardDayDto>> GetDaysAsync(TaTimecardDayQuery query, CancellationToken ct = default);
}

/// <summary>
/// Tính lại bảng công: gọi engine rồi lưu kết quả (upsert theo nhân viên + ngày, xoá mềm / hồi sinh, không đụng dữ liệu sửa tay)
/// và ghi nhận lần chạy ở <c>Ta_CalcRuns</c>. Quyền <c>ta.timecard.manage</c> tại pháp nhân.
/// </summary>
public interface ITaTimecardCalculationService
{
    /// <summary>
    /// HR bấm "Tính lại" (trigger Manual), chạy đồng bộ. Lỗi: <c>UNAUTHORIZED</c>, <c>FORBIDDEN</c>, <c>TA_CALC_EMPLOYEE_REQUIRED</c>,
    /// <c>TA_CALC_TOO_MANY_EMPLOYEES</c>, <c>TA_CALC_INVALID_RANGE</c>, <c>TA_CALC_RANGE_TOO_LONG</c>, <c>TA_CALC_EMPLOYEE_NOT_FOUND</c>,
    /// <c>TA_CALC_MULTIPLE_LEGAL_ENTITIES</c>, <c>TA_CALC_FAILED</c> (engine hoặc bước lưu lỗi — lần chạy được ghi trạng thái Failed).
    /// </summary>
    Task<Result<TaCalcRunDto>> RecalculateAsync(RecalculateTaTimecardRequest request, CancellationToken ct = default);
}
