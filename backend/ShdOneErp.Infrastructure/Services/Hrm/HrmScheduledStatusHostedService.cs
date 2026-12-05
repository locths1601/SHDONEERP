using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Modules.Hrm.Services;

namespace ShdOneErp.Infrastructure.Services.Hrm;

/// <summary>
/// Job nền áp dụng trạng thái nhân sự có hiệu lực tương lai khi đến ngày (chuyển chính thức, nghỉ việc).
/// Chạy khi khởi động rồi lặp theo <c>Hrm:ScheduledStatusJobIntervalMinutes</c> (mặc định 60).
/// Tắt bằng <c>Hrm:ScheduledStatusJobEnabled=false</c>. Idempotent nên chạy nhiều instance vẫn an toàn.
/// </summary>
public class HrmScheduledStatusHostedService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<HrmScheduledStatusHostedService> _logger;
    private readonly TimeSpan _interval;

    public HrmScheduledStatusHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration,
        ILogger<HrmScheduledStatusHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        var minutes = configuration.GetValue("Hrm:ScheduledStatusJobIntervalMinutes", 60);
        _interval = TimeSpan.FromMinutes(Math.Clamp(minutes, 5, 24 * 60));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<IHrmScheduledStatusService>();
                var changed = await service.ApplyDueAsync(DateTime.UtcNow.Date, stoppingToken);
                // E5.3: nhắc điền phiếu phỏng vấn nghỉ việc khi còn ≤ 2 ngày
                var exitInterviews = scope.ServiceProvider.GetService<ShdOneErp.Application.Modules.Hrm.Offboarding.IExitInterviewService>();
                if (exitInterviews != null) changed += await exitInterviews.SendDueRemindersAsync(DateTime.UtcNow.Date, stoppingToken);
                if (changed > 0)
                    _logger.LogInformation("Đã áp dụng {Count} thay đổi trạng thái nhân sự đến ngày hiệu lực.", changed);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi áp dụng trạng thái nhân sự đến ngày hiệu lực.");
            }

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}
