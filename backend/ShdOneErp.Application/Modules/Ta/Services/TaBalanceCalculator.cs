namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>Một dòng khai báo quỹ của MỘT năm: <paramref name="Month"/> NULL = cả năm.</summary>
public sealed record TaLeaveEntitlementSlice(int? Month, decimal Days);

/// <summary>Phần ngày nghỉ rơi vào một ngày công. <paramref name="Pending"/> = đơn đang chờ duyệt (giữ chỗ), ngược lại là đã duyệt.</summary>
public sealed record TaLeaveUsageSlice(DateOnly WorkDate, decimal Days, bool Pending);

/// <summary>
/// Quỹ của một nhân viên, một loại nghỉ, một năm tại tháng <c>asOfMonth</c>.
/// <paramref name="AvailableDays"/> = phần quỹ đã tới tháng dùng được; <paramref name="RemainingDays"/> = số ngày còn xin thêm được.
/// </summary>
public sealed record TaLeaveBalanceSnapshot(decimal EntitledDays, decimal AvailableDays, decimal UsedDays, decimal PendingDays, decimal RemainingDays);

/// <summary>Đơn vượt quỹ: tính đến hết tháng <paramref name="Month"/> chỉ còn <paramref name="RemainingDays"/> mà đơn cần <paramref name="RequestedDays"/>.</summary>
public sealed record TaLeaveBalanceShortfall(int Month, decimal RemainingDays, decimal RequestedDays);

/// <summary>
/// Số học quỹ phép — hàm thuần, mọi đầu vào thuộc CÙNG một năm (không chuyển quỹ sang năm sau, Q-BAL-3).
///  - Quỹ dùng được đến hết tháng k: E(k) = Σ dòng cả năm + Σ dòng tháng ≤ k.
///  - Đã chiếm đến hết tháng k: U(k) = Σ ngày nghỉ đã duyệt + đang chờ duyệt (giữ chỗ, Q-BAL-1) có ngày công trong tháng ≤ k.
///  - Hợp lệ khi E(k) ≥ U(k) với mọi tháng k. Vì vậy số còn xin được tại tháng m = min(E(k) − U(k)) với k từ m đến 12:
///    ngày nghỉ đã đặt ở tháng sau cũng chiếm phần quỹ mà đơn xin hôm nay định dùng.
/// <c>fn_Ta_LeaveBalance_Rows</c> (migration 0123) tính cùng công thức cho màn hình; hàm này dùng khi chặn đơn.
/// </summary>
public static class TaLeaveBalanceCalculator
{
    public static TaLeaveBalanceSnapshot Compute(IReadOnlyCollection<TaLeaveEntitlementSlice> entitlements, IReadOnlyCollection<TaLeaveUsageSlice> usages, int asOfMonth)
    {
        var month = Math.Clamp(asOfMonth, 1, 12);
        var remaining = Enumerable.Range(month, 12 - month + 1).Min(k => EntitledUpTo(entitlements, k) - UsedUpTo(usages, k));
        return new TaLeaveBalanceSnapshot(
            entitlements.Sum(e => e.Days),
            EntitledUpTo(entitlements, month),
            usages.Where(u => !u.Pending).Sum(u => u.Days),
            usages.Where(u => u.Pending).Sum(u => u.Days),
            remaining);
    }

    /// <summary>NULL = đủ quỹ. Ngược lại trả tháng đầu tiên mà cộng thêm <paramref name="requested"/> thì vượt quỹ dùng được.</summary>
    public static TaLeaveBalanceShortfall? FindShortfall(IReadOnlyCollection<TaLeaveEntitlementSlice> entitlements, IReadOnlyCollection<TaLeaveUsageSlice> existing,
        IReadOnlyCollection<TaLeaveUsageSlice> requested)
    {
        if (requested.Count == 0) return null;
        for (var k = requested.Min(r => r.WorkDate.Month); k <= 12; k++)
        {
            var remaining = EntitledUpTo(entitlements, k) - UsedUpTo(existing, k);
            var wanted = UsedUpTo(requested, k);
            if (wanted > remaining) return new TaLeaveBalanceShortfall(k, remaining, wanted);
        }
        return null;
    }

    private static decimal EntitledUpTo(IEnumerable<TaLeaveEntitlementSlice> entitlements, int month)
        => entitlements.Where(e => e.Month == null || e.Month <= month).Sum(e => e.Days);

    private static decimal UsedUpTo(IEnumerable<TaLeaveUsageSlice> usages, int month)
        => usages.Where(u => u.WorkDate.Month <= month).Sum(u => u.Days);
}
