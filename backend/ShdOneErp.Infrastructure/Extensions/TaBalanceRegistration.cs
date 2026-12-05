using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — quỹ phép (TA-4, T21): khai báo / nhập quỹ, số dư, cổng quỹ cho đơn nghỉ; sổ nghỉ bù (T26).</summary>
internal sealed class TaBalanceRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ITaLeaveBalanceReadService, TaLeaveBalanceReadService>();
        services.AddScoped<ITaLeaveEntitlementWriteService, TaLeaveEntitlementWriteService>();
        services.AddScoped<ITaLeaveEntitlementImportService, TaLeaveEntitlementImportService>();
        // Khu vực Đơn từ (TaLeaveRequestService) nhận cổng này qua DI khi gửi duyệt đơn nghỉ.
        services.AddScoped<ITaLeaveBalanceGuard, TaLeaveBalanceGuard>();
        // Sổ nghỉ bù (T26). Việc ghi dòng OT / dùng nghỉ bù đi cùng đường ghi bảng công (TaTimecardBatchWriter), không cần đăng ký.
        services.AddScoped<ITaCompOffLedgerReadService, TaCompOffLedgerReadService>();
        services.AddScoped<ITaCompOffLedgerService, TaCompOffLedgerService>();
    }
}
