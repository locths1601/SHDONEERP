using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — log chấm công: hồ sơ chấm công của nhân viên, log, import, thiết bị (TA-2).</summary>
internal sealed class TaLogsRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ITaLogsReadService, TaLogsReadService>();
        services.AddScoped<ITaLogsProfileWriteService, TaLogsProfileWriteService>();
        services.AddScoped<ITaLogsWriteService, TaLogsWriteService>();
        services.AddScoped<ITaLogsImportService, TaLogsImportService>();
    }
}
