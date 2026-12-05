using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Workflow.DTOs;

namespace ShdOneErp.Application.Modules.Workflow.Interfaces;

public interface IWorkflowExecutionService
{
    Task<Result<Guid>> StartAsync(StartWorkflowRequest request, CancellationToken cancellationToken = default);
    Task<Result> ExecuteActionAsync(Guid instanceId, ExecuteWorkflowActionRequest request, CancellationToken cancellationToken = default);
    Task<Result> CancelAsync(Guid instanceId, CancelWorkflowRequest request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<AvailableTransitionDto>> GetAvailableTransitionsAsync(Guid instanceId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Như StartAsync nhưng KHÔNG gọi SaveChangesAsync: instance + history đã được thêm vào DbContext.
    /// Dùng khi module nghiệp vụ cần lưu dữ liệu của mình và workflow trong cùng một transaction.
    /// Nếu kết quả thất bại, DbContext không bị thay đổi bởi workflow.
    /// </summary>
    Task<Result<WorkflowPreparedStep>> PrepareStartAsync(StartWorkflowRequest request, CancellationToken cancellationToken = default);

    /// <summary>
    /// Như ExecuteActionAsync nhưng KHÔNG gọi SaveChangesAsync. Caller lưu một lần và tự xử lý
    /// DbUpdateConcurrencyException (map sang CONCURRENCY_CONFLICT).
    /// Nếu kết quả thất bại, DbContext không bị thay đổi bởi workflow.
    /// </summary>
    Task<Result<WorkflowPreparedStep>> PrepareActionAsync(Guid instanceId, ExecuteWorkflowActionRequest request, CancellationToken cancellationToken = default);

    /// <summary>
    /// CR-FND03-02: chuyển instance (Pending) sang phiên bản xuất bản khác của CÙNG định nghĩa, đặt CurrentState = TargetState,
    /// ghi Wf_History (Action = MIGRATE_VERSION). KHÔNG gọi SaveChangesAsync. Quyền nghiệp vụ do module gọi kiểm tra.
    /// </summary>
    Task<Result<WorkflowPreparedStep>> PrepareMigrateVersionAsync(Guid instanceId, MigrateWorkflowVersionRequest request, CancellationToken cancellationToken = default)
        => Task.FromResult(Result<WorkflowPreparedStep>.Fail("NOT_SUPPORTED", "Engine không hỗ trợ chuyển phiên bản."));
}

/// <summary>
/// Xuất bản phiên bản định nghĩa quy trình (FND-03 versioning). Phiên bản đã xuất bản là bất biến;
/// instance đang chạy tiếp tục dùng phiên bản đã ghim lúc khởi tạo.
/// </summary>
public interface IWorkflowDefinitionService
{
    /// <param name="autoSave">false = chỉ thêm vào DbContext, caller lưu cùng transaction.</param>
    Task<Result<PublishedWorkflowDefinitionVersion>> PublishVersionAsync(
        PublishWorkflowDefinitionVersionRequest request,
        bool autoSave = true,
        CancellationToken cancellationToken = default);
}

public interface IWorkflowReadService
{
    Task<PagedResult<WorkflowInstanceDto>> GetPagedAsync(WorkflowInstanceFilterQuery query, CancellationToken cancellationToken = default);
    Task<WorkflowInstanceDto?> GetByIdAsync(Guid instanceId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<WorkflowHistoryDto>> GetHistoryAsync(Guid instanceId, CancellationToken cancellationToken = default);
}

