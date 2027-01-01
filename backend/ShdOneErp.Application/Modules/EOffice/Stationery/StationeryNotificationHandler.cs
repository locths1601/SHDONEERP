using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.EOffice.Stationery;

/// <summary>Mã sự kiện thông báo văn phòng phẩm (seed migration 20261213_0206).</summary>
public static class StationeryNotificationCodes
{
    public const string Submitted = "NTF-EO-VPP-01";
    public const string Issued = "NTF-EO-VPP-02";
    public const string Rejected = "NTF-EO-VPP-03";
}

/// <summary>
/// Đề nghị mới → người có eoffice.stationery_request.approve tại pháp nhân; đã cấp / từ chối → người lập.
/// Chỉ thông báo trong ứng dụng, không gửi cho chính người thao tác.
/// </summary>
public sealed class StationeryNotificationHandler :
    IEventHandler<StationeryRequestSubmittedEvent>,
    IEventHandler<StationeryRequestDecidedEvent>
{
    private const string EntityType = "EOfficeStationeryRequest";
    private const int MaxItemsInText = 3;

    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;
    private readonly IUserScopeDirectory _directory;

    public StationeryNotificationHandler(IShdOneErpDbContext context, INotificationService notifications, IUserScopeDirectory directory)
    {
        _context = context;
        _notifications = notifications;
        _directory = directory;
    }

    public async Task HandleAsync(StationeryRequestSubmittedEvent e, CancellationToken ct = default)
    {
        var request = await _context.EOfficeStationeryRequests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == e.RequestId, ct);
        if (request is null || request.Status != StationeryRequestStatuses.Submitted) return;
        var recipients = (await _directory.GetUsersWithPermissionAsync(EOfficePermissions.StationeryRequestApprove, request.LegalEntityId, null, null, ct))
            .Where(id => id != e.ActorUserId).Distinct().ToList();
        if (recipients.Count == 0) return;
        var model = new Dictionary<string, string?>
        {
            ["requestId"] = request.Id.ToString(),
            ["requesterName"] = await NameAsync(request.RequesterUserId, ct),
            ["itemText"] = await ItemTextAsync(request.Id, false, ct),
        };
        await PublishAsync(StationeryNotificationCodes.Submitted, recipients, model, request.Id, e.EventId.ToString(), ct);
    }

    public async Task HandleAsync(StationeryRequestDecidedEvent e, CancellationToken ct = default)
    {
        if (e.RequesterUserId == e.ActorUserId) return;
        var request = await _context.EOfficeStationeryRequests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == e.RequestId, ct);
        if (request is null) return;
        var issued = e.Status == StationeryRequestStatuses.Issued;
        var model = new Dictionary<string, string?>
        {
            ["requestId"] = request.Id.ToString(),
            ["actorName"] = await NameAsync(e.ActorUserId, ct),
            ["itemText"] = await ItemTextAsync(request.Id, issued, ct),
            ["note"] = request.DecisionNote ?? string.Empty,
        };
        await PublishAsync(issued ? StationeryNotificationCodes.Issued : StationeryNotificationCodes.Rejected,
            new[] { e.RequesterUserId }, model, request.Id, e.EventId.ToString(), ct);
    }

    private async Task<string> NameAsync(Guid userId, CancellationToken ct)
        => await _context.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Hệ thống";

    /// <summary>"Bút bi 10 cây, Giấy A4 2 ram và 3 mặt hàng khác". Đã cấp: dùng số thực cấp, bỏ dòng cấp 0.</summary>
    private async Task<string> ItemTextAsync(Guid requestId, bool issued, CancellationToken ct)
    {
        var lines = await (from l in _context.EOfficeStationeryRequestLines.AsNoTracking()
                           join i in _context.EOfficeStationeryItems.AsNoTracking() on l.ItemId equals i.Id
                           where l.RequestId == requestId
                           orderby l.SortOrder
                           select new { i.Name, i.Unit, Quantity = issued ? (l.IssuedQuantity ?? 0) : l.RequestedQuantity })
            .ToListAsync(ct);
        var shown = lines.Where(l => l.Quantity > 0).ToList();
        var text = string.Join(", ", shown.Take(MaxItemsInText).Select(l => $"{l.Name} {l.Quantity} {l.Unit}"));
        return shown.Count > MaxItemsInText ? $"{text} và {shown.Count - MaxItemsInText} mặt hàng khác" : text;
    }

    private Task PublishAsync(string code, IReadOnlyCollection<Guid> recipients, IReadOnlyDictionary<string, string?> model, Guid requestId,
        string correlationKey, CancellationToken ct)
        => _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = code,
            RecipientUserIds = recipients,
            Model = model,
            EntityType = EntityType,
            EntityId = requestId,
            CorrelationKey = correlationKey,
        }, ct);
}
