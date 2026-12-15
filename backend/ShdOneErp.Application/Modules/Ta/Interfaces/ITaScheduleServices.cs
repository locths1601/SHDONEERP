using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

public interface ITaScheduleReadService
{
    Task<PagedResult<TaScheduleAssignmentDto>> GetAssignmentsAsync(TaScheduleAssignmentQuery query, CancellationToken ct = default);
    Task<PagedResult<TaDailyOverrideDto>> GetDailyOverridesAsync(TaDailyOverrideQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<TaResolvedScheduleDayDto>> GetResolvedAsync(TaResolvedScheduleQuery query, CancellationToken ct = default);
    Task<PagedResult<TaRosterRowDto>> GetRosterAsync(TaRosterQuery query, CancellationToken ct = default);
    /// <summary>Đơn Submitted | Approved của các nhân viên trên trang roster, một dòng / (đơn, ngày công).</summary>
    Task<IReadOnlyList<TaRosterRequestDto>> GetRosterRequestsAsync(TaRosterRequestsQuery q, CancellationToken ct = default);
    /// <summary>Đếm theo ngày cho toàn bộ tập nhân viên đã lọc của roster.</summary>
    Task<TaRosterSummaryDto> GetRosterSummaryAsync(TaRosterSummaryQuery q, CancellationToken ct = default);
    /// <summary>Mẫu ngày đang dùng mà người gọi được nhập đổi ca (quyền ta.schedule.import theo pháp nhân) — cho file mẫu.</summary>
    Task<IReadOnlyList<TaDailyOverrideImportPatternDto>> GetImportPatternsAsync(CancellationToken ct = default);
    /// <summary>Mẫu ngày đang dùng mà người gọi được sửa đổi ca (quyền ta.schedule.edit theo pháp nhân) — cho lưới sửa của Bảng phân ca.</summary>
    Task<IReadOnlyList<TaDailyOverrideImportPatternDto>> GetGridPatternsAsync(CancellationToken ct = default);
}

/// <summary>Ghi gán lịch / đổi ca theo ngày. Quyền ta.schedule.edit theo pháp nhân của đối tượng.</summary>
public interface ITaScheduleWriteService
{
    Task<Result<Guid>> CreateAssignmentAsync(CreateTaScheduleAssignmentRequest request, CancellationToken ct = default);
    Task<Result> UpdateAssignmentAsync(Guid id, UpdateTaScheduleAssignmentRequest request, CancellationToken ct = default);
    Task<Result> DeleteAssignmentAsync(Guid id, string rowVersionBase64, CancellationToken ct = default);
    Task<Result<BulkUpsertTaDailyOverridesResult>> BulkUpsertDailyOverridesAsync(BulkUpsertTaDailyOverridesRequest request, CancellationToken ct = default);
    Task<Result> UpdateDailyOverrideAsync(Guid id, UpdateTaDailyOverrideRequest request, CancellationToken ct = default);
    Task<Result> DeleteDailyOverrideAsync(Guid id, string rowVersionBase64, CancellationToken ct = default);
}
