using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Đọc khu vực log chấm công qua SP (migration 20261205_0105: hồ sơ chấm công; 20261205_0118: log; 20261205_0130: đợt nhập;
/// 20261205_0139: "Công của tôi"; 20261205_0149: thiết bị chấm công).
/// </summary>
public class TaLogsReadService : ITaLogsReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;
    private readonly TimeProvider _clock;

    public TaLogsReadService(ISpExecutor sp, ICurrentUser currentUser, TimeProvider? clock = null)
    {
        _sp = sp;
        _currentUser = currentUser;
        _clock = clock ?? TimeProvider.System;
    }

    public Task<PagedResult<TaEmployeeTimeProfileRowDto>> GetProfilesAsync(TaEmployeeTimeProfileQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaEmployeeTimeProfileRowDto>("sp_Ta_Log_Profile_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.OrgUnitId,
            SearchTerm = string.IsNullOrWhiteSpace(q.SearchTerm) ? null : q.SearchTerm.Trim(),
            // Đơn vị hiển thị = phân công công tác đang hiệu lực "hôm nay" theo giờ Việt Nam.
            AsOfDate = TaClock.Today(),
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<PagedResult<TaAttendanceLogRowDto>> GetLogsAsync(TaAttendanceLogQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaAttendanceLogRowDto>("sp_Ta_Log_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.EmployeeId,
            FromDate = q.FromDate?.ToDateTime(TimeOnly.MinValue),
            ToDate = q.ToDate?.ToDateTime(TimeOnly.MinValue),
            Source = string.IsNullOrWhiteSpace(q.Source) ? null : q.Source.Trim(),
            Status = string.IsNullOrWhiteSpace(q.Status) ? null : q.Status.Trim(),
            q.IsOutOfZone,
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<PagedResult<TaLogImportBatchRowDto>> GetImportBatchesAsync(TaLogImportBatchQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaLogImportBatchRowDto>("sp_Ta_Log_ImportBatch_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public Task<PagedResult<TaDeviceRowDto>> GetDevicesAsync(TaDeviceQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<TaDeviceRowDto>("sp_Ta_Device_GetPaged", new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            SearchTerm = string.IsNullOrWhiteSpace(q.SearchTerm) ? null : q.SearchTerm.Trim(),
            q.IsActive,
            SortBy = string.IsNullOrWhiteSpace(q.SortBy) ? null : q.SortBy.Trim(),
            SortOrder = string.IsNullOrWhiteSpace(q.SortOrder) ? null : q.SortOrder.Trim(),
            q.PageNumber,
            q.PageSize
        }, cancellationToken: ct);

    public async Task<MyTaAttendanceDto> GetMineAsync(MyTaAttendanceQuery q, CancellationToken ct = default)
    {
        var utcNow = _clock.GetUtcNow();
        // Pháp nhân của người gọi chưa biết trước khi đọc; mọi pháp nhân hiện cùng múi giờ (TaLegalEntityTime) nên "tháng này" không đổi.
        var today = DateOnly.FromDateTime(TaLegalEntityTime.LocalTime(Guid.Empty, utcNow));
        var from = q.FromDate ?? new DateOnly(today.Year, today.Month, 1);
        var to = q.ToDate ?? from.AddMonths(1).AddDays(-1);

        var result = await _sp.ExecuteStoredProcedureMultipleAsync("sp_Ta_Log_Mine_Get", async reader => new MyTaAttendanceDto
            {
                Employee = await reader.ReadFirstOrDefaultAsync<MyTaAttendanceEmployeeDto>(),
                Days = await reader.ReadListAsync<MyTaAttendanceDayDto>(),
                Logs = await reader.ReadListAsync<MyTaAttendanceLogDto>()
            },
            new
            {
                CurrentUserId = _currentUser.UserId,
                FromDate = from.ToDateTime(TimeOnly.MinValue),
                ToDate = to.ToDateTime(TimeOnly.MinValue)
            }, ct);

        var now = TaAttendanceLog.TruncateToMinute(TaLegalEntityTime.LocalTime(result.Employee?.LegalEntityId ?? Guid.Empty, utcNow));
        result.Now = now;
        result.Today = DateOnly.FromDateTime(now);
        result.FromDate = from;
        result.ToDate = to;
        return result;
    }
}
