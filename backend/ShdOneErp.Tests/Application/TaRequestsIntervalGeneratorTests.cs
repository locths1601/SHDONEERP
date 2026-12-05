using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T19 — khoảng nghỉ sinh từ lịch đã resolve: phút theo ngày, ngày nghỉ / ngày lễ không sinh khoảng,
/// nửa ngày tách ở giờ nghỉ đầu tiên của ca (không có giờ nghỉ → giữa giờ chuẩn) — Q-LEAVE-2.
/// Giá trị mong đợi tính tay từ giờ ca, không tính lại bằng công thức của code.
/// </summary>
public class TaRequestsIntervalGeneratorTests
{
    private static readonly DateOnly Fri = new(2026, 12, 4);

    private static TaRequestSchedulePeriod Work(int from, int to) => new() { StartOffsetMinutes = from, EndOffsetMinutes = to, IsWorking = true };
    private static TaRequestSchedulePeriod Break(int from, int to) => new() { StartOffsetMinutes = from, EndOffsetMinutes = to, IsWorking = false };

    /// <summary>Ca hành chính 08:00–12:00, nghỉ trưa 12:00–13:00, 13:00–17:00 (480 phút chuẩn).</summary>
    private static TaRequestScheduleDay Office(DateOnly date) => Day(date, "Workday", Work(480, 720), Break(720, 780), Work(780, 1020));

    private static TaRequestScheduleDay Day(DateOnly date, string? dayType, params TaRequestSchedulePeriod[] periods)
        => new() { WorkDate = date, DayType = dayType, HasEmployment = true, Periods = periods.ToList() };

    private static DateTime At(DateOnly date, int hour, int minute = 0) => date.ToDateTime(new TimeOnly(hour, minute));

    private static IReadOnlyList<TaRequestIntervalValues> Generate(TaRequestIntervalSpec spec, params TaRequestScheduleDay[] days)
        => TaRequestIntervalGenerator.Generate(spec, days);

    private static readonly TaRequestIntervalSpec FullDay = new(TaLeaveUnits.Day, null, null, null);

    [Fact]
    public void FullDay_YieldsTheShiftRangeAndStandardMinutes_OnlyForWorkdays()
    {
        var intervals = Generate(FullDay,
            Office(Fri),
            Day(Fri.AddDays(1), "Weekend"),
            Day(Fri.AddDays(2), "Weekend"),
            Day(Fri.AddDays(3), "Holiday", Work(480, 720), Break(720, 780), Work(780, 1020)),
            Day(Fri.AddDays(4), null));

        intervals.Should().Equal(new TaRequestIntervalValues(Fri, "Day", null, At(Fri, 8), At(Fri, 17), 480, 1m));
    }

    [Fact]
    public void FullDay_SkipsDaysWithoutEmployment()
    {
        var day = Office(Fri);
        day.HasEmployment = false;

        Generate(FullDay, day).Should().BeEmpty();
    }

    [Theory]
    [InlineData("AM", 8, 0, 12, 0, 240)]
    [InlineData("PM", 13, 0, 17, 0, 240)]
    public void HalfDay_SplitsAtTheFirstBreakOfTheShift(string session, int fromHour, int fromMinute, int toHour, int toMinute, int minutes)
    {
        var intervals = Generate(new TaRequestIntervalSpec(TaLeaveUnits.HalfDay, session, null, null), Office(Fri));

        intervals.Should().Equal(new TaRequestIntervalValues(Fri, "HalfDay", session, At(Fri, fromHour, fromMinute), At(Fri, toHour, toMinute), minutes, 0.5m));
    }

    [Fact]
    public void HalfDay_AfternoonOfAnUnevenShift_KeepsItsOwnMinutes_ButCountsHalfADay()
    {
        // 08:00–12:00 · nghỉ · 13:00–17:30 → buổi chiều 270 phút.
        var day = Day(Fri, "Workday", Work(480, 720), Break(720, 780), Work(780, 1050));

        var intervals = Generate(new TaRequestIntervalSpec(TaLeaveUnits.HalfDay, "PM", null, null), day);

        intervals.Should().Equal(new TaRequestIntervalValues(Fri, "HalfDay", "PM", At(Fri, 13), At(Fri, 17, 30), 270, 0.5m));
    }

    [Theory]
    [InlineData("AM", 8, 12)]
    [InlineData("PM", 12, 16)]
    public void HalfDay_WithoutBreak_SplitsAtTheMidpointOfTheStandardHours(string session, int fromHour, int toHour)
    {
        // Ca liền 08:00–16:00 khai thành 2 khoảng làm việc nối nhau (08–10, 10–16): giữa giờ chuẩn là 12:00.
        var day = Day(Fri, "Workday", Work(480, 600), Work(600, 960));

        var intervals = Generate(new TaRequestIntervalSpec(TaLeaveUnits.HalfDay, session, null, null), day);

        intervals.Should().Equal(new TaRequestIntervalValues(Fri, "HalfDay", session, At(Fri, fromHour), At(Fri, toHour), 240, 0.5m));
    }

    [Fact]
    public void Hour_CountsOnlyWorkingMinutesInsideTheEnteredTimes()
    {
        // 11:00–14:00 phủ 1 giờ làm buổi sáng + nghỉ trưa + 1 giờ làm buổi chiều → 120 phút = 0,25 ngày của ca 480 phút.
        var intervals = Generate(new TaRequestIntervalSpec(TaLeaveUnits.Hour, null, 11 * 60, 14 * 60), Office(Fri));

        intervals.Should().Equal(new TaRequestIntervalValues(Fri, "Hour", null, At(Fri, 11), At(Fri, 14), 120, 0.25m));
    }

    [Fact]
    public void Hour_IsClippedToTheShift_AndYieldsNothingOutsideIt()
    {
        // 16:00–19:00: chỉ 16:00–17:00 nằm trong ca.
        Generate(new TaRequestIntervalSpec(TaLeaveUnits.Hour, null, 16 * 60, 19 * 60), Office(Fri))
            .Should().Equal(new TaRequestIntervalValues(Fri, "Hour", null, At(Fri, 16), At(Fri, 17), 60, 0.125m));

        Generate(new TaRequestIntervalSpec(TaLeaveUnits.Hour, null, 18 * 60, 19 * 60), Office(Fri)).Should().BeEmpty();
    }

    [Fact]
    public void OvernightShift_FullDayEndsOnTheNextCalendarDay_AndHourLeaveAfterMidnightIsFound()
    {
        // Ca đêm 22:00–02:00, nghỉ 02:00–03:00, 03:00–06:00 hôm sau (420 phút chuẩn).
        var night = Day(Fri, "Workday", Work(1320, 1560), Break(1560, 1620), Work(1620, 1800));
        var next = Fri.AddDays(1);

        Generate(FullDay, night).Should().Equal(new TaRequestIntervalValues(Fri, "Day", null, At(Fri, 22), At(next, 6), 420, 1m));

        // Xin nghỉ 01:00–03:00 của ca đêm ngày thứ Sáu: 01:00–02:00 là giờ làm (60 phút), 02:00–03:00 là giờ nghỉ của ca.
        Generate(new TaRequestIntervalSpec(TaLeaveUnits.Hour, null, 60, 180), night)
            .Should().Equal(new TaRequestIntervalValues(Fri, "Hour", null, At(next, 1), At(next, 2), 60, 0.143m));
    }
}
