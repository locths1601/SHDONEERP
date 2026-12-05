using FluentAssertions;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Golden test của ticket T12 (migration 20261205_0119): cửa sổ log, trễ / sớm, thiếu log, log ngoài vùng.
/// Giá trị mong đợi chép từ notes 12 (G2, G4, §5 M1–M6, O1–O3, LE1, LE2, Z1); các test không mang mã golden là test biên.
/// </summary>
[Collection("SqlServer")]
public class TaEngineLogLateEarlyGoldenTests
{
    private static readonly DateOnly Wednesday = new(2099, 3, 4);

    /// <summary>Kịch bản Sa của notes 12 — log 08:15 / 17:30 trên ca HC: trễ 15 phút, phút vắng không được cộng vào giờ làm.</summary>
    private static GoldenExpected Late15 => new()
    {
        FirstIn = "08:15", LastOut = "17:30",
        Required = 480, RawLog = 555, Working = 465, NonOt = 465, Absent = 15,
        RealLate = 15,
    };

    /// <summary>Phút của mọi ca thiếu một phía log (notes 12 §5): cả ngày vắng, không trễ / sớm.</summary>
    private static GoldenExpected OneSidedLog => new() { Required = 480, Absent = 480 };

    // ------------------------------------------------------------------ Trễ / sớm

    [TaEngineFact]
    [GoldenCase("G2")]
    public async Task G2_Late15_WithAllowance10_CalculatedLateIs5_AndGraceGoesBackToTheCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "08:15", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(Late15 with { CalcLate = 5, TotalForCard = 475, WorkingCard = 0.99m, AbsentCard = 0.010m, RecognizedCard = 0.990m }, f, "G2");
    }

    [TaEngineFact]
    [GoldenCase("LE1")]
    public async Task LE1_EndPointsFlagOn_AllowanceIsDeductedOncePerDay()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "13:45", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "13:45", LastOut = "17:30",
            Required = 480, RawLog = 225, Working = 225, NonOt = 225, Absent = 255, TotalForCard = 235,
            RealLate = 255, CalcLate = 245,
            WorkingCard = 0.49m, AbsentCard = 0.510m, RecognizedCard = 0.490m,
        }, f, "LE1");
    }

    [TaEngineFact]
    [GoldenCase("LE2")]
    public async Task LE2_EndPointsFlagOff_AllowanceIsDeductedOncePerPeriod()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", lateEarlyRule: "LE_10P");
        await f.LogsAsync(employee, D0, "13:45", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "13:45", LastOut = "17:30",
            Required = 480, RawLog = 225, Working = 225, NonOt = 225, Absent = 255, TotalForCard = 245,
            RealLate = 255, CalcLate = 235,
            WorkingCard = 0.51m, AbsentCard = 0.490m, RecognizedCard = 0.510m,
        }, f, "LE2");
    }

    [TaEngineFact]
    public async Task LeavingEarly_IsEarlyNotLate_AndUsesTheEarlyAllowance()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "08:00", "17:00");

        var day = await f.CalculateDayAsync(employee, D0);

        // Vắng 17:00–17:30 nằm sau giờ ra: sớm 30, miễn 10 → 20; 10 phút được châm chước cộng lại vào tử số công: 460/480 → 0,96.
        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "17:00",
            Required = 480, RawLog = 540, Working = 450, NonOt = 450, Absent = 30, TotalForCard = 460,
            RealEarly = 30, CalcEarly = 20,
            WorkingCard = 0.96m, AbsentCard = 0.042m, RecognizedCard = 0.960m,
        }, f, "early");
    }

    [TaEngineFact]
    public async Task LatenessWithinTheAllowance_IsFullyForgiven_ButStaysVisibleAsRealLate()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var onTheLimit = await f.NewEmployeeAsync();
        var oneOver = await f.NewEmployeeAsync();
        await f.LogsAsync(onTheLimit, D0, "08:10", "17:30");
        await f.LogsAsync(oneOver, D0, "08:11", "17:30");

        var atLimit = await f.CalculateDayAsync(onTheLimit, D0);
        var over = await f.CalculateDayAsync(oneOver, D0);

        (atLimit.RealLateMinutes, atLimit.CalculatedLateMinutes, atLimit.WorkingCardCount, atLimit.AbsentCardCount).Should().Be((10, 0, 1.00m, 0m));
        atLimit.AbsentMinutes.Should().Be(10, "ngưỡng miễn không bao giờ giảm phút vắng");
        (over.RealLateMinutes, over.CalculatedLateMinutes).Should().Be((11, 1));
    }

    [TaEngineFact]
    public async Task ShiftWithoutLateEarlyRule_ForgivesNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExecAsync("UPDATE [dbo].[Ta_Shifts] SET [LateEarlyRuleId] = NULL WHERE [Id] = @Id", new { Id = f.Shifts["HC"] });
        await f.LogsAsync(employee, D0, "08:15", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(Late15 with { CalcLate = 15, TotalForCard = 465, WorkingCard = 0.97m, AbsentCard = 0.031m, RecognizedCard = 0.970m }, f, "no rule");
    }

    // ------------------------------------------------------------------ Thiếu log × CardCountIfMissingLog (quyết định A7)

    [TaEngineFact]
    [GoldenCase("G4")]
    public async Task G4_OnlyCheckIn_NoMissingLogSetting_DayIsMissingOut_AndWhollyAbsent()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogAsync(employee, D0, "08:00");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(GoldenExpected.G4, f, "G4");
    }

    [TaEngineFact]
    [GoldenCase("M2")]
    public async Task M2_OnlyCheckIn_SettingZero_EarnsNoCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_M0");
        await f.LogAsync(employee, D0, "08:00");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(OneSidedLog with { FirstIn = "08:00", AbsentCard = 1.000m, Status = "MissingOut" }, f, "M2");
    }

    [TaEngineFact]
    [GoldenCase("M3")]
    public async Task M3_OnlyCheckIn_SettingHalf_EarnsHalfACard_MinutesStayAbsent()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_M05");
        await f.LogAsync(employee, D0, "08:00");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(OneSidedLog with { FirstIn = "08:00", WorkingCard = 0.50m, AbsentCard = 0.500m, RecognizedCard = 0.500m, Status = "MissingOut" }, f, "M3");
    }

    [TaEngineFact]
    [GoldenCase("M4")]
    public async Task M4_OnlyCheckIn_SettingOne_EarnsTheFullCard_MinutesStayAbsent()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_M1");
        await f.LogAsync(employee, D0, "08:00");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(OneSidedLog with { FirstIn = "08:00", WorkingCard = 1.00m, RecognizedCard = 1.000m, Status = "MissingOut" }, f, "M4");
    }

    [TaEngineFact]
    [GoldenCase("M5")]
    public async Task M5_OnlyCheckOut_SettingHalf_IsMissingIn_AndEarnsHalfACard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_M05");
        await f.LogAsync(employee, D0, "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(OneSidedLog with { LastOut = "17:30", WorkingCard = 0.50m, AbsentCard = 0.500m, RecognizedCard = 0.500m, Status = "MissingIn" }, f, "M5");
    }

    [TaEngineFact]
    [GoldenCase("M6")]
    public async Task M6_NoLogAtAll_TheSettingDoesNotApply_DayIsAbsentWithZeroCredit()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_M1");

        var day = await f.CalculateDayAsync(employee, D0);

        // Quyết định A7 của chủ sản phẩm: "thiếu log" = thiếu đúng MỘT phía. Không có log nào → vắng, không báo thiếu log.
        day.ShouldMatch(OneSidedLog with { AbsentCard = 1.000m, Status = null }, f, "M6");
    }

    [TaEngineFact]
    public async Task MissingLogCard_IsCappedByTheShiftCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC_SANG", generalRule: "GR_M1");
        await f.LogAsync(employee, D0, "08:00");

        var day = await f.CalculateDayAsync(employee, D0);

        // Cài đặt cho 1 công nhưng ca sáng chỉ đáng 0,5 công.
        day.ShouldMatch(new GoldenExpected
        {
            Pattern = "D_HC_SANG", Shift = "HC_SANG", ShiftCardCount = 0.5m, FirstIn = "08:00",
            Required = 240, Absent = 240, WorkingCard = 0.50m, RecognizedCard = 0.500m, Status = "MissingOut",
        }, f, "missing-log cap");
    }

    [TaEngineFact]
    public async Task MissingLogCard_IsNotGivenWhenBothLogsExist()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_M1");
        await f.LogsAsync(employee, D0, "08:00", "12:00");

        var day = await f.CalculateDayAsync(employee, D0);

        // Đủ vào + ra: công theo phút thật (240 + 10 phút châm chước trên 480), không phải 1 công của cài đặt thiếu log.
        day.CalculationStatus.Should().BeNull();
        day.WorkingCardCount.Should().Be(0.52m);
    }

    // ------------------------------------------------------------------ Đổi ca theo ngày

    [TaEngineFact]
    [GoldenCase("O1")]
    public async Task O1_OverrideToHalfDayShift_UsesThatShiftsPeriodsWindowsAndCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Wednesday, "D_HC_SANG");
        await f.LogsAsync(employee, Wednesday, "07:58", "12:02");

        var day = await f.CalculateDayAsync(employee, Wednesday);

        day.ShouldMatch(new GoldenExpected
        {
            Pattern = "D_HC_SANG", Shift = "HC_SANG", ShiftCardCount = 0.5m,
            FirstIn = "07:58", LastOut = "12:02",
            Required = 240, RawLog = 240, Working = 240, NonOt = 240, TotalForCard = 240,
            WorkingCard = 0.50m, RecognizedCard = 0.500m,
        }, f, "O1");
    }

    [TaEngineFact]
    [GoldenCase("O2")]
    public async Task O2_OverrideReplacingTheLateEarlyRule_RemovesTheAllowance()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Wednesday, "D_HC", lateEarlyRule: "LE_0");
        await f.LogsAsync(employee, Wednesday, "08:15", "17:30");

        var day = await f.CalculateDayAsync(employee, Wednesday);

        day.ShouldMatch(Late15 with { CalcLate = 15, TotalForCard = 465, WorkingCard = 0.97m, AbsentCard = 0.031m, RecognizedCard = 0.970m }, f, "O2");
    }

    [TaEngineFact]
    [GoldenCase("O3")]
    public async Task O3_OverrideToDayOff_LogsAreNotAttachedToTheDay()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Wednesday, "D_OFF");
        await f.LogsAsync(employee, Wednesday, "08:00", "17:00");

        var day = await f.CalculateDayAsync(employee, Wednesday);

        day.ShouldMatch(GoldenExpected.OffDay, f, "O3");
    }

    // ------------------------------------------------------------------ Cửa sổ log (quy tắc log của ca hoặc của đổi ca theo ngày)

    [TaEngineFact]
    public async Task LogWindows_ComeFromTheOverridesLogRule_AndBothEndsOfEachWindowAreInclusive()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        // Quanh 08:00 và 17:30 của ca HC: vào [07:30, 09:00], ra [16:45, 19:00].
        await f.LogRuleAsync("LOG_T", beforeIn: 30, afterIn: 60, beforeOut: 45, afterOut: 90);

        async Task<GoldenDayRow> DayWithLogsAsync(params string[] times)
        {
            var employee = await f.NewEmployeeAsync();
            await f.OverrideAsync(employee, D0, "D_HC", logRule: "LOG_T");
            await f.LogsAsync(employee, D0, times);
            return await f.CalculateDayAsync(employee, D0);
        }

        var inner = await DayWithLogsAsync("07:29", "07:30", "19:00", "19:01");
        var outer = await DayWithLogsAsync("09:00", "16:45");
        var justOutside = await DayWithLogsAsync("07:29", "09:01", "16:44", "19:01");
        var shiftRule = await f.NewEmployeeAsync();
        await f.LogsAsync(shiftRule, D0, "07:29", "19:01");

        (inner.FirstIn, inner.LastOut).Should().Be((At(D0, "07:30"), At(D0, "19:00")), "mốc sớm nhất của cửa sổ vào và muộn nhất của cửa sổ ra đều được nhận");
        (outer.FirstIn, outer.LastOut).Should().Be((At(D0, "09:00"), At(D0, "16:45")), "mốc muộn nhất của cửa sổ vào và sớm nhất của cửa sổ ra đều được nhận");
        (justOutside.FirstIn, justOutside.LastOut, justOutside.LogPairsJson).Should().Be((null, null, null), "log ngoài cửa sổ một phút bị bỏ qua");
        justOutside.CalculationStatus.Should().BeNull("không có log nào trong cửa sổ = ngày không có log, không phải thiếu một phía");
        justOutside.AbsentMinutes.Should().Be(480);
        // Đối chứng: cùng những log đó với quy tắc của ca (LOG_G: vào [06:00, 14:00], ra [11:30, 23:30]) thì được nhận.
        var byShiftRule = await f.CalculateDayAsync(shiftRule, D0);
        (byShiftRule.FirstIn, byShiftRule.LastOut).Should().Be((At(D0, "07:29"), At(D0, "19:01")));
    }

    [TaEngineFact]
    public async Task DuplicateWindow_ALogWithinItAfterCheckIn_IsTheSamePunch_NotACheckOut()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        // Cửa sổ vào và ra chồng nhau cả ngày; hai log cách nhau không quá 5 phút là một lần bấm.
        await f.LogRuleAsync("LOG_DUP5", beforeIn: 120, afterIn: 600, beforeOut: 600, afterOut: 360, rejectDuplicateWithin: 5);
        await f.LogRuleAsync("LOG_DUP0", beforeIn: 120, afterIn: 600, beforeOut: 600, afterOut: 360, rejectDuplicateWithin: 0);

        async Task<GoldenDayRow> DayWithLogsAsync(string logRule, params string[] times)
        {
            var employee = await f.NewEmployeeAsync();
            await f.OverrideAsync(employee, D0, "D_HC", logRule: logRule);
            await f.LogsAsync(employee, D0, times);
            return await f.CalculateDayAsync(employee, D0);
        }

        var within = await DayWithLogsAsync("LOG_DUP5", "08:00", "08:05");
        var after = await DayWithLogsAsync("LOG_DUP5", "08:00", "08:06");
        var noWindow = await DayWithLogsAsync("LOG_DUP0", "08:00", "08:01");

        (within.FirstIn, within.LastOut, within.CalculationStatus).Should().Be((At(D0, "08:00"), null, "MissingOut"));
        (after.FirstIn, after.LastOut, after.CalculationStatus).Should().Be((At(D0, "08:00"), At(D0, "08:06"), null));
        after.WorkingMinutes.Should().Be(6);
        (noWindow.LastOut, noWindow.WorkingMinutes).Should().Be((At(D0, "08:01"), 1), "khoảng chống trùng 0 = chỉ cần ra sau vào");
    }

    // ------------------------------------------------------------------ Log ngoài vùng

    [TaEngineFact]
    [GoldenCase("Z1")]
    public async Task Z1_OutOfZoneLog_MarksTheDayAsNeedingExplanation_NumbersUnchanged()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogAsync(employee, D0, "07:55", source: "Mobile", outOfZone: true);
        await f.LogAsync(employee, D0, "17:35");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(GoldenExpected.G1 with { Status = "NeedsExplanation", HasOutOfZoneLog = true }, f, "Z1");
    }

    [TaEngineFact]
    public async Task OutOfZoneFlag_CountsOnlyActiveLogsInsideTheDaysWindows_AndMissingLogStatusWins()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var voided = await f.NewEmployeeAsync();
        var outsideWindows = await f.NewEmployeeAsync();
        var oneSided = await f.NewEmployeeAsync();
        await f.LogsAsync(voided, D0, "07:55", "17:35");
        await f.LogAsync(voided, D0, "12:30", voided: true, source: "Mobile", outOfZone: true);
        await f.LogsAsync(outsideWindows, D0, "07:55", "17:35");
        await f.LogAsync(outsideWindows, D0, "05:00", source: "Mobile", outOfZone: true);
        await f.LogAsync(oneSided, D0, "08:00", source: "Mobile", outOfZone: true);

        (await f.CalculateDayAsync(voided, D0)).ShouldMatch(GoldenExpected.G1, f, "voided out-of-zone");
        (await f.CalculateDayAsync(outsideWindows, D0)).ShouldMatch(GoldenExpected.G1, f, "out-of-zone outside windows");
        // Cờ vẫn bật, nhưng trạng thái thiếu log đứng trước NeedsExplanation.
        (await f.CalculateDayAsync(oneSided, D0)).ShouldMatch(GoldenExpected.G4 with { HasOutOfZoneLog = true }, f, "one-sided out-of-zone");
    }

    // ------------------------------------------------------------------ Result set debug (tab gỡ lỗi của T16)

    [TaEngineFact]
    public async Task DebugMode_LogPairAndPeriodCalculation_ShowWindowsZoneFlagAndLateEarlyPerPeriod()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogAsync(employee, D0, "13:45", source: "Mobile", outOfZone: true);
        await f.LogAsync(employee, D0, "17:00");

        var debug = await f.CalculateAsync(new[] { employee }, D0, D0, debug: true);

        var pair = debug.DebugSets[0].Should().ContainSingle().Subject;
        new[] { pair["MinIn"], pair["MaxIn"], pair["MinOut"], pair["MaxOut"] }.Should().Equal(
            At(D0, "06:00"), At(D0, "14:00"), At(D0, "11:30"), At(D0, "23:30"));
        new[] { pair["ActualIn"], pair["ActualOut"], pair["IsValid"], pair["HasOutOfZoneLog"] }.Should().Equal(
            At(D0, "13:45"), At(D0, "17:00"), true, true);

        var periods = debug.DebugSets[1].ToDictionary(p => (int)p["PeriodSeq"]);
        ((int)periods[1]["LateMinutes"], (int)periods[1]["EarlyMinutes"]).Should().Be((240, 0), "cả buổi sáng vắng trước giờ vào");
        ((int)periods[3]["LateMinutes"], (int)periods[3]["EarlyMinutes"]).Should().Be((15, 30));
        ((int)periods[2]["LateMinutes"], (int)periods[4]["LateMinutes"]).Should().Be((0, 0), "nghỉ giữa ca và period OT không có trễ / sớm");
    }
}
