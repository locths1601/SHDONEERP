using FluentAssertions;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Golden test của ticket T20 (migration 20261205_0143): phase nghỉ của engine.
/// Giá trị mong đợi chép từ notes 12 (G5, G6, L1–L5, M7, C-PF-L, H4); các test không mang mã golden là test biên.
/// Mặc định đang áp (TBD – default applied): A10 (Day / HalfDay tính lại từ ca đã resolve, Hour giữ giờ đã lưu), A23 (Có lương >
/// BHXH > Không lương; nghỉ trên ngày lễ / ngày không bắt buộc bị bỏ qua). Q-HOL-2 phần nghỉ (TBD – owner decision pending):
/// nghỉ không lương / BHXH phủ trọn ngày lễ thì mất công lễ.
/// </summary>
[Collection("SqlServer")]
public class TaEngineLeaveGoldenTests
{
    /// <summary>Ngày HC không log, không nghỉ: vắng cả ngày (kịch bản Se).</summary>
    private static GoldenExpected AbsentDay => new() { Required = 480, Absent = 480, AbsentCard = 1.000m };

    /// <summary>H1 — ngày lễ có ca HC, không log: công lễ 1.</summary>
    private static GoldenExpected H1 => new()
    {
        DayType = "Holiday", HolidayName = "Lễ thử",
        Required = 480,
        HolidayCard = 1.000m, RecognizedCard = 1.000m,
    };

    // ------------------------------------------------------------------ Golden

    [TaEngineFact]
    [GoldenCase("G5")]
    public async Task G5_PaidHalfDayLeaveInTheMorning_PlusAfternoonLogs_GivesHalfLeaveHalfWork_AndNoLate()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00");
        await f.LogsAsync(employee, D0, "13:25", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "13:25", LastOut = "17:30",
            Required = 480, RawLog = 245, Working = 240, NonOt = 240, PaidLeave = 240, TotalForCard = 240,
            WorkingCard = 0.50m, LeavePaidCard = 0.500m, RecognizedCard = 1.000m,
        }, f, "G5");
    }

    [TaEngineFact]
    [GoldenCase("G6")]
    public async Task G6_PaidFullDayLeave_WithLogs_CountsTheLeave_AndNoWork()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "Day", null, "08:00", "17:30");
        await f.LogsAsync(employee, D0, "07:55", "17:35");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "07:55", LastOut = "17:35",
            Required = 480, RawLog = 575, PaidLeave = 480,
            LeavePaidCard = 1.000m, RecognizedCard = 1.000m,
        }, f, "G6");
    }

    [TaEngineFact]
    [GoldenCase("L1")]
    public async Task L1_UnpaidFullDayLeave_IsNeitherAbsentNorPaid()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_UNPAID", "Day", null, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected { Required = 480, UnpaidLeave = 480, LeaveUnpaidCard = 1.000m }, f, "L1");
    }

    [TaEngineFact]
    [GoldenCase("L2")]
    public async Task L2_SocialInsuranceFullDayLeave_HasItsOwnMinutesAndCard_AndIsNotRecognized()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_SI", "Day", null, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected { Required = 480, SiLeave = 480, LeaveSiCard = 1.000m }, f, "L2");
    }

    [TaEngineFact]
    [GoldenCase("L3")]
    public async Task L3_HourLeaveAtTheEndOfTheDay_LeavingAtItsStartIsNotEarly()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "Hour", null, "15:30", "17:30");
        await f.LogsAsync(employee, D0, "08:00", "15:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "15:30",
            Required = 480, RawLog = 450, Working = 360, NonOt = 360, PaidLeave = 120, TotalForCard = 360,
            WorkingCard = 0.75m, LeavePaidCard = 0.250m, RecognizedCard = 1.000m,
        }, f, "L3");
    }

    [TaEngineFact]
    [GoldenCase("L4")]
    public async Task L4_OverlappingPaidAndUnpaidLeave_PaidWinsTheMorning_AndTheConflictIsFlagged()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00");
        await f.LeaveAsync(employee, D0, "T_UNPAID", "Day", null, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            Required = 480, PaidLeave = 240, UnpaidLeave = 240,
            LeavePaidCard = 0.500m, LeaveUnpaidCard = 0.500m, RecognizedCard = 0.500m,
            HasOverlapConflict = true,
        }, f, "L4");
        day.DebugNote.Should().Contain("OverlappingLeave");
    }

    [TaEngineFact]
    [GoldenCase("L5")]
    public async Task L5_LeaveOnADayOff_IsIgnored_AndNoted()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, Saturday, "T_PAID", "Day", null, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, Saturday);

        day.ShouldMatch(GoldenExpected.OffDay, f, "L5");
        day.DebugNote.Should().Contain("LeaveIgnored_NoRequiredDay");
    }

    [TaEngineFact]
    [GoldenCase("M7")]
    public async Task M7_OneSidedLogPlusPaidHalfDayLeave_MissingLogCreditIsCappedAtTheRestOfTheShiftCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_M05");
        await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00");
        await f.LogAsync(employee, D0, "13:25");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "13:25", LastOut = null,
            Required = 480, PaidLeave = 240, Absent = 240,
            WorkingCard = 0.50m, LeavePaidCard = 0.500m, RecognizedCard = 1.000m,
            Status = "MissingOut",
        }, f, "M7");
    }

    [TaEngineFact]
    [GoldenCase("C-PF-L")]
    public async Task CPFL_PresenceFixedWithUnpaidHalfDayLeave_GivesTheShiftCardMinusTheLeaveCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_PF");
        await f.LeaveAsync(employee, D0, "T_UNPAID", "HalfDay", "AM", "08:00", "12:00");
        await f.LogsAsync(employee, D0, "13:25", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "13:25", LastOut = "17:30",
            Required = 480, RawLog = 245, Working = 240, NonOt = 240, UnpaidLeave = 240, TotalForCard = 240,
            WorkingCard = 0.50m, LeaveUnpaidCard = 0.500m, RecognizedCard = 0.500m,
        }, f, "C-PF-L");
    }

    [TaEngineFact]
    [GoldenCase("H4")]
    public async Task H4_PaidLeaveOnAHoliday_IsIgnored_AndTheHolidayCardStays()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, Holiday, "T_PAID", "Day", null, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, Holiday);

        day.ShouldMatch(H1, f, "H4");
        day.DebugNote.Should().Contain("LeaveIgnored_NoRequiredDay");
    }

    // ------------------------------------------------------------------ Q-HOL-2 phần nghỉ — TBD – owner decision pending

    [TaEngineFact]
    public async Task UnpaidOrSocialInsuranceLeaveCoveringTheWholeHoliday_RemovesTheHolidayCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var unpaid = await f.NewEmployeeAsync();
        await f.LeaveAsync(unpaid, Holiday, "T_UNPAID", "Day", null, "08:00", "17:30");
        var socialInsurance = await f.NewEmployeeAsync();
        await f.LeaveAsync(socialInsurance, Holiday, "T_SI", "Day", null, "08:00", "17:30");
        var twoHalves = await f.NewEmployeeAsync();
        await f.LeaveAsync(twoHalves, Holiday, "T_UNPAID", "HalfDay", "AM", "08:00", "12:00");
        await f.LeaveAsync(twoHalves, Holiday, "T_SI", "HalfDay", "PM", "13:30", "17:30");

        var result = await f.CalculateAsync(new[] { unpaid, socialInsurance, twoHalves }, Holiday, Holiday);

        foreach (var (employee, label) in new[] { (unpaid, "không lương"), (socialInsurance, "BHXH"), (twoHalves, "hai nửa ngày") })
        {
            var day = result.Days.Single(d => d.EmployeeId == employee);
            day.ShouldMatch(H1 with { HolidayCard = 0m, RecognizedCard = 0m }, f, $"lễ + nghỉ {label}");
            day.DebugNote.Should().Contain("HolidayCoveredByUnpaidLeave").And.Contain("LeaveIgnored_NoRequiredDay");
        }
    }

    [TaEngineFact]
    public async Task HolidayOnlyPartlyCoveredByUnpaidLeave_OrCoveredByPaidLeave_KeepsTheHolidayCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var morningOnly = await f.NewEmployeeAsync();
        await f.LeaveAsync(morningOnly, Holiday, "T_UNPAID", "HalfDay", "AM", "08:00", "12:00");
        var paidAndUnpaid = await f.NewEmployeeAsync();
        await f.LeaveAsync(paidAndUnpaid, Holiday, "T_PAID", "HalfDay", "AM", "08:00", "12:00");
        await f.LeaveAsync(paidAndUnpaid, Holiday, "T_UNPAID", "HalfDay", "PM", "13:30", "17:30");
        var hoursWithAGap = await f.NewEmployeeAsync();
        await f.LeaveAsync(hoursWithAGap, Holiday, "T_UNPAID", "Hour", null, "08:00", "12:00");
        await f.LeaveAsync(hoursWithAGap, Holiday, "T_UNPAID", "Hour", null, "13:31", "17:30");

        var result = await f.CalculateAsync(new[] { morningOnly, paidAndUnpaid, hoursWithAGap }, Holiday, Holiday);

        foreach (var employee in new[] { morningOnly, paidAndUnpaid, hoursWithAGap })
        {
            var day = result.Days.Single(d => d.EmployeeId == employee);
            day.ShouldMatch(H1, f, "lễ, nghỉ không phủ trọn");
            day.DebugNote.Should().NotContain("HolidayCoveredByUnpaidLeave");
        }
    }

    [TaEngineFact]
    public async Task HourLeavesThatTogetherCoverTheHoliday_RemoveTheHolidayCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, Holiday, "T_UNPAID", "Hour", null, "07:00", "10:00");
        await f.LeaveAsync(employee, Holiday, "T_SI", "Hour", null, "09:00", "12:00");
        await f.LeaveAsync(employee, Holiday, "T_UNPAID", "Hour", null, "13:30", "17:30");

        var day = await f.CalculateDayAsync(employee, Holiday);

        day.ShouldMatch(H1 with { HolidayCard = 0m, RecognizedCard = 0m }, f, "lễ, nghỉ theo giờ phủ trọn");
    }

    // ------------------------------------------------------------------ Chỉ đơn đã duyệt

    [TaEngineFact]
    public async Task OnlyApprovedLeaveIsRead_PendingRejectedCancelledAndDraftAreIgnored()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employees = new List<Guid>();
        foreach (var status in new[] { "Draft", "Submitted", "Rejected", "Cancelled" })
        {
            var employee = await f.NewEmployeeAsync();
            await f.LeaveAsync(employee, D0, "T_PAID", "Day", null, "08:00", "17:30", status);
            employees.Add(employee);
        }

        var result = await f.CalculateAsync(employees, D0, D0);

        result.Days.Should().HaveCount(4);
        foreach (var day in result.Days) day.ShouldMatch(AbsentDay, f, "đơn chưa / không được duyệt");
    }

    // ------------------------------------------------------------------ A10: khoảng nghỉ tính lại từ ca đã resolve

    [TaEngineFact]
    public async Task PaidHalfDayLeaveInTheAfternoon_IsTheSecondWorkBlock()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "PM", "13:30", "17:30");
        await f.LogsAsync(employee, D0, "08:00", "12:00");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "12:00",
            Required = 480, RawLog = 240, Working = 240, NonOt = 240, PaidLeave = 240, TotalForCard = 240,
            WorkingCard = 0.50m, LeavePaidCard = 0.500m, RecognizedCard = 1.000m,
        }, f, "nghỉ chiều");
    }

    [TaEngineFact]
    public async Task StoredIntervalTimesAreIgnoredForDayAndHalfDay_TheResolvedShiftDecides()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var staleDay = await f.NewEmployeeAsync();
        await f.LeaveAsync(staleDay, D0, "T_PAID", "Day", null, "09:00", "10:00");
        var staleHalf = await f.NewEmployeeAsync();
        await f.LeaveAsync(staleHalf, D0, "T_PAID", "HalfDay", "AM", "08:00", "09:00");
        // Ca đổi sau khi lập đơn: đơn lưu giờ ca HC, ngày đó đổi sang ca đêm 22:00–06:00.
        var shiftChanged = await f.NewEmployeeAsync();
        await f.LeaveAsync(shiftChanged, D0, "T_PAID", "Day", null, "08:00", "17:30");
        await f.OverrideAsync(shiftChanged, D0, "D_NIGHT");

        var result = await f.CalculateAsync(new[] { staleDay, staleHalf, shiftChanged }, D0, D0, debug: true);

        result.Days.Single(d => d.EmployeeId == staleDay)
            .ShouldMatch(new GoldenExpected { Required = 480, PaidLeave = 480, LeavePaidCard = 1.000m, RecognizedCard = 1.000m }, f, "Day lưu giờ cũ");
        result.Days.Single(d => d.EmployeeId == staleHalf)
            .ShouldMatch(new GoldenExpected { Required = 480, PaidLeave = 240, Absent = 240, LeavePaidCard = 0.500m, AbsentCard = 0.500m, RecognizedCard = 0.500m },
                f, "HalfDay lưu giờ cũ");
        result.Days.Single(d => d.EmployeeId == shiftChanged)
            .ShouldMatch(new GoldenExpected { Pattern = "D_NIGHT", Shift = "NIGHT", Required = 480, PaidLeave = 480, LeavePaidCard = 1.000m, RecognizedCard = 1.000m },
                f, "đổi sang ca đêm");

        // Debug set 3 = LeaveInterval: khoảng sau khi tính lại.
        var night = result.DebugSets[2].Where(x => (Guid)x["EmployeeId"] == shiftChanged).Should().ContainSingle().Subject;
        ((DateTime)night["LStart"], (DateTime)night["LEnd"]).Should().Be((At(D0, "22:00"), At(D0, "22:00").AddHours(8)));
        var half = result.DebugSets[2].Where(x => (Guid)x["EmployeeId"] == staleHalf).Should().ContainSingle().Subject;
        ((DateTime)half["LStart"], (DateTime)half["LEnd"], (string)half["PayType"]).Should().Be((At(D0, "08:00"), At(D0, "12:00"), "Paid"));
    }

    [TaEngineFact]
    public async Task HalfDayOnAShiftWithOneWorkBlock_SplitsTheRequiredMinutesInHalf()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var morning = await f.NewEmployeeAsync();
        await f.OverrideAsync(morning, D0, "D_HC_SANG");
        await f.LeaveAsync(morning, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00");
        var afternoon = await f.NewEmployeeAsync();
        await f.OverrideAsync(afternoon, D0, "D_HC_SANG");
        await f.LeaveAsync(afternoon, D0, "T_PAID", "HalfDay", "PM", "08:00", "12:00");
        await f.LogsAsync(afternoon, D0, "08:00", "10:00");

        var result = await f.CalculateAsync(new[] { morning, afternoon }, D0, D0);

        // Ca sáng 08:00–12:00 (0,5 công) là MỘT khối: nửa đầu 08:00–10:00, nửa sau 10:00–12:00 (A9: công theo tỷ lệ phút).
        var sang = new GoldenExpected { Pattern = "D_HC_SANG", Shift = "HC_SANG", ShiftCardCount = 0.5m, Required = 240 };
        result.Days.Single(d => d.EmployeeId == morning).ShouldMatch(sang with
        {
            PaidLeave = 120, Absent = 120, LeavePaidCard = 0.250m, AbsentCard = 0.250m, RecognizedCard = 0.250m,
        }, f, "ca một khối, nghỉ sáng");
        result.Days.Single(d => d.EmployeeId == afternoon).ShouldMatch(sang with
        {
            FirstIn = "08:00", LastOut = "10:00",
            RawLog = 120, Working = 120, NonOt = 120, PaidLeave = 120, TotalForCard = 120,
            WorkingCard = 0.25m, LeavePaidCard = 0.250m, RecognizedCard = 0.500m,
        }, f, "ca một khối, nghỉ chiều");
    }

    // ------------------------------------------------------------------ A23: nghỉ trên ngày không bắt buộc

    [TaEngineFact]
    public async Task LeaveOnAnOptionalDay_IsIgnored_AndNoted()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC_OPT");
        await f.LeaveAsync(employee, D0, "T_PAID", "Day", null, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected { Pattern = "D_HC_OPT", ShiftCardCount = 0m }, f, "ngày không bắt buộc");
        day.DebugNote.Should().Contain("LeaveIgnored_NoRequiredDay");
    }

    [TaEngineFact]
    public async Task LeaveOnARequiredDayWhoseShiftHasNoRequiredPeriod_IsIgnored_AndNoted()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.ShiftAsync("OPT_PERIODS", 1m, null, new GoldenPeriod(1, 480, 720, true, true, IsRequired: false));
        await f.PatternAsync("D_OPT_PERIODS", "OPT_PERIODS", required: true);
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_OPT_PERIODS");
        await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "AM", "08:00", "10:00");

        var day = await f.CalculateDayAsync(employee, D0);

        (day.LeaveMinutes, day.LeavePaidCardCount).Should().Be((0, 0m));
        day.DebugNote.Should().Contain("LeaveIgnored_NoRequiredPeriod");
    }
}
