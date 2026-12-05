namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Log thay đổi ⇒ tính lại bảng công (T18, spec §5.2). Handler outbox của <c>TaAttendanceLogChangedEvent</c> chỉ GHI NHẬN thay đổi
/// (idempotent theo EventId); worker nền gọi <see cref="QueuePendingRunsAsync"/> mỗi nhịp để gộp mọi thay đổi đang chờ thành lần chạy
/// <c>LogChanged</c> (không có người yêu cầu → chạy dưới tài khoản dịch vụ, cùng kiểm tra quyền như lần chạy tay).
/// </summary>
public interface ITaLogChangeRecalc
{
    /// <summary>
    /// Gộp thay đổi đang chờ theo pháp nhân thành lần chạy hệ thống: mỗi lần chạy phủ ≤ 62 ngày và ≤ 2000 nhân viên được liệt kê.
    /// Trả số lần chạy vừa xếp hàng (0 khi không còn gì chờ, hoặc khi instance khác vừa gộp cùng các thay đổi đó).
    /// </summary>
    Task<int> QueuePendingRunsAsync(CancellationToken ct = default);
}
