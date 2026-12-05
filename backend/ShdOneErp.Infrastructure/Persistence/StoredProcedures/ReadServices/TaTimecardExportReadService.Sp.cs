using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Tổng hợp công của một kỳ (T36) qua <c>sp_Ta_Timecard_PeriodSummary_Get</c> (migration 20261205_0171): kỳ + quyền xuất, một dòng
/// một nhân viên, phút OT trả lương theo (mức, hệ số). Dòng chỉ có khi người gọi có <c>ta.timecard.export</c> tại pháp nhân của kỳ.
/// </summary>
public class TaTimecardExportReadService : ITaTimecardExportReader
{
    /// <summary>Một kỳ tối đa 62 ngày × hàng nghìn nhân viên, mỗi ngày qua hàm giá trị hiệu lực — rộng hơn mặc định 30 giây.</summary>
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(120);

    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaTimecardExportReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<TaTimecardSummaryData?> ReadAsync(Guid periodId, int maxRows, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync<TaTimecardSummaryData?>(
            "sp_Ta_Timecard_PeriodSummary_Get",
            async reader =>
            {
                var header = await reader.ReadFirstOrDefaultAsync<TaTimecardSummaryHeaderRow>();
                var employees = await reader.ReadListAsync<TaTimecardSummaryEmployeeRow>();
                var ot = await reader.ReadListAsync<TaTimecardSummaryOtRow>();
                return header is null ? null : new TaTimecardSummaryData(header, employees, ot);
            },
            new SpParameters(new { CurrentUserId = _currentUser.UserId, PeriodId = periodId, MaxRows = maxRows }).WithTimeout(Timeout),
            ct);
}
