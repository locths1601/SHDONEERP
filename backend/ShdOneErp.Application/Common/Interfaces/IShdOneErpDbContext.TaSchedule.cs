using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — lịch làm việc (gán lịch, đổi ca theo ngày). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial interface IShdOneErpDbContext
{
    DbSet<TaScheduleAssignment> TaScheduleAssignments { get; }
    DbSet<TaDailyOverride> TaDailyOverrides { get; }

    /// <summary>
    /// Giữ khóa độc quyền trên MỘT đối tượng gán lịch (phạm vi + id) cho tới khi giao dịch hiện tại kết thúc, để hai
    /// người cùng ghi gán lịch của đối tượng đó lần lượt đọc – kiểm tra chồng lấn – ghi, không xen vào nhau (T37).
    /// Phải gọi trong một giao dịch đang mở và TRƯỚC khi đọc các gán lịch hiện có của đối tượng.
    /// </summary>
    /// <returns>false khi chờ quá <paramref name="timeout"/> mà người khác vẫn đang giữ khóa.</returns>
    Task<bool> LockTaScheduleTargetAsync(string scopeType, Guid? scopeId, TimeSpan timeout, CancellationToken ct = default);
}
