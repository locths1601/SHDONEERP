using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>Đọc dữ liệu khu vực log chấm công qua stored procedure. Phạm vi: pháp nhân mà người dùng có <c>ta.log.view</c>.</summary>
public interface ITaLogsReadService
{
    /// <summary>Hồ sơ chấm công — mỗi dòng một nhân viên, kể cả nhân viên chưa có hồ sơ.</summary>
    Task<PagedResult<TaEmployeeTimeProfileRowDto>> GetProfilesAsync(TaEmployeeTimeProfileQuery query, CancellationToken ct = default);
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
