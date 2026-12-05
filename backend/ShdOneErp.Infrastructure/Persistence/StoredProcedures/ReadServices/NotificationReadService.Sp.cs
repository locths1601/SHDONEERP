using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Notifications;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Read-side FND-NTF (migration 0091). Hộp thư luôn lọc theo người dùng hiện tại ở SP.</summary>
public class NotificationReadService : INotificationReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public NotificationReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<NotificationItemDto>> GetMineAsync(NotificationQuery q, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedurePagedAsync<NotificationItemDto>("sp_Ntf_Notification_GetMine", new
        {
            CurrentUserId = _currentUser.UserId,
            q.UnreadOnly,
            q.Archived,
            Module = string.IsNullOrWhiteSpace(q.Module) ? null : q.Module.Trim().ToUpperInvariant(),
            Severity = string.IsNullOrWhiteSpace(q.Severity) ? null : q.Severity,
            PageNumber = q.PageNumber < 1 ? 1 : q.PageNumber,
            PageSize = q.PageSize is < 1 or > 100 ? 20 : q.PageSize
        }, cancellationToken: ct);

    public async Task<NotificationCountsDto> GetCountsAsync(CancellationToken ct = default) =>
        await _sp.ExecuteStoredProcedureSingleAsync<NotificationCountsDto>("sp_Ntf_Notification_GetCounts",
            new { CurrentUserId = _currentUser.UserId }, ct) ?? new NotificationCountsDto();

    public async Task<IReadOnlyList<NotificationEventDefinitionDto>> GetEventDefinitionsAsync(CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<NotificationEventDefinitionDto>("sp_Ntf_EventDefinition_GetList", null, ct);
        foreach (var r in rows) r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        return rows;
    }
}

/// <summary>Người dùng có quyền trong phạm vi (sp_Identity_User_GetByPermissionInScope).</summary>
public class UserScopeDirectory : IUserScopeDirectory
{
    private readonly ISpExecutor _sp;

    public UserScopeDirectory(ISpExecutor sp) => _sp = sp;

    public async Task<IReadOnlyList<Guid>> GetUsersWithPermissionAsync(string permissionCode, Guid legalEntityId, Guid? businessUnitId, Guid? branchId,
        CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<UserRow>("sp_Identity_User_GetByPermissionInScope", new
        {
            PermissionCode = permissionCode,
            LegalEntityId = legalEntityId,
            BusinessUnitId = businessUnitId,
            BranchId = branchId
        }, ct);
        return rows.Select(r => r.UserId).ToList();
    }

    private sealed class UserRow
    {
        public Guid UserId { get; set; }
    }
}

/// <summary>B3 — nhật ký gửi thông báo (SCR-SYS-NTF), migration 0094.</summary>
public class NotificationDeliveryReadService : INotificationDeliveryReadService
{
    private readonly ISpExecutor _sp;

    public NotificationDeliveryReadService(ISpExecutor sp) => _sp = sp;

    public Task<PagedResult<NotificationDeliveryDto>> GetDeliveriesAsync(NotificationDeliveryQuery q, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedurePagedAsync<NotificationDeliveryDto>("sp_Ntf_Delivery_GetPaged", new
        {
            q.EventCode,
            q.Channel,
            q.Status,
            q.SearchTerm,
            FromDate = q.FromDate?.Date,
            ToDate = q.ToDate?.Date,
            PageNumber = q.PageNumber < 1 ? 1 : q.PageNumber,
            PageSize = q.PageSize < 1 ? 50 : q.PageSize
        }, cancellationToken: ct);
}
