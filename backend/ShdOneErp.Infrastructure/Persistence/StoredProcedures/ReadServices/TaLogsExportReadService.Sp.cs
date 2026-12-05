using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Đọc log để xuất Excel (T09) qua <c>sp_Ta_Log_Export</c> (migration 20261205_0163): phạm vi = pháp nhân có <c>ta.log.export</c>,
/// cùng bộ lọc với danh sách log, quá <c>@MaxRows</c> thì không trả dòng nào nhưng vẫn trả <c>@TotalCount</c>.
/// </summary>
public class TaLogsExportReadService : ITaLogsExportReader
{
    /// <summary>Đọc tới 20.000 dòng kèm join tên — rộng hơn mặc định 30 giây của Dapper.</summary>
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(120);

    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaLogsExportReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public async Task<TaAttendanceLogExportData> ReadAsync(TaAttendanceLogExportQuery q, int maxRows, CancellationToken ct = default)
    {
        var parameters = new SpParameters(new
        {
            CurrentUserId = _currentUser.UserId,
            q.LegalEntityId,
            q.EmployeeId,
            FromDate = q.FromDate?.ToDateTime(TimeOnly.MinValue),
            ToDate = q.ToDate?.ToDateTime(TimeOnly.MinValue),
            Source = string.IsNullOrWhiteSpace(q.Source) ? null : q.Source.Trim(),
            Status = string.IsNullOrWhiteSpace(q.Status) ? null : q.Status.Trim(),
            q.IsOutOfZone,
            MaxRows = maxRows,
        }).WithTimeout(Timeout);
        var result = await _sp.ExecuteStoredProcedurePagedAsync<TaAttendanceLogRowDto>("sp_Ta_Log_Export", parameters, cancellationToken: ct);
        return new TaAttendanceLogExportData(result.TotalItems, result.Items);
    }
}
