using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Stationery;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Báo cáo cấp phát văn phòng phẩm qua SP (migration 20261213_0209). Quyền tính trong SQL.</summary>
public sealed class StationeryReportReader : IStationeryReportReader
{
    private readonly ISpExecutor _sp;

    public StationeryReportReader(ISpExecutor sp) => _sp = sp;

    public Task<IReadOnlyList<StationeryIssueReportRowDto>> GetIssueReportAsync(Guid userId, Guid legalEntityId, DateOnly fromMonth, DateOnly toMonth, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<StationeryIssueReportRowDto>("sp_EOffice_Stationery_IssueReport_Get", new
        {
            CurrentUserId = userId,
            LegalEntityId = legalEntityId,
            FromMonth = fromMonth.ToDateTime(TimeOnly.MinValue),
            ToMonth = toMonth.ToDateTime(TimeOnly.MinValue),
        }, ct);
}
