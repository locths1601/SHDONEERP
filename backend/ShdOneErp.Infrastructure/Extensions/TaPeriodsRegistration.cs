using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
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

        // Duyệt bảng công theo đơn vị (T35). Quy tắc đơn vị / người duyệt (Q-UNIT-1) chỉ nằm ở TaUnitApprovalPolicy.
        services.AddScoped<ITaUnitApprovalPolicy, TaUnitApprovalPolicy>();
        services.AddScoped<ITaPeriodApprovalService, TaPeriodApprovalService>();
        services.AddScoped<ITaPeriodApprovalReadService, TaPeriodApprovalReadService>();
        services.AddScoped<ITaPeriodApprovalViewService, TaPeriodApprovalViewService>();
        services.AddSingleton<IWorkflowInstanceOwner, TaPeriodApprovalWorkflowOwner>();

        // Nhân viên xác nhận công + tự xác nhận khi quá hạn (T34). Hẹn giờ bền: Sys_Timers + TimerDispatchHostedService (Timers:DispatchEnabled).
        services.TryAddSingleton(TimeProvider.System);
        services.AddScoped<ITaPeriodConfirmationService, TaPeriodConfirmationService>();
        services.AddScoped<ITaPeriodConfirmationReadService, TaPeriodConfirmationReadService>();
        services.AddScoped<ITaPeriodConfirmationViewService, TaPeriodConfirmationViewService>();
        services.AddScoped<ITimerHandler, TaPeriodConfirmationAutoConfirmTimerHandler>();
    }
}
