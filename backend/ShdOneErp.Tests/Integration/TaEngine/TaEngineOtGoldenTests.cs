using Dapper;
using FluentAssertions;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Golden test của ticket T25 (migration 20261205_0157): OT trên bảng công = đăng ký ∩ log ∩ period được OT, chia mức theo
/// bộ hệ số OT của ca, phút thực tế (sau làm tròn block) và phút được duyệt (sau ngưỡng tối thiểu).
/// Giá trị mong đợi chép từ notes 12 (G8, G9, G10, G15, G15b, G15c, G20, H6, N3, OTB1–OTB3, OTA, OTC, OTD); các test không
/// mang mã golden là test biên. Quyết định của chủ sản phẩm (wiki ta-business-decisions):
///   - A1: thời gian trong period OT không có OT được duyệt KHÔNG là giờ làm.
///   - Q-HOL-1 / A5: làm ngày lễ chỉ được trả qua OT đã duyệt ở mức ngày lễ; công lễ giữ nguyên.
///   - Q-COMP-1 / A4: OT nghỉ bù không nằm ở mức trả tiền nào; dòng result set 2 mang mức + hệ số nó đáng ra có (T26 quy đổi
///     90 phút × 150 % = 135). Notes 12 / spec §10 còn ghi +90 cho G9: wiki thắng.
/// </summary>
[Collection("SqlServer")]
public class TaEngineOtGoldenTests
{
    /// <summary>G8 — đơn OT 17:30–19:30 (trả tiền), log 08:00 / 19:00: OT = 17:30–19:00 = 90 ở mức 1.</summary>
    private static GoldenExpected G8 => GoldenExpected.G1 with
    {
        FirstIn = "08:00", LastOut = "19:00",
        RawLog = 660, Working = 570,
        OtReal = 90, OtApproved = 90, Ot = new Dictionary<int, int> { [1] = 90 },
    };

    /// <summary>H1 — ngày lễ có ca HC (khối dùng chung với T15).</summary>
    private static GoldenExpected HolidayBase => new()
    {
        DayType = "Holiday", HolidayName = "Lễ thử",
        Required = 480,
        HolidayCard = 1.000m, RecognizedCard = 1.000m,
    };

    private static void ShouldBeOneOtRow(GoldenEngineResult result, Guid? requestId, string compensation, int periodSeq, int? otIndex,
        decimal? rate, int raw, int real, int approved)
    {
        var row = result.OtRows.Should().ContainSingle().Subject;
        (row.OtRequestId, row.Compensation, row.PeriodSeq, row.OtIndex, row.RatePercent, row.RawMinutes, row.RealMinutes, row.ApprovedMinutes)
            .Should().Be((requestId, compensation, periodSeq, otIndex, rate, raw, real, approved));
    }

    // ------------------------------------------------------------------ Golden: ngày thường

    [TaEngineFact]
    [GoldenCase("G8")]
    public async Task G8_ApprovedOtRequest_CountsRegisteredTimesLogTimesOtPeriod_InLevel1()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var request = await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30");
        await f.LogsAsync(employee, D0, "08:00", "19:00");
        var submitted = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(submitted, D0, "17:30", "19:30", status: "Submitted");
        await f.LogsAsync(submitted, D0, "08:00", "19:00");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        result.Days.Single().ShouldMatch(G8, f, "G8");
        ShouldBeOneOtRow(result, request, "Pay", 4, 1, 150m, 90, 90, 90);
        // Đơn chưa duyệt: không OT, giờ trong period OT không là giờ làm (A1).
        (await f.CalculateDayAsync(submitted, D0))
            .ShouldMatch(G8 with { Working = 480, OtReal = 0, OtApproved = 0, Ot = new Dictionary<int, int>() }, f, "G8 đơn Submitted");
    }

    [TaEngineFact]
    [GoldenCase("G9")]
    public async Task G9_CompOffOt_IsInNoPayableLevel_AndReportsTheLevelAndRateItWouldHaveHad()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var request = await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30", compensation: "CompOff");
        await f.LogsAsync(employee, D0, "08:00", "19:00");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        result.Days.Single().ShouldMatch(G8 with { Ot = new Dictionary<int, int>(), OtCompOff = 90 }, f, "G9");
        // Mức 1, hệ số 150 %: T26 ghi sổ nghỉ bù 90 × 150 % = +135 (Q-COMP-1 / A4).
        ShouldBeOneOtRow(result, request, "CompOff", 4, 1, 150m, 90, 90, 90);
    }

    [TaEngineFact]
    [GoldenCase("G15")]
    public async Task G15_LunchDeclaredAsAnOtPeriod_CountsWithACenterByHourRequest()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC_LUNCH");
        var request = await f.OtByHourAsync(employee, D0, center: 1.5m);
        await f.LogsAsync(employee, D0, "08:00", "17:30");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        result.Days.Single().ShouldMatch(GoldenExpected.G1 with
        {
            Pattern = "D_HC_LUNCH", Shift = "HC_LUNCH",
            FirstIn = "08:00", LastOut = "17:30", RawLog = 570, Working = 570,
            OtReal = 90, OtApproved = 90, Ot = new Dictionary<int, int> { [1] = 90 },
        }, f, "G15");
        ShouldBeOneOtRow(result, request, "Pay", 2, 1, 150m, 90, 90, 90);
    }

    [TaEngineFact]
    [GoldenCase("G15b")]
    public async Task G15b_LunchDeclaredAsAnOtPeriod_WithoutARequest_IsNotWorkingTime()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC_LUNCH");
        await f.LogsAsync(employee, D0, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(GoldenExpected.G1 with
        {
            Pattern = "D_HC_LUNCH", Shift = "HC_LUNCH", FirstIn = "08:00", LastOut = "17:30", RawLog = 570, Working = 480,
        }, f, "G15b");
    }

    [TaEngineFact]
    [GoldenCase("G15c")]
    public async Task G15c_OtRequestOnALunchBreak_EarnsNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(employee, D0, "12:00", "13:30");
        await f.LogsAsync(employee, D0, "08:00", "17:30");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        result.Days.Single().ShouldMatch(GoldenExpected.G1 with { FirstIn = "08:00", LastOut = "17:30", RawLog = 570 }, f, "G15c");
        result.OtRows.Should().BeEmpty();
    }

    [TaEngineFact]
    [GoldenCase("G20")]
    public async Task G20_OtLevel9_IsStoredInLevel9_AndTotalOtIsTheSumOfTheTenLevels()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC_OT9");
        var request = await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30");
        await f.LogsAsync(employee, D0, "08:00", "19:30");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        // ShouldMatch cũng kiểm bất biến OtApproved = Ot1 + … + Ot10 + OtCompOff.
        result.Days.Single().ShouldMatch(GoldenExpected.G1 with
        {
            Pattern = "D_HC_OT9", Shift = "HC_OT9",
            FirstIn = "08:00", LastOut = "19:30", RawLog = 690, Working = 600,
            OtReal = 120, OtApproved = 120, Ot = new Dictionary<int, int> { [9] = 120 },
        }, f, "G20");
        ShouldBeOneOtRow(result, request, "Pay", 4, 9, 150m, 120, 120, 120);
    }

    [TaEngineFact]
    [GoldenCase("N3")]
    public async Task N3_WorkdayOtIntoTheNight_StaysInThePeriodsOwnLevel_WithNoNightSplit()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC_LATE");
        await f.OtTimeRangeAsync(employee, D0, "17:30", "23:30");
        await f.LogsAsync(employee, D0, "08:00", "23:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(GoldenExpected.G1 with
        {
            Pattern = "D_HC_LATE", Shift = "HC_LATE",
            FirstIn = "08:00", LastOut = "23:30", RawLog = 930, Working = 840, Night = 90,
            OtReal = 360, OtApproved = 360, Ot = new Dictionary<int, int> { [1] = 360 },
        }, f, "N3");
    }

    // ------------------------------------------------------------------ Golden: ngày lễ, ngày không bắt buộc

    [TaEngineFact]
    [GoldenCase("G10-ot")]
    public async Task G10_HolidayWorkWithApprovedOt_LandsInTheHolidayLevel_AndTheHolidayCardStaysWhole()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(employee, Holiday, "08:00", "19:30");
        await f.LogsAsync(employee, Holiday, "07:55", "19:35");

        var result = await f.CalculateAsync(new[] { employee }, Holiday, Holiday);

        result.Days.Single().ShouldMatch(HolidayBase with
        {
            FirstIn = "07:55", LastOut = "19:35", RawLog = 695, Working = 600, NonOt = 480,
            OtReal = 600, OtApproved = 600, Ot = new Dictionary<int, int> { [3] = 600 },
        }, f, "G10-ot");
        // Mỗi period làm việc một dòng ở mức 3 (Holiday, ngày) hệ số 300 %; nghỉ trưa không có OT.
        result.OtRows.Select(o => (o.PeriodSeq, o.OtIndex, o.RatePercent, o.ApprovedMinutes))
            .Should().BeEquivalentTo(new[] { (1, (int?)3, (decimal?)300m, 240), (3, (int?)3, (decimal?)300m, 240), (4, (int?)3, (decimal?)300m, 120) });
    }

    [TaEngineFact]
    [GoldenCase("H6")]
    public async Task H6_HolidayOtRunningIntoTheNight_SplitsIntoTheHolidayDayAndNightLevels()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Holiday, "D_HC_LATE");
        var request = await f.OtTimeRangeAsync(employee, Holiday, "17:30", "23:30");
        await f.LogsAsync(employee, Holiday, "08:00", "23:30");

        var result = await f.CalculateAsync(new[] { employee }, Holiday, Holiday);

        result.Days.Single().ShouldMatch(HolidayBase with
        {
            Pattern = "D_HC_LATE", Shift = "HC_LATE",
            FirstIn = "08:00", LastOut = "23:30", RawLog = 930, Working = 840, NonOt = 480, Night = 90,
            OtReal = 360, OtApproved = 360, Ot = new Dictionary<int, int> { [3] = 270, [6] = 90 },
        }, f, "H6");
        result.OtRows.Select(o => (o.OtRequestId, o.PeriodSeq, o.OtIndex, o.RatePercent, o.ApprovedMinutes))
            .Should().BeEquivalentTo(new[] { ((Guid?)request, 4, (int?)3, (decimal?)300m, 270), ((Guid?)request, 4, (int?)6, (decimal?)390m, 90) });
    }

    [TaEngineFact]
    [GoldenCase("OTD")]
    public async Task OTD_OtOnAnOptionalDay_UsesTheWeekendDayLevel_AndEarnsNoCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Saturday, "D_HC_OPT");
        await f.OtTimeRangeAsync(employee, Saturday, "08:00", "12:00");
        await f.LogsAsync(employee, Saturday, "07:50", "12:05");

        var day = await f.CalculateDayAsync(employee, Saturday);

        day.ShouldMatch(new GoldenExpected
        {
            Pattern = "D_HC_OPT", ShiftCardCount = 0m,
            FirstIn = "07:50", LastOut = "12:05", RawLog = 245, Working = 240, NonOt = 240,
            OtReal = 240, OtApproved = 240, Ot = new Dictionary<int, int> { [2] = 240 },
        }, f, "OTD");
    }

    // ------------------------------------------------------------------ Golden: quy tắc OT chung, đơn theo giờ, tự duyệt

    [TaEngineFact]
    [GoldenCase("OTB1")]
    public async Task OTB1_BlockOf30Floored_AndAMinimumOf30_Approves30()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_OT30");
        var request = await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30");
        await f.LogsAsync(employee, D0, "08:00", "18:10");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        result.Days.Single().ShouldMatch(GoldenExpected.G1 with
        {
            FirstIn = "08:00", LastOut = "18:10", RawLog = 610, Working = 520,
            OtReal = 30, OtApproved = 30, Ot = new Dictionary<int, int> { [1] = 30 },
        }, f, "OTB1");
        ShouldBeOneOtRow(result, request, "Pay", 4, 1, 150m, 40, 30, 30);
    }

    [TaEngineFact]
    [GoldenCase("OTB2")]
    public async Task OTB2_LessThanOneBlock_IsNoOt()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_OT30");
        await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30");
        await f.LogsAsync(employee, D0, "08:00", "17:50");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(GoldenExpected.G1 with { FirstIn = "08:00", LastOut = "17:50", RawLog = 590, Working = 500 }, f, "OTB2");
    }

    [TaEngineFact]
    [GoldenCase("OTB3")]
    public async Task OTB3_BelowTheMinimum_IsRealButNotApproved()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_OTMIN60");
        var request = await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30");
        await f.LogsAsync(employee, D0, "08:00", "18:10");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        result.Days.Single().ShouldMatch(GoldenExpected.G1 with
        {
            FirstIn = "08:00", LastOut = "18:10", RawLog = 610, Working = 520, OtReal = 40, OtApproved = 0,
        }, f, "OTB3");
        ShouldBeOneOtRow(result, request, "Pay", 4, 1, 150m, 40, 40, 0);
    }

    [TaEngineFact]
    [GoldenCase("OTA")]
    public async Task OTA_ByHourAfter1_RegistersOneHourFromTheShiftEnd_AndBeforeOnAShiftWithoutAnEarlyOtPeriodGivesNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var after = await f.NewEmployeeAsync();
        await f.OtByHourAsync(after, D0, after: 1.0m);
        await f.LogsAsync(after, D0, "08:00", "19:00");
        var before = await f.NewEmployeeAsync();
        await f.OtByHourAsync(before, D0, before: 1.0m);
        await f.LogsAsync(before, D0, "07:00", "17:30");

        var result = await f.CalculateAsync(new[] { after, before }, D0, D0);

        result.Days.Single(d => d.EmployeeId == after).ShouldMatch(G8 with
        {
            Working = 540, OtReal = 60, OtApproved = 60, Ot = new Dictionary<int, int> { [1] = 60 },
        }, f, "OTA");
        result.Days.Single(d => d.EmployeeId == before)
            .ShouldMatch(GoldenExpected.G1 with { FirstIn = "07:00", LastOut = "17:30", RawLog = 570 }, f, "OTA trước ca");
    }

    [TaEngineFact]
    [GoldenCase("OTC")]
    public async Task OTC_AutoApprovedOtPeriod_NeedsNoRequest()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC_AUTO");
        await f.LogsAsync(employee, D0, "08:00", "19:00");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        result.Days.Single().ShouldMatch(G8 with { Pattern = "D_HC_AUTO", Shift = "HC_AUTO" }, f, "OTC");
        ShouldBeOneOtRow(result, null, "Pay", 4, 1, 150m, 90, 90, 90);
    }

    // ------------------------------------------------------------------ Biên

    [TaEngineFact]
    public async Task OnlyApprovedRequestsCount()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employees = new List<Guid>();
        foreach (var status in new[] { "Draft", "Submitted", "Rejected", "Cancelled" })
        {
            var employee = await f.NewEmployeeAsync();
            await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30", status: status);
            await f.LogsAsync(employee, D0, "08:00", "19:00");
            employees.Add(employee);
        }

        var result = await f.CalculateAsync(employees, D0, D0);

        result.Days.Should().HaveCount(4).And.OnlyContain(d => d.OtRealMinutes == 0 && d.OtApprovedMinutes == 0 && d.WorkingMinutes == 480);
        result.OtRows.Should().BeEmpty();
    }

    [TaEngineFact]
    public async Task OtOnADayWithoutAShift_YieldsZero_UntilHrAssignsAShift()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var noShift = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(noShift, Saturday, "08:00", "12:00");
        await f.LogsAsync(noShift, Saturday, "07:55", "12:05");
        var shiftAssigned = await f.NewEmployeeAsync();
        await f.OverrideAsync(shiftAssigned, Saturday, "D_HC_OPT");
        await f.OtTimeRangeAsync(shiftAssigned, Saturday, "08:00", "12:00");
        await f.LogsAsync(shiftAssigned, Saturday, "07:55", "12:05");

        var result = await f.CalculateAsync(new[] { noShift, shiftAssigned }, Saturday, Saturday);

        var off = result.Days.Single(d => d.EmployeeId == noShift);
        off.ShouldMatch(GoldenExpected.OffDay, f, "Q-OT-2 không ca");
        off.DebugNote.Should().Contain("OtIgnored_NoShift");
        result.Days.Single(d => d.EmployeeId == shiftAssigned).Ot2Minutes.Should().Be(240);
    }

    [TaEngineFact]
    public async Task AttendanceExemptEmployee_GetsNoOt_EvenWithAnApprovedRequest()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExemptProfileAsync(employee);
        // Cặp giả của ngày miễn chấm công phủ 08:00–17:30, tức là phủ cả period OT trưa của HC_LUNCH.
        await f.OverrideAsync(employee, D0, "D_HC_LUNCH");
        await f.OtByHourAsync(employee, D0, center: 1.5m);

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        var day = result.Days.Single();
        (day.WorkingMinutes, day.NonOtMinutes, day.OtRealMinutes, day.OtApprovedMinutes, day.Ot1Minutes, day.CalculationStatus)
            .Should().Be((480, 480, 0, 0, 0, "Exempt"));
        day.DebugNote.Should().Contain("OtIgnored_Exempt");
        result.OtRows.Should().BeEmpty();
    }

    [TaEngineFact]
    public async Task OverlappingApprovedRequests_CountEachMinuteOnce_TheOlderRequestKeepsTheOverlap()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var older = await f.OtTimeRangeAsync(employee, D0, "17:30", "19:00");
        var newer = await f.OtTimeRangeAsync(employee, D0, "18:00", "19:30", compensation: "CompOff");
        await f.ExecAsync("UPDATE [dbo].[Ta_OtRequests] SET [CreatedAtUtc] = '2099-01-01' WHERE [Id] = @Id; UPDATE [dbo].[Ta_OtRequests] SET [CreatedAtUtc] = '2099-01-02' WHERE [Id] = @Id2;",
            new { Id = older, Id2 = newer });
        await f.LogsAsync(employee, D0, "08:00", "19:30");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        var day = result.Days.Single();
        (day.WorkingMinutes, day.OtRealMinutes, day.OtApprovedMinutes, day.Ot1Minutes, day.OtCompOffMinutes).Should().Be((600, 120, 120, 90, 30));
        result.OtRows.Select(o => (o.OtRequestId, o.Compensation, o.ApprovedMinutes))
            .Should().BeEquivalentTo(new[] { ((Guid?)older, "Pay", 90), ((Guid?)newer, "CompOff", 30) });
    }

    [TaEngineFact]
    public async Task ARequestOnAnAutoApprovedPeriod_WinsOverTheAutoApproval()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC_AUTO");
        var request = await f.OtTimeRangeAsync(employee, D0, "17:30", "18:30", compensation: "CompOff");
        await f.LogsAsync(employee, D0, "08:00", "19:00");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        var day = result.Days.Single();
        (day.WorkingMinutes, day.OtApprovedMinutes, day.Ot1Minutes, day.OtCompOffMinutes).Should().Be((570, 90, 30, 60));
        result.OtRows.Select(o => (o.OtRequestId, o.Compensation, o.ApprovedMinutes))
            .Should().BeEquivalentTo(new[] { ((Guid?)request, "CompOff", 60), ((Guid?)null, "Pay", 30) });
    }

    [TaEngineFact]
    public async Task CeilingBlockRounding_IsCappedAtThePeriodLength()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.GeneralRuleAsync("GR_OT60C", 0, 1, 2, 1, false, 0, 60, 0, "Ratio");
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_OT60C");
        await f.OtTimeRangeAsync(employee, D0, "17:30", "20:00");
        await f.LogsAsync(employee, D0, "08:00", "19:50");

        var result = await f.CalculateAsync(new[] { employee }, D0, D0);

        // Thô 140 → làm tròn lên block 60 = 180 → chặn ở độ dài period OT 17:30–20:00 = 150.
        var row = result.OtRows.Should().ContainSingle().Subject;
        (row.RawMinutes, row.RealMinutes, row.ApprovedMinutes).Should().Be((140, 150, 150));
        result.Days.Single().Ot1Minutes.Should().Be(150);
    }

    [TaEngineFact]
    public async Task CenterByHourRequestLongerThanTheCenterPeriod_IsCappedAtItsEnd()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC_LUNCH");
        await f.OtByHourAsync(employee, D0, center: 3m);
        await f.LogsAsync(employee, D0, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        (day.WorkingMinutes, day.Ot1Minutes).Should().Be((570, 90));
    }

    [TaEngineFact]
    public async Task HolidayWorkOnAShiftWithoutAnOtScale_IsRealButNotApproved_AndNoted()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Holiday, "D_CTCT");
        await f.OtTimeRangeAsync(employee, Holiday, "08:00", "12:00");
        await f.LogsAsync(employee, Holiday, "08:00", "12:00");

        var result = await f.CalculateAsync(new[] { employee }, Holiday, Holiday);

        var day = result.Days.Single();
        (day.OtRealMinutes, day.OtApprovedMinutes, day.OtLevels.Sum(), day.HolidayCardCount).Should().Be((240, 0, 0, 1.000m));
        day.DebugNote.Should().Contain("OtScaleMissing");
        var row = result.OtRows.Should().ContainSingle().Subject;
        (row.OtIndex, row.RatePercent, row.ApprovedMinutes).Should().Be(((int?)null, (decimal?)null, 0));
    }

    [TaEngineFact]
    public async Task HolidayNightWithoutANightLine_FallsBackToTheHolidayDayLine()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var dayOnly = await f.OtScaleSetAsync("OT_DAYONLY", (3, "Holiday", false, 300));
        await f.ExecAsync("UPDATE [dbo].[Ta_Shifts] SET [OtScaleSetId] = @Set WHERE [Id] = @Shift", new { Set = dayOnly, Shift = f.Shifts["HC_LATE"] });
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Holiday, "D_HC_LATE");
        await f.OtTimeRangeAsync(employee, Holiday, "17:30", "23:30");
        await f.LogsAsync(employee, Holiday, "08:00", "23:30");

        var day = await f.CalculateDayAsync(employee, Holiday);

        (day.OtApprovedMinutes, day.Ot3Minutes, day.Ot6Minutes).Should().Be((360, 360, 0));
    }

    [TaEngineFact]
    public async Task NightWindowFromTheLegalEntitySetting_DrivesTheHolidayNightSplit()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.ExecAsync("UPDATE [dbo].[Ta_LegalEntitySettings] SET [NightStartMinutes] = 1380 WHERE [LegalEntityId] = @Le", new { Le = f.LegalEntityId });
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Holiday, "D_HC_LATE");
        await f.OtTimeRangeAsync(employee, Holiday, "17:30", "23:30");
        await f.LogsAsync(employee, Holiday, "08:00", "23:30");

        var day = await f.CalculateDayAsync(employee, Holiday);

        // Đêm từ 23:00: 17:30–23:00 = 330 ở mức lễ ngày, 23:00–23:30 = 30 ở mức lễ đêm.
        (day.Ot3Minutes, day.Ot6Minutes, day.NightMinutes).Should().Be((330, 30, 30));
    }

    [TaEngineFact]
    public async Task DebugOtCalculation_ShowsTheIntervalsWithLevelAndRate()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30");
        await f.LogsAsync(employee, D0, "08:00", "19:00");

        var debug = await f.CalculateAsync(new[] { employee }, D0, D0, debug: true);

        var ot = debug.DebugSets[4].Should().ContainSingle().Subject;
        (ot["FStart"], ot["FEnd"], ot["RawMinutes"], ot["Bucket"], ot["RatePercent"])
            .Should().Be((At(D0, "17:30"), At(D0, "19:00"), 90, (byte)1, 150m));
    }

    [TaEngineFact]
    public async Task OvernightShift_OtAfterMidnight_IsCountedOnTheShiftStartDate()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.ShiftAsync("NIGHT_OT", 1m, "OT_VN", new GoldenPeriod(1, 1320, 1800, true, true, true), new GoldenPeriod(2, 1800, 1920, true, false, false, 4));
        await f.PatternAsync("D_NIGHT_OT", "NIGHT_OT", required: true);
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_NIGHT_OT");
        await f.OtTimeRangeAsync(employee, D0, "06:00", "08:00");
        await f.ExecAsync("UPDATE [dbo].[Ta_OtRequests] SET [StartAt] = DATEADD(DAY, 1, [StartAt]), [EndAt] = DATEADD(DAY, 1, [EndAt]) WHERE [EmployeeId] = @Emp", new { Emp = employee });
        await f.LogAsync(employee, D0, "21:55");
        await f.LogAsync(employee, D0.AddDays(1), "07:30");

        var day = await f.CalculateDayAsync(employee, D0);

        // Period OT 06:00–08:00 ngày hôm sau, mức 4 của ca; log ra 07:30 → 90 phút.
        (day.OtApprovedMinutes, day.Ot4Minutes, day.WorkingMinutes).Should().Be((90, 90, 570));
    }
}
