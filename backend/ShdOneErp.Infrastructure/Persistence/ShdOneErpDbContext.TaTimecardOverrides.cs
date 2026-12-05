using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — sửa tay ngày công (T32, D11). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial class ShdOneErpDbContext
{
    public DbSet<TaTimecardDayOverride> TaTimecardDayOverrides => Set<TaTimecardDayOverride>();
}
