using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — bảng công (kết quả ngày, lần chạy tính công). Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial interface IShdOneErpDbContext
{
    DbSet<TaTimecardDay> TaTimecardDays { get; }
    DbSet<TaCalcRun> TaCalcRuns { get; }
}
