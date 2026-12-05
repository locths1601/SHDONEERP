using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của TA — danh mục thiết lập. Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial class ShdOneErpDbContext
{
    public DbSet<TaLogRule> TaLogRules => Set<TaLogRule>();
    public DbSet<TaLateEarlyRule> TaLateEarlyRules => Set<TaLateEarlyRule>();
    public DbSet<TaGeneralRule> TaGeneralRules => Set<TaGeneralRule>();
    public DbSet<TaOtScaleSet> TaOtScaleSets => Set<TaOtScaleSet>();
    public DbSet<TaShift> TaShifts => Set<TaShift>();
    public DbSet<TaDailyPattern> TaDailyPatterns => Set<TaDailyPattern>();
    public DbSet<TaWeeklyPattern> TaWeeklyPatterns => Set<TaWeeklyPattern>();
    public DbSet<TaLeaveType> TaLeaveTypes => Set<TaLeaveType>();
    public DbSet<TaLegalEntitySetting> TaLegalEntitySettings => Set<TaLegalEntitySetting>();
}
