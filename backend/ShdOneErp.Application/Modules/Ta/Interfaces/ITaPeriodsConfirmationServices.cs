using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Xác nhận công của nhân viên (spec §5.1, TA-DEC-07, ticket T34) — phía ghi.
///  - Hai móc chạy BÊN TRONG <see cref="ITaPeriodWriteService.TransitionAsync"/>, không tự lưu (lưu cùng lần chuyển trạng thái):
///    mở xác nhận (vào EmployeeConfirming) và đóng xác nhận (EmployeeConfirming → ManagerApproving).
///  - Tự phục vụ: nhân viên trả lời cho CHÍNH dòng của mình (nhân viên lấy từ tài khoản đăng nhập, không nhận mã nhân viên).
///  - HR xử lý khiếu nại: cần <c>ta.period.manage</c> tại pháp nhân của kỳ.
///  - Hẹn giờ quá hạn: tự xác nhận các dòng còn chờ (một lần, bền qua khởi động lại — <c>Sys_Timers</c>).
/// </summary>
public interface ITaPeriodConfirmationService
{
    /// <summary>
    /// Mở xác nhận: mỗi nhân viên có ngày công (chưa xoá mềm) trong kỳ mà chưa có dòng xác nhận được thêm một dòng Pending (dòng đã có
    /// từ lần mở trước — sau khi mở lại kỳ — được giữ nguyên); đặt hạn = hôm nay (giờ pháp nhân) + <c>ConfirmationDays</c>; hẹn giờ tự
    /// xác nhận lúc 00:00 ngày sau hạn. Không SaveChanges.
    /// </summary>
    Task<Result<TaConfirmationOpenedDto>> PrepareOpenAsync(TaTimecardPeriod period, CancellationToken ct = default);

    /// <summary>
    /// Đóng xác nhận khi HR chuyển kỳ sang bước quản lý duyệt: từ chối (<c>TA_PERIOD_DISPUTES_OPEN</c>) khi còn khiếu nại chưa xử lý;
    /// nếu không, các dòng còn chờ được tự xác nhận ngay và hẹn giờ bị hủy. Không SaveChanges.
    /// </summary>
    Task<Result> PrepareCloseAsync(TaTimecardPeriod period, CancellationToken ct = default);

    Task<Result> ConfirmMineAsync(Guid periodId, CancellationToken ct = default);

    Task<Result> DisputeMineAsync(Guid periodId, DisputeTaTimecardRequest request, CancellationToken ct = default);

    Task<Result> ResolveAsync(Guid confirmationId, ResolveTaConfirmationRequest request, CancellationToken ct = default);

    /// <summary>
    /// Hẹn giờ quá hạn của kỳ <paramref name="periodId"/>: tự xác nhận mọi dòng còn chờ khi kỳ vẫn ở bước nhân viên xác nhận và đã qua
    /// hạn. Trả số dòng đã đổi; gọi lại không đổi thêm gì. Không SaveChanges.
    /// </summary>
    Task<int> AutoConfirmOverdueAsync(Guid periodId, DateTime nowUtc, CancellationToken ct = default);
}

/// <summary>Đọc xác nhận công qua stored procedure (migration 20261205_0159). Thủ tục tự lọc theo người gọi.</summary>
public interface ITaPeriodConfirmationReadService
{
    /// <summary>NULL = kỳ không tồn tại hoặc người gọi không có <c>ta.period.manage</c> tại pháp nhân của kỳ.</summary>
    Task<TaPeriodConfirmationSummaryDto?> GetSummaryAsync(Guid periodId, CancellationToken ct = default);

    Task<PagedResult<TaPeriodConfirmationDto>> GetPagedAsync(Guid periodId, TaPeriodConfirmationQuery query, CancellationToken ct = default);

    /// <summary>Chỉ các dòng của nhân viên gắn với tài khoản đăng nhập.</summary>
    Task<IReadOnlyList<TaMyConfirmationDto>> GetMineAsync(CancellationToken ct = default);
}

/// <summary>
/// Xác nhận công — phía đọc. Tiến độ và danh sách của kỳ cần <c>ta.period.manage</c> tại pháp nhân của kỳ (kiểm ở service, thủ tục lọc
/// lại); "của tôi" chỉ cần đăng nhập.
/// </summary>
public interface ITaPeriodConfirmationViewService
{
    Task<Result<TaPeriodConfirmationSummaryDto>> GetSummaryAsync(Guid periodId, CancellationToken ct = default);
    Task<Result<PagedResult<TaPeriodConfirmationDto>>> GetPagedAsync(Guid periodId, TaPeriodConfirmationQuery query, CancellationToken ct = default);
    Task<Result<IReadOnlyList<TaMyConfirmationDto>>> GetMineAsync(CancellationToken ct = default);
}
