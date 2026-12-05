using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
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
        // T07 — chấm công web của chính nhân viên; đồng hồ hệ thống thay được trong test.
        services.TryAddSingleton(TimeProvider.System);
        services.AddScoped<ITaLogsCheckInService, TaLogsCheckInService>();
        // T08 — thiết bị chấm công và máy đẩy log bằng khóa API.
        services.AddScoped<ITaLogsDeviceService, TaLogsDeviceService>();
        services.AddScoped<ITaLogsDevicePushService, TaLogsDevicePushService>();
        // T09 — xuất log ra Excel (quyền ta.log.export, đọc qua sp_Ta_Log_Export).
        services.AddScoped<ITaLogsExportReader, TaLogsExportReadService>();
        services.AddScoped<ITaLogsExportService, TaLogsExportService>();
    }
}
