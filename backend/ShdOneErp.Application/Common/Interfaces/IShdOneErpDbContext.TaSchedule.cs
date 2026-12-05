using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — lịch làm việc (gán lịch, đổi ca theo ngày). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial interface IShdOneErpDbContext
{
    DbSet<TaScheduleAssignment> TaScheduleAssignments { get; }
    DbSet<TaDailyOverride> TaDailyOverrides { get; }
}
