using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — đơn từ có duyệt (đơn nghỉ; công tác, OT, trễ/sớm, giải trình thêm vào đây). Khu vực TA khác: file partial riêng.
public partial interface IShdOneErpDbContext
{
    DbSet<TaLeaveRequest> TaLeaveRequests { get; }
    DbSet<TaMissionRequest> TaMissionRequests { get; }
    DbSet<TaOtRequest> TaOtRequests { get; }
    DbSet<TaAttendanceExplanation> TaAttendanceExplanations { get; }
    DbSet<TaLateEarlyRequest> TaLateEarlyRequests { get; }
    DbSet<TaApprovalLevelRule> TaApprovalLevelRules { get; }
    DbSet<TaRequestApprovalStep> TaRequestApprovalSteps { get; }
}
