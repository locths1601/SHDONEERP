using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.EOffice.Documents;

/// <summary>Mã sự kiện thông báo văn bản đi (seed migration 20261213_0213).</summary>
public static class OutgoingDocumentNotificationCodes
{
    public const string ApprovalRequested = "NTF-EO-VBDI-01";
    public const string Returned = "NTF-EO-VBDI-02";
    public const string Approved = "NTF-EO-VBDI-03";
    /// <summary>EO-06, seed migration 20261213_0214.</summary>
    public const string Issued = "NTF-EO-VBDI-04";
}

/// <summary>
/// Sự kiện văn bản đi (outbox) → thông báo trong ứng dụng: người duyệt đến lượt, người soạn khi bị trả lại / đã duyệt xong.
/// Không gửi cho chính người thao tác. Văn bản có độ mật khác "Thường": không ghi trích yếu.
/// </summary>
public sealed class OutgoingDocumentNotificationHandler :
    IEventHandler<OutgoingDocumentApprovalRequestedEvent>,
    IEventHandler<OutgoingDocumentReturnedEvent>,
    IEventHandler<OutgoingDocumentApprovedEvent>,
    IEventHandler<OutgoingDocumentIssuedEvent>
{
    private const string EntityType = "EOfficeOutgoingDocument";

    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;

    public OutgoingDocumentNotificationHandler(IShdOneErpDbContext context, INotificationService notifications)
    {
        _context = context;
        _notifications = notifications;
    }

    public async Task HandleAsync(OutgoingDocumentApprovalRequestedEvent e, CancellationToken ct = default)
    {
        var doc = await DocumentAsync(e.DocumentId, ct);
        // Người này không còn đến lượt (đã duyệt / bị thu hồi trước khi outbox chạy): bỏ qua.
        if (doc is null || doc.Status != OutgoingDocumentStatuses.PendingApproval || doc.Round != e.Round) return;
        var model = await ModelAsync(doc, e.ActorUserId, ct);
        model["roundText"] = e.Round > 1 ? $" (lần {e.Round})" : string.Empty;
        await PublishAsync(OutgoingDocumentNotificationCodes.ApprovalRequested, e.ApproverUserId, e.ActorUserId, model, doc.Id, e.EventId, ct);
    }

    public async Task HandleAsync(OutgoingDocumentReturnedEvent e, CancellationToken ct = default)
    {
        var doc = await DocumentAsync(e.DocumentId, ct);
        if (doc is null) return;
        var model = await ModelAsync(doc, e.ActorUserId, ct);
        model["note"] = e.Comment;
        await PublishAsync(OutgoingDocumentNotificationCodes.Returned, e.DrafterUserId, e.ActorUserId, model, doc.Id, e.EventId, ct);
    }

    public async Task HandleAsync(OutgoingDocumentApprovedEvent e, CancellationToken ct = default)
    {
        var doc = await DocumentAsync(e.DocumentId, ct);
        if (doc is null) return;
        var model = await ModelAsync(doc, e.ActorUserId, ct);
        await PublishAsync(OutgoingDocumentNotificationCodes.Approved, e.DrafterUserId, e.ActorUserId, model, doc.Id, e.EventId, ct);
    }

    /// <summary>Phát hành (EO-06): người nhận nội bộ và người soạn, trừ văn thư vừa phát hành.</summary>
    public async Task HandleAsync(OutgoingDocumentIssuedEvent e, CancellationToken ct = default)
    {
        var doc = await DocumentAsync(e.DocumentId, ct);
        if (doc is null || doc.Status != OutgoingDocumentStatuses.Issued) return;
        var model = await ModelAsync(doc, e.ActorUserId, ct);
        model["symbol"] = doc.Symbol;
        var recipients = e.RecipientUserIds.Append(e.DrafterUserId).Where(u => u != e.ActorUserId).Distinct().ToArray();
        if (recipients.Length == 0) return;
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = OutgoingDocumentNotificationCodes.Issued,
            RecipientUserIds = recipients,
            Model = model,
            EntityType = EntityType,
            EntityId = doc.Id,
            CorrelationKey = $"{OutgoingDocumentNotificationCodes.Issued}:{e.EventId}",
        }, ct);
    }

    private Task<EOfficeOutgoingDocument?> DocumentAsync(Guid id, CancellationToken ct)
        => _context.EOfficeOutgoingDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id, ct);

    private async Task<Dictionary<string, string?>> ModelAsync(EOfficeOutgoingDocument doc, Guid actorUserId, CancellationToken ct)
        => new()
        {
            ["documentId"] = doc.Id.ToString(),
            ["actorName"] = await _context.Users.AsNoTracking().Where(u => u.Id == actorUserId).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Hệ thống",
            ["documentText"] = doc.Confidentiality != DocumentConfidentialities.Normal ? "Văn bản mật" : doc.Summary,
            ["roundText"] = string.Empty,
            ["note"] = string.Empty,
        };

    private Task PublishAsync(string code, Guid recipient, Guid actor, Dictionary<string, string?> model, Guid documentId, Guid eventId, CancellationToken ct)
    {
        if (recipient == actor) return Task.CompletedTask;
        return _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = code,
            RecipientUserIds = new[] { recipient },
            Model = model,
            EntityType = EntityType,
            EntityId = documentId,
            CorrelationKey = $"{code}:{eventId}",
        }, ct);
    }
}
