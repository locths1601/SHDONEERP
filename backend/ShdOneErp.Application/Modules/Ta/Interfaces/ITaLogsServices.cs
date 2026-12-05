using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>Đọc dữ liệu khu vực log chấm công qua stored procedure. Phạm vi: pháp nhân mà người dùng có <c>ta.log.view</c>.</summary>
public interface ITaLogsReadService
{
    /// <summary>Hồ sơ chấm công — mỗi dòng một nhân viên, kể cả nhân viên chưa có hồ sơ.</summary>
    Task<PagedResult<TaEmployeeTimeProfileRowDto>> GetProfilesAsync(TaEmployeeTimeProfileQuery query, CancellationToken ct = default);

    /// <summary>Log chấm công (kể cả log đã hủy), mới nhất trước.</summary>
    Task<PagedResult<TaAttendanceLogRowDto>> GetLogsAsync(TaAttendanceLogQuery query, CancellationToken ct = default);
}

/// <summary>
/// Ghi hồ sơ chấm công của nhân viên. Quyền <c>ta.log.create</c> tại pháp nhân của nhân viên
/// (Q-PERM-1: chưa có mã quyền riêng cho hồ sơ chấm công — TBD, đang áp mặc định).
/// </summary>
public interface ITaLogsProfileWriteService
{
    /// <summary>
    /// Tạo hồ sơ nếu nhân viên chưa có, ngược lại cập nhật. Lỗi: <c>NOT_FOUND</c>, <c>FORBIDDEN</c>,
    /// <c>DUPLICATE_CODE</c> (mã máy đã dùng cho nhân viên khác cùng pháp nhân), <c>CONCURRENCY_CONFLICT</c>.
    /// </summary>
    Task<Result> SaveAsync(Guid employeeId, SaveTaEmployeeTimeProfileRequest request, CancellationToken ct = default);
}

/// <summary>
/// Ghi log chấm công: HR thêm log bằng tay (<c>ta.log.create</c>) và hủy log (<c>ta.log.delete</c>), quyền xét tại pháp nhân
/// của nhân viên / của log. Log không sửa, không xóa. Mỗi lần thêm / hủy phát <c>TaAttendanceLogChangedEvent</c> qua outbox.
/// </summary>
public interface ITaLogsWriteService
{
    /// <summary>
    /// Thêm log nguồn "Manual" với giờ địa phương cắt về phút; trả Id của log. Lỗi: <c>NOT_FOUND</c>, <c>FORBIDDEN</c>,
    /// <c>LOG_TIME_IN_FUTURE</c>, <c>DUPLICATE_LOG</c> (nhân viên đã có log còn hiệu lực đúng phút đó).
    /// </summary>
    Task<Result<Guid>> AddManualAsync(AddTaManualLogRequest request, CancellationToken ct = default);

    /// <summary>
    /// Hủy log kèm lý do. Lỗi: <c>NOT_FOUND</c>, <c>FORBIDDEN</c>, <c>VOID_REASON_REQUIRED</c>,
    /// <c>CONCURRENCY_CONFLICT</c> (log đã được hủy trước đó).
    /// </summary>
    Task<Result> VoidAsync(Guid logId, VoidTaAttendanceLogRequest request, CancellationToken ct = default);
}
