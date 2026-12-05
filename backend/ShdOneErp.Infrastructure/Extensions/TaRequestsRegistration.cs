using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — đơn từ có duyệt (TA-4): nhân duyệt dùng chung + đơn nghỉ. Loại đơn mới thêm service của mình vào đây.</summary>
internal sealed class TaRequestsRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        // Nhân duyệt (dùng chung mọi loại đơn)
        services.AddScoped<ITaApprovalKernel, TaApprovalKernel>();
        services.AddScoped<ITaRequestAttachmentService, TaRequestAttachmentService>();
        services.AddScoped<ITaRequestScheduleReader, TaRequestReadService>();
        services.AddScoped<ITaRequestInboxReadService, TaRequestReadService>();

        // Đơn nghỉ
        services.AddScoped<ITaLeaveRequestReadService, TaLeaveRequestReadService>();
        services.AddScoped<ITaLeaveRequestService, TaLeaveRequestService>();
    }
}
