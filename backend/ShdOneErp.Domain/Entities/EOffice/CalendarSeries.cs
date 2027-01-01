using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.EOffice;

public static class CalendarRecurrenceFrequencies
{
    public const string Daily = "Daily";
    public const string Weekly = "Weekly";
    public const string Monthly = "Monthly";
    public static bool IsValid(string? value) => value is Daily or Weekly or Monthly;
}

/// <summary>
/// Quy tắc lặp lại (LCT-07). <see cref="WeekDays"/>: 1 = Thứ Hai … 7 = Chủ nhật (chỉ dùng khi hằng tuần).
/// Kết thúc theo <see cref="UntilDate"/> (ngày theo giờ Việt Nam, tính cả ngày đó) hoặc <see cref="Count"/> (tính cả lần đầu).
/// </summary>
public sealed record CalendarRecurrenceRule(string Frequency, int Interval, IReadOnlyList<int> WeekDays, DateTime? UntilDate, int? Count);

/// <summary>Trải quy tắc lặp lại thành danh sách giờ bắt đầu (giờ địa phương), giữ nguyên giờ trong ngày của lần đầu.</summary>
public static class CalendarRecurrence
{
    public const int MaxOccurrences = 100;
    public const int MaxSpanDays = 366;
    public const int MaxInterval = 12;

    public static IReadOnlyList<DateTime> Expand(DateTime firstLocalStart, CalendarRecurrenceRule rule)
    {
        if (!CalendarRecurrenceFrequencies.IsValid(rule.Frequency))
            throw Invalid("Chọn kiểu lặp: hằng ngày, hằng tuần hoặc hằng tháng.");
        if (rule.Interval is < 1 or > MaxInterval)
            throw Invalid($"Khoảng lặp từ 1 đến {MaxInterval}.");
        if (rule.UntilDate is null && rule.Count is null)
            throw Invalid("Chọn ngày kết thúc hoặc số lần lặp.");
        if (rule.Count is { } c && (c < 2 || c > MaxOccurrences))
            throw Invalid($"Số lần lặp từ 2 đến {MaxOccurrences}.");
        var firstDate = firstLocalStart.Date;
        var lastAllowed = firstDate.AddDays(MaxSpanDays);
        if (rule.UntilDate is { } until && until.Date <= firstDate)
            throw Invalid("Ngày kết thúc lặp phải sau ngày bắt đầu.");
        if (rule.UntilDate is { } u2 && u2.Date > lastAllowed)
            throw Invalid($"Lặp lại tối đa {MaxSpanDays} ngày kể từ lần đầu.");
        var lastDate = rule.UntilDate?.Date ?? lastAllowed;
        var max = Math.Min(rule.Count ?? MaxOccurrences, MaxOccurrences);
        var time = firstLocalStart.TimeOfDay;

        var days = new List<DateTime>();
        switch (rule.Frequency)
        {
            case CalendarRecurrenceFrequencies.Daily:
                for (var d = firstDate; d <= lastDate && days.Count < max; d = d.AddDays(rule.Interval)) days.Add(d);
                break;
            case CalendarRecurrenceFrequencies.Weekly:
            {
                var weekDays = (rule.WeekDays.Count == 0 ? new[] { IsoDay(firstDate) } : rule.WeekDays).Distinct().OrderBy(x => x).ToList();
                if (weekDays.Any(x => x is < 1 or > 7)) throw Invalid("Thứ trong tuần không hợp lệ.");
                if (!weekDays.Contains(IsoDay(firstDate)))
                    throw Invalid("Các thứ lặp lại phải gồm thứ của lần đầu.");
                var monday = firstDate.AddDays(1 - IsoDay(firstDate));
                for (var week = monday; week <= lastDate && days.Count < max; week = week.AddDays(7 * rule.Interval))
                    foreach (var wd in weekDays)
                    {
                        var d = week.AddDays(wd - 1);
                        if (d < firstDate || d > lastDate || days.Count >= max) continue;
                        days.Add(d);
                    }
                break;
            }
            case CalendarRecurrenceFrequencies.Monthly:
                // Cùng ngày trong tháng; tháng không có ngày đó (vd. 31) thì bỏ qua.
                for (var k = 0; days.Count < max; k += rule.Interval)
                {
                    var month = new DateTime(firstDate.Year, firstDate.Month, 1).AddMonths(k);
                    if (month > lastDate) break;
                    if (firstDate.Day > DateTime.DaysInMonth(month.Year, month.Month)) continue;
                    var d = month.AddDays(firstDate.Day - 1);
                    if (d > lastDate) break;
                    days.Add(d);
                }
                break;
        }
        if (days.Count < 2) throw Invalid("Quy tắc lặp phải cho ít nhất 2 lần.");
        return days.Select(d => d + time).ToList();
    }

    /// <summary>Mô tả ngắn, vd. "Hằng tuần vào T2, T4 · 12 lần từ 04/01/2027".</summary>
    public static string Describe(CalendarRecurrenceRule rule, DateTime firstLocalDate, int occurrences)
    {
        var every = rule.Interval == 1 ? "" : $" {rule.Interval}";
        var head = rule.Frequency switch
        {
            CalendarRecurrenceFrequencies.Daily => rule.Interval == 1 ? "Hằng ngày" : $"Mỗi{every} ngày",
            CalendarRecurrenceFrequencies.Weekly => (rule.Interval == 1 ? "Hằng tuần" : $"Mỗi{every} tuần") + " vào "
                + string.Join(", ", (rule.WeekDays.Count == 0 ? new[] { IsoDay(firstLocalDate) } : rule.WeekDays).Distinct().OrderBy(x => x)
                    .Select(x => x == 7 ? "CN" : $"T{x + 1}")),
            _ => (rule.Interval == 1 ? "Hằng tháng" : $"Mỗi{every} tháng") + $" ngày {firstLocalDate.Day}",
        };
        return $"{head} · {occurrences} lần từ {firstLocalDate:dd/MM/yyyy}";
    }

    public static int IsoDay(DateTime d) => d.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)d.DayOfWeek;

    private static BusinessRuleViolationException Invalid(string message) => new("CALENDAR_INVALID_RECURRENCE", message);
}

/// <summary>Chuỗi lặp lại (LCT-07). Mỗi lần là một <see cref="EOfficeCalendarEvent"/> riêng có <c>SeriesId</c> trỏ về đây.</summary>
public class EOfficeCalendarSeries : BaseEntity
{
    public const int RuleTextMaxLength = 200;

    public Guid LegalEntityId { get; private set; }
    public string Frequency { get; private set; } = CalendarRecurrenceFrequencies.Weekly;
    public int Interval { get; private set; } = 1;
    /// <summary>Danh sách thứ "1,3,5" (1 = Thứ Hai); rỗng khi không phải hằng tuần.</summary>
    public string? WeekDays { get; private set; }
    public DateTime? UntilDate { get; private set; }
    public int? OccurrenceCount { get; private set; }
    public string RuleText { get; private set; } = string.Empty;
    public Guid CreatedByUserId { get; private set; }

    private EOfficeCalendarSeries() { }

    public EOfficeCalendarSeries(Guid legalEntityId, CalendarRecurrenceRule rule, string ruleText, Guid createdByUserId)
    {
        LegalEntityId = legalEntityId;
        Frequency = rule.Frequency;
        Interval = rule.Interval;
        WeekDays = rule.Frequency == CalendarRecurrenceFrequencies.Weekly && rule.WeekDays.Count > 0
            ? string.Join(",", rule.WeekDays.Distinct().OrderBy(x => x)) : null;
        UntilDate = rule.UntilDate?.Date;
        OccurrenceCount = rule.Count;
        RuleText = ruleText.Length > RuleTextMaxLength ? ruleText[..RuleTextMaxLength] : ruleText;
        CreatedByUserId = createdByUserId;
    }
}
