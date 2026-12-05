using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>
/// Đăng ký DI của một khu vực TA (setup, schedule, logs, timecard, requests, balance, periods…).
/// Mỗi khu vực có đúng một file <c>Extensions/Ta{Area}Registration.cs</c> hiện thực interface này;
/// <see cref="TaModuleServiceExtensions.AddTaModule"/> tự tìm thấy — không sửa file dùng chung nào.
/// </summary>
public interface ITaAreaRegistration
{
    void Register(IServiceCollection services, IConfiguration configuration);
}

public static class TaModuleServiceExtensions
{
    /// <summary>Điểm vào duy nhất của module Chấm công &amp; Nghỉ phép: chạy mọi <see cref="ITaAreaRegistration"/> trong assembly này.</summary>
    public static IServiceCollection AddTaModule(this IServiceCollection services, IConfiguration configuration)
    {
        var areas = typeof(TaModuleServiceExtensions).Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && typeof(ITaAreaRegistration).IsAssignableFrom(t))
            .OrderBy(t => t.FullName, StringComparer.Ordinal);

        foreach (var area in areas)
            ((ITaAreaRegistration)Activator.CreateInstance(area, nonPublic: true)!).Register(services, configuration);

        return services;
    }
}
