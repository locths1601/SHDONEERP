using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Services.Ta;

/// <summary>
/// Worker nền tính lại bảng công (T17) — cùng khuôn với các job nền khác (<c>HrmScheduledStatusHostedService</c>): vòng lặp,
/// mỗi lần chạy một scope DI riêng, cấu hình bằng cờ.
///  - Mỗi nhịp: gộp thay đổi log đang chờ thành lần chạy LogChanged (T18, <see cref="ITaLogChangeRecalc"/>), đánh dấu Failed các lần chạy kẹt ở Running quá <c>Ta:CalcRunWorker:StaleRunMinutes</c> (mặc định 60), rồi xử lý
///    lần lượt các lần chạy đang chờ cho tới khi hết; nghỉ <c>Ta:CalcRunWorker:IntervalSeconds</c> (mặc định 5) giữa hai nhịp.
///  - Tắt bằng <c>Ta:CalcRunWorker:Enabled=false</c> (không đăng ký — <c>TaTimecardRegistration</c>): lần chạy
///    vẫn được xếp hàng và chờ tới khi một instance có bật worker nhận.
///  - Nhiều instance cùng chạy là an toàn: mỗi lần chạy chỉ được một instance nhận (UPDLOCK + READPAST), ghi bảng công của cùng
///    pháp nhân được khóa theo lô.
/// </summary>
public sealed class TaCalcRunHostedService : BackgroundService
{
    public const string EnabledKey = "Ta:CalcRunWorker:Enabled";
    public const string IntervalKey = "Ta:CalcRunWorker:IntervalSeconds";
    public const string StaleRunMinutesKey = "Ta:CalcRunWorker:StaleRunMinutes";

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<TaCalcRunHostedService> _logger;
    private readonly TimeSpan _interval;
    private readonly TimeSpan _staleAfter;

    public TaCalcRunHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<TaCalcRunHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue(IntervalKey, 5), 1, 300));
        _staleAfter = TimeSpan.FromMinutes(Math.Clamp(configuration.GetValue(StaleRunMinutesKey, 60), 5, 24 * 60));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                // T18: gộp thay đổi log đang chờ (ghi bởi handler outbox) thành lần chạy LogChanged trước khi xử lý hàng đợi.
                using (var scope = _scopeFactory.CreateScope())
                    await scope.ServiceProvider.GetRequiredService<ITaLogChangeRecalc>().QueuePendingRunsAsync(stoppingToken);

                using (var scope = _scopeFactory.CreateScope())
                    await scope.ServiceProvider.GetRequiredService<ITaCalcRunProcessor>().FailStaleRunsAsync(_staleAfter, stoppingToken);

                // Một scope (một DbContext sạch) cho mỗi lần chạy.
                while (!stoppingToken.IsCancellationRequested)
                {
                    using var scope = _scopeFactory.CreateScope();
                    if (!await scope.ServiceProvider.GetRequiredService<ITaCalcRunProcessor>().ProcessNextAsync(stoppingToken)) break;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi ở worker tính lại bảng công nền.");
            }

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}
