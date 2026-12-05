using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — log chấm công (hồ sơ chấm công, log, thiết bị…). Khu vực TA khác: thêm file partial riêng, không sửa file này.
public partial class ShdOneErpDbContext
{
    public DbSet<TaEmployeeTimeProfile> TaEmployeeTimeProfiles => Set<TaEmployeeTimeProfile>();
    public DbSet<TaAttendanceLog> TaAttendanceLogs => Set<TaAttendanceLog>();
    public DbSet<TaLogImportBatch> TaLogImportBatches => Set<TaLogImportBatch>();
    public DbSet<TaDevice> TaDevices => Set<TaDevice>();
}
