using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Infrastructure.Services.Crm;

/// <summary>
/// BR-CRM-017: tự đóng kỳ nhập học Open khi đã qua hạn nộp đơn (theo ngày giờ Việt Nam).
/// Chạy mỗi <c>Crm:IntakeAutoCloseIntervalMinutes</c> phút (mặc định 60). Tắt bằng <c>Crm:IntakeAutoCloseEnabled=false</c>.
/// Idempotent: chỉ đổi kỳ đang Open.
/// </summary>
public class CrmIntakeAutoCloseHostedService : BackgroundService
{
    private static readonly TimeZoneInfo VietnamTz = ResolveVietnamTz();

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<CrmIntakeAutoCloseHostedService> _logger;
    private readonly TimeSpan _interval;

    public CrmIntakeAutoCloseHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration,
        ILogger<CrmIntakeAutoCloseHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        var minutes = configuration.GetValue("Crm:IntakeAutoCloseIntervalMinutes", 60);
        _interval = TimeSpan.FromMinutes(Math.Clamp(minutes, 5, 24 * 60));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(45), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<ICrmProgramService>();
                var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, VietnamTz));
                var closed = await service.CloseExpiredIntakesAsync(today, stoppingToken);
                if (closed > 0)
                    _logger.LogInformation("Đã tự đóng {Count} kỳ nhập học quá hạn nộp đơn.", closed);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi tự đóng kỳ nhập học quá hạn.");
            }

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }

    private static TimeZoneInfo ResolveVietnamTz()
    {
        foreach (var id in new[] { "SE Asia Standard Time", "Asia/Ho_Chi_Minh" })
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
            catch (TimeZoneNotFoundException) { }
        }
        return TimeZoneInfo.CreateCustomTimeZone("ICT", TimeSpan.FromHours(7), "ICT", "ICT");
    }
}
