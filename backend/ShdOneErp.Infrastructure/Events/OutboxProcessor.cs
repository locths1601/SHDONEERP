using System.Diagnostics;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Infrastructure.Events;

/// <summary>
/// Xử lý outbox (CR-SYS-02). Mỗi handler là một consumer: thành công thì ghi <c>System_OutboxConsumerLog</c> (bền vững),
/// lần thử lại chỉ chạy handler chưa thành công. Message chỉ Processed khi mọi handler đã chạy xong.
/// Handler chạy trong scope DI riêng (DbContext riêng) và tự lưu thay đổi của mình.
/// </summary>
public class OutboxProcessor : IOutboxProcessor
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    private readonly IShdOneErpDbContext _context;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<OutboxProcessor> _logger;

    private const string DispatcherConsumerName = "OutboxProcessor_Default";

    public OutboxProcessor(IShdOneErpDbContext context, IServiceScopeFactory scopeFactory, ILogger<OutboxProcessor> logger)
    {
        _context = context;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public async Task<int> ProcessPendingMessagesAsync(int batchSize = 20, CancellationToken cancellationToken = default)
    {
        var pendingMessages = await _context.OutboxMessages
            .Where(m => m.Status == OutboxMessageStatus.Pending ||
                       (m.Status == OutboxMessageStatus.Failed && m.RetryCount < 5))
            .OrderBy(m => m.OccurredOnUtc)
            .Take(batchSize)
            .ToListAsync(cancellationToken);

        if (pendingMessages.Count == 0)
            return 0;

        var ids = pendingMessages.Select(m => m.Id).ToList();
        var done = (await _context.OutboxConsumerLogs.AsNoTracking().Where(l => ids.Contains(l.MessageId))
                .Select(l => new { l.MessageId, l.ConsumerName }).ToListAsync(cancellationToken))
            .Select(x => (x.MessageId, x.ConsumerName)).ToHashSet();

        var processedSuccessCount = 0;
        foreach (var message in pendingMessages)
        {
            var sw = Stopwatch.StartNew();
            message.MarkProcessing();
            try
            {
                var handled = await DispatchAsync(message, done, cancellationToken);
                message.MarkProcessed();
                processedSuccessCount++;
                _context.OutboxProcessingHistories.Add(new OutboxProcessingHistory(message.Id, DispatcherConsumerName, message.RetryCount + 1,
                    OutboxMessageStatus.Processed, handled == 0 ? "Không có handler" : null, sw.ElapsedMilliseconds));
            }
            catch (Exception ex)
            {
                var inner = ex is System.Reflection.TargetInvocationException { InnerException: { } ie } ? ie : ex;
                _logger.LogWarning(inner, "Thất bại khi xử lý Outbox Message {MessageId} loại {EventType}. Lần thử: {RetryCount}",
                    message.Id, message.EventType, message.RetryCount + 1);
                message.RecordFailure(inner.Message, maxRetries: 5);
                _context.OutboxProcessingHistories.Add(new OutboxProcessingHistory(message.Id, DispatcherConsumerName, message.RetryCount,
                    message.Status, inner.Message, sw.ElapsedMilliseconds));
            }
        }

        await _context.SaveChangesAsync(cancellationToken);
        return processedSuccessCount;
    }

    /// <summary>Chạy các handler chưa xử lý message này; trả số handler đăng ký.</summary>
    private async Task<int> DispatchAsync(OutboxMessage message, HashSet<(Guid, string)> done, CancellationToken ct)
    {
        var eventType = EventDispatcher.ResolveCached(message.EventType);
        if (eventType is null)
        {
            _logger.LogDebug("Không có kiểu sự kiện '{EventType}' — bỏ qua.", message.EventType);
            return 0;
        }

        var domainEvent = JsonSerializer.Deserialize(message.PayloadJson, eventType, JsonOptions) as IDomainEvent
                          ?? throw new InvalidOperationException($"Payload của '{message.EventType}' không phải IDomainEvent.");
        var handlerType = typeof(IEventHandler<>).MakeGenericType(eventType);
        var method = handlerType.GetMethod(nameof(IEventHandler<IDomainEvent>.HandleAsync))!;

        using var scope = _scopeFactory.CreateScope();
        var handlers = scope.ServiceProvider.GetServices(handlerType).Where(h => h is not null).ToList();
        foreach (var handler in handlers)
        {
            var consumer = handler!.GetType().FullName ?? handler.GetType().Name;
            if (done.Contains((message.Id, consumer)))
                continue;
            await (Task)method.Invoke(handler, new object[] { domainEvent, ct })!;
            _context.OutboxConsumerLogs.Add(new OutboxConsumerLog(message.Id, consumer));
            done.Add((message.Id, consumer));
        }
        return handlers.Count;
    }

    public async Task<int> ReprocessFailedMessagesAsync(int maxRetries = 5, CancellationToken cancellationToken = default)
    {
        var failedMessages = await _context.OutboxMessages
            .Where(m => m.Status == OutboxMessageStatus.Failed && m.RetryCount < maxRetries)
            .ToListAsync(cancellationToken);

        foreach (var message in failedMessages)
            message.ResetForRetry();

        await _context.SaveChangesAsync(cancellationToken);
        return failedMessages.Count;
    }
}
