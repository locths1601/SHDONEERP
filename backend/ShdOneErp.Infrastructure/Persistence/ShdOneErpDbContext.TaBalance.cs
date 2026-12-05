using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — quỹ phép (khai báo quỹ — T21; sổ nghỉ bù — T26). Khu vực TA khác: thêm file partial riêng, không sửa file này.
public partial class ShdOneErpDbContext
{
    public DbSet<TaLeaveEntitlement> TaLeaveEntitlements => Set<TaLeaveEntitlement>();
    public DbSet<TaCompOffLedgerEntry> TaCompOffLedger => Set<TaCompOffLedgerEntry>();
}
