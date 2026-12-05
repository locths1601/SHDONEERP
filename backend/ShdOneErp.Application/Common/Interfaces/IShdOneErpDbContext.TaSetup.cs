using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — danh mục thiết lập. Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial interface IShdOneErpDbContext
{
    DbSet<TaLogRule> TaLogRules { get; }
    DbSet<TaLateEarlyRule> TaLateEarlyRules { get; }
    DbSet<TaGeneralRule> TaGeneralRules { get; }
    DbSet<TaOtScaleSet> TaOtScaleSets { get; }
    DbSet<TaShift> TaShifts { get; }
    DbSet<TaDailyPattern> TaDailyPatterns { get; }
    DbSet<TaWeeklyPattern> TaWeeklyPatterns { get; }
    DbSet<TaLeaveType> TaLeaveTypes { get; }
    DbSet<TaLegalEntitySetting> TaLegalEntitySettings { get; }
}
