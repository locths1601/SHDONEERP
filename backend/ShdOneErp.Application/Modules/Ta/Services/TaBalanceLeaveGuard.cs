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
        if (leaveType.DebitsCompOff) return await CheckCompOffAsync(request, ct);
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

    /// <summary>
    /// Đơn nghỉ trừ sổ nghỉ bù (T26, Q-COMP-2 — TBD – default applied: chặn khi không đủ; đơn chờ duyệt giữ chỗ như Q-BAL-1).
    /// Dùng được = Σ sổ (mọi dòng, kể cả dòng đã hết hạn — v1 chỉ cảnh báo) − phút của các đơn nghỉ bù khác đang chờ duyệt hoặc đã
    /// duyệt mà tính công chưa ghi dòng dùng nghỉ bù cho ngày đó. Cùng công thức với <c>fn_Ta_CompOff_Pending</c> (migration 0162).
    /// </summary>
    private async Task<Result?> CheckCompOffAsync(TaLeaveRequest request, CancellationToken ct)
    {
        var requested = request.Intervals.Sum(i => i.Minutes);
        if (requested <= 0) return null;

        var ledger = await _context.TaCompOffLedger.AsNoTracking()
            .Where(e => e.EmployeeId == request.EmployeeId)
            .Select(e => new { e.Minutes, e.SourceType, e.SourceId, e.EntryDate })
            .ToListAsync(ct);
        var posted = ledger.Where(e => e.SourceType == TaCompOffSourceTypes.LeaveUse && e.SourceId.HasValue)
            .Select(e => (e.SourceId!.Value, e.EntryDate)).ToHashSet();

        var compOffTypes = _context.TaLeaveTypes.Where(t => t.DebitsCompOff).Select(t => t.Id);
        var others = await _context.TaLeaveRequests.AsNoTracking().Include(x => x.Intervals)
            .Where(x => x.EmployeeId == request.EmployeeId && x.Id != request.Id && compOffTypes.Contains(x.LeaveTypeId)
                        && (x.Status == TaRequestStatuses.Submitted || x.Status == TaRequestStatuses.Approved))
            .ToListAsync(ct);
        var reserved = others.Sum(o => o.Intervals
            .Where(i => o.Status == TaRequestStatuses.Submitted || !posted.Contains((o.Id, i.WorkDate)))
            .Sum(i => i.Minutes));

        var available = ledger.Sum(e => e.Minutes) - reserved;
        return requested <= available
            ? null
            : Result.Fail("COMP_OFF_BALANCE_EXCEEDED",
                $"Sổ nghỉ bù không đủ: còn {Math.Max(available, 0).ToString("N0", ViCulture)} phút (đã trừ đơn nghỉ bù đã duyệt và đang chờ duyệt), "
                + $"đơn này cần {requested.ToString("N0", ViCulture)} phút.");
    }

    /// <summary>Số ngày viết kiểu Việt Nam (0,125) bất kể culture của máy chủ.</summary>
    private static string Vi(decimal days) => days.ToString("0.###", ViCulture);

    private static readonly System.Globalization.CultureInfo ViCulture = System.Globalization.CultureInfo.GetCultureInfo("vi-VN");
}
