using FluentAssertions;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Golden test của ticket T15 (migration 20261205_0133): ngày lễ và công lễ.
/// Giá trị mong đợi chép từ notes 12 (G10 phần ngày + công, H1, H2, H3, H5); các test không mang mã golden là test biên.
/// Quyết định của chủ sản phẩm (Q-HOL-1 / A5): ngày lễ có ca được công lễ = công của ca, đi làm cũng không giảm và không
/// cộng công thường; ngày lễ rơi vào ngày nghỉ (không có ca) không có công lễ.
/// </summary>
[Collection("SqlServer")]
public class TaEngineHolidayGoldenTests
{
    /// <summary>H1 — ngày lễ có ca HC, không log: công lễ 1, không vắng, không trễ / sớm.</summary>
    private static GoldenExpected H1 => new()
    {
        DayType = "Holiday", HolidayName = "Lễ thử",
        Required = 480,
        HolidayCard = 1.000m, RecognizedCard = 1.000m,
    };

    // ------------------------------------------------------------------ Golden

    [TaEngineFact]
    [GoldenCase("H1")]
    public async Task H1_HolidayWithAShift_NotWorked_EarnsTheShiftCardAsHolidayCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();

        var day = await f.CalculateDayAsync(employee, Holiday);

        day.ShouldMatch(H1, f, "H1");
    }

    [TaEngineFact]
    [GoldenCase("H2")]
    public async Task H2_HolidayFallingOnADayOff_EarnsNoHolidayCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();

        var day = await f.CalculateDayAsync(employee, HolidayOnSaturday);

        day.ShouldMatch(GoldenExpected.OffDay with { DayType = "Holiday", HolidayName = "Lễ thứ 7" }, f, "H2");
    }

    [TaEngineFact]
    [GoldenCase("H3")]
    public async Task H3_HolidayWorkedWithoutAnOtRequest_KeepsTheFullHolidayCard_AndAddsNoWorkingCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, Holiday, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, Holiday);

        day.ShouldMatch(H1 with { FirstIn = "08:00", LastOut = "17:30", RawLog = 570, Working = 480, NonOt = 480 }, f, "H3");
    }

    [TaEngineFact]
    [GoldenCase("H5")]
    public async Task H5_CompensatoryWorkingDay_IsAWorkday_AndTheCalendarFlagAloneSchedulesNoWork()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var scheduled = await f.NewEmployeeAsync();
        await f.OverrideAsync(scheduled, CompensatoryDay, "D_HC");
        await f.LogsAsync(scheduled, CompensatoryDay, "07:55", "17:35");
        var notScheduled = await f.NewEmployeeAsync();
        await f.LogsAsync(notScheduled, CompensatoryDay, "07:55", "17:35");

        var result = await f.CalculateAsync(new[] { scheduled, notScheduled }, CompensatoryDay, CompensatoryDay);

        result.Days.Single(d => d.EmployeeId == scheduled).ShouldMatch(GoldenExpected.G1 with { HolidayName = "Làm bù thử" }, f, "H5");
        result.Days.Single(d => d.EmployeeId == notScheduled)
            .ShouldMatch(GoldenExpected.OffDay with { HolidayName = "Làm bù thử" }, f, "H5 không đổi ca");
    }

    /// <summary>
    /// G10 phần ngày + công — ngày lễ, làm 07:55–19:35, có đơn OT 08:00–19:30 được duyệt: ngày là Holiday, công lễ 1 không giảm,
    /// không công thường, không vắng, không trễ / sớm. Phần OT (OT3 = 600, Working 600) là "G10-ot" của T25: chưa có phase OT nên
    /// cột phút và OT không so ở đây.
    /// </summary>
    [TaEngineFact]
    [GoldenCase("G10-day")]
    public async Task G10_HolidayWorkedWithAnApprovedOtRequest_IsAHolidayWithTheFullHolidayCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(employee, Holiday, "08:00", "19:30");
        await f.LogsAsync(employee, Holiday, "07:55", "19:35");

        var day = await f.CalculateDayAsync(employee, Holiday);

        // ctx
        (day.DayType, day.HolidayName, day.DailyPatternId, day.ShiftName, day.ShiftCardCount)
            .Should().Be(("Holiday", "Lễ thử", f.Patterns["D_HC"], "HC", 1.000m));
        // min (không phải phần OT), late
        (day.RequiredMinutes, day.RawLogMinutes, day.NonOtMinutes, day.AbsentMinutes, day.TotalMinutesForCardCount)
            .Should().Be((480, 695, 480, 0, 0));
        (day.RealLateMinutes, day.CalculatedLateMinutes, day.RealEarlyMinutes, day.CalculatedEarlyMinutes).Should().Be((0, 0, 0, 0));
        // card
        (day.WorkingCardCount, day.LeavePaidCardCount, day.LeaveUnpaidCardCount, day.LeaveSocialInsuranceCardCount, day.MissionCardCount,
         day.AbsentCardCount, day.HolidayCardCount, day.RecognizedCardCount)
            .Should().Be((0m, 0m, 0m, 0m, 0m, 0m, 1.000m, 1.000m));
        // state
        (day.CalculationStatus, day.HasOverlapConflict, day.HasOutOfZoneLog).Should().Be(((string?)null, false, false));
    }

    // ------------------------------------------------------------------ Ca của ngày lễ: quy tắc holidayShiftCards của giao diện

    [TaEngineFact]
    public async Task HalfDayShiftOnAHoliday_EarnsItsHalfCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Holiday, "D_HC_SANG");

        var day = await f.CalculateDayAsync(employee, Holiday);

        day.ShouldMatch(H1 with { Pattern = "D_HC_SANG", Shift = "HC_SANG", ShiftCardCount = 0.5m, Required = 240,
                                  HolidayCard = 0.500m, RecognizedCard = 0.500m }, f, "ca nửa ngày");
    }

    [TaEngineFact]
    public async Task OptionalShiftOnAHoliday_StillEarnsTheShiftCard_LikeTheScheduleScreens()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Holiday, "D_HC_OPT");

        var day = await f.CalculateDayAsync(employee, Holiday);

        // Mẫu ngày không bắt buộc: không có phút / công của ca (A13), nhưng ca vẫn định nghĩa giờ và công → công lễ 1.
        day.ShouldMatch(H1 with { Pattern = "D_HC_OPT", ShiftCardCount = 0m, Required = 0 }, f, "ca không bắt buộc");
    }

    [TaEngineFact]
    public async Task HolidayOnASaturday_WithAShiftAssigned_EarnsTheShiftCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, HolidayOnSaturday, "D_HC");

        var day = await f.CalculateDayAsync(employee, HolidayOnSaturday);

        day.ShouldMatch(H1 with { HolidayName = "Lễ thứ 7" }, f, "lễ thứ 7 có ca");
    }

    [TaEngineFact]
    public async Task ShiftWithHoursButZeroCard_EarnsZero_AndShiftWithACardButNoPeriods_EarnsTheCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.ShiftAsync("ZERO", 0m, null, new GoldenPeriod(1, 480, 720, true, true, true));
        await f.ShiftAsync("NOPERIOD", 1m, null);
        await f.PatternAsync("D_ZERO", "ZERO", required: true);
        await f.PatternAsync("D_NOPERIOD", "NOPERIOD", required: true);
        var zero = await f.NewEmployeeAsync();
        await f.OverrideAsync(zero, Holiday, "D_ZERO");
        var noPeriod = await f.NewEmployeeAsync();
        await f.OverrideAsync(noPeriod, Holiday, "D_NOPERIOD");

        var result = await f.CalculateAsync(new[] { zero, noPeriod }, Holiday, Holiday);

        result.Days.Single(d => d.EmployeeId == zero)
            .ShouldMatch(H1 with { Pattern = "D_ZERO", Shift = "ZERO", ShiftCardCount = 0m, Required = 240, HolidayCard = 0m, RecognizedCard = 0m }, f, "ca 0 công");
        result.Days.Single(d => d.EmployeeId == noPeriod)
            .ShouldMatch(H1 with { Pattern = "D_NOPERIOD", Shift = "NOPERIOD", Required = 0 }, f, "ca không có period");
    }

    // ------------------------------------------------------------------ Ai được công lễ (Q-HOL-2 — mặc định: hợp đồng hiệu lực ngày đó, kể cả thử việc)

    [TaEngineFact]
    public async Task EmployeeOnProbation_EarnsTheHolidayCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExecAsync(
            @"UPDATE [dbo].[Hrm_Employments] SET [EmploymentType] = N'Probation', [Status] = N'Probation' WHERE [EmployeeId] = @Emp;
              UPDATE [dbo].[Hrm_Employees] SET [Status] = N'Probation' WHERE [Id] = @Emp;", new { Emp = employee });

        var day = await f.CalculateDayAsync(employee, Holiday);

        day.ShouldMatch(H1, f, "thử việc");
    }

    [TaEngineFact]
    public async Task EmploymentDates_DecideEligibility_JoiningOnTheHolidayCounts_JoiningAfterOrLeavingBeforeDoesNot()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var joinsOnHoliday = await f.NewEmployeeAsync(employmentStart: "2099-03-12");
        var joinsAfter = await f.NewEmployeeAsync(employmentStart: "2099-03-13");
        var leftBefore = await f.NewEmployeeAsync(employmentEnd: "2099-03-11");

        var result = await f.CalculateAsync(new[] { joinsOnHoliday, joinsAfter, leftBefore }, Holiday, Holiday);

        result.Days.Single(d => d.EmployeeId == joinsOnHoliday).ShouldMatch(H1, f, "vào làm đúng ngày lễ");
        var notYet = result.Days.Single(d => d.EmployeeId == joinsAfter);
        (notYet.CalculationStatus, notYet.HolidayCardCount, notYet.RecognizedCardCount).Should().Be(("BeforeJoinedDate", 0m, 0m));
        var gone = result.Days.Single(d => d.EmployeeId == leftBefore);
        (gone.CalculationStatus, gone.HolidayCardCount, gone.RecognizedCardCount).Should().Be(("AfterStoppedDate", 0m, 0m));
    }

    [TaEngineFact]
    public async Task AttendanceExemptEmployee_EarnsTheHolidayCard_WithoutSyntheticPresence()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExemptProfileAsync(employee);

        var day = await f.CalculateDayAsync(employee, Holiday);

        day.ShouldMatch(H1 with { Status = "Exempt" }, f, "miễn chấm công");
    }

    // ------------------------------------------------------------------ Đối chiếu với bảng phân ca / lịch nhân viên

    /// <summary>Một ngày của <c>fn_Ta_ResolveSchedule</c> — nguồn dữ liệu của "Bảng phân ca" và "Lịch nhân viên".</summary>
    private sealed class ResolvedDay
    {
        public DateTime WorkDate { get; set; }
        public bool HasEmployment { get; set; }
        public string Source { get; set; } = string.Empty;
        public string? DayType { get; set; }
        public string? ShiftCode { get; set; }
        public decimal? ShiftCardCount { get; set; }
        public int? StartOffsetMinutes { get; set; }
        public int? EndOffsetMinutes { get; set; }
    }

    /// <summary>
    /// Công lễ của một ô theo giao diện: <c>rosterCellKind</c> = 'Holiday' (có hợp đồng, đã gán lịch, ngày lễ) rồi
    /// <c>holidayShiftCards</c> (frontend/src/features/ta/schedule/utils/roster.ts, schedule.ts) — null = không tính.
    /// </summary>
    private static decimal? ScreenHolidayCards(ResolvedDay d)
    {
        if (!d.HasEmployment || d.Source == "None" || d.DayType != "Holiday" || d.ShiftCode == null) return null;
        var cards = d.ShiftCardCount ?? 0m;
        var hasHours = d.StartOffsetMinutes != null && d.EndOffsetMinutes != null && d.EndOffsetMinutes > d.StartOffsetMinutes;
        return cards > 0 || hasHours ? cards : null;
    }

    [TaEngineFact]
    public async Task ForAWholeMonth_EngineHolidayCards_EqualTheRosterAndEmployeeScheduleTotals()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.ShiftAsync("ZERO", 0m, null, new GoldenPeriod(1, 480, 720, true, true, true));
        await f.PatternAsync("D_ZERO", "ZERO", required: true);
        var standard = await f.NewEmployeeAsync();                       // lễ thứ 5 có ca (1) + lễ thứ 7 ngày nghỉ (0)
        var halfDay = await f.NewEmployeeAsync();
        await f.OverrideAsync(halfDay, Holiday, "D_HC_SANG");            // 0.5
        var bothHolidays = await f.NewEmployeeAsync();
        await f.OverrideAsync(bothHolidays, HolidayOnSaturday, "D_HC");  // 1 + 1
        var optional = await f.NewEmployeeAsync();
        await f.OverrideAsync(optional, Holiday, "D_HC_OPT");            // 1
        var zeroCard = await f.NewEmployeeAsync();
        await f.OverrideAsync(zeroCard, Holiday, "D_ZERO");              // 0
        var holidayOff = await f.NewEmployeeAsync();
        await f.OverrideAsync(holidayOff, Holiday, "D_OFF");             // 0
        var worked = await f.NewEmployeeAsync();
        await f.LogsAsync(worked, Holiday, "08:00", "17:30");            // 1, đi làm không đổi
        var employees = new[] { standard, halfDay, bothHolidays, optional, zeroCard, holidayOff, worked };
        var (from, to) = (new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 31));

        var result = await f.CalculateAsync(employees, from, to);

        var expectedTotals = new Dictionary<Guid, decimal>
        {
            [standard] = 1m, [halfDay] = 0.5m, [bothHolidays] = 2m, [optional] = 1m, [zeroCard] = 0m, [holidayOff] = 0m, [worked] = 1m,
        };
        foreach (var employee in employees)
        {
            var engineDays = result.Days.Where(d => d.EmployeeId == employee).ToList();
            engineDays.Should().HaveCount(31);
            var screenDays = (await Dapper.SqlMapper.QueryAsync<ResolvedDay>(f.Connection,
                "SELECT * FROM [dbo].[fn_Ta_ResolveSchedule](@Emp, @From, @To)",
                new { Emp = employee, From = from.ToDateTime(TimeOnly.MinValue), To = to.ToDateTime(TimeOnly.MinValue) }, f.Transaction)).ToList();

            foreach (var engineDay in engineDays)
            {
                var screenDay = screenDays.Single(s => s.WorkDate == engineDay.WorkDate);
                engineDay.HolidayCardCount.Should().Be(ScreenHolidayCards(screenDay) ?? 0m, $"ngày {engineDay.WorkDate:yyyy-MM-dd}");
            }
            engineDays.Sum(d => d.HolidayCardCount).Should().Be(expectedTotals[employee]);
            screenDays.Sum(d => ScreenHolidayCards(d) ?? 0m).Should().Be(expectedTotals[employee]);
        }
    }

    // ------------------------------------------------------------------ Đi làm ngày lễ

    [TaEngineFact]
    public async Task ApplyOnHolidayFlag_IsIgnored_AHolidayHasNoLateOrEarly()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.LateEarlyRuleAsync("LE_10H", 10, 10, basedOnShiftEndPoints: true, applyOnHoliday: true);
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Holiday, "D_HC", lateEarlyRule: "LE_10H");
        await f.LogsAsync(employee, Holiday, "08:30", "17:00");

        var day = await f.CalculateDayAsync(employee, Holiday);

        // 08:30–12:00 (210) + 13:30–17:00 (210) có mặt; log thô gồm cả nghỉ trưa (90). Không vắng, không trễ / sớm (A17).
        day.ShouldMatch(H1 with { FirstIn = "08:30", LastOut = "17:00", RawLog = 510, Working = 420, NonOt = 420 }, f, "ApplyOnHoliday");
    }

    [TaEngineFact]
    public async Task HolidayWorkedHalfADay_StillKeepsTheFullHolidayCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, Holiday, "08:00", "12:00");

        var day = await f.CalculateDayAsync(employee, Holiday);

        day.ShouldMatch(H1 with { FirstIn = "08:00", LastOut = "12:00", RawLog = 240, Working = 240, NonOt = 240 }, f, "nửa ngày lễ");
    }
}
