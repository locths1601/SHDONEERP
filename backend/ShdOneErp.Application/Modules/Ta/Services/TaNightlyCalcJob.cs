using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Job tính công hằng đêm (T33, spec §5.2) — chỉ XẾP HÀNG; worker T17 (<see cref="TaCalcRunProcessor"/>) tính theo lô 200 nhân viên
/// dưới tài khoản dịch vụ, ngày công của nhân viên không còn hiệu lực bị xoá mềm ở đường ghi chung (<c>TaTimecardBatchWriter</c>).
/// </summary>
public sealed class TaNightlyCalcJob : ITaNightlyCalcJob
{
    private readonly IShdOneErpDbContext _context;
    private readonly ITaCalcRunQueue _queue;

    public TaNightlyCalcJob(IShdOneErpDbContext context, ITaCalcRunQueue queue)
    {
        _context = context;
        _queue = queue;
    }

    /// <summary>Giờ pháp nhân: mọi pháp nhân ở Việt Nam (notes 02 S15 — không có cột múi giờ; cùng múi với <c>TaClock</c>).</summary>
    private static readonly TimeZoneInfo LegalEntityTimeZone =
        ShdOneErp.Application.Common.Scheduling.CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time");

    /// <summary>
    /// Đêm cần chạy lúc <paramref name="nowUtc"/>: ngày hôm nay theo giờ pháp nhân khi đã qua <paramref name="runAt"/> và đêm đó chưa
    /// chạy (<paramref name="lastNight"/>); null = chưa tới giờ hoặc đã chạy. Máy chủ khởi động lại sau giờ chạy thì chạy bù ngay —
    /// an toàn vì job idempotent theo đêm.
    /// </summary>
    public static DateOnly? DueNight(DateTime nowUtc, TimeOnly runAt, DateOnly? lastNight)
    {
        var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc), LegalEntityTimeZone);
        var today = DateOnly.FromDateTime(local);
        if (TimeOnly.FromDateTime(local) < runAt) return null;
        return lastNight is { } last && last >= today ? null : today;
    }

    /// <summary>D-3 … D-1 của đêm <paramref name="today"/>.</summary>
    public static (DateOnly From, DateOnly To) WindowFor(DateOnly today) => (today.AddDays(-3), today.AddDays(-1));

    public async Task<TaNightlyCalcResult> RunAsync(DateOnly today, CancellationToken ct = default)
    {
        var (from, to) = WindowFor(today);

        // Pháp nhân còn hoạt động (kể cả đang giải thể) và có nhân viên — TBD – default applied: pháp nhân không có ai thì không xếp
        // lần chạy rỗng mỗi đêm.
        var legalEntityIds = await _context.LegalEntities.AsNoTracking()
            .Where(le => !le.IsDeleted && le.Status != EntityStatus.Inactive && _context.Employees.Any(e => e.LegalEntityId == le.Id))
            .OrderBy(le => le.Code)
            .Select(le => le.Id)
            .ToListAsync(ct);

        // Kỳ đã khóa chạm khoảng ngày: ngày của chúng không tính lại (spec §5.1). Ngày không thuộc kỳ nào = chưa khóa (Q-PERIOD-1).
        var locked = (await _context.TaTimecardPeriods.AsNoTracking()
                .Where(p => p.Status == TaPeriodStatuses.Locked && p.FromDate <= to && p.ToDate >= from)
                .Select(p => new { p.LegalEntityId, p.FromDate, p.ToDate })
                .ToListAsync(ct))
            .ToLookup(p => p.LegalEntityId, p => (p.FromDate, p.ToDate));

        // Mỗi đoạn ngày liên tiếp cùng trạng thái khóa là một lần chạy: đoạn chưa khóa được tính; đoạn đã khóa vẫn được xếp hàng để
        // worker ghi nhận nó là Skipped (T31, G16) — không gọi engine, không đụng ngày công; kỳ được mở lại trước lúc xử lý thì tính.
        var runIds = new List<Guid>();
        foreach (var legalEntityId in legalEntityIds)
            foreach (var (rangeFrom, rangeTo) in Segments(from, to, locked[legalEntityId].ToList()))
                runIds.Add(await _queue.EnqueueSystemRunAsync(TaCalcTriggers.Nightly, legalEntityId, null, rangeFrom, rangeTo,
                    RunId(legalEntityId, today, rangeFrom), ct));
        return new TaNightlyCalcResult(today, from, to, runIds);
    }

    /// <summary>Các đoạn ngày liên tiếp trong [from, to], cắt ở mỗi chỗ đổi giữa "thuộc kỳ đã khóa" và "chưa khóa".</summary>
    internal static IEnumerable<(DateOnly From, DateOnly To)> Segments(DateOnly from, DateOnly to,
        IReadOnlyCollection<(DateOnly From, DateOnly To)> lockedPeriods)
    {
        bool IsLocked(DateOnly day) => lockedPeriods.Any(p => p.From <= day && p.To >= day);
        var start = from;
        for (var day = from.AddDays(1); day <= to; day = day.AddDays(1))
        {
            if (IsLocked(day) == IsLocked(day.AddDays(-1))) continue;
            yield return (start, day.AddDays(-1));
            start = day;
        }
        yield return (start, to);
    }

    /// <summary>
    /// Id cố định của lần chạy đêm <paramref name="night"/> cho một pháp nhân và một đoạn ngày bắt đầu từ <paramref name="from"/>:
    /// 16 byte đầu của SHA-256("ta-nightly" ‖ pháp nhân ‖ đêm ‖ ngày đầu). Chạy lại trong cùng đêm ra cùng Id → không xếp thêm.
    /// </summary>
    internal static Guid RunId(Guid legalEntityId, DateOnly night, DateOnly from)
    {
        var input = Encoding.ASCII.GetBytes($"ta-nightly|{legalEntityId:N}|{night:yyyy-MM-dd}|{from:yyyy-MM-dd}");
        return new Guid(SHA256.HashData(input).AsSpan(0, 16));
    }
}
