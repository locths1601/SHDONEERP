using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.EOffice.Documents;

/// <summary>Mã sự kiện thông báo văn bản đến (seed migration 20261213_0212).</summary>
public static class IncomingDocumentNotificationCodes
{
    public const string AssignedLead = "NTF-EO-VB-01";
    public const string AssignedCoordinator = "NTF-EO-VB-02";
    public const string Returned = "NTF-EO-VB-03";
    public const string DueChanged = "NTF-EO-VB-04";
    public const string Completed = "NTF-EO-VB-05";
    /// <summary>EO-08: sắp đến hạn (từ ngày làm việc liền trước hạn).</summary>
    public const string DueSoon = "NTF-EO-VB-06";
    /// <summary>EO-08: quá hạn, chưa hoàn thành.</summary>
    public const string Overdue = "NTF-EO-VB-07";
}

/// <summary>
/// Chuyển sự kiện văn bản đến (outbox) thành thông báo trong ứng dụng (VT-I03: chủ trì và phối hợp nhận thông báo).
/// Không gửi cho chính người thao tác. Văn bản có độ mật khác "Thường": thông báo không ghi trích yếu.
/// </summary>
public sealed class IncomingDocumentNotificationHandler :
    IEventHandler<IncomingDocumentAssignedEvent>,
    IEventHandler<IncomingDocumentReturnedEvent>,
    IEventHandler<IncomingDocumentDueChangedEvent>,
    IEventHandler<IncomingDocumentCompletedEvent>
{
    private const string EntityType = "EOfficeIncomingDocument";

    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;

    public IncomingDocumentNotificationHandler(IShdOneErpDbContext context, INotificationService notifications)
    {
        _context = context;
        _notifications = notifications;
    }

    public async Task HandleAsync(IncomingDocumentAssignedEvent e, CancellationToken ct = default)
    {
        var doc = await DocumentAsync(e.DocumentId, ct);
        if (doc is null || doc.Status == IncomingDocumentStatuses.Completed) return;
        var model = await ModelAsync(doc, e.ActorUserId, ct);
        var active = await _context.EOfficeIncomingDocumentAssignments.AsNoTracking()
            .FirstOrDefaultAsync(a => a.DocumentId == doc.Id && a.Status == IncomingAssignmentStatuses.Active, ct);
        if (active?.Direction is { Length: > 0 } direction) model["directionText"] = $" · Chỉ đạo: {direction}";
        var key = e.EventId.ToString();
        if (e.LeadUserId is { } lead && lead != e.ActorUserId)
            await PublishAsync(IncomingDocumentNotificationCodes.AssignedLead, new[] { lead }, model, doc.Id, key, ct);
        await PublishAsync(IncomingDocumentNotificationCodes.AssignedCoordinator,
            e.CoordinatorUserIds.Where(id => id != e.ActorUserId && id != e.LeadUserId).Distinct().ToList(), model, doc.Id, key, ct);
    }

    public async Task HandleAsync(IncomingDocumentReturnedEvent e, CancellationToken ct = default)
    {
        if (e.AssignerUserId == e.ActorUserId) return;
        var doc = await DocumentAsync(e.DocumentId, ct);
        if (doc is null) return;
        var model = await ModelAsync(doc, e.ActorUserId, ct);
        model["note"] = e.Reason;
        await PublishAsync(IncomingDocumentNotificationCodes.Returned, new[] { e.AssignerUserId }, model, doc.Id, e.EventId.ToString(), ct);
    }

    public async Task HandleAsync(IncomingDocumentDueChangedEvent e, CancellationToken ct = default)
    {
        if (e.LeadUserId == e.ActorUserId) return;
        var doc = await DocumentAsync(e.DocumentId, ct);
        if (doc is null || doc.Status == IncomingDocumentStatuses.Completed) return;
        var model = await ModelAsync(doc, e.ActorUserId, ct);
        model["note"] = e.Reason;
        await PublishAsync(IncomingDocumentNotificationCodes.DueChanged, new[] { e.LeadUserId }, model, doc.Id, e.EventId.ToString(), ct);
    }

    public async Task HandleAsync(IncomingDocumentCompletedEvent e, CancellationToken ct = default)
    {
        var doc = await DocumentAsync(e.DocumentId, ct);
        if (doc is null) return;
        var model = await ModelAsync(doc, e.ActorUserId, ct);
        model["note"] = doc.ResultNote ?? string.Empty;
        await PublishAsync(IncomingDocumentNotificationCodes.Completed, e.NotifyUserIds.Where(id => id != e.ActorUserId).Distinct().ToList(),
            model, doc.Id, e.EventId.ToString(), ct);
    }

    private Task<EOfficeIncomingDocument?> DocumentAsync(Guid id, CancellationToken ct)
        => _context.EOfficeIncomingDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id, ct);

    private async Task<Dictionary<string, string?>> ModelAsync(EOfficeIncomingDocument doc, Guid actorUserId, CancellationToken ct)
    {
        var confidential = doc.Confidentiality != DocumentConfidentialities.Normal;
        return new Dictionary<string, string?>
        {
            ["documentId"] = doc.Id.ToString(),
            ["actorName"] = await _context.Users.AsNoTracking().Where(u => u.Id == actorUserId).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Hệ thống",
            ["documentText"] = $"số đến {doc.IncomingNumber}/{doc.Year} · {doc.Symbol}",
            ["summary"] = confidential ? "Văn bản mật" : doc.Summary,
            ["dueText"] = doc.DueDate is { } due ? $" · Hạn {due.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)}" : string.Empty,
            ["directionText"] = string.Empty,
            ["note"] = string.Empty,
        };
    }

    private Task PublishAsync(string code, IReadOnlyCollection<Guid> recipients, Dictionary<string, string?> model, Guid documentId, string key,
        CancellationToken ct)
    {
        if (recipients.Count == 0) return Task.CompletedTask;
        return _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = code,
            RecipientUserIds = recipients,
            Model = model,
            EntityType = EntityType,
            EntityId = documentId,
            CorrelationKey = $"{code}:{key}",
        }, ct);
    }
}
