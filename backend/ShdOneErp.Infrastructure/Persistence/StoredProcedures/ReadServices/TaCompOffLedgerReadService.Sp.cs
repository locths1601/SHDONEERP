using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc sổ nghỉ bù qua SP (migration 20261205_0162). "Hôm nay" theo giờ Việt Nam quyết định trạng thái hạn.</summary>
public class TaCompOffLedgerReadService : ITaCompOffLedgerReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaCompOffLedgerReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaCompOffBalanceRowDto>> GetPagedAsync(TaCompOffBalanceQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaCompOffBalanceRowDto>("sp_Ta_CompOffBalance_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.OrgUnitId,
            SearchTerm = Clean(q.SearchTerm),
            q.ExpiringOnly,
            AsOfDate = TaClock.Today().ToDateTime(TimeOnly.MinValue),
            WarnDays = TaCompOffDefaults.WarnDays,
            SortBy = Clean(q.SortBy),
            SortOrder = Clean(q.SortOrder),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<TaCompOffLedgerDto?> GetLedgerAsync(Guid employeeId, CancellationToken ct = default)
        => ReadLedgerAsync("sp_Ta_CompOffLedger_GetList", new
        {
            CurrentUserId = _currentUser.UserId,
            EmployeeId = employeeId,
            AsOfDate = TaClock.Today().ToDateTime(TimeOnly.MinValue),
            WarnDays = TaCompOffDefaults.WarnDays
        }, ct);

    public Task<TaCompOffLedgerDto?> GetMineAsync(CancellationToken ct = default)
        => ReadLedgerAsync("sp_Ta_CompOffLedger_GetMine", new
        {
            CurrentUserId = _currentUser.UserId,
            AsOfDate = TaClock.Today().ToDateTime(TimeOnly.MinValue),
            WarnDays = TaCompOffDefaults.WarnDays
        }, ct);

    /// <summary>Result set 1 = tổng (0 hoặc 1 dòng), result set 2 = các dòng sổ.</summary>
    private Task<TaCompOffLedgerDto?> ReadLedgerAsync(string procedure, object parameters, CancellationToken ct)
        => _sp.ExecuteStoredProcedureMultipleAsync<TaCompOffLedgerDto?>(procedure, async reader =>
        {
            var summary = (await reader.ReadListAsync<TaCompOffBalanceRowDto>()).FirstOrDefault();
            var entries = await reader.ReadListAsync<TaCompOffEntryDto>();
            return summary == null ? null : new TaCompOffLedgerDto { Summary = summary, Entries = entries };
        }, parameters, ct);

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
