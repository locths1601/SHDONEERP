using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// "Ngày này của pháp nhân này có thuộc một kỳ công đã khóa không?" — MỘT chỗ kiểm duy nhất cho mọi khu vực ghi dữ liệu TA
/// (ticket T31 gắn vào từng đường ghi). Ngày không thuộc kỳ nào là ngày chưa khóa (Q-PERIOD-1).
/// Đọc bằng DbContext dùng chung của request nên gọi được bên trong giao dịch ghi của người gọi (kiểm lại trước khi lưu).
/// Lỗi chuẩn khi bị chặn: <see cref="Services.TaPeriodLock.Error"/> (<c>TA_PERIOD_LOCKED</c>).
/// </summary>
public interface ITaPeriodLockGuard
{
    Task<bool> IsLockedAsync(Guid legalEntityId, DateOnly date, CancellationToken ct = default);

    /// <summary>Kỳ đã khóa đầu tiên (theo ngày bắt đầu) có chung ngày với [<paramref name="fromDate"/>, <paramref name="toDate"/>]; NULL = không có.</summary>
    Task<TaLockedPeriod?> FindLockedAsync(Guid legalEntityId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default);

    /// <summary>
    /// Mọi kỳ đã khóa có chung ngày với [<paramref name="fromDate"/>, <paramref name="toDate"/>] (<paramref name="toDate"/> NULL = không
    /// giới hạn), theo ngày bắt đầu; mỗi kỳ mang <see cref="TaLockedPeriod.LegalEntityId"/>. <paramref name="legalEntityIds"/> NULL = mọi
    /// pháp nhân (vd. lịch dùng chung toàn tập đoàn). Dùng khi một thao tác chạm nhiều ngày / nhiều pháp nhân (nhập tệp, tính lại).
    /// </summary>
    Task<IReadOnlyList<TaLockedPeriod>> ListLockedAsync(IReadOnlyCollection<Guid>? legalEntityIds, DateOnly fromDate, DateOnly? toDate,
        CancellationToken ct = default);

    /// <summary>
    /// T38 — kiểm lại TRONG giao dịch ghi (một khung cho mọi đường ghi TA): chạy <paramref name="write"/> trong một giao dịch (hoặc giao
    /// dịch người gọi đã mở) giữ khóa chia sẻ "trạng thái khóa kỳ" của từng pháp nhân trong <paramref name="legalEntityIds"/> tới khi
    /// giao dịch kết thúc. Thao tác khóa kỳ giữ khóa đó độc quyền, nên kỳ không thể bị khóa giữa lúc <paramref name="write"/> kiểm
    /// lại (bằng chính guard này) và lúc lưu. <paramref name="write"/> tự kiểm lại và tự gọi SaveChanges của DbContext DÙNG CHUNG với
    /// guard; kết quả thất bại → hủy giao dịch. Chờ khóa quá lâu → <c>TA_PERIOD_LOCK_BUSY</c>.
    /// </summary>
    Task<Result> WriteAsync(IReadOnlyCollection<Guid> legalEntityIds, Func<Task<Result>> write, CancellationToken ct = default);

    /// <summary>
    /// T38 — dạng thường gặp của <see cref="WriteAsync"/>: kiểm lại [<paramref name="fromDate"/>, <paramref name="toDate"/>] của pháp nhân
    /// rồi lưu mọi thay đổi đang theo dõi. NULL = đã lưu; khác NULL = <c>TA_PERIOD_LOCKED</c> (hoặc bận), không lưu gì. Lỗi của
    /// SaveChanges (trùng khóa, xung đột phiên bản) được ném lại cho người gọi như trước.
    /// </summary>
    Task<Result?> SaveChangesUnlessLockedAsync(Guid legalEntityId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default);
}

/// <summary>Đọc kỳ công qua stored procedure (migration 20261205_0137). Thủ tục tự lọc theo quyền của người gọi.</summary>
public interface ITaPeriodReadService
{
    /// <summary>Kỳ của các pháp nhân người dùng có quyền <c>ta.timecard.view</c> (Q-PERM-1).</summary>
    Task<PagedResult<TaPeriodDto>> GetPagedAsync(TaPeriodQuery query, CancellationToken ct = default);

    /// <summary>NULL = không có hoặc ngoài phạm vi xem.</summary>
    Task<TaPeriodDto?> GetByIdAsync(Guid id, CancellationToken ct = default);

    /// <summary>Ngày bắt đầu kỳ + kỳ muộn nhất của pháp nhân; NULL = pháp nhân không tồn tại hoặc người dùng không có <c>ta.period.manage</c> ở đó.</summary>
    Task<TaPeriodCreateContextDto?> GetCreateContextAsync(Guid legalEntityId, CancellationToken ct = default);

    /// <summary>Phần còn chặn việc khóa kỳ; NULL = kỳ không tồn tại hoặc người dùng không có <c>ta.period.manage</c> tại pháp nhân của kỳ.</summary>
    Task<TaPeriodLockBlockersDto?> GetLockBlockersAsync(Guid periodId, CancellationToken ct = default);
}

/// <summary>
/// Màn kỳ công — phía đọc, kiểm quyền ở tầng service theo pháp nhân (policy của endpoint chỉ là cổng ngoài):
/// danh sách / chi tiết cần <c>ta.timecard.view</c>, kỳ đề xuất cho form tạo cần <c>ta.period.manage</c>.
/// </summary>
public interface ITaPeriodViewService
{
    Task<Result<PagedResult<TaPeriodDto>>> GetPagedAsync(TaPeriodQuery query, CancellationToken ct = default);
    Task<Result<TaPeriodDto>> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<TaPeriodProposalDto>> GetProposalAsync(Guid legalEntityId, CancellationToken ct = default);
}

/// <summary>
/// Tạo kỳ và chuyển trạng thái (spec §5.1). Mọi thao tác cần <c>ta.period.manage</c> tại pháp nhân của kỳ (fail-closed).
/// </summary>
public interface ITaPeriodWriteService
{
    /// <summary>
    /// Tạo kỳ ở trạng thái Open rồi gắn vào kỳ mọi ngày công đã tính trước đó của pháp nhân trong khoảng ngày.
    /// Lỗi: <c>FORBIDDEN</c>, <c>TA_PERIOD_INVALID_RANGE</c> / <c>TA_PERIOD_RANGE_TOO_LONG</c> (quá 62 ngày),
    /// <c>TA_PERIOD_CODE_INVALID</c>, <c>DUPLICATE_CODE</c>, <c>TA_PERIOD_OVERLAP</c> (chồng lấn kỳ khác cùng pháp nhân).
    /// </summary>
    Task<Result<TaPeriodCreatedDto>> CreateAsync(CreateTaPeriodRequest request, CancellationToken ct = default);

    /// <summary>
    /// Lỗi: <c>NOT_FOUND</c>, <c>FORBIDDEN</c>, <c>CONCURRENCY_CONFLICT</c>, <c>TA_PERIOD_INVALID_TRANSITION</c>,
    /// <c>TA_PERIOD_REOPEN_REASON_REQUIRED</c>; khóa kỳ: <c>TA_PERIOD_UNITS_NOT_APPROVED</c>, <c>TA_PERIOD_DISPUTES_OPEN</c>.
    /// </summary>
    Task<Result> TransitionAsync(Guid id, TransitionTaPeriodRequest request, CancellationToken ct = default);
}
