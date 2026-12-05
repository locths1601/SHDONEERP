using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>Chủ đơn đã được xác định và kiểm quyền: nhân viên, pháp nhân của nhân viên, tài khoản đang thao tác.</summary>
public sealed record TaRequestOwner(Guid EmployeeId, Guid LegalEntityId, Guid ActorUserId);

/// <summary>Kết quả định tuyến khi gửi duyệt. <c>ApproverUserId</c> = NULL: đơn chuyển cho người có quyền duyệt của pháp nhân.</summary>
public sealed record TaApprovalRouting(Guid WorkflowInstanceId, Guid? ApproverUserId);

/// <summary>
/// NHÂN DUYỆT của đơn TA — phần gửi / duyệt / từ chối / hủy dùng chung cho mọi loại đơn (nghỉ, công tác, OT, trễ/sớm, giải trình).
///
/// Vì Workflow Engine (FND-03) không tự kiểm người được giao và không đánh giá điều kiện, nhân duyệt tự làm:
///  - Định tuyến: quản lý trực tiếp của nhân viên; không có (hoặc quản lý chưa có tài khoản) → người có quyền duyệt của pháp nhân.
///  - Chỉ người được giao, hoặc người có quyền <c>{loại đơn}.approve</c> tại pháp nhân của đơn, mới duyệt / từ chối được.
///  - Chủ đơn không tự duyệt; từ chối phải có lý do; không ủy quyền / duyệt thay ngoài quyền HR.
///  - Nhân viên tự hủy khi đơn còn nháp / chờ duyệt, hoặc đã duyệt nhưng CHƯA tới ngày đầu của đơn; còn lại HR hủy.
///
/// Mọi hàm chỉ CHUẨN BỊ thay đổi trong DbContext (đơn + Wf_Instances + Wf_History); loại đơn gọi <see cref="SaveAsync"/>
/// một lần để tất cả vào cùng một transaction. Kết quả thất bại = chưa có gì bị thay đổi.
/// </summary>
public interface ITaApprovalKernel
{
    /// <summary>
    /// Xác định chủ đơn khi LẬP đơn. <see cref="TaRequestActor.Self"/>: nhân viên của tài khoản đăng nhập
    /// (bỏ qua <paramref name="employeeId"/>). <see cref="TaRequestActor.Hr"/>: nhân viên được chọn, cần quyền
    /// <c>create</c> của loại đơn tại pháp nhân của nhân viên đó.
    /// </summary>
    Task<Result<TaRequestOwner>> ResolveOwnerAsync(TaRequestTypeDescriptor type, TaRequestActor actor, Guid? employeeId, CancellationToken ct = default);

    /// <summary>
    /// Gửi duyệt đơn nháp: kiểm quyền (chủ đơn, hoặc HR có quyền <c>create</c>), phiên bản dòng, trạng thái; chạy
    /// <paramref name="typeChecks"/> (quy tắc riêng của loại đơn — trả lỗi để dừng); rồi khởi tạo quy trình và giao người duyệt.
    /// </summary>
    /// <param name="rowVersionBase64">NULL khi đơn vừa được tạo trong cùng lần lưu (chưa có phiên bản dòng).</param>
    Task<Result<TaApprovalRouting>> SubmitAsync(TaRequestBase request, TaRequestTypeDescriptor type, TaRequestActor actor, string? rowVersionBase64,
        Func<CancellationToken, Task<Result?>>? typeChecks = null, CancellationToken ct = default);

    /// <summary>Duyệt (<paramref name="approve"/> = true) hoặc từ chối đơn đang chờ.</summary>
    Task<Result> DecideAsync(TaRequestBase request, TaRequestTypeDescriptor type, bool approve, TaRequestDecisionRequest decision, CancellationToken ct = default);

    /// <summary>Hủy đơn. <see cref="TaRequestActor.Hr"/> cần quyền <c>approve</c> của loại đơn tại pháp nhân của đơn.</summary>
    Task<Result> CancelAsync(TaRequestBase request, TaRequestTypeDescriptor type, TaRequestActor actor, TaRequestCancelRequest cancel, CancellationToken ct = default);

    /// <summary>Lưu MỘT lần; lệch phiên bản dòng (đơn hoặc quy trình) → <c>CONCURRENCY_CONFLICT</c>.</summary>
    Task<Result> SaveAsync(CancellationToken ct = default);
}

/// <summary>Tệp đính kèm của đơn TA: tải lên trước, rồi gửi mã tài liệu kèm đơn.</summary>
public interface ITaRequestAttachmentService
{
    Task<Result<TaRequestAttachmentDto>> UploadAsync(TaRequestTypeDescriptor type, TaRequestActor actor, Guid? employeeId, IUploadedFile file, CancellationToken ct = default);

    /// <summary>Mọi mã phải là tệp đính kèm đơn TA do CHÍNH người đang thao tác tải lên, thuộc pháp nhân của đơn.</summary>
    Task<Result?> ValidateAsync(IReadOnlyCollection<Guid> documentIds, Guid legalEntityId, CancellationToken ct = default);

    /// <summary>Tệp đính kèm của một đơn mà người gọi xem được (xem <see cref="ITaRequestAttachmentListReader"/>); không xem được → rỗng.</summary>
    Task<IReadOnlyList<TaRequestAttachmentFileDto>> ListAsync(TaRequestTypeDescriptor type, Guid requestId, TaRequestActor actor, CancellationToken ct = default);

    /// <summary>Tải một tệp đính kèm: chỉ khi tệp thuộc đúng đơn đó VÀ người gọi xem được đơn; còn lại <c>NOT_FOUND</c>.</summary>
    Task<Result<DownloadedFile>> OpenAsync(TaRequestTypeDescriptor type, Guid requestId, Guid documentId, TaRequestActor actor, CancellationToken ct = default);
}

/// <summary>Lịch đã resolve của nhân viên (ca + các khoảng không phải OT) để sinh khoảng của đơn — đọc qua SP.</summary>
public interface ITaRequestScheduleReader
{
    Task<IReadOnlyList<TaRequestScheduleDay>> GetDaysAsync(Guid employeeId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default);
}

/// <summary>Hộp "Chờ tôi duyệt" của TA: đơn được giao cho người đăng nhập + đơn chưa có người duyệt mà họ có quyền duyệt thay.</summary>
public interface ITaRequestInboxReadService
{
    /// <param name="requestType">Mã loại đơn (Leave | Mission | Ot) để lọc; NULL = mọi loại đơn.</param>
    Task<IReadOnlyList<TaRequestInboxItemDto>> GetInboxAsync(string? requestType = null, CancellationToken ct = default);
}

public interface ITaLeaveRequestReadService
{
    /// <summary>Danh sách cho HR — chỉ pháp nhân mà người dùng có quyền <c>ta.leave_request.view</c>.</summary>
    Task<PagedResult<TaLeaveRequestListItemDto>> GetPagedAsync(TaLeaveRequestQuery q, CancellationToken ct = default);

    /// <summary>Đơn của chính người đăng nhập.</summary>
    Task<PagedResult<TaLeaveRequestListItemDto>> GetMineAsync(MyTaLeaveRequestQuery q, CancellationToken ct = default);

    /// <summary>
    /// <see cref="TaRequestActor.Hr"/>: cần quyền xem tại pháp nhân của đơn. <see cref="TaRequestActor.Self"/>: chủ đơn,
    /// người duyệt được giao, hoặc người có quyền duyệt thay. Không thấy → NULL.
    /// </summary>
    Task<TaLeaveRequestDetailDto?> GetByIdAsync(Guid id, TaRequestActor actor, CancellationToken ct = default);

    /// <summary>
    /// Loại nghỉ chọn được. <paramref name="employeeId"/> NULL = cho chính người đăng nhập; có giá trị = HR lập thay
    /// (cần quyền <c>ta.leave_request.create</c> tại pháp nhân của nhân viên, không có quyền → danh sách rỗng).
    /// </summary>
    Task<IReadOnlyList<TaLeaveTypeOptionDto>> GetLeaveTypeOptionsAsync(Guid? employeeId, CancellationToken ct = default);
}

public interface ITaLeaveRequestService
{
    Task<Result<TaLeaveRequestResultDto>> CreateMineAsync(CreateMyTaLeaveRequestRequest r, CancellationToken ct = default);
    Task<Result<TaLeaveRequestResultDto>> CreateForEmployeeAsync(CreateTaLeaveRequestRequest r, CancellationToken ct = default);
    Task<Result<TaLeaveRequestResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default);
    Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default);
    Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default);
}
