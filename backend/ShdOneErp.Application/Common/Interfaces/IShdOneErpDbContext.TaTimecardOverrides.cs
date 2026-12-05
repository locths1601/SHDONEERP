using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — sửa tay ngày công (T32, D11). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial interface IShdOneErpDbContext
{
    DbSet<TaTimecardDayOverride> TaTimecardDayOverrides { get; }
}
