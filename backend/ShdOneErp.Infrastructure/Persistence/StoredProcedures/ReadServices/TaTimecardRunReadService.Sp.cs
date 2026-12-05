using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Đọc cho tính lại nền (migration 20261205_0135): danh sách lần chạy (lọc theo quyền ta.timecard.manage tại pháp nhân của từng dòng)
/// và nhân viên thuộc phạm vi một lần chạy (đọc dưới danh tính đang xử lý — người yêu cầu hoặc tài khoản dịch vụ, không phải
/// người đăng nhập, vì worker nền không có người đăng nhập).
/// </summary>
public class TaTimecardRunReadService : ITaCalcRunReadService
{
    /// <summary>Phạm vi cả pháp nhân lớn có thể chậm hơn 30 giây mặc định.</summary>
    public static readonly TimeSpan ScopeTimeout = TimeSpan.FromSeconds(120);

    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaTimecardRunReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaCalcRunListItemDto>> GetPagedAsync(TaCalcRunQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaCalcRunListItemDto>("sp_Ta_CalcRun_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            Status = string.IsNullOrWhiteSpace(q.Status) ? null : q.Status.Trim(),
            Trigger = string.IsNullOrWhiteSpace(q.Trigger) ? null : q.Trigger.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public async Task<IReadOnlyList<Guid>> GetScopeEmployeeIdsAsync(Guid actingUserId, Guid legalEntityId, Guid? orgUnitId, DateOnly fromDate,
        DateOnly toDate, CancellationToken ct = default)
        => await _sp.ExecuteStoredProcedureListAsync<Guid>("sp_Ta_CalcRun_ScopeEmployees_GetList",
            new SpParameters(new
                {
                    CurrentUserId = actingUserId,
                    LegalEntityId = legalEntityId,
                    OrgUnitId = orgUnitId,
                    FromDate = fromDate.ToDateTime(TimeOnly.MinValue),
                    ToDate = toDate.ToDateTime(TimeOnly.MinValue)
                })
                .WithTimeout(ScopeTimeout),
            ct);
}
