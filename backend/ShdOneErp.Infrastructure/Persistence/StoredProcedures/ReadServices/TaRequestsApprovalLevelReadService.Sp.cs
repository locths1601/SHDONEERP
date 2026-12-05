using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc quy tắc cấp duyệt bổ sung qua SP (migration 20261205_0170).</summary>
public class TaApprovalLevelRuleReadService : ITaApprovalLevelRuleReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaApprovalLevelRuleReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaApprovalLevelRuleListItemDto>> GetPagedAsync(TaApprovalLevelRuleQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaApprovalLevelRuleListItemDto>("sp_Ta_ApprovalLevelRule_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            RequestType = Clean(q.RequestType),
            q.IsActive,
            SearchTerm = Clean(q.SearchTerm),
            SortBy = Clean(q.SortBy),
            SortOrder = Clean(q.SortOrder),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
