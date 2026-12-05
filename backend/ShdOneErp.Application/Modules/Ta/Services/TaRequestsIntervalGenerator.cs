using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>Cách người lập đơn chọn khoảng nghỉ: cả ngày, nửa ngày (buổi) hoặc theo giờ (phút trong ngày).</summary>
public sealed record TaRequestIntervalSpec(string Unit, string? HalfDaySession, int? StartMinuteOfDay, int? EndMinuteOfDay);

/// <summary>
/// Sinh khoảng theo ngày của đơn (nghỉ; công tác dùng lại ở T22) từ lịch đã resolve — hàm thuần, không đọc DB.
///  - Chỉ ngày <c>Workday</c> có hợp đồng và có giờ làm việc mới sinh khoảng; ngày nghỉ tuần / ngày lễ / chưa gán lịch thì không.
///  - Cả ngày: từ đầu đến cuối ca (không tính khoảng OT), phút = phút làm việc chuẩn của ca.
///  - Nửa ngày: tách ở giờ nghỉ ĐẦU TIÊN của ca; ca không có giờ nghỉ thì tách ở giữa số phút chuẩn (Q-LEAVE-2).
///  - Theo giờ: phần giao giữa giờ đã nhập và các khoảng làm việc của ca; ca qua đêm thì thử cả giờ của hôm sau.
/// </summary>
public static class TaRequestIntervalGenerator
{
    private const string WorkdayType = "Workday";
    private const int MinutesPerDay = 1440;

    public static IReadOnlyList<TaRequestIntervalValues> Generate(TaRequestIntervalSpec spec, IEnumerable<TaRequestScheduleDay> days)
    {
        var result = new List<TaRequestIntervalValues>();
        foreach (var day in days.OrderBy(d => d.WorkDate))
        {
            if (!day.HasEmployment || day.DayType != WorkdayType) continue;
            var working = day.Periods.Where(p => p.IsWorking && p.EndOffsetMinutes > p.StartOffsetMinutes)
                .OrderBy(p => p.StartOffsetMinutes).Select(p => (From: p.StartOffsetMinutes, To: p.EndOffsetMinutes)).ToList();
            var standardMinutes = working.Sum(p => p.To - p.From);
            if (standardMinutes <= 0) continue;

            var window = spec.Unit switch
            {
                TaLeaveUnits.Day => (From: working[0].From, To: working[^1].To),
                TaLeaveUnits.HalfDay => HalfDayWindow(day, working, standardMinutes, spec.HalfDaySession),
                TaLeaveUnits.Hour => HourWindow(working, spec.StartMinuteOfDay, spec.EndMinuteOfDay),
                _ => throw new ArgumentException($"Đơn vị '{spec.Unit}' không hợp lệ.", nameof(spec))
            };

            var covered = working.Select(p => (From: Math.Max(p.From, window.From), To: Math.Min(p.To, window.To))).Where(p => p.To > p.From).ToList();
            var minutes = covered.Sum(p => p.To - p.From);
            if (minutes <= 0) continue;

            var days1 = spec.Unit switch
            {
                TaLeaveUnits.Day => 1m,
                TaLeaveUnits.HalfDay => 0.5m,
                _ => Math.Round((decimal)minutes / standardMinutes, 3, MidpointRounding.AwayFromZero)
            };
            // Theo giờ: lưu đúng phần nằm trong ca (đầu khoảng giao đầu tiên → cuối khoảng giao cuối cùng).
            var from = spec.Unit == TaLeaveUnits.Hour ? covered[0].From : window.From;
            var to = spec.Unit == TaLeaveUnits.Hour ? covered[^1].To : window.To;
            result.Add(new TaRequestIntervalValues(day.WorkDate, spec.Unit, spec.Unit == TaLeaveUnits.HalfDay ? spec.HalfDaySession : null,
                At(day.WorkDate, from), At(day.WorkDate, to), minutes, days1));
        }
        return result;
    }

    private static (int From, int To) HalfDayWindow(TaRequestScheduleDay day, List<(int From, int To)> working, int standardMinutes, string? session)
    {
        var start = working[0].From;
        var end = working[^1].To;
        var firstBreak = day.Periods.Where(p => !p.IsWorking && p.StartOffsetMinutes > start && p.EndOffsetMinutes < end)
            .OrderBy(p => p.StartOffsetMinutes).FirstOrDefault();
        // Khoảng trống giữa hai khoảng làm việc (không khai thành "giờ nghỉ") cũng là giờ nghỉ của ca.
        var firstGap = working.Zip(working.Skip(1), (a, b) => (From: a.To, To: b.From)).FirstOrDefault(g => g.To > g.From);

        int morningEnd, afternoonStart;
        if (firstBreak != null && (firstGap == default || firstBreak.StartOffsetMinutes <= firstGap.From))
            (morningEnd, afternoonStart) = (firstBreak.StartOffsetMinutes, firstBreak.EndOffsetMinutes);
        else if (firstGap != default)
            (morningEnd, afternoonStart) = (firstGap.From, firstGap.To);
        else
            morningEnd = afternoonStart = Midpoint(working, standardMinutes);

        return session == TaHalfDaySessions.Morning ? (start, morningEnd) : (afternoonStart, end);
    }

    /// <summary>Thời điểm mà số phút làm việc cộng dồn đạt một nửa phút chuẩn của ca.</summary>
    private static int Midpoint(List<(int From, int To)> working, int standardMinutes)
    {
        var remaining = standardMinutes / 2;
        foreach (var p in working)
        {
            if (remaining <= p.To - p.From) return p.From + remaining;
            remaining -= p.To - p.From;
        }
        return working[^1].To;
    }

    private static (int From, int To) HourWindow(List<(int From, int To)> working, int? startMinuteOfDay, int? endMinuteOfDay)
    {
        if (startMinuteOfDay is not { } start || endMinuteOfDay is not { } end) return (0, 0);
        if (end <= start) end += MinutesPerDay; // 23:00–01:00 = qua nửa đêm

        int Overlap((int From, int To) w) => working.Sum(p => Math.Max(0, Math.Min(p.To, w.To) - Math.Max(p.From, w.From)));
        var sameDay = (From: start, To: end);
        var nextDay = (From: start + MinutesPerDay, To: end + MinutesPerDay); // phần sau nửa đêm của ca qua đêm
        return Overlap(nextDay) > Overlap(sameDay) ? nextDay : sameDay;
    }

    private static DateTime At(DateOnly date, int offsetMinutes) => date.ToDateTime(TimeOnly.MinValue).AddMinutes(offsetMinutes);
}
