using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Lỗi chuẩn khi một thay đổi chạm vào ngày của kỳ công đã khóa (spec §5.1) — MỘT mã cho mọi đường ghi của module (T31) — và các
/// phép tính nhỏ trên danh sách kỳ đã khóa mà <see cref="ITaPeriodLockGuard"/> trả về.
/// </summary>
public static class TaPeriodLock
{
    public const string ErrorCode = "TA_PERIOD_LOCKED";

    public static Result Error(TaLockedPeriod period) => Result.Fail(ErrorCode, Message(period));

    public static Result<T> Error<T>(TaLockedPeriod period) => Result<T>.Fail(ErrorCode, Message(period));

    public static string Message(TaLockedPeriod period)
        => $"Kỳ công {period.Code} ({period.FromDate:dd/MM/yyyy} – {period.ToDate:dd/MM/yyyy}) đã khóa nên không thay đổi được dữ liệu trong kỳ. " +
           "Người có quyền quản lý kỳ công phải mở lại kỳ trước.";

    /// <summary>Lý do một dòng (tệp nhập, lô máy chấm công) bị bỏ qua vì ngày của nó thuộc kỳ đã khóa.</summary>
    public static string RowMessage(TaLockedPeriod period, DateOnly date)
        => $"Ngày {date:dd/MM/yyyy} thuộc kỳ công {period.Code} đã khóa.";

    /// <summary>Kỳ đã khóa của <paramref name="legalEntityId"/> chứa <paramref name="date"/>; NULL = ngày chưa khóa.</summary>
    public static TaLockedPeriod? Covering(IEnumerable<TaLockedPeriod> locked, Guid legalEntityId, DateOnly date)
        => locked.FirstOrDefault(p => p.LegalEntityId == legalEntityId && p.Contains(date));

    /// <summary>Mọi ngày của [<paramref name="from"/>, <paramref name="to"/>] đều thuộc một trong các kỳ đã khóa đã cho (cùng pháp nhân).</summary>
    public static bool CoversEveryDay(IReadOnlyCollection<TaLockedPeriod> locked, DateOnly from, DateOnly to)
    {
        for (var day = from; day <= to; day = day.AddDays(1))
            if (!locked.Any(p => p.Contains(day))) return false;
        return true;
    }

    /// <summary>Lỗi <see cref="ErrorCode"/> khi [<paramref name="from"/>, <paramref name="to"/>] của pháp nhân chạm một kỳ đã khóa; NULL = được ghi.</summary>
    public static async Task<Result?> RefuseIfLockedAsync(this ITaPeriodLockGuard guard, Guid legalEntityId, DateOnly from, DateOnly to,
        CancellationToken ct = default)
        => await guard.FindLockedAsync(legalEntityId, from, to, ct) is { } locked ? Error(locked) : null;

    /// <summary>
    /// Những khoảng ngày mà việc đổi một khoảng hiệu lực từ [<paramref name="oldFrom"/>, <paramref name="oldTo"/>] sang
    /// [<paramref name="newFrom"/>, <paramref name="newTo"/>] (NULL = không có ngày kết thúc) làm thay đổi kết quả: phần chỉ thuộc một
    /// trong hai khoảng; cả hai khoảng khi <paramref name="contentChanged"/> (vd. đổi mẫu tuần của gán lịch).
    /// </summary>
    public static IReadOnlyList<(DateOnly From, DateOnly? To)> ChangedRanges(DateOnly oldFrom, DateOnly? oldTo, DateOnly newFrom, DateOnly? newTo,
        bool contentChanged)
    {
        if (contentChanged) return new[] { (oldFrom, oldTo), (newFrom, newTo) };
        var changed = new List<(DateOnly From, DateOnly? To)>();
        changed.AddRange(Minus(oldFrom, oldTo, newFrom, newTo));
        changed.AddRange(Minus(newFrom, newTo, oldFrom, oldTo));
        return changed;
    }

    /// <summary>[a, b] trừ [c, d] (NULL = không có ngày kết thúc): tối đa hai khoảng.</summary>
    private static IEnumerable<(DateOnly From, DateOnly? To)> Minus(DateOnly a, DateOnly? b, DateOnly c, DateOnly? d)
    {
        // Không giao nhau: giữ nguyên [a, b].
        if ((b is { } bEnd && bEnd < c) || (d is { } dStart && dStart < a))
        {
            yield return (a, b);
            yield break;
        }
        if (c > a) yield return (a, c.AddDays(-1));
        if (d is { } dEnd && (b is null || b > dEnd)) yield return (dEnd.AddDays(1), b);
    }
}

/// <inheritdoc cref="ITaPeriodLockGuard" />
public class TaPeriodLockGuard : ITaPeriodLockGuard
{
    private readonly IShdOneErpDbContext _context;

    public TaPeriodLockGuard(IShdOneErpDbContext context) => _context = context;

    public async Task<bool> IsLockedAsync(Guid legalEntityId, DateOnly date, CancellationToken ct = default)
        => await FindLockedAsync(legalEntityId, date, date, ct) != null;

    public Task<TaLockedPeriod?> FindLockedAsync(Guid legalEntityId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
        => _context.TaTimecardPeriods.AsNoTracking()
            .Where(p => p.LegalEntityId == legalEntityId && p.Status == TaPeriodStatuses.Locked && p.FromDate <= toDate && p.ToDate >= fromDate)
            .OrderBy(p => p.FromDate)
            .Select(p => new TaLockedPeriod(p.Id, p.Code, p.FromDate, p.ToDate) { LegalEntityId = p.LegalEntityId })
            .FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyList<TaLockedPeriod>> ListLockedAsync(IReadOnlyCollection<Guid>? legalEntityIds, DateOnly fromDate, DateOnly? toDate,
        CancellationToken ct = default)
    {
        var query = _context.TaTimecardPeriods.AsNoTracking().Where(p => p.Status == TaPeriodStatuses.Locked && p.ToDate >= fromDate);
        if (toDate is { } to) query = query.Where(p => p.FromDate <= to);
        if (legalEntityIds != null)
        {
            if (legalEntityIds.Count == 0) return Array.Empty<TaLockedPeriod>();
            var ids = legalEntityIds.Distinct().ToList();
            query = query.Where(p => ids.Contains(p.LegalEntityId));
        }
        return await query.OrderBy(p => p.FromDate)
            .Select(p => new TaLockedPeriod(p.Id, p.Code, p.FromDate, p.ToDate) { LegalEntityId = p.LegalEntityId })
            .ToListAsync(ct);
    }
}
