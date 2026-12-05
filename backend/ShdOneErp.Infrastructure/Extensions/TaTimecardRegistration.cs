using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Infrastructure.Services.Ta;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — bảng công: engine tính công, lưu kết quả và lần chạy, đọc ngày công (TA-3); tính lại nền + worker (T17);
/// tính lại khi đơn được quyết định (T20); tính công hằng đêm (T33).</summary>
internal sealed class TaTimecardRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ITaTimecardEngine, TaTimecardEngine>();
        services.AddScoped<ITaShiftSimulator, TaShiftSimulator>();                    // giả lập một ngày của ca (S3)
        services.AddScoped<ITaShiftSimulationService, TaShiftSimulationService>();
        services.AddScoped<ITaTimecardReadService, TaTimecardReadService>();
        services.AddScoped<ITaTimecardCalculationService, TaTimecardCalculationService>();
        services.AddScoped<ITaTimecardViewService, TaTimecardViewService>();
        services.AddScoped<ITaTimecardOverrideService, TaTimecardOverrideService>();   // sửa tay (T32)
        services.AddScoped<ITaTimecardExportReader, TaTimecardExportReadService>();    // tổng hợp công: Excel + payroll-feed (T36)
        services.AddScoped<ITaTimecardExportService, TaTimecardExportService>();

        // Tính lại nền (T17): một lớp phục vụ cả HR (ITaCalcRunService) lẫn lần chạy hệ thống (ITaCalcRunQueue — T18, T20, T33).
        services.AddScoped<TaCalcRunService>();
        services.AddScoped<ITaCalcRunService>(sp => sp.GetRequiredService<TaCalcRunService>());
        services.AddScoped<ITaCalcRunQueue>(sp => sp.GetRequiredService<TaCalcRunService>());
        services.AddScoped<ITaCalcRunReadService, TaTimecardRunReadService>();
        services.AddScoped<ITaCalcRunProcessor, TaCalcRunProcessor>();
        services.AddScoped<ITaServiceUser, TaTimecardServiceUser>();

        // Log thay đổi ⇒ tính lại (T18): handler outbox ghi nhận, worker nền gộp thành lần chạy LogChanged.
        services.AddScoped<TaLogChangeRecalcService>();
        services.AddScoped<IEventHandler<TaAttendanceLogChangedEvent>>(sp => sp.GetRequiredService<TaLogChangeRecalcService>());
        services.AddScoped<ITaLogChangeRecalc>(sp => sp.GetRequiredService<TaLogChangeRecalcService>());

        // Tính lại khi đơn được duyệt / đơn đã duyệt bị hủy (T20): nghe sự kiện outbox của nhân duyệt, xếp hàng lần chạy hệ thống.
        services.AddScoped<TaTimecardRequestRecalculationHandler>();
        services.AddScoped<IEventHandler<TaRequestApprovedEvent>>(sp => sp.GetRequiredService<TaTimecardRequestRecalculationHandler>());
        services.AddScoped<IEventHandler<TaRequestCancelledAfterApprovalEvent>>(sp => sp.GetRequiredService<TaTimecardRequestRecalculationHandler>());
        if (configuration.GetValue(TaCalcRunHostedService.EnabledKey, true))
            services.AddHostedService<TaCalcRunHostedService>();

        // Tính công hằng đêm (T33): 02:00 giờ pháp nhân xếp hàng lần chạy Nightly; "chạy ngay" (ITaNightlyCalcJob) có cả khi tắt job.
        services.AddScoped<ITaNightlyCalcJob, TaNightlyCalcJob>();
        if (configuration.GetValue(TaNightlyCalcHostedService.EnabledKey, true))
            services.AddHostedService<TaNightlyCalcHostedService>();
    }
}
