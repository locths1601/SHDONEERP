using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>TA — phần dùng chung cho mọi khu vực (Application/Modules/Ta/Shared).</summary>
internal sealed class TaSharedRegistration : ITaAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ITaCurrentEmployeeResolver, TaCurrentEmployeeResolver>();
    }
}
