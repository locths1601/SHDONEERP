using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Communication;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Read-side Communication Hub (B5 — migration 0096).</summary>
public class CommHubReadService : ICommHubReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;
    private readonly CommHubOptions _options;

    public CommHubReadService(ISpExecutor sp, ICurrentUser currentUser, CommHubOptions options)
    {
        _sp = sp;
        _currentUser = currentUser;
        _options = options;
    }

    public Task<PagedResult<CommMessageListItemDto>> GetMessagesAsync(CommMessageQuery q, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedurePagedAsync<CommMessageListItemDto>("sp_Comm_Message_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LeadId,
            q.Channel,
            q.Status,
            q.BlockReason,
            q.BrandCode,
            q.BusinessUnitId,
            q.Direction,
            q.SearchTerm,
            FromDate = q.FromDate?.Date,
            ToDate = q.ToDate?.Date,
            PageNumber = q.PageNumber < 1 ? 1 : q.PageNumber,
            PageSize = q.PageSize < 1 ? 50 : q.PageSize
        }, cancellationToken: ct);

    public Task<CommMessageDetailDto?> GetMessageAsync(Guid id, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<CommMessageDetailDto?>("sp_Comm_Message_GetById", async reader =>
        {
            var head = await reader.ReadFirstOrDefaultAsync<CommMessageDetailDto>();
            var events = await reader.ReadListAsync<CommMessageEventDto>();
            var children = await reader.ReadListAsync<CommMessageListItemDto>();
            if (head is null) return null;
            head.Events = events.ToList();
            head.Children = children.ToList();
            return head;
        }, new { CurrentUserId = _currentUser.UserId, Id = id }, ct);

    public Task<PagedResult<CommConversationDto>> GetConversationsAsync(CommConversationQuery q, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedurePagedAsync<CommConversationDto>("sp_Comm_Conversation_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.View,
            q.BrandCode,
            q.SearchTerm,
            WindowHours = _options.OaWindowHours,
            PageNumber = q.PageNumber < 1 ? 1 : q.PageNumber,
            PageSize = q.PageSize < 1 ? 30 : q.PageSize
        }, cancellationToken: ct);

    public Task<IReadOnlyList<CommMessageListItemDto>> GetConversationMessagesAsync(Guid conversationId, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<CommMessageListItemDto>("sp_Comm_Conversation_GetMessages",
            new { CurrentUserId = _currentUser.UserId, ConversationId = conversationId }, ct);

    public Task<IReadOnlyList<CommQuotaDto>> GetQuotasAsync(CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<CommQuotaDto>("sp_Comm_Quota_GetList", null, ct);
}
