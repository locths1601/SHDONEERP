using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc xác nhận công qua SP (migration 20261205_0159); thủ tục tự lọc theo người gọi.</summary>
public class TaPeriodConfirmationReadService : ITaPeriodConfirmationReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaPeriodConfirmationReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<TaPeriodConfirmationSummaryDto?> GetSummaryAsync(Guid periodId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<TaPeriodConfirmationSummaryDto>("sp_Ta_PeriodConfirmation_GetSummary",
            new { CurrentUserId = _currentUser.UserId, PeriodId = periodId }, ct);

    public Task<PagedResult<TaPeriodConfirmationDto>> GetPagedAsync(Guid periodId, TaPeriodConfirmationQuery query, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaPeriodConfirmationDto>("sp_Ta_PeriodConfirmation_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            PeriodId = periodId,
            Status = string.IsNullOrWhiteSpace(query.Status) ? null : query.Status.Trim(),
            SearchTerm = string.IsNullOrWhiteSpace(query.SearchTerm) ? null : query.SearchTerm.Trim(),
            query.SortBy,
            query.SortOrder,
            query.PageNumber,
            query.PageSize
        }, cancellationToken: ct);

    public Task<IReadOnlyList<TaMyConfirmationDto>> GetMineAsync(CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaMyConfirmationDto>("sp_Ta_PeriodConfirmation_Mine_GetList",
            new { CurrentUserId = _currentUser.UserId }, ct);
}
