using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc đơn làm thêm giờ qua SP (migration 20261205_0141).</summary>
public class TaOtRequestReadService : ITaOtRequestReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaOtRequestReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaOtRequestListItemDto>> GetPagedAsync(TaOtRequestQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaOtRequestListItemDto>("sp_Ta_OtRequest_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.EmployeeId,
            Mode = Clean(q.Mode),
            Compensation = Clean(q.Compensation),
            Status = Clean(q.Status),
            FromDate = q.FromDate?.Date,
            ToDate = q.ToDate?.Date,
            SearchTerm = Clean(q.SearchTerm),
            SortBy = Clean(q.SortBy),
            SortOrder = Clean(q.SortOrder),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<TaOtRequestDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Ta_OtRequest_GetById", async reader =>
        {
            var detail = await reader.ReadFirstOrDefaultAsync<TaOtRequestDetailDto>();
            if (detail == null) return null;
            detail.History = (await reader.ReadListAsync<TaRequestHistoryDto>()).ToList();
            return detail;
        }, new { CurrentUserId = _currentUser.UserId, Id = id, AsHr = actor == TaRequestActor.Hr }, ct);

    public async Task<TaOtRequestOptionsDto> GetOptionsAsync(Guid? employeeId, CancellationToken ct = default)
    {
        var options = await _sp.ExecuteStoredProcedureSingleAsync<TaOtRequestOptionsDto>("sp_Ta_OtRequest_Options_Get",
            new { CurrentUserId = _currentUser.UserId, EmployeeId = employeeId }, ct) ?? new TaOtRequestOptionsDto();
        // "Hôm nay" theo giờ Việt Nam — cùng mốc service dùng để kiểm hạn đăng ký bổ sung (TA-DEC-09).
        var today = TaClock.Today().ToDateTime(TimeOnly.MinValue);
        options.Today = today;
        options.EarliestWorkDate = today.AddDays(-options.LateRegistrationDays);
        return options;
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
