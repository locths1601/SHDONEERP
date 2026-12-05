using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Đơn giải trình công — phần riêng của loại đơn; gửi / duyệt / hủy đi qua <see cref="ITaApprovalKernel"/>. Duyệt tạo log
/// chấm công nguồn <c>Explanation</c> và hủy đơn đã duyệt hủy đúng các log đó, cùng một lần lưu với việc đổi trạng thái.
/// </summary>
public interface ITaExplanationService
{
    Task<Result<TaExplanationResultDto>> CreateMineAsync(CreateMyTaExplanationRequest r, CancellationToken ct = default);
    Task<Result<TaExplanationResultDto>> CreateForEmployeeAsync(CreateTaExplanationRequest r, CancellationToken ct = default);
    Task<Result<TaExplanationResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default);
    Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default);
}

public interface ITaExplanationReadService
{
    /// <summary>Danh sách cho HR — chỉ pháp nhân mà người dùng có quyền <c>ta.explanation.view</c>.</summary>
    Task<PagedResult<TaExplanationListItemDto>> GetPagedAsync(TaExplanationQuery q, CancellationToken ct = default);

    /// <summary>
    /// <see cref="TaRequestActor.Hr"/>: cần quyền xem tại pháp nhân của đơn. <see cref="TaRequestActor.Self"/>: chủ đơn,
    /// người duyệt được giao, hoặc người có quyền duyệt thay. Không thấy → NULL. Kèm các log do đơn tạo ra.
    /// </summary>
    Task<TaExplanationDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default);
}
