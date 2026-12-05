using System.Net;
using System.Net.Mail;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Infrastructure.Services.Email;

/// <summary>
/// Cấu hình gửi mail (appsettings mục <c>Email</c>):
/// <c>From</c>, <c>FromName</c>, <c>Smtp:Host</c>, <c>Smtp:Port</c>, <c>Smtp:EnableSsl</c>, <c>Smtp:Username</c>, <c>Smtp:Password</c>,
/// <c>PickupDirectory</c> (dùng khi CHƯA cấu hình SMTP: mail được ghi thành file .eml để kiểm thử, không mất),
/// <c>DispatchIntervalSeconds</c> (mặc định 30), <c>DispatchEnabled</c> (mặc định true).
/// </summary>
public sealed class EmailOptions
{
    public string From { get; init; } = "no-reply@shd.local";
    public string FromName { get; init; } = "SHD OneERP";
    public string? SmtpHost { get; init; }
    public int SmtpPort { get; init; } = 587;
    public bool SmtpEnableSsl { get; init; } = true;
    public string? SmtpUsername { get; init; }
    public string? SmtpPassword { get; init; }
    public string PickupDirectory { get; init; } = Path.Combine("App_Data", "mail-pickup");

    public bool HasSmtp => !string.IsNullOrWhiteSpace(SmtpHost);

    public static EmailOptions Load(IConfiguration c) => new()
    {
        From = c["Email:From"] ?? "no-reply@shd.local",
        FromName = c["Email:FromName"] ?? "SHD OneERP",
        SmtpHost = c["Email:Smtp:Host"],
        SmtpPort = c.GetValue("Email:Smtp:Port", 587),
        SmtpEnableSsl = c.GetValue("Email:Smtp:EnableSsl", true),
        SmtpUsername = c["Email:Smtp:Username"],
        SmtpPassword = c["Email:Smtp:Password"],
        PickupDirectory = c["Email:PickupDirectory"] ?? Path.Combine("App_Data", "mail-pickup"),
    };
}

/// <summary>Gửi một email; trả về true nếu chỉ ghi ra thư mục nhận thử (chưa cấu hình SMTP).</summary>
public interface IEmailTransport
{
    Task<bool> SendAsync(EmailMessage message, CancellationToken ct);
}

public class SmtpEmailTransport : IEmailTransport
{
    private readonly EmailOptions _options;

    public SmtpEmailTransport(IConfiguration configuration) => _options = EmailOptions.Load(configuration);

    public async Task<bool> SendAsync(EmailMessage message, CancellationToken ct)
    {
        using var mail = new MailMessage
        {
            From = new MailAddress(_options.From, _options.FromName, Encoding.UTF8),
            Subject = message.Subject,
            SubjectEncoding = Encoding.UTF8,
            Body = message.BodyHtml,
            BodyEncoding = Encoding.UTF8,
            IsBodyHtml = true,
        };
        mail.To.Add(new MailAddress(message.ToAddress, message.ToName ?? string.Empty, Encoding.UTF8));

        using var client = new SmtpClient();
        if (_options.HasSmtp)
        {
            client.Host = _options.SmtpHost!;
            client.Port = _options.SmtpPort;
            client.EnableSsl = _options.SmtpEnableSsl;
            client.DeliveryMethod = SmtpDeliveryMethod.Network;
            if (!string.IsNullOrWhiteSpace(_options.SmtpUsername))
                client.Credentials = new NetworkCredential(_options.SmtpUsername, _options.SmtpPassword);
            await client.SendMailAsync(mail, ct);
            return false;
        }

        var dir = Path.GetFullPath(_options.PickupDirectory);
        Directory.CreateDirectory(dir);
        client.DeliveryMethod = SmtpDeliveryMethod.SpecifiedPickupDirectory;
        client.PickupDirectoryLocation = dir;
        await client.SendMailAsync(mail, ct);
        return true;
    }
}

/// <summary>Job nền gửi hàng đợi <c>Sys_EmailMessages</c> theo lô, thử lại khi lỗi (tối đa <see cref="EmailMessage.MaxAttempts"/> lần).</summary>
public class EmailDispatchHostedService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<EmailDispatchHostedService> _logger;
    private readonly TimeSpan _interval;

    public EmailDispatchHostedService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<EmailDispatchHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
        _interval = TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue("Email:DispatchIntervalSeconds", 30), 5, 3600));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var sent = await DispatchBatchAsync(scope.ServiceProvider, 20, stoppingToken);
                if (sent > 0) _logger.LogInformation("Đã xử lý {Count} email trong hàng đợi.", sent);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi gửi hàng đợi email.");
            }

            try { await Task.Delay(_interval, stoppingToken); }
            catch (OperationCanceledException) { return; }
        }
    }

    /// <summary>Gửi một lô — tách riêng để test gọi trực tiếp.</summary>
    public static async Task<int> DispatchBatchAsync(IServiceProvider sp, int batchSize, CancellationToken ct)
    {
        var context = sp.GetRequiredService<IShdOneErpDbContext>();
        var transport = sp.GetRequiredService<IEmailTransport>();
        var now = DateTime.UtcNow;
        var batch = await context.EmailMessages
            .Where(m => m.Status == EmailMessageStatuses.Pending && (m.NextAttemptAtUtc == null || m.NextAttemptAtUtc <= now))
            .OrderBy(m => m.CreatedAtUtc).Take(batchSize).ToListAsync(ct);
        foreach (var message in batch)
        {
            try
            {
                var dropped = await transport.SendAsync(message, ct);
                message.MarkSent(dropped);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                message.MarkFailed(ex.Message);
            }
            await context.SaveChangesAsync(ct);
        }
        return batch.Count;
    }
}
