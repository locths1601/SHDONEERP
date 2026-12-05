using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc kỳ công qua SP (migration 20261205_0137).</summary>
public class TaPeriodReadService : ITaPeriodReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaPeriodReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaPeriodDto>> GetPagedAsync(TaPeriodQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaPeriodDto>("sp_Ta_Period_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            Status = Clean(q.Status),
            q.Year,
            SearchTerm = Clean(q.SearchTerm),
            SortBy = Clean(q.SortBy),
            SortOrder = Clean(q.SortOrder),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<TaPeriodDto?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<TaPeriodDto>("sp_Ta_Period_GetById", new { CurrentUserId = _currentUser.UserId, Id = id }, ct);

    public Task<TaPeriodCreateContextDto?> GetCreateContextAsync(Guid legalEntityId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<TaPeriodCreateContextDto>("sp_Ta_Period_GetCreateContext",
            new { CurrentUserId = _currentUser.UserId, LegalEntityId = legalEntityId }, ct);

    public Task<TaPeriodLockBlockersDto?> GetLockBlockersAsync(Guid periodId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<TaPeriodLockBlockersDto>("sp_Ta_Period_GetLockBlockers",
            new { CurrentUserId = _currentUser.UserId, PeriodId = periodId }, ct);

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
