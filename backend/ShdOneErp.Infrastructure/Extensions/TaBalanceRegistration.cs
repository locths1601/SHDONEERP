using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — quỹ phép (TA-4, T21): khai báo / nhập quỹ, số dư, cổng quỹ cho đơn nghỉ. Sổ nghỉ bù (T26) thêm vào đây.</summary>
internal sealed class TaBalanceRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ITaLeaveBalanceReadService, TaLeaveBalanceReadService>();
        services.AddScoped<ITaLeaveEntitlementWriteService, TaLeaveEntitlementWriteService>();
        services.AddScoped<ITaLeaveEntitlementImportService, TaLeaveEntitlementImportService>();
        // Khu vực Đơn từ (TaLeaveRequestService) nhận cổng này qua DI khi gửi duyệt đơn nghỉ.
        services.AddScoped<ITaLeaveBalanceGuard, TaLeaveBalanceGuard>();
    }
}
