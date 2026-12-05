using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Engine tính công = stored procedure <c>sp_Ta_Timecard_Calculate</c> (migration 20261205_0108): chỉ đọc, trả
/// result set 1 <c>DailyResult</c> và result set 2 <c>OtRequestResult</c>.
/// </summary>
public class TaTimecardEngine : ITaTimecardEngine
{
    /// <summary>
    /// Thời gian chờ của một lần gọi engine. Mục tiêu của spec là 500 nhân viên × 31 ngày dưới 60 giây (chưa đo — T17),
    /// nên mặc định 30 giây của trình điều khiển là không đủ.
    /// </summary>
    public static readonly TimeSpan CommandTimeout = TimeSpan.FromSeconds(120);

    private readonly ISpExecutor _sp;

    public TaTimecardEngine(ISpExecutor sp) => _sp = sp;

    public Task<TaTimecardEngineResult> CalculateAsync(TaTimecardEngineRequest request, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync(
            "sp_Ta_Timecard_Calculate",
            async reader => new TaTimecardEngineResult(
                await reader.ReadListAsync<TaTimecardEngineDayRow>(),
                await reader.ReadListAsync<TaTimecardEngineOtRow>()),
            new SpParameters(new
                {
                    request.CurrentUserId,
                    request.LegalEntityId,
                    FromDate = request.FromDate.ToDateTime(TimeOnly.MinValue),
                    ToDate = request.ToDate.ToDateTime(TimeOnly.MinValue),
                    IsDebug = false
                })
                .AddGuidList("EmployeeIds", request.EmployeeIds)
                .WithTimeout(CommandTimeout),
            ct);
}

/// <summary>Đọc bảng công đã lưu qua SP (migration 20261205_0109). SP lọc theo quyền xem tại pháp nhân của từng dòng.</summary>
public class TaTimecardReadService : ITaTimecardReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaTimecardReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<IReadOnlyList<TaTimecardDayDto>> GetDaysAsync(TaTimecardDayQuery query, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaTimecardDayDto>("sp_Ta_Timecard_Day_GetList", new
        {
            CurrentUserId = _currentUser.UserId,
            query.EmployeeId,
            FromDate = query.FromDate.Date,
            ToDate = query.ToDate.Date
        }, ct);

    /// <summary>Lưới bảng công (migration 20261205_0121): phân trang theo nhân viên, mỗi dòng kèm các ngày và tổng.</summary>
    public Task<PagedResult<TaTimecardGridRowDto>> GetGridAsync(TaTimecardGridQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaTimecardGridRowDto>("sp_Ta_Timecard_Grid_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.OrgUnitId,
            SearchTerm = string.IsNullOrWhiteSpace(q.SearchTerm) ? null : q.SearchTerm.Trim(),
            FromDate = q.FromDate.Date,
            ToDate = q.ToDate.Date,
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    /// <summary>Chi tiết một ngày công (migration 20261205_0121): dòng engine, giá trị hiệu lực, sửa tay, lần tính.</summary>
    public Task<TaTimecardDayDetailData?> GetDayDetailAsync(Guid employeeId, DateOnly workDate, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync<TaTimecardDayDetailData?>(
            "sp_Ta_Timecard_Day_GetDetail",
            async reader =>
            {
                var day = await reader.ReadFirstOrDefaultAsync<TaTimecardDayDetailRow>();
                var effective = await reader.ReadFirstOrDefaultAsync<TaTimecardEffectiveValuesDto>();
                var overrides = await reader.ReadListAsync<TaTimecardDayOverrideDto>();
                var run = await reader.ReadFirstOrDefaultAsync<TaTimecardDayRunDto>();
                return day is null || effective is null ? null : new TaTimecardDayDetailData(day, effective, overrides, run);
            },
            new
            {
                CurrentUserId = _currentUser.UserId,
                EmployeeId = employeeId,
                WorkDate = workDate.ToDateTime(TimeOnly.MinValue)
            },
            ct);
}
