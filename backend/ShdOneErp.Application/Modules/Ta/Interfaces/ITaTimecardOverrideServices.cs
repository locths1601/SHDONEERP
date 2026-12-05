using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Sửa tay ngày công (D11, T32): giá trị sửa tay lưu riêng ở <c>Ta_TimecardDayOverrides</c>, tính lại không ghi đè. Cần quyền
/// <c>ta.timecard.edit</c> tại pháp nhân của ngày công. Lỗi chung: <c>UNAUTHORIZED</c>, <c>NOT_FOUND</c> (ngày chưa tính / đã xoá mềm),
/// <c>FORBIDDEN</c>, <c>INVALID_ROW_VERSION</c>, <c>CONCURRENCY_CONFLICT</c> (ngày đã đổi từ lúc người dùng mở), <c>TA_PERIOD_LOCKED</c>,
/// <c>TA_TIMECARD_BUSY</c> (đang có lần tính công của pháp nhân ghi dở).
/// </summary>
public interface ITaTimecardOverrideService
{
    /// <summary>
    /// Thêm / thay sửa tay của một trường; sửa tay đang hiệu lực trước đó của trường bị vô hiệu (giữ làm lịch sử).
    /// Lỗi thêm: <c>TA_OVERRIDE_FIELD_NOT_ALLOWED</c>, <c>TA_OVERRIDE_VALUE_INVALID</c>, <c>TA_OVERRIDE_REASON_REQUIRED</c>,
    /// <c>TA_OVERRIDE_REASON_TOO_LONG</c>.
    /// </summary>
    Task<Result<TaTimecardOverrideResultDto>> SetAsync(Guid timecardDayId, SetTaTimecardOverrideRequest request, CancellationToken ct = default);

    /// <summary>Gỡ sửa tay đang hiệu lực của một trường → giá trị hiệu lực quay về giá trị bộ tính công. Không có sửa tay → <c>NOT_FOUND</c>.</summary>
    Task<Result<TaTimecardOverrideResultDto>> RemoveAsync(Guid timecardDayId, string fieldName, string? rowVersionBase64, CancellationToken ct = default);
}
