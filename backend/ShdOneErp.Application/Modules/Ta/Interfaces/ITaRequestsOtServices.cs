using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>Đơn làm thêm giờ — phần riêng của loại đơn; gửi / duyệt / hủy đi qua <see cref="ITaApprovalKernel"/>.</summary>
public interface ITaOtRequestService
{
    Task<Result<TaOtRequestResultDto>> CreateMineAsync(CreateMyTaOtRequestRequest r, CancellationToken ct = default);
    Task<Result<TaOtRequestResultDto>> CreateForEmployeeAsync(CreateTaOtRequestRequest r, CancellationToken ct = default);
    Task<Result<TaOtRequestResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default);
    Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default);
}

public interface ITaOtRequestReadService
{
    /// <summary>Danh sách cho HR — chỉ pháp nhân mà người dùng có quyền <c>ta.ot_request.view</c>.</summary>
    Task<PagedResult<TaOtRequestListItemDto>> GetPagedAsync(TaOtRequestQuery q, CancellationToken ct = default);

    /// <summary>
    /// <see cref="TaRequestActor.Hr"/>: cần quyền xem tại pháp nhân của đơn. <see cref="TaRequestActor.Self"/>: chủ đơn,
    /// người duyệt được giao, hoặc người có quyền duyệt thay. Không thấy → NULL. Kèm lũy kế OT trong tháng.
    /// </summary>
    Task<TaOtRequestDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default);

    /// <summary>
    /// Lựa chọn khi lập đơn. <paramref name="employeeId"/> NULL = cho chính người đăng nhập; có giá trị = HR lập thay
    /// (cần quyền <c>ta.ot_request.create</c> tại pháp nhân của nhân viên; không có → <c>Available = false</c>).
    /// </summary>
    Task<TaOtRequestOptionsDto> GetOptionsAsync(Guid? employeeId, CancellationToken ct = default);
}
