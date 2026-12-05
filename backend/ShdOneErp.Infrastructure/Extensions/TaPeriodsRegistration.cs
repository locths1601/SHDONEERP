using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — kỳ công (TA-5, T30): danh sách, tạo, chuyển trạng thái, mở lại; kiểm "ngày đã khóa" cho các khu vực khác (T31).</summary>
internal sealed class TaPeriodsRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ITaPeriodReadService, TaPeriodReadService>();
        services.AddScoped<ITaPeriodViewService, TaPeriodViewService>();
        services.AddScoped<ITaPeriodWriteService, TaPeriodWriteService>();
        // Mọi khu vực ghi dữ liệu TA nhận cổng này qua DI để từ chối thay đổi trong kỳ đã khóa (T31).
        services.AddScoped<ITaPeriodLockGuard, TaPeriodLockGuard>();
    }
}
