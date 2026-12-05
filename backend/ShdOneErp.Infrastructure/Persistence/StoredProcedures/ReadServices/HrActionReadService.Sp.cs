using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Dòng thời gian quá trình công tác, hộp chờ duyệt và sổ lô biến động qua Stored Procedures (migrations 0048 & 0076).</summary>
public class HrActionReadService : IHrActionReadService
{
    private readonly ISpExecutor _spExecutor;

    public HrActionReadService(ISpExecutor spExecutor)
    {
        _spExecutor = spExecutor;
    }

    public Task<IReadOnlyList<HrTimelineItemDto>> GetTimelineAsync(Guid employeeId, CancellationToken ct = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<HrTimelineItemDto>("sp_Hrm_Employee_GetTimeline", new { EmployeeId = employeeId }, cancellationToken: ct);

    public Task<IReadOnlyList<HrPendingActionDto>> GetPendingAsync(Guid? legalEntityId, CancellationToken ct = default)
        => _spExecutor.ExecuteStoredProcedureListAsync<HrPendingActionDto>("sp_Hrm_HrAction_GetPending", new { LegalEntityId = legalEntityId }, cancellationToken: ct);

    public Task<PagedResult<WorkHistoryItemDto>> GetWorkHistoryPagedAsync(WorkHistoryQuery query, Guid? currentUserId, CancellationToken ct = default)
        => _spExecutor.ExecuteStoredProcedurePagedAsync<WorkHistoryItemDto>(
            "sp_Hrm_WorkAssignment_GetEnterprisePagedList",
            new
            {
                query.SearchTerm,
                query.LegalEntityId,
                query.OrgUnitId,
                query.PositionId,
                query.SystemAction,
                query.AssignmentScope,
                query.Validity,
                query.FromDate,
                query.ToDate,
                query.BatchId,
                query.SortBy,
                query.SortOrder,
                PageNumber = query.Page,
                PageSize = query.PageSize,
                CurrentUserId = currentUserId,
            },
            cancellationToken: ct);

    public async Task<WorkHistorySummaryDto> GetWorkHistorySummaryAsync(Guid? legalEntityId, Guid? orgUnitId, Guid? currentUserId, CancellationToken ct = default)
        => await _spExecutor.ExecuteStoredProcedureSingleAsync<WorkHistorySummaryDto>(
               "sp_Hrm_WorkAssignment_GetEnterpriseSummary",
               new { LegalEntityId = legalEntityId, OrgUnitId = orgUnitId, CurrentUserId = currentUserId },
               ct)
           ?? new WorkHistorySummaryDto();

    public Task<PagedResult<HrActionBatchListItemDto>> GetBatchesPagedAsync(HrActionBatchQuery query, Guid? currentUserId, CancellationToken ct = default)
    {
        // @AwaitingMyApproval chỉ có từ migration 0086 → chỉ gửi khi bật, để danh sách thường vẫn chạy trên SP 0081.
        object parameters = query.AwaitingMyApproval
            ? new
            {
                query.SearchTerm,
                query.LegalEntityId,
                query.Status,
                query.Mode,
                AwaitingMyApproval = true,
                PageNumber = query.Page,
                PageSize = query.PageSize,
                CurrentUserId = currentUserId,
            }
            : new
            {
                query.SearchTerm,
                query.LegalEntityId,
                query.Status,
                query.Mode,
                PageNumber = query.Page,
                PageSize = query.PageSize,
                CurrentUserId = currentUserId,
            };
        return _spExecutor.ExecuteStoredProcedurePagedAsync<HrActionBatchListItemDto>(
            "sp_Hrm_HrActionBatch_GetPagedList", parameters, cancellationToken: ct);
    }

    public Task<HrActionBatchDetailDto?> GetBatchDetailAsync(Guid batchId, CancellationToken ct = default)
        => _spExecutor.ExecuteStoredProcedureMultipleAsync<HrActionBatchDetailDto?>("sp_Hrm_HrActionBatch_GetById", async reader =>
        {
            var header = await reader.ReadFirstOrDefaultAsync<HrActionBatchListItemDto>();
            if (header == null) return null;
            var items = (await reader.ReadListAsync<HrActionBatchItemDto>()).ToList();
            return new HrActionBatchDetailDto { Header = header, Items = items };
        }, new { BatchId = batchId }, ct);
}
