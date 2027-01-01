using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Modules.EOffice.Calendar;

namespace ShdOneErp.Infrastructure.Services.EOffice;

/// <summary>
/// Job nền nhắc lịch công tác trước giờ (LCT-16): mỗi nhịp gọi <see cref="ICalendarReminderService.SendNextDueAsync"/> trong scope mới
/// cho tới khi hết sự kiện tới giờ nhắc, rồi nghỉ <c>EOffice:CalendarReminder:IntervalSeconds</c> (mặc định 60).
/// Tắt bằng <c>EOffice:CalendarReminder:Enabled=false</c>. Chạy nhiều instance an toàn (unique index + khóa tương quan chặn nhắc trùng).
/// </summary>
public sealed class CalendarReminderHostedService : BackgroundService
{
    public const string EnabledKey = "EOffice:CalendarReminder:Enabled";
    public const string IntervalKey = "EOffice:CalendarReminder:IntervalSeconds";
    private const int MaxPerTick = 200;

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<CalendarReminderHostedService> _logger;
    private readonly TimeSpan _interval;

    public CalendarReminderHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<CalendarReminderHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue(IntervalKey, 60), 15, 600));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            var sent = 0;
            try
            {
                while (sent < MaxPerTick && !stoppingToken.IsCancellationRequested)
                {
                    using var scope = _scopeFactory.CreateScope();
                    if (!await scope.ServiceProvider.GetRequiredService<ICalendarReminderService>().SendNextDueAsync(stoppingToken)) break;
                    sent++;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex) { _logger.LogError(ex, "Lỗi khi nhắc lịch công tác."); }
            if (sent > 0) _logger.LogInformation("Đã nhắc {Count} lịch công tác.", sent);

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}
