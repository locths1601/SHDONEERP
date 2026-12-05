namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Job tính công hằng đêm (T33, spec §5.2): xếp hàng lần chạy hệ thống trigger <c>Nightly</c> cho D-3 … hôm qua của mọi pháp nhân,
/// bỏ ngày thuộc kỳ đã khóa. Không có endpoint: worker nền (<c>TaNightlyCalcHostedService</c>) gọi lúc 02:00 giờ pháp nhân, test gọi
/// trực tiếp ("chạy ngay"). Lần chạy được worker T17 xử lý dưới tài khoản dịch vụ, với cùng kiểm tra quyền + engine như lần chạy tay.
/// </summary>
public interface ITaNightlyCalcJob
{
    /// <summary>
    /// "Chạy ngay" cho đêm của ngày <paramref name="today"/> (ngày theo giờ pháp nhân). Idempotent theo (pháp nhân, đêm): gọi lại trong
    /// cùng đêm trả lại đúng các lần chạy đã xếp, không thêm lần chạy nào.
    /// </summary>
    Task<TaNightlyCalcResult> RunAsync(DateOnly today, CancellationToken ct = default);
}

/// <param name="Night">Ngày của đêm chạy (giờ pháp nhân).</param>
/// <param name="FromDate">D-3.</param>
/// <param name="ToDate">Hôm qua (D-1).</param>
/// <param name="RunIds">Lần chạy của đêm này (mới xếp hoặc đã có từ lần gọi trước trong cùng đêm).</param>
public sealed record TaNightlyCalcResult(DateOnly Night, DateOnly FromDate, DateOnly ToDate, IReadOnlyList<Guid> RunIds);
