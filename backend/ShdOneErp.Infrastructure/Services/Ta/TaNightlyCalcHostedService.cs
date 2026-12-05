using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;

namespace ShdOneErp.Infrastructure.Services.Ta;

/// <summary>
/// Job tính công hằng đêm (T33, spec §5.2) — cùng khuôn với các job nền khác: vòng lặp, một scope DI mỗi lần chạy, cờ cấu hình.
///  - Mỗi <c>Ta:NightlyCalc:CheckIntervalSeconds</c> (mặc định 60) giây xem đã tới <c>Ta:NightlyCalc:RunAtLocalTime</c> (mặc định
///    02:00, giờ pháp nhân) của đêm nay chưa (<see cref="TaNightlyCalcJob.DueNight"/>); tới thì gọi <see cref="ITaNightlyCalcJob"/> một lần.
///  - Job chỉ xếp hàng; worker T17 (<see cref="TaCalcRunHostedService"/>) tính dưới tài khoản dịch vụ. Không có endpoint.
///  - Tắt bằng <c>Ta:NightlyCalc:Enabled=false</c> (không đăng ký — <c>TaTimecardRegistration</c>). Nhiều instance cùng bật vẫn
///    an toàn: Id lần chạy cố định theo (pháp nhân, đêm, ngày đầu), instance thứ hai không xếp thêm.
/// </summary>
public sealed class TaNightlyCalcHostedService : BackgroundService
{
    public const string EnabledKey = "Ta:NightlyCalc:Enabled";
    public const string RunAtKey = "Ta:NightlyCalc:RunAtLocalTime";
    public const string CheckIntervalKey = "Ta:NightlyCalc:CheckIntervalSeconds";

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<TaNightlyCalcHostedService> _logger;
    private readonly TimeOnly _runAt;
    private readonly TimeSpan _interval;
    private DateOnly? _lastNight;

    public TaNightlyCalcHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<TaNightlyCalcHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _runAt = TimeOnly.TryParse(configuration[RunAtKey], System.Globalization.CultureInfo.InvariantCulture, out var runAt)
            ? runAt : new TimeOnly(2, 0);
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue(CheckIntervalKey, 60), 5, 3600));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            if (TaNightlyCalcJob.DueNight(DateTime.UtcNow, _runAt, _lastNight) is { } night)
            {
                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    var result = await scope.ServiceProvider.GetRequiredService<ITaNightlyCalcJob>().RunAsync(night, stoppingToken);
                    _lastNight = night;
                    _logger.LogInformation("Tính công hằng đêm {Night:yyyy-MM-dd}: {Runs} lần chạy cho {From:yyyy-MM-dd} … {To:yyyy-MM-dd}.",
                        night, result.RunIds.Count, result.FromDate, result.ToDate);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    return;
                }
                catch (Exception ex)
                {
                    // Không ghi _lastNight: nhịp sau thử lại (lần chạy đã xếp không bị xếp trùng).
                    _logger.LogError(ex, "Lỗi khi xếp hàng tính công hằng đêm {Night:yyyy-MM-dd}.", night);
                }
            }

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}
