using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của TA — kỳ công. Khu vực TA mới: thêm file partial riêng, không sửa file này.
public partial interface IShdOneErpDbContext
{
    DbSet<TaTimecardPeriod> TaTimecardPeriods { get; }
    DbSet<TaTimecardApproval> TaTimecardApprovals { get; }
    DbSet<TaTimecardApprovalEmployee> TaTimecardApprovalEmployees { get; }
    DbSet<TaTimecardConfirmation> TaTimecardConfirmations { get; }

    /// <summary>
    /// Giữ khóa độc quyền trên danh sách kỳ công của MỘT pháp nhân cho tới khi giao dịch hiện tại kết thúc, để hai người cùng tạo
    /// kỳ lần lượt đọc – kiểm tra chồng lấn – ghi, không xen vào nhau (T30). Gọi trong giao dịch đang mở, TRƯỚC khi đọc các kỳ.
    /// </summary>
    /// <returns>false khi chờ quá <paramref name="timeout"/> mà người khác vẫn đang giữ khóa.</returns>
    Task<bool> LockTaPeriodsAsync(Guid legalEntityId, TimeSpan timeout, CancellationToken ct = default);

    /// <summary>
    /// T38: giữ khóa "trạng thái khóa kỳ" của MỘT pháp nhân cho tới khi giao dịch hiện tại kết thúc. Lần ghi dữ liệu TA giữ khóa
    /// này ở chế độ chia sẻ (<paramref name="exclusive"/> = false) trong lúc kiểm lại kỳ đã khóa rồi lưu; thao tác khóa kỳ giữ nó độc
    /// quyền — nên một kỳ không thể chuyển sang Đã khóa giữa lúc một lần ghi kiểm lại và lúc lần ghi đó commit, và các lần ghi
    /// không phải chờ nhau. Gọi trong giao dịch đang mở. Provider không quan hệ (EF InMemory): luôn true.
    /// </summary>
    /// <returns>false khi chờ quá <paramref name="timeout"/>.</returns>
    Task<bool> HoldTaPeriodLockStateAsync(Guid legalEntityId, bool exclusive, TimeSpan timeout, CancellationToken ct = default);

    /// <summary>
    /// Gắn vào kỳ <paramref name="periodId"/> mọi ngày công của pháp nhân trong [<paramref name="fromDate"/>, <paramref name="toDate"/>]
    /// chưa thuộc kỳ nào (kể cả dòng đã xoá mềm). Ghi thẳng xuống DB, không qua change tracker. Trả số dòng đã gắn.
    /// </summary>
    Task<int> LinkTaTimecardDaysToPeriodAsync(Guid periodId, Guid legalEntityId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default);
}
