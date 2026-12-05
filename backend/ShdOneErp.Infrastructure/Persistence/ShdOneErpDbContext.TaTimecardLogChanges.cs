using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — bảng công: thay đổi log chờ tính lại (T18). File riêng để không đụng partial của T17.
public partial class ShdOneErpDbContext
{
    public DbSet<TaCalcLogChange> TaCalcLogChanges => Set<TaCalcLogChange>();
}
