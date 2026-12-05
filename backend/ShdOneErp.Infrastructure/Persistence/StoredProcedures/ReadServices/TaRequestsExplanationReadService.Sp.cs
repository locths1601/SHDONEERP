using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc đơn giải trình công qua SP (migration 20261205_0153).</summary>
public class TaExplanationReadService : ITaExplanationReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaExplanationReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaExplanationListItemDto>> GetPagedAsync(TaExplanationQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaExplanationListItemDto>("sp_Ta_Explanation_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.EmployeeId,
            MissingType = Clean(q.MissingType),
            Status = Clean(q.Status),
            FromDate = q.FromDate?.Date,
            ToDate = q.ToDate?.Date,
            SearchTerm = Clean(q.SearchTerm),
            SortBy = Clean(q.SortBy),
            SortOrder = Clean(q.SortOrder),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<TaExplanationDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Ta_Explanation_GetById", async reader =>
        {
            var detail = await reader.ReadFirstOrDefaultAsync<TaExplanationDetailDto>();
            if (detail == null) return null;
            detail.Logs = (await reader.ReadListAsync<TaExplanationLogDto>()).ToList();
            detail.History = (await reader.ReadListAsync<TaRequestHistoryDto>()).ToList();
            return detail;
        }, new { CurrentUserId = _currentUser.UserId, Id = id, AsHr = actor == TaRequestActor.Hr }, ct);

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
