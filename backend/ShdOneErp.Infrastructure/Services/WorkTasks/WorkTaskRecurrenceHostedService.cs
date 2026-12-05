using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Modules.WorkTasks.Interfaces;

namespace ShdOneErp.Infrastructure.Services.WorkTasks;

/// <summary>
/// Job nền sinh công việc định kỳ (R-REC-01). Chạy khi khởi động rồi lặp theo chu kỳ
/// <c>WorkTasks:RecurrenceJobIntervalMinutes</c> (mặc định 60). Tắt bằng <c>WorkTasks:RecurrenceJobEnabled=false</c>.
/// Việc sinh là idempotent nên chạy nhiều instance song song vẫn an toàn (unique index chặn bản trùng).
/// </summary>
public class WorkTaskRecurrenceHostedService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<WorkTaskRecurrenceHostedService> _logger;
    private readonly TimeSpan _interval;

    public WorkTaskRecurrenceHostedService(
        IServiceScopeFactory scopeFactory,
        IConfiguration configuration,
        ILogger<WorkTaskRecurrenceHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        var minutes = configuration.GetValue("WorkTasks:RecurrenceJobIntervalMinutes", 60);
        _interval = TimeSpan.FromMinutes(Math.Clamp(minutes, 5, 24 * 60));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Lệch nhẹ để không tranh tài nguyên lúc ứng dụng vừa khởi động.
        try { await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<IWorkTaskRecurrenceService>();
                var result = await service.GenerateAllDueAsync(stoppingToken);
                if (result.CreatedCount > 0)
                    _logger.LogInformation("Đã sinh {Created} công việc định kỳ từ {Count} mẫu (đến {Through:yyyy-MM-dd}).",
                        result.CreatedCount, result.RecurrenceCount, result.ThroughDate);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi sinh công việc định kỳ.");
            }

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}
