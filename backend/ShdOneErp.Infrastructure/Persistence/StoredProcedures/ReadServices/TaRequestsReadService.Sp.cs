using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc phần dùng chung của đơn TA qua SP: lịch để sinh khoảng (migration 20261205_0113), hộp "Chờ tôi duyệt" (0126).</summary>
public class TaRequestReadService : ITaRequestScheduleReader, ITaRequestInboxReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaRequestReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<IReadOnlyList<TaRequestScheduleDay>> GetDaysAsync(Guid employeeId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaRequestScheduleDay>("sp_Ta_Request_ScheduleDay_GetList", new
        {
            CurrentUserId = _currentUser.UserId,   // T38 (migration 0175): thủ tục fail-closed theo người gọi
            EmployeeId = employeeId,
            FromDate = fromDate.ToDateTime(TimeOnly.MinValue),
            ToDate = toDate.ToDateTime(TimeOnly.MinValue)
        }, ct);

    public Task<IReadOnlyList<TaRequestInboxItemDto>> GetInboxAsync(string? requestType = null, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaRequestInboxItemDto>("sp_Ta_Request_Inbox_GetList",
            new { CurrentUserId = _currentUser.UserId, RequestType = string.IsNullOrWhiteSpace(requestType) ? null : requestType.Trim() }, ct);
}

/// <summary>Đọc đơn nghỉ qua SP (migration 20261205_0113).</summary>
public class TaLeaveRequestReadService : ITaLeaveRequestReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaLeaveRequestReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<TaLeaveRequestListItemDto>> GetPagedAsync(TaLeaveRequestQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaLeaveRequestListItemDto>("sp_Ta_LeaveRequest_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.EmployeeId,
            q.LeaveTypeId,
            Status = Clean(q.Status),
            FromDate = q.FromDate?.Date,
            ToDate = q.ToDate?.Date,
            SearchTerm = Clean(q.SearchTerm),
            SortBy = Clean(q.SortBy),
            SortOrder = Clean(q.SortOrder),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<PagedResult<TaLeaveRequestListItemDto>> GetMineAsync(MyTaLeaveRequestQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaLeaveRequestListItemDto>("sp_Ta_LeaveRequest_GetMine", new
        {
            CurrentUserId = _currentUser.UserId,
            Status = Clean(q.Status),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<TaLeaveRequestDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Ta_LeaveRequest_GetById", async reader =>
        {
            var detail = await reader.ReadFirstOrDefaultAsync<TaLeaveRequestDetailDto>();
            if (detail == null) return null;
            detail.Intervals = (await reader.ReadListAsync<TaLeaveRequestIntervalDto>()).ToList();
            detail.History = (await reader.ReadListAsync<TaRequestHistoryDto>()).ToList();
            return detail;
        }, new { CurrentUserId = _currentUser.UserId, Id = id, AsHr = actor == TaRequestActor.Hr }, ct);

    public Task<IReadOnlyList<TaLeaveTypeOptionDto>> GetLeaveTypeOptionsAsync(Guid? employeeId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaLeaveTypeOptionDto>("sp_Ta_LeaveRequest_LeaveType_GetOptions",
            new { CurrentUserId = _currentUser.UserId, EmployeeId = employeeId }, ct);

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
