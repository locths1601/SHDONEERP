using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Overview;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Ô đếm Tổng quan Văn phòng số qua một SP (migration 20261213_0208). Quyền tính trong SQL.</summary>
public sealed class EOfficeOverviewReader : IEOfficeOverviewReader
{
    private readonly ISpExecutor _sp;

    public EOfficeOverviewReader(ISpExecutor sp) => _sp = sp;

    public Task<EOfficeOverviewCountsDto?> GetCountsAsync(Guid userId, DateTime todayFromUtc, DateTime todayToUtc, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<EOfficeOverviewCountsDto>("sp_EOffice_Overview_GetCounts",
            new { CurrentUserId = userId, TodayFromUtc = todayFromUtc, TodayToUtc = todayToUtc }, ct);
}
