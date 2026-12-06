using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Infrastructure.Services.EOffice;

/// <summary>
/// Worker nền tạo bản xem trực tiếp cho tệp đính kèm Văn phòng số (EO-M2), cùng khuôn với <c>TaCalcRunHostedService</c>:
///  - Lúc khởi động: xếp hàng lại tệp từng lỗi vì máy chủ thiếu chương trình chuyển đổi, nếu nay đã cài.
///  - Mỗi nhịp: gỡ tệp kẹt ở Processing quá <c>EOffice:PreviewWorker:StaleMinutes</c> (mặc định 120), rồi xử lý lần lượt tệp
///    đang chờ tới khi hết; nghỉ <c>EOffice:PreviewWorker:IntervalSeconds</c> (mặc định 10).
///  - Tắt bằng <c>EOffice:PreviewWorker:Enabled=false</c>: tệp vẫn ở hàng chờ cho tới khi một instance có bật worker nhận.
/// </summary>
public sealed class EOfficePreviewHostedService : BackgroundService
{
    public const string EnabledKey = "EOffice:PreviewWorker:Enabled";
    public const string IntervalKey = "EOffice:PreviewWorker:IntervalSeconds";
    public const string StaleMinutesKey = "EOffice:PreviewWorker:StaleMinutes";

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<EOfficePreviewHostedService> _logger;
    private readonly TimeSpan _interval;
    private readonly TimeSpan _staleAfter;

    public EOfficePreviewHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<EOfficePreviewHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue(IntervalKey, 10), 1, 600));
        _staleAfter = TimeSpan.FromMinutes(Math.Clamp(configuration.GetValue(StaleMinutesKey, 120), 10, 24 * 60));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken); }
        catch (OperationCanceledException) { return; }

        try
        {
            using var scope = _scopeFactory.CreateScope();
            var requeued = await scope.ServiceProvider.GetRequiredService<EOfficePreviewProcessor>().RequeueWhenConverterInstalledAsync(stoppingToken);
            if (requeued > 0) _logger.LogInformation("Xếp hàng lại {Count} tệp chờ chuyển đổi bản xem.", requeued);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
        catch (Exception ex) { _logger.LogError(ex, "Lỗi khi xếp hàng lại tệp chờ chuyển đổi bản xem."); }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using (var scope = _scopeFactory.CreateScope())
                    await scope.ServiceProvider.GetRequiredService<EOfficePreviewProcessor>().RecoverStaleAsync(_staleAfter, stoppingToken);

                while (!stoppingToken.IsCancellationRequested)
                {
                    using var scope = _scopeFactory.CreateScope();
                    if (!await scope.ServiceProvider.GetRequiredService<EOfficePreviewProcessor>().ProcessNextAsync(stoppingToken)) break;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi ở worker tạo bản xem tệp đính kèm Văn phòng số.");
            }

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}
