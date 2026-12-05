using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;

namespace ShdOneErp.Infrastructure.Services.Platform;

/// <summary>
/// CR-SYS-02: chạy outbox định kỳ (<c>Outbox:DispatchEnabled</c>, <c>Outbox:DispatchIntervalSeconds</c> mặc định 5).
/// API xử lý tay <c>/system/outbox/process</c> vẫn giữ. Thiết kế cho một instance (spec Phase B §13).
/// </summary>
public class OutboxDispatchHostedService : BackgroundService
{
    private const int BatchSize = 50;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<OutboxDispatchHostedService> _logger;
    private readonly TimeSpan _interval;

    public OutboxDispatchHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<OutboxDispatchHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue("Outbox:DispatchIntervalSeconds", 5), 1, 300));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            var processed = 0;
            try
            {
                using var actor = SystemActor.Begin();
                using var scope = _scopeFactory.CreateScope();
                processed = await scope.ServiceProvider.GetRequiredService<IOutboxProcessor>().ProcessPendingMessagesAsync(BatchSize, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi chạy outbox.");
            }

            if (processed >= BatchSize) continue; // còn việc thì chạy tiếp ngay
            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}

/// <summary>
/// FEAT-17 (B5): gửi tin Queued của Communication Hub (<c>Comm:DispatchEnabled</c>, <c>Comm:DispatchIntervalSeconds</c> mặc định 5).
/// </summary>
public class MessageDispatchHostedService : BackgroundService
{
    private const int BatchSize = 50;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<MessageDispatchHostedService> _logger;
    private readonly TimeSpan _interval;

    public MessageDispatchHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<MessageDispatchHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue("Comm:DispatchIntervalSeconds", 5), 1, 300));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(12), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            var processed = 0;
            try
            {
                using var actor = SystemActor.Begin();
                using var scope = _scopeFactory.CreateScope();
                processed = await scope.ServiceProvider.GetRequiredService<ShdOneErp.Application.Modules.Communication.ICommDispatcher>()
                    .DispatchDueAsync(BatchSize, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi gửi tin Communication Hub.");
            }

            if (processed >= BatchSize) continue;
            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}

/// <summary>
/// FND-NTF (B3): job hằng ngày + bản tin theo giờ từng người (<c>Notifications:DigestEnabled</c>,
/// <c>Notifications:DigestIntervalSeconds</c> mặc định 60). Chạy dưới danh tính hệ thống; khóa Ntf_Runs chống gửi lặp.
/// </summary>
public class NotificationDigestHostedService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<NotificationDigestHostedService> _logger;
    private readonly TimeSpan _interval;

    public NotificationDigestHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<NotificationDigestHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue("Notifications:DigestIntervalSeconds", 60), 10, 3600));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var actor = SystemActor.Begin();
                using var scope = _scopeFactory.CreateScope();
                var sent = await scope.ServiceProvider.GetRequiredService<ShdOneErp.Application.Common.Notifications.INotificationDigestService>()
                    .RunDueAsync(DateTime.UtcNow, stoppingToken);
                if (sent > 0) _logger.LogInformation("Đã xếp hàng {Count} email bản tin.", sent);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi chạy bản tin thông báo.");
            }

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}

/// <summary>
/// FND-TMR: xử lý hẹn giờ đến hạn (<c>Timers:DispatchEnabled</c>, <c>Timers:DispatchIntervalSeconds</c> mặc định 30).
/// </summary>
public class TimerDispatchHostedService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<TimerDispatchHostedService> _logger;
    private readonly TimeSpan _interval;

    public TimerDispatchHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<TimerDispatchHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue("Timers:DispatchIntervalSeconds", 30), 5, 600));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await TimerDispatcher.RunDueAsync(_scopeFactory, _logger, DateTime.UtcNow, 100, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi xử lý hẹn giờ.");
            }

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}

/// <summary>
/// Chạy các hẹn giờ đến hạn: mỗi hẹn giờ một scope; handler theo <see cref="SysTimer.TimerType"/>; lưu thay đổi của handler
/// + trạng thái hẹn giờ một lần. Lỗi → thử lại với độ trễ 2^n phút, tối đa <see cref="SysTimer.MaxAttempts"/> lần.
/// </summary>
public static class TimerDispatcher
{
    public static async Task<int> RunDueAsync(IServiceScopeFactory scopeFactory, ILogger logger, DateTime nowUtc, int batchSize, CancellationToken ct)
    {
        using var actor = SystemActor.Begin();
        List<Guid> dueIds;
        using (var scope = scopeFactory.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ShdOneErpDbContext>();
            dueIds = await db.SysTimers.AsNoTracking()
                .Where(t => t.Status == SysTimer.Statuses.Pending && t.DueAtUtc <= nowUtc)
                .OrderBy(t => t.DueAtUtc).Take(batchSize).Select(t => t.Id).ToListAsync(ct);
        }

        var fired = 0;
        foreach (var id in dueIds)
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<ShdOneErpDbContext>();
            var timer = await db.SysTimers.FirstOrDefaultAsync(t => t.Id == id && t.Status == SysTimer.Statuses.Pending, ct);
            if (timer is null) continue;
            var handler = scope.ServiceProvider.GetServices<ITimerHandler>().FirstOrDefault(h => h.TimerType == timer.TimerType);
            try
            {
                if (handler is null)
                {
                    logger.LogWarning("Không có handler cho hẹn giờ {TimerType} — hủy.", timer.TimerType);
                    timer.Cancel();
                }
                else
                {
                    await handler.HandleAsync(timer, ct);
                    timer.MarkFired();
                    fired++;
                }
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                // hẹn giờ vừa bị hủy / đặt lại bởi nghiệp vụ — bỏ qua
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Hẹn giờ {TimerId} ({TimerType}) lỗi.", timer.Id, timer.TimerType);
                using var retryScope = scopeFactory.CreateScope();
                var retryDb = retryScope.ServiceProvider.GetRequiredService<ShdOneErpDbContext>();
                var again = await retryDb.SysTimers.FirstOrDefaultAsync(t => t.Id == id, ct);
                if (again is not null)
                {
                    again.RecordFailure(ex.Message, TimeSpan.FromMinutes(Math.Pow(2, again.Attempts)));
                    await retryDb.SaveChangesAsync(ct);
                }
            }
        }
        return fired;
    }
}
