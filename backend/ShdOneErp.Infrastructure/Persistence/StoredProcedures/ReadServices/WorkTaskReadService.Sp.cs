using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.WorkTasks.DTOs;
using ShdOneErp.Application.Modules.WorkTasks.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Read-side module công việc (migration 20261115_0042) — chỉ gọi Stored Procedure.
/// Phạm vi dữ liệu do fn_Task_VisibleTasks / fn_Task_VisibleUsers bảo đảm (fail-closed với @CurrentUserId NULL).
/// </summary>
public class WorkTaskReadService : IWorkTaskReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public WorkTaskReadService(ISpExecutor spExecutor, ICurrentUser currentUser)
    {
        _sp = spExecutor;
        _currentUser = currentUser;
    }

    public Task<PagedResult<WorkTaskListItemDto>> GetPagedAsync(WorkTaskQuery q, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedurePagedAsync<WorkTaskListItemDto>(
            "sp_Task_Task_GetPaged",
            new
            {
                CurrentUserId = _currentUser.UserId,
                q.View,
                q.Status,
                q.Priority,
                q.AssigneeUserId,
                q.OrgUnitId,
                FromDate = q.FromDate?.Date,
                ToDate = q.ToDate?.Date,
                q.RelationEntityType,
                q.RelationEntityId,
                q.RecurrenceId,
                q.SearchTerm,
                q.SortBy,
                q.SortOrder,
                PageNumber = q.PageNumber < 1 ? 1 : q.PageNumber,
                PageSize = q.PageSize < 1 ? 20 : q.PageSize
            },
            cancellationToken: cancellationToken);

    public Task<WorkTaskDetailDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<WorkTaskDetailDto?>(
            "sp_Task_Task_GetById",
            async reader =>
            {
                var header = await reader.ReadFirstOrDefaultAsync<WorkTaskDetailDto>();
                var relations = await reader.ReadListAsync<WorkTaskRelationDto>();
                var logs = await reader.ReadListAsync<WorkTaskWorkLogDto>();
                var histories = await reader.ReadListAsync<WorkTaskHistoryDto>();
                var children = await reader.ReadListAsync<WorkTaskChildDto>();
                if (header is null) return null;

                header.Relations = relations.ToList();
                header.WorkLogs = logs.ToList();
                header.Histories = histories.ToList();
                header.Children = children.ToList();
                return header;
            },
            new { Id = id, CurrentUserId = _currentUser.UserId },
            cancellationToken);

    public Task<MyDayDto> GetMyDayAsync(DateTime? date, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync(
            "sp_Task_MyDay_Get",
            async reader => new MyDayDto
            {
                Summary = await reader.ReadFirstOrDefaultAsync<MyDaySummaryDto>() ?? new MyDaySummaryDto(),
                Tasks = (await reader.ReadListAsync<MyDayTaskDto>()).ToList(),
                PreviousLogs = (await reader.ReadListAsync<MyDayLogDto>()).ToList()
            },
            new { CurrentUserId = _currentUser.UserId, Date = date?.Date },
            cancellationToken);

    public Task<AttentionDto> GetAttentionAsync(CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync(
            "sp_Task_Attention_Get",
            async reader => new AttentionDto
            {
                Counts = (await reader.ReadListAsync<AttentionCountDto>()).ToList(),
                Items = (await reader.ReadListAsync<AttentionItemDto>()).ToList()
            },
            new { CurrentUserId = _currentUser.UserId },
            cancellationToken);

    public Task<IReadOnlyList<WorkloadRowDto>> GetWorkloadAsync(DateTime? fromDate, DateTime? toDate, Guid? orgUnitId, string? searchTerm, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureListAsync<WorkloadRowDto>(
            "sp_Task_Workload_Get",
            new { CurrentUserId = _currentUser.UserId, FromDate = fromDate?.Date, ToDate = toDate?.Date, OrgUnitId = orgUnitId, SearchTerm = searchTerm },
            cancellationToken);

    public Task<PeriodReportDto> GetPeriodReportAsync(string? periodType, DateTime? anchorDate, Guid? orgUnitId, Guid? userId, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync(
            "sp_Task_Report_GetPeriod",
            async reader => new PeriodReportDto
            {
                Period = await reader.ReadFirstOrDefaultAsync<PeriodInfoDto>() ?? new PeriodInfoDto(),
                Users = (await reader.ReadListAsync<PeriodUserSummaryDto>()).ToList()
            },
            new { CurrentUserId = _currentUser.UserId, PeriodType = periodType, AnchorDate = anchorDate?.Date, OrgUnitId = orgUnitId, UserId = userId },
            cancellationToken);

    public Task<IReadOnlyList<PeriodTrendPointDto>> GetPeriodTrendAsync(string? periodType, DateTime? anchorDate, Guid? orgUnitId, Guid? userId, int? periods, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureListAsync<PeriodTrendPointDto>(
            "sp_Task_Report_GetTrend",
            new { CurrentUserId = _currentUser.UserId, PeriodType = periodType, AnchorDate = anchorDate?.Date, OrgUnitId = orgUnitId, UserId = userId, Periods = periods },
            cancellationToken);

    public Task<PeriodUserDetailDto> GetPeriodUserDetailAsync(Guid userId, string? periodType, DateTime? anchorDate, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync(
            "sp_Task_Report_GetUserDetail",
            async reader => new PeriodUserDetailDto
            {
                Activities = (await reader.ReadListAsync<PeriodActivityDto>()).ToList(),
                Tasks = (await reader.ReadListAsync<PeriodTaskDto>()).ToList(),
                Difficulties = (await reader.ReadListAsync<PeriodDifficultyDto>()).ToList()
            },
            new { CurrentUserId = _currentUser.UserId, UserId = userId, PeriodType = periodType, AnchorDate = anchorDate?.Date },
            cancellationToken);

    public Task<IReadOnlyList<RecurrenceListItemDto>> GetRecurrencesAsync(string? searchTerm, bool? isActive, Guid? assigneeUserId, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureListAsync<RecurrenceListItemDto>(
            "sp_Task_Recurrence_GetList",
            new { CurrentUserId = _currentUser.UserId, SearchTerm = searchTerm, IsActive = isActive, AssigneeUserId = assigneeUserId },
            cancellationToken);

    public Task<RecurrenceDetailDto?> GetRecurrenceByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<RecurrenceDetailDto?>(
            "sp_Task_Recurrence_GetById",
            async reader =>
            {
                var header = await reader.ReadFirstOrDefaultAsync<RecurrenceDetailDto>();
                var relations = await reader.ReadListAsync<WorkTaskRelationDto>();
                if (header is null) return null;
                header.Relations = relations.ToList();
                return header;
            },
            new { Id = id, CurrentUserId = _currentUser.UserId },
            cancellationToken);

    public Task<IReadOnlyList<ReviewRuleDto>> GetReviewRulesAsync(string? searchTerm, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureListAsync<ReviewRuleDto>(
            "sp_Task_ReviewRule_GetList",
            new { CurrentUserId = _currentUser.UserId, SearchTerm = searchTerm },
            cancellationToken);

    public Task<IReadOnlyList<RelationEntityTypeDto>> GetRelationTypesAsync(CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureListAsync<RelationEntityTypeDto>("sp_Task_RelationType_GetList", null, cancellationToken);

    public Task<IReadOnlyList<RelationTargetDto>> SearchRelationTargetsAsync(string entityType, string? searchTerm, int top, CancellationToken cancellationToken = default) =>
        _sp.ExecuteStoredProcedureListAsync<RelationTargetDto>(
            "sp_Task_RelationTarget_Search",
            new { CurrentUserId = _currentUser.UserId, EntityType = (entityType ?? string.Empty).Trim().ToUpperInvariant(), SearchTerm = searchTerm, Top = top },
            cancellationToken);
}
