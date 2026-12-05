using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — quỹ phép (khai báo quỹ; sổ nghỉ bù ở T26). Khu vực TA khác: thêm file partial riêng, không sửa file này.
public partial interface IShdOneErpDbContext
{
    DbSet<TaLeaveEntitlement> TaLeaveEntitlements { get; }
}
