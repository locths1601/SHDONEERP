using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — đơn từ có duyệt (TA-4): nhân duyệt dùng chung + đơn nghỉ. Loại đơn mới thêm service của mình vào đây.</summary>
internal sealed class TaRequestsRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        // Nhân duyệt (dùng chung mọi loại đơn)
        services.AddScoped<ITaApprovalKernel, TaApprovalKernel>();
        // Cấp duyệt bổ sung theo điều kiện (T29): lập chuỗi cấp lúc gửi + cấu hình của HR
        services.AddScoped<ITaApprovalLevelPlanner, TaApprovalLevelPlanner>();
        services.AddScoped<ITaApprovalLevelRuleService, TaApprovalLevelRuleService>();
        services.AddScoped<ITaApprovalLevelRuleReadService, TaApprovalLevelRuleReadService>();
        // Engine workflow chung không chạm được instance của đơn TA: quyết định chỉ đi qua nhân duyệt.
        services.AddSingleton<IWorkflowInstanceOwner, TaRequestWorkflowOwner>();
        services.AddScoped<ITaRequestAttachmentService, TaRequestAttachmentService>();
        services.AddScoped<ITaRequestScheduleReader, TaRequestReadService>();
        services.AddScoped<ITaRequestInboxReadService, TaRequestReadService>();

        // Đơn nghỉ
        services.AddScoped<ITaLeaveRequestReadService, TaLeaveRequestReadService>();
        services.AddScoped<ITaLeaveRequestService, TaLeaveRequestService>();

        // Đơn công tác
        services.AddScoped<ITaMissionRequestReadService, TaMissionRequestReadService>();
        services.AddScoped<ITaMissionRequestService, TaMissionRequestService>();

        // Đơn làm thêm giờ
        services.AddScoped<ITaOtRequestReadService, TaOtRequestReadService>();
        services.AddScoped<ITaOtRequestService, TaOtRequestService>();

        // Đơn giải trình công (duyệt → log nguồn Explanation)
        services.AddScoped<ITaExplanationReadService, TaExplanationReadService>();
        services.AddScoped<ITaExplanationService, TaExplanationService>();

        // Đơn vào trễ / ra sớm (đã duyệt → engine dời ngưỡng trễ / sớm, phase Allowance)
        services.AddScoped<ITaLateEarlyRequestReadService, TaLateEarlyRequestReadService>();
        services.AddScoped<ITaLateEarlyRequestService, TaLateEarlyRequestService>();

        // Mọi loại đơn: "đơn của tôi" và tệp đính kèm của một đơn
        services.AddScoped<ITaMyRequestReadService, TaRequestSharedReadService>();
        services.AddScoped<ITaRequestAttachmentListReader, TaRequestSharedReadService>();
    }
}
