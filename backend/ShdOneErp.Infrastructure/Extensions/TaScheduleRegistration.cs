using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — lịch làm việc: gán lịch, đổi ca theo ngày, bảng phân ca (TA-1).</summary>
internal sealed class TaScheduleRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ITaScheduleReadService, TaScheduleReadService>();
        services.AddScoped<ITaScheduleWriteService, TaScheduleWriteService>();
    }
}
