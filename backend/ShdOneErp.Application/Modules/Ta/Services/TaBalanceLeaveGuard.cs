using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Quy đổi một đơn nghỉ thành ngày nghỉ theo từng ngày công. Bảng khoảng nghỉ không lưu phần ngày của từng dòng nên suy ra:
/// cả ngày = 1, nửa ngày = 0,5, theo giờ = tổng ngày của đơn chia theo số phút của dòng. Tổng ngày của đơn theo giờ là
/// phút nghỉ ÷ phút chuẩn (không tính OT) của ca ngày đó, làm tròn 3 chữ số (Q-BAL-2) — tính lúc sinh khoảng nghỉ.
/// <c>fn_Ta_LeaveBalance_Usage</c> (migration 0123) dùng đúng công thức này.
/// </summary>
public static class TaLeaveUsage
{
    public static IReadOnlyList<TaLeaveUsageSlice> Of(TaLeaveRequest request, bool pending)
        => request.Intervals.Select(i => new TaLeaveUsageSlice(i.WorkDate, DaysOf(request, i), pending)).ToList();

    private static decimal DaysOf(TaLeaveRequest request, TaLeaveRequestInterval interval) => interval.Unit switch
    {
        TaLeaveUnits.Day => 1m,
        TaLeaveUnits.HalfDay => 0.5m,
        _ => request.TotalMinutes > 0 ? request.TotalDays * interval.Minutes / request.TotalMinutes : 0m
    };
}

/// <summary>Xem <see cref="ITaLeaveBalanceGuard"/>. Đọc bằng EF vì đây là kiểm tra của lệnh ghi (rule 15, ngoại lệ validation).</summary>
public class TaLeaveBalanceGuard : ITaLeaveBalanceGuard
{
    private readonly IShdOneErpDbContext _context;

    public TaLeaveBalanceGuard(IShdOneErpDbContext context) => _context = context;

    public async Task<Result?> CheckAsync(TaLeaveRequest request, TaLeaveType leaveType, CancellationToken ct = default)
    {
        if (!leaveType.DeductBalance) return null;
        var requested = TaLeaveUsage.Of(request, pending: true);
        if (requested.Count == 0) return null;

        var minYear = requested.Min(r => r.WorkDate.Year);
        var maxYear = requested.Max(r => r.WorkDate.Year);
        var from = new DateOnly(minYear, 1, 1);
        var to = new DateOnly(maxYear, 12, 31);

        var entitlements = await _context.TaLeaveEntitlements.AsNoTracking()
            .Where(e => e.EmployeeId == request.EmployeeId && e.LeaveTypeId == leaveType.Id && e.Year >= minYear && e.Year <= maxYear)
            .Select(e => new { e.Year, e.Month, e.Days })
            .ToListAsync(ct);

        // Đơn chờ duyệt giữ chỗ, đơn đã duyệt đã trừ; nháp / từ chối / hủy không tính. Không tính chính đơn đang gửi.
        var others = await _context.TaLeaveRequests.AsNoTracking().Include(x => x.Intervals)
            .Where(x => x.EmployeeId == request.EmployeeId && x.LeaveTypeId == leaveType.Id && x.Id != request.Id
                        && (x.Status == TaRequestStatuses.Submitted || x.Status == TaRequestStatuses.Approved)
                        && x.FromDate <= to && x.ToDate >= from)
            .ToListAsync(ct);
        var existing = others.SelectMany(o => TaLeaveUsage.Of(o, o.Status == TaRequestStatuses.Submitted)).ToList();

        // Không chuyển quỹ sang năm sau (Q-BAL-3): mỗi năm kiểm riêng với quỹ của chính năm đó.
        for (var year = minYear; year <= maxYear; year++)
        {
            var y = year;
            var shortfall = TaLeaveBalanceCalculator.FindShortfall(
                entitlements.Where(e => e.Year == y).Select(e => new TaLeaveEntitlementSlice(e.Month, e.Days)).ToList(),
                existing.Where(u => u.WorkDate.Year == y).ToList(),
                requested.Where(u => u.WorkDate.Year == y).ToList());
            if (shortfall != null)
                return Result.Fail("LEAVE_BALANCE_EXCEEDED",
                    $"Quỹ {leaveType.Name} năm {y} không đủ: tính đến hết tháng {shortfall.Month} còn {Vi(Math.Max(shortfall.RemainingDays, 0m))} ngày "
                    + $"(đã trừ đơn đã duyệt và đơn đang chờ duyệt), đơn này cần {Vi(shortfall.RequestedDays)} ngày.");
        }
        return null;
    }

    /// <summary>Số ngày viết kiểu Việt Nam (0,125) bất kể culture của máy chủ.</summary>
    private static string Vi(decimal days) => days.ToString("0.###", ViCulture);

    private static readonly System.Globalization.CultureInfo ViCulture = System.Globalization.CultureInfo.GetCultureInfo("vi-VN");
}
