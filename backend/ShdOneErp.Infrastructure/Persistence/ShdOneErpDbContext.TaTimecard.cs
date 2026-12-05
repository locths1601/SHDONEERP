using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — bảng công (kết quả ngày, lần chạy tính công). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial class ShdOneErpDbContext
{
    public DbSet<TaTimecardDay> TaTimecardDays => Set<TaTimecardDay>();
    public DbSet<TaCalcRun> TaCalcRuns => Set<TaCalcRun>();
}
