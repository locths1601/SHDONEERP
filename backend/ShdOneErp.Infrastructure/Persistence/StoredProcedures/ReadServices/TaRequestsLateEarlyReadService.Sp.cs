using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc đơn vào trễ / ra sớm qua SP (migration 20261205_0167).</summary>
public class TaLateEarlyRequestReadService : ITaLateEarlyRequestReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaLateEarlyRequestReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaLateEarlyListItemDto>> GetPagedAsync(TaLateEarlyQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaLateEarlyListItemDto>("sp_Ta_LateEarlyRequest_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.EmployeeId,
            ReasonType = Clean(q.ReasonType),
            Status = Clean(q.Status),
            FromDate = q.FromDate?.Date,
            ToDate = q.ToDate?.Date,
            SearchTerm = Clean(q.SearchTerm),
            SortBy = Clean(q.SortBy),
            SortOrder = Clean(q.SortOrder),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<TaLateEarlyDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Ta_LateEarlyRequest_GetById", async reader =>
        {
            var detail = await reader.ReadFirstOrDefaultAsync<TaLateEarlyDetailDto>();
            if (detail == null) return null;
            detail.History = (await reader.ReadListAsync<TaRequestHistoryDto>()).ToList();
            return detail;
        }, new { CurrentUserId = _currentUser.UserId, Id = id, AsHr = actor == TaRequestActor.Hr }, ct);

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
