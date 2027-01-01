using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Modules.EOffice.Documents;

namespace ShdOneErp.Infrastructure.Services.EOffice;

/// <summary>
/// Job nền nhắc hạn xử lý văn bản đến (EO-08, VT-L03): mỗi nhịp gọi <see cref="IIncomingDocumentDueReminderService.SendNextDueAsync"/> trong scope mới
/// cho tới khi hết văn bản tới lúc nhắc, rồi nghỉ <c>EOffice:DocumentDueReminder:IntervalSeconds</c> (mặc định 300).
/// Tắt bằng <c>EOffice:DocumentDueReminder:Enabled=false</c>. Chạy nhiều instance an toàn (unique index + khóa tương quan chặn nhắc trùng).
/// </summary>
public sealed class IncomingDocumentDueReminderHostedService : BackgroundService
{
    public const string EnabledKey = "EOffice:DocumentDueReminder:Enabled";
    public const string IntervalKey = "EOffice:DocumentDueReminder:IntervalSeconds";
    private const int MaxPerTick = 200;

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<IncomingDocumentDueReminderHostedService> _logger;
    private readonly TimeSpan _interval;

    public IncomingDocumentDueReminderHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<IncomingDocumentDueReminderHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue(IntervalKey, 300), 60, 3600));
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
                    if (!await scope.ServiceProvider.GetRequiredService<IIncomingDocumentDueReminderService>().SendNextDueAsync(stoppingToken)) break;
                    sent++;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex) { _logger.LogError(ex, "Lỗi khi nhắc hạn văn bản đến."); }
            if (sent > 0) _logger.LogInformation("Đã nhắc hạn {Count} văn bản đến.", sent);

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }
}
