using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>Đơn công tác / làm việc từ xa — phần riêng của loại đơn; gửi / duyệt / hủy đi qua <see cref="ITaApprovalKernel"/>.</summary>
public interface ITaMissionRequestService
{
    Task<Result<TaMissionRequestResultDto>> CreateMineAsync(CreateMyTaMissionRequestRequest r, CancellationToken ct = default);
    Task<Result<TaMissionRequestResultDto>> CreateForEmployeeAsync(CreateTaMissionRequestRequest r, CancellationToken ct = default);
    Task<Result<TaMissionRequestResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default);
    Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default);
}

public interface ITaMissionRequestReadService
{
    /// <summary>Danh sách cho HR — chỉ pháp nhân mà người dùng có quyền <c>ta.mission_request.view</c>.</summary>
    Task<PagedResult<TaMissionRequestListItemDto>> GetPagedAsync(TaMissionRequestQuery q, CancellationToken ct = default);

    /// <summary>
    /// <see cref="TaRequestActor.Hr"/>: cần quyền xem tại pháp nhân của đơn. <see cref="TaRequestActor.Self"/>: chủ đơn,
    /// người duyệt được giao, hoặc người có quyền duyệt thay. Không thấy → NULL.
    /// </summary>
    Task<TaMissionRequestDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default);
}

/// <summary>"Đơn của tôi": mọi loại đơn TA của chính người đăng nhập trong một danh sách, lọc được theo loại đơn.</summary>
public interface ITaMyRequestReadService
{
    Task<PagedResult<MyTaRequestListItemDto>> GetMineAsync(MyTaRequestQuery q, CancellationToken ct = default);
}

/// <summary>
/// Tệp đính kèm của MỘT đơn, đã lọc theo quyền xem đơn: <see cref="TaRequestActor.Hr"/> cần quyền xem của loại đơn tại pháp
/// nhân của đơn; <see cref="TaRequestActor.Self"/> là chủ đơn, người duyệt được giao hoặc người có quyền duyệt thay.
/// Không xem được đơn → danh sách rỗng.
/// </summary>
public interface ITaRequestAttachmentListReader
{
    Task<IReadOnlyList<TaRequestAttachmentFileDto>> GetListAsync(string requestType, Guid requestId, TaRequestActor actor, CancellationToken ct = default);
}
