using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.WorkTasks.DTOs;

namespace ShdOneErp.Application.Modules.WorkTasks.Interfaces;

/// <summary>Read-side module công việc — chỉ gọi Stored Procedure (Rule 15).</summary>
public interface IWorkTaskReadService
{
    Task<PagedResult<WorkTaskListItemDto>> GetPagedAsync(WorkTaskQuery query, CancellationToken cancellationToken = default);
    Task<WorkTaskDetailDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<MyDayDto> GetMyDayAsync(DateTime? date, CancellationToken cancellationToken = default);
    Task<AttentionDto> GetAttentionAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<WorkloadRowDto>> GetWorkloadAsync(DateTime? fromDate, DateTime? toDate, Guid? orgUnitId, string? searchTerm, CancellationToken cancellationToken = default);
    Task<PeriodReportDto> GetPeriodReportAsync(string? periodType, DateTime? anchorDate, Guid? orgUnitId, Guid? userId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PeriodTrendPointDto>> GetPeriodTrendAsync(string? periodType, DateTime? anchorDate, Guid? orgUnitId, Guid? userId, int? periods, CancellationToken cancellationToken = default);
    Task<PeriodUserDetailDto> GetPeriodUserDetailAsync(Guid userId, string? periodType, DateTime? anchorDate, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<RecurrenceListItemDto>> GetRecurrencesAsync(string? searchTerm, bool? isActive, Guid? assigneeUserId, CancellationToken cancellationToken = default);
    Task<RecurrenceDetailDto?> GetRecurrenceByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ReviewRuleDto>> GetReviewRulesAsync(string? searchTerm, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<RelationEntityTypeDto>> GetRelationTypesAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<RelationTargetDto>> SearchRelationTargetsAsync(string entityType, string? searchTerm, int top, CancellationToken cancellationToken = default);
}

public interface IWorkTaskWriteService
{
    Task<Result<Guid>> CreateAsync(SaveWorkTaskRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> UpdateAsync(Guid id, SaveWorkTaskRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> StartAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> BlockAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> UnblockAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> SubmitAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> ReviewAsync(Guid id, WorkTaskDecisionRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> ApproveAsync(Guid id, WorkTaskDecisionRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> CancelAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> ReopenAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> DeleteAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> AddWorkLogAsync(Guid id, AddWorkLogRequest request, CancellationToken cancellationToken = default);

    /// <summary>Thao tác người xem hiện tại được phép trên công việc (cho UI).</summary>
    Task<WorkTaskCapabilitiesDto> GetCapabilitiesAsync(Guid id, CancellationToken cancellationToken = default);

    /// <summary>Xem trước luồng rà soát/duyệt sẽ áp cho (người thực hiện, phòng ban, ưu tiên).</summary>
    Task<Result<ResolvedReviewFlowDto>> PreviewReviewFlowAsync(Guid? assigneeUserId, Guid? orgUnitId, string? priority, CancellationToken cancellationToken = default);
}

public interface IWorkTaskRecurrenceService
{
    Task<Result<Guid>> CreateAsync(SaveRecurrenceRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> UpdateAsync(Guid id, SaveRecurrenceRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> SetActiveAsync(Guid id, bool isActive, string? rowVersion, CancellationToken cancellationToken = default);
    Task<Result<Guid>> DeleteAsync(Guid id, string? rowVersion, CancellationToken cancellationToken = default);
    Result<IReadOnlyList<RecurrencePreviewItemDto>> Preview(SaveRecurrenceRequest request, int days);

    /// <summary>Sinh công việc cho một mẫu (người dùng bấm "Sinh ngay").</summary>
    Task<Result<RecurrenceGenerationResultDto>> GenerateForRecurrenceAsync(Guid id, CancellationToken cancellationToken = default);

    /// <summary>Sinh cho các mẫu của người dùng hiện tại (khi mở "Hôm nay của tôi").</summary>
    Task<RecurrenceGenerationResultDto> GenerateForCurrentUserAsync(CancellationToken cancellationToken = default);

    /// <summary>Job nền: sinh cho mọi mẫu đang hoạt động (không cần phiên đăng nhập).</summary>
    Task<RecurrenceGenerationResultDto> GenerateAllDueAsync(CancellationToken cancellationToken = default);
}

public interface IWorkTaskReviewRuleService
{
    Task<Result<Guid>> CreateAsync(SaveReviewRuleRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> UpdateAsync(Guid id, SaveReviewRuleRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> DeleteAsync(Guid id, string? rowVersion, CancellationToken cancellationToken = default);
}
