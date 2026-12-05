using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — lịch làm việc (gán lịch, đổi ca theo ngày). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial class ShdOneErpDbContext
{
    public DbSet<TaScheduleAssignment> TaScheduleAssignments => Set<TaScheduleAssignment>();
    public DbSet<TaDailyOverride> TaDailyOverrides => Set<TaDailyOverride>();
}
