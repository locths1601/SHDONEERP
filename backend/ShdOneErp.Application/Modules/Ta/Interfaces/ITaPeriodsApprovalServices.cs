using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// MỘT chỗ duy nhất trả lời "bảng công của nhân viên được duyệt ở đơn vị nào" và "ai duyệt đơn vị đó" (Q-UNIT-1 —
/// TBD – owner decision pending). Đổi cấp đơn vị duyệt (vd. gộp lên phòng / khối) = đổi lớp cài đặt này; phần còn lại chỉ đọc kết
/// quả đã ghi trong <c>Ta_TimecardApprovalEmployees</c> và người được giao trên quy trình.
/// </summary>
public interface ITaUnitApprovalPolicy
{
    /// <summary>
    /// Đơn vị duyệt của từng nhân viên trong kỳ; giá trị NULL = không xác định được đơn vị (nhân viên chưa được gán đơn vị).
    /// </summary>
    Task<IReadOnlyDictionary<Guid, Guid?>> UnitsOfEmployeesAsync(TaTimecardPeriod period, IReadOnlyCollection<Guid> employeeIds, CancellationToken ct = default);

    /// <summary>
    /// Tài khoản duyệt cấp <paramref name="level"/> (bắt đầu từ 1) của đơn vị; NULL = không có người cụ thể → người có quyền
    /// <c>ta.timecard.approve</c> tại pháp nhân của kỳ duyệt.
    /// </summary>
    Task<Guid?> ApproverAsync(TaTimecardPeriod period, Guid orgUnitId, int level, CancellationToken ct = default);
}

/// <summary>
/// Duyệt bảng công theo đơn vị (TA-DEC-03, spec §5.1, ticket T35) — phía ghi. Không phải đơn từ nên không đi qua
/// <c>ITaApprovalKernel</c> (nhân duyệt chỉ nhận <see cref="TaRequestBase"/>), nhưng theo đúng luật của nó: chỉ người được giao, hoặc
/// người có quyền <c>ta.timecard.approve</c> tại pháp nhân của kỳ, mới quyết định; từ chối phải có lý do; module tự chuyển trạng thái
/// instance quy trình và ghi lịch sử trong cùng một lần lưu với đối tượng duyệt.
/// </summary>
public interface ITaPeriodApprovalService
{
    /// <summary>
    /// Tạo đối tượng duyệt cho mọi đơn vị có nhân viên có ngày công trong kỳ mà chưa thuộc đối tượng duyệt nào; đơn vị đã có quyết
    /// định mà nhận thêm nhân viên thì về chờ duyệt. Chỉ CHUẨN BỊ thay đổi (người gọi lưu) — dùng khi kỳ vào ManagerApproving.
    /// </summary>
    Task<Result<TaPeriodApprovalSyncDto>> PrepareSyncAsync(TaTimecardPeriod period, CancellationToken ct = default);

    /// <summary>HR cập nhật đơn vị duyệt của kỳ đang ManagerApproving (nhân viên mới có ngày công). Cần <c>ta.period.manage</c>.</summary>
    Task<Result<TaPeriodApprovalSyncDto>> SyncAsync(Guid periodId, CancellationToken ct = default);

    Task<Result> ApproveAsync(Guid id, TaPeriodApprovalDecisionRequest request, CancellationToken ct = default);

    Task<Result> RejectAsync(Guid id, TaPeriodApprovalDecisionRequest request, CancellationToken ct = default);

    /// <summary>HR gửi duyệt lại đơn vị đã bị từ chối (không cần dữ liệu thay đổi). Cần <c>ta.period.manage</c>.</summary>
    Task<Result> ResubmitAsync(Guid id, TaPeriodApprovalResubmitRequest request, CancellationToken ct = default);
}

/// <summary>Đọc đối tượng duyệt đơn vị qua stored procedure (migration 20261205_0148). Thủ tục tự lọc theo người gọi (fail-closed).</summary>
public interface ITaPeriodApprovalReadService
{
    /// <summary>Mọi đơn vị của kỳ — người có <c>ta.timecard.view</c> tại pháp nhân của kỳ; không có quyền → rỗng.</summary>
    Task<IReadOnlyList<TaPeriodApprovalDto>> GetByPeriodAsync(Guid periodId, CancellationToken ct = default);

    /// <summary>Hộp "Chờ tôi duyệt": đơn vị giao cho người đăng nhập + đơn vị chưa giao ai mà họ có quyền duyệt thay.</summary>
    Task<IReadOnlyList<TaPeriodApprovalDto>> GetInboxAsync(CancellationToken ct = default);

    /// <summary>Người được giao, người có quyền duyệt thay hoặc xem bảng công tại pháp nhân của kỳ; còn lại NULL.</summary>
    Task<TaPeriodApprovalDto?> GetByIdAsync(Guid id, CancellationToken ct = default);

    /// <summary>Tổng công trong kỳ của từng nhân viên thuộc đơn vị; cùng phạm vi với <see cref="GetByIdAsync"/>, ngoài phạm vi → rỗng.</summary>
    Task<IReadOnlyList<TaPeriodApprovalEmployeeDto>> GetEmployeesAsync(Guid id, CancellationToken ct = default);
}

/// <summary>
/// Phía đọc của bảng công đơn vị cho API (T35): kiểm quyền ở tầng service theo pháp nhân của kỳ, rồi đọc qua
/// <see cref="ITaPeriodApprovalReadService"/> (thủ tục đọc lọc lại theo người được giao / quyền của từng dòng).
/// </summary>
public interface ITaPeriodApprovalViewService
{
    /// <summary>Các đơn vị duyệt của một kỳ — cần <c>ta.timecard.view</c> tại pháp nhân của kỳ.</summary>
    Task<Result<IReadOnlyList<TaPeriodApprovalDto>>> GetByPeriodAsync(Guid periodId, CancellationToken ct = default);

    /// <summary>Hộp duyệt của người đăng nhập: đơn vị được giao cho mình, và đơn vị chưa có người được giao nếu có quyền duyệt.</summary>
    Task<Result<IReadOnlyList<TaPeriodApprovalDto>>> GetInboxAsync(CancellationToken ct = default);

    /// <summary>Một đơn vị duyệt — người được giao, hoặc có <c>ta.timecard.approve</c> / <c>ta.timecard.view</c> tại pháp nhân của kỳ.</summary>
    Task<Result<TaPeriodApprovalDto>> GetByIdAsync(Guid id, CancellationToken ct = default);

    /// <summary>Tổng hợp công từng nhân viên của một đơn vị duyệt — cùng điều kiện với <see cref="GetByIdAsync"/>.</summary>
    Task<Result<IReadOnlyList<TaPeriodApprovalEmployeeDto>>> GetEmployeesAsync(Guid id, CancellationToken ct = default);
}
