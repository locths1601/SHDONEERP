using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — đơn từ có duyệt (đơn nghỉ; công tác, OT, trễ/sớm, giải trình thêm vào đây). Khu vực TA khác: file partial riêng.
public partial class ShdOneErpDbContext
{
    public DbSet<TaLeaveRequest> TaLeaveRequests => Set<TaLeaveRequest>();
    public DbSet<TaMissionRequest> TaMissionRequests => Set<TaMissionRequest>();
    public DbSet<TaOtRequest> TaOtRequests => Set<TaOtRequest>();
    public DbSet<TaAttendanceExplanation> TaAttendanceExplanations => Set<TaAttendanceExplanation>();
    public DbSet<TaLateEarlyRequest> TaLateEarlyRequests => Set<TaLateEarlyRequest>();
    public DbSet<TaApprovalLevelRule> TaApprovalLevelRules => Set<TaApprovalLevelRule>();
    public DbSet<TaRequestApprovalStep> TaRequestApprovalSteps => Set<TaRequestApprovalStep>();
}
