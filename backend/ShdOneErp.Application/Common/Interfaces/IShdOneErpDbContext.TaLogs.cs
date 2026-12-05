using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — log chấm công (hồ sơ chấm công, log, thiết bị…). Khu vực TA khác: thêm file partial riêng, không sửa file này.
public partial interface IShdOneErpDbContext
{
    DbSet<TaEmployeeTimeProfile> TaEmployeeTimeProfiles { get; }
    DbSet<TaAttendanceLog> TaAttendanceLogs { get; }
    DbSet<TaLogImportBatch> TaLogImportBatches { get; }
    DbSet<TaDevice> TaDevices { get; }
}
