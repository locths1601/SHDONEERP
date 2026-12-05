using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — bảng công: engine tính công, lưu kết quả và lần chạy, đọc ngày công (TA-3).</summary>
internal sealed class TaTimecardRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ITaTimecardEngine, TaTimecardEngine>();
        services.AddScoped<ITaTimecardReadService, TaTimecardReadService>();
        services.AddScoped<ITaTimecardCalculationService, TaTimecardCalculationService>();
        services.AddScoped<ITaTimecardViewService, TaTimecardViewService>();
    }
}
