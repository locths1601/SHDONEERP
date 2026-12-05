using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Đơn vào trễ / ra sớm — phần riêng của loại đơn; gửi / duyệt / hủy đi qua <see cref="ITaApprovalKernel"/>. Đơn đã duyệt dời
/// ngưỡng trễ / sớm của engine cho các ngày trong khoảng (phase Allowance); tính lại công khi duyệt / hủy là việc của handler
/// chung của T20 (mọi loại đơn).
/// </summary>
public interface ITaLateEarlyRequestService
{
    Task<Result<TaLateEarlyResultDto>> CreateMineAsync(CreateMyTaLateEarlyRequestRequest r, CancellationToken ct = default);
    Task<Result<TaLateEarlyResultDto>> CreateForEmployeeAsync(CreateTaLateEarlyRequestRequest r, CancellationToken ct = default);
    Task<Result<TaLateEarlyResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default);
    Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default);
}

public interface ITaLateEarlyRequestReadService
{
    /// <summary>Danh sách cho HR — chỉ pháp nhân mà người dùng có quyền <c>ta.late_early_request.view</c>.</summary>
    Task<PagedResult<TaLateEarlyListItemDto>> GetPagedAsync(TaLateEarlyQuery q, CancellationToken ct = default);

    /// <summary>
    /// <see cref="TaRequestActor.Hr"/>: cần quyền xem tại pháp nhân của đơn. <see cref="TaRequestActor.Self"/>: chủ đơn,
    /// người duyệt được giao, hoặc người có quyền duyệt thay. Không thấy → NULL.
    /// </summary>
    Task<TaLateEarlyDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default);
}
