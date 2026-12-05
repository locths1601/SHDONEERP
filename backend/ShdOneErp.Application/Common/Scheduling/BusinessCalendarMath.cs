namespace ShdOneErp.Application.Common.Scheduling;

/// <summary>Ảnh chụp lịch làm việc để tính toán thuần (không truy cập DB).</summary>
public sealed class CalendarSnapshot
{
    public string Code { get; }
    public TimeZoneInfo TimeZone { get; }

    /// <summary>Thứ (0 = Chủ nhật … 6 = Thứ Bảy) → các khoảng giờ làm việc (giờ địa phương), đã sắp xếp.</summary>
    public IReadOnlyDictionary<int, IReadOnlyList<(TimeSpan Start, TimeSpan End)>> Hours { get; }

    /// <summary>Ngày đặc biệt: false = nghỉ, true = làm bù.</summary>
    public IReadOnlyDictionary<DateOnly, bool> SpecialDays { get; }

    public CalendarSnapshot(string code, TimeZoneInfo timeZone,
        IReadOnlyDictionary<int, IReadOnlyList<(TimeSpan Start, TimeSpan End)>> hours,
        IReadOnlyDictionary<DateOnly, bool> specialDays)
    {
        Code = code;
        TimeZone = timeZone;
        Hours = hours;
        SpecialDays = specialDays;
    }

    /// <summary>BR-CRM-005: 08:00–18:00 Thứ Hai–Thứ Bảy, giờ Việt Nam — dùng khi DB chưa có lịch.</summary>
    public static CalendarSnapshot VietnamDefault() => new("VN_DEFAULT", ResolveTimeZone("SE Asia Standard Time"),
        Enumerable.Range(1, 6).ToDictionary(d => d,
            _ => (IReadOnlyList<(TimeSpan, TimeSpan)>)new List<(TimeSpan, TimeSpan)> { (TimeSpan.FromHours(8), TimeSpan.FromHours(18)) }),
        new Dictionary<DateOnly, bool>());

    public static TimeZoneInfo ResolveTimeZone(string id)
    {
        var candidates = id switch
        {
            "SE Asia Standard Time" or "Asia/Ho_Chi_Minh" or "Asia/Bangkok" => new[] { id, "SE Asia Standard Time", "Asia/Ho_Chi_Minh" },
            "Korea Standard Time" or "Asia/Seoul" => new[] { id, "Korea Standard Time", "Asia/Seoul" },
            _ => new[] { id }
        };
        foreach (var c in candidates)
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(c); }
            catch (TimeZoneNotFoundException) { }
            catch (InvalidTimeZoneException) { }
        }
        return id.Contains("Korea") || id.Contains("Seoul")
            ? TimeZoneInfo.CreateCustomTimeZone("KST", TimeSpan.FromHours(9), "KST", "KST")
            : TimeZoneInfo.CreateCustomTimeZone("ICT", TimeSpan.FromHours(7), "ICT", "ICT");
    }
}

/// <summary>
/// Tính thời gian theo lịch làm việc (FND-CAL, BR-CRM-005 / 034). Thuần logic.
/// - Ngày nghỉ (SpecialDays=false) không có giờ làm.
/// - Ngày làm bù (SpecialDays=true) dùng giờ của thứ đó; nếu thứ đó vốn nghỉ thì dùng giờ Thứ Hai.
/// - Thời điểm ngoài giờ được đẩy tới đầu khoảng làm việc kế tiếp.
/// </summary>
public static class BusinessCalendarMath
{
    private const int MaxDaysScanned = 3700;

    public static IReadOnlyList<(TimeSpan Start, TimeSpan End)> IntervalsOn(CalendarSnapshot cal, DateOnly day)
    {
        var dow = (int)day.DayOfWeek;
        if (cal.SpecialDays.TryGetValue(day, out var working))
        {
            if (!working) return Array.Empty<(TimeSpan, TimeSpan)>();
            if (cal.Hours.TryGetValue(dow, out var own) && own.Count > 0) return own;
            return cal.Hours.TryGetValue(1, out var monday) ? monday : Array.Empty<(TimeSpan, TimeSpan)>();
        }
        return cal.Hours.TryGetValue(dow, out var list) ? list : Array.Empty<(TimeSpan, TimeSpan)>();
    }

    /// <summary>startUtc + N phút làm việc → UTC. minutes = 0 → thời điểm làm việc đầu tiên ≥ startUtc.</summary>
    public static DateTime AddWorkingMinutes(CalendarSnapshot cal, DateTime startUtc, double minutes)
    {
        if (minutes < 0) throw new ArgumentOutOfRangeException(nameof(minutes));
        var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(startUtc, DateTimeKind.Utc), cal.TimeZone);
        var remaining = TimeSpan.FromMinutes(minutes);
        var day = DateOnly.FromDateTime(local);
        var cursor = local.TimeOfDay;

        for (var i = 0; i < MaxDaysScanned; i++)
        {
            foreach (var (start, end) in IntervalsOn(cal, day))
            {
                var segStart = cursor > start ? cursor : start;
                if (segStart >= end) continue;
                var available = end - segStart;
                if (remaining <= available)
                    return ToUtc(cal, day, segStart + remaining);
                remaining -= available;
            }
            day = day.AddDays(1);
            cursor = TimeSpan.Zero;
        }
        throw new InvalidOperationException($"Lịch {cal.Code} không có giờ làm việc trong {MaxDaysScanned} ngày.");
    }

    /// <summary>Số phút làm việc trong [fromUtc, toUtc).</summary>
    public static double WorkingMinutesBetween(CalendarSnapshot cal, DateTime fromUtc, DateTime toUtc)
    {
        if (toUtc <= fromUtc) return 0;
        var from = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(fromUtc, DateTimeKind.Utc), cal.TimeZone);
        var to = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(toUtc, DateTimeKind.Utc), cal.TimeZone);
        double total = 0;
        for (var day = DateOnly.FromDateTime(from); day <= DateOnly.FromDateTime(to); day = day.AddDays(1))
        {
            var dayStart = day.ToDateTime(TimeOnly.MinValue);
            foreach (var (start, end) in IntervalsOn(cal, day))
            {
                var s = dayStart + start;
                var e = dayStart + end;
                var os = s > from ? s : from;
                var oe = e < to ? e : to;
                if (oe > os) total += (oe - os).TotalMinutes;
            }
        }
        return total;
    }

    public static bool IsWorkingTime(CalendarSnapshot cal, DateTime utc)
    {
        var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), cal.TimeZone);
        return IntervalsOn(cal, DateOnly.FromDateTime(local)).Any(i => local.TimeOfDay >= i.Start && local.TimeOfDay < i.End);
    }

    private static DateTime ToUtc(CalendarSnapshot cal, DateOnly day, TimeSpan time) =>
        TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(day.ToDateTime(TimeOnly.MinValue) + time, DateTimeKind.Unspecified), cal.TimeZone);
}
