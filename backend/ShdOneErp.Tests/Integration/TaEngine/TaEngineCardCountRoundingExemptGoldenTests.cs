using FluentAssertions;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Golden test của ticket T13 (migration 20261205_0127): chế độ quy công, làm tròn giờ làm, miễn chấm công.
/// Giá trị mong đợi chép từ notes 12 (§6 ma trận C-* × Sa–Se, R1–R3, X1); các test không mang mã golden là test biên.
/// </summary>
[Collection("SqlServer")]
public class TaEngineCardCountRoundingExemptGoldenTests
{
    /// <summary>Năm kịch bản của notes 12 §6 trên ca HC, LE_10: phút KHÔNG phụ thuộc chế độ quy công.</summary>
    private static readonly (string Id, string[] Logs, GoldenExpected Minutes)[] Scenarios =
    {
        ("Sa", new[] { "08:15", "17:30" }, new GoldenExpected
        {
            FirstIn = "08:15", LastOut = "17:30", Required = 480, RawLog = 555, Working = 465, NonOt = 465, Absent = 15,
            RealLate = 15, CalcLate = 5, TotalForCard = 475,
        }),
        ("Sb", new[] { "08:00", "15:30" }, new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "15:30", Required = 480, RawLog = 450, Working = 360, NonOt = 360, Absent = 120,
            RealEarly = 120, CalcEarly = 110, TotalForCard = 370,
        }),
        ("Sc", new[] { "08:00", "12:00" }, new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "12:00", Required = 480, RawLog = 240, Working = 240, NonOt = 240, Absent = 240,
            RealEarly = 240, CalcEarly = 230, TotalForCard = 250,
        }),
        ("Sd", new[] { "08:00", "11:30" }, new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "11:30", Required = 480, RawLog = 210, Working = 210, NonOt = 210, Absent = 270,
            RealEarly = 270, CalcEarly = 260, TotalForCard = 220,
        }),
        ("Se", Array.Empty<string>(), new GoldenExpected { Required = 480, Absent = 480 }),
    };

    /// <summary>Một dòng của ma trận notes 12 §6: cùng năm kịch bản, quy tắc chung thay qua đổi ca theo ngày.</summary>
    private static async Task AssertModeRowAsync(string caseId, string generalRule, params (decimal Working, decimal Absent)[] cards)
    {
        cards.Should().HaveCount(Scenarios.Length);
        await using var f = await TaGoldenFixture.CreateAsync();
        for (var i = 0; i < Scenarios.Length; i++)
        {
            var (id, logs, minutes) = Scenarios[i];
            var employee = await f.NewEmployeeAsync();
            await f.OverrideAsync(employee, D0, "D_HC", generalRule: generalRule);
            await f.LogsAsync(employee, D0, logs);

            var day = await f.CalculateDayAsync(employee, D0);

            day.ShouldMatch(minutes with { WorkingCard = cards[i].Working, AbsentCard = cards[i].Absent, RecognizedCard = cards[i].Working },
                f, $"{caseId}/{id}");
        }
    }

    // ------------------------------------------------------------------ Mọi chế độ quy công trên cùng năm đầu vào

    [TaEngineFact]
    [GoldenCase("C-RATIO/Sa", "C-RATIO/Sb", "C-RATIO/Sc", "C-RATIO/Sd", "C-RATIO/Se")]
    public Task CRatio_CardIsMinutesOverTheCardPeriods_AbsentKeepsTheLegacyFormula()
        => AssertModeRowAsync("C-RATIO", "GR_RATIO", (0.99m, 0.010m), (0.77m, 0.229m), (0.52m, 0.479m), (0.46m, 0.542m), (0m, 1.000m));

    [TaEngineFact]
    [GoldenCase("C-HSF/Sa", "C-HSF/Sb", "C-HSF/Sc", "C-HSF/Sd", "C-HSF/Se")]
    public Task CHalfStepFloor_IsRatioFlooredToHalfCards()
        => AssertModeRowAsync("C-HSF", "GR_HS_FLOOR", (0.50m, 0.500m), (0.50m, 0.500m), (0.50m, 0.500m), (0m, 1.000m), (0m, 1.000m));

    [TaEngineFact]
    [GoldenCase("C-HSR/Sa", "C-HSR/Sb", "C-HSR/Sc", "C-HSR/Sd", "C-HSR/Se")]
    public Task CHalfStepRound_IsRatioRoundedToTheNearestHalfCard()
        => AssertModeRowAsync("C-HSR", "GR_HS_ROUND", (1.00m, 0m), (1.00m, 0m), (0.50m, 0.500m), (0.50m, 0.500m), (0m, 1.000m));

    [TaEngineFact]
    [GoldenCase("C-TH/Sa", "C-TH/Sb", "C-TH/Sc", "C-TH/Sd", "C-TH/Se")]
    public Task CThreshold_ReadsTheHighestStepReachedByTheCardCountMinutes()
        => AssertModeRowAsync("C-TH", "GR_TH", (1.00m, 0m), (0.50m, 0.500m), (0.50m, 0.500m), (0m, 1.000m), (0m, 1.000m));

    [TaEngineFact]
    [GoldenCase("C-PF/Sa", "C-PF/Sb", "C-PF/Sc", "C-PF/Sd", "C-PF/Se")]
    public Task CPresenceFixed_AValidPairOnANormalPeriodGivesTheWholeShiftCard()
        => AssertModeRowAsync("C-PF", "GR_PF", (1.00m, 0m), (1.00m, 0m), (1.00m, 0m), (1.00m, 0m), (0m, 1.000m));

    // ------------------------------------------------------------------ Biên của các chế độ

    [TaEngineFact]
    public async Task Threshold_StepBoundaryIsInclusive_AndCountsTheGraceMinutes()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var onTheStep = await f.NewEmployeeAsync();
        var oneShort = await f.NewEmployeeAsync();
        foreach (var employee in new[] { onTheStep, oneShort })
            await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_TH");
        // 08:00 → 16:20: làm 410, sớm 70, châm chước 10 → phút quy công 420 = đúng bậc 1 công.
        await f.LogsAsync(onTheStep, D0, "08:00", "16:20");
        await f.LogsAsync(oneShort, D0, "08:00", "16:19");

        var reached = await f.CalculateDayAsync(onTheStep, D0);
        var missed = await f.CalculateDayAsync(oneShort, D0);

        (reached.TotalMinutesForCardCount, reached.WorkingCardCount, reached.AbsentCardCount).Should().Be((420, 1.00m, 0m));
        (missed.TotalMinutesForCardCount, missed.WorkingCardCount, missed.AbsentCardCount).Should().Be((419, 0.50m, 0.500m));
    }

    [TaEngineFact]
    public async Task EveryMode_IsCappedByTheShiftCardCount()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.GeneralRuleAsync("GR_TH_BIG", 0, 1, 2, 1, false, 0, 0, 2, "Threshold", thresholds: "[{\"minMinutes\":200,\"cardCount\":1}]");
        var cards = new Dictionary<string, decimal>();
        foreach (var rule in new[] { "GR_RATIO", "GR_HS_ROUND", "GR_TH_BIG", "GR_PF" })
        {
            var employee = await f.NewEmployeeAsync();
            await f.OverrideAsync(employee, D0, "D_HC_SANG", generalRule: rule);   // ca nửa ngày: công của ca 0,5
            await f.LogsAsync(employee, D0, "08:00", "12:00");
            var day = await f.CalculateDayAsync(employee, D0);
            cards[rule] = day.WorkingCardCount;
            day.AbsentCardCount.Should().Be(0m, rule);
        }

        cards.Values.Should().AllBeEquivalentTo(0.50m, "bậc 1 công của bảng ngưỡng cũng không vượt công của ca");
    }

    [TaEngineFact]
    public async Task HalfCardFlagOnARatioRule_RoundsToHalfCards_LikeTheHalfStepMode()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.GeneralRuleAsync("GR_RATIO_HALF", 0, 1, 2, 1, true, 0, 0, 2, "Ratio");
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_RATIO_HALF");
        await f.LogsAsync(employee, D0, "08:00", "12:00");   // kịch bản Sc: 0,52 → 0,5

        var day = await f.CalculateDayAsync(employee, D0);

        (day.WorkingCardCount, day.AbsentCardCount, day.RecognizedCardCount).Should().Be((0.50m, 0.500m, 0.500m));
    }

    [TaEngineFact]
    public async Task PresenceFixed_NeedsAValidPair_OneSidedLogGivesNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_PF");
        await f.LogAsync(employee, D0, "08:00");

        var day = await f.CalculateDayAsync(employee, D0);

        (day.WorkingCardCount, day.AbsentCardCount, day.CalculationStatus).Should().Be((0m, 1.000m, "MissingOut"));
    }

    [TaEngineFact]
    public async Task PresenceFixed_PresenceOnlyOutsideTheNormalPeriods_GivesNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_PF");
        await f.LogsAsync(employee, D0, "12:10", "13:20");   // cặp hợp lệ nhưng chỉ nằm trong giờ nghỉ giữa ca

        var day = await f.CalculateDayAsync(employee, D0);

        (day.NonOtMinutes, day.WorkingCardCount, day.AbsentCardCount).Should().Be((0, 0m, 1.000m));
    }

    // ------------------------------------------------------------------ Làm tròn giờ làm (bước 30 phút)

    [TaEngineFact]
    [GoldenCase("R1")]
    public Task R1_Floor30_Changes_OnlyTheWorkingMinutes() => AssertRoundingAsync("R1", "GR_WR30F", 450);

    [TaEngineFact]
    [GoldenCase("R2")]
    public Task R2_Round30_HalfGoesUp() => AssertRoundingAsync("R2", "GR_WR30R", 480);

    [TaEngineFact]
    [GoldenCase("R3")]
    public Task R3_Ceiling30_IsCappedAtTheShiftTheoryMinutes() => AssertRoundingAsync("R3", "GR_WR30C", 480);

    private static async Task AssertRoundingAsync(string caseId, string generalRule, int roundedMinutes)
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: generalRule);
        await f.LogsAsync(employee, D0, "08:15", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        // Giống G2 trừ giờ làm: phút vắng, phút quy công, trễ và công không đổi — số lẻ của công áp sau cùng trên phút CHƯA làm tròn.
        day.ShouldMatch(Scenarios[0].Minutes with
        {
            Working = roundedMinutes, NonOt = roundedMinutes,
            WorkingCard = 0.99m, AbsentCard = 0.010m, RecognizedCard = 0.990m,
        }, f, caseId);
    }

    [TaEngineFact]
    public async Task Rounding_RoundsOnlyTheNormalMinutes_AndTheDebugSetShowsBeforeAndAfter()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_WR30F");
        await f.LogsAsync(employee, D0, "08:00", "15:40");   // làm 370 → xuống 360

        var result = await f.CalculateAsync(new[] { employee }, D0, D0, debug: true);

        var day = result.Days.Should().ContainSingle().Subject;
        (day.NonOtMinutes, day.WorkingMinutes, day.AbsentMinutes).Should().Be((360, 360, 110));
        var rounding = result.DebugSets[5].Should().ContainSingle().Subject;
        ((int)rounding["WorkNonOtMinutes"], (int)rounding["NonOtMinutes"], (int)rounding["WorkingMinutes"]).Should().Be((370, 360, 360));
    }

    // ------------------------------------------------------------------ Miễn chấm công (thiết kế engine A15)

    private static GoldenExpected ExemptFullDay => new()
    {
        Required = 480, Working = 480, NonOt = 480, TotalForCard = 480,
        WorkingCard = 1.00m, RecognizedCard = 1.000m,
        Status = "Exempt",
    };

    [TaEngineFact]
    [GoldenCase("X1")]
    public async Task X1_ExemptProfile_NoLog_FullCard_NoLateEarlyAbsent()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExemptProfileAsync(employee);

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(ExemptFullDay, f, "X1");
    }

    [TaEngineFact]
    public async Task ExemptShift_GivesTheSameFullCard_AndIgnoresWhateverWasPunched()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.ExecAsync("UPDATE [dbo].[Ta_Shifts] SET [IsAttendanceExempt] = 1 WHERE [Id] = @Id", new { Id = f.Shifts["HC"] });
        var noLog = await f.NewEmployeeAsync();
        var lateLog = await f.NewEmployeeAsync();
        await f.LogAsync(lateLog, D0, "09:30", source: "Mobile", outOfZone: true);

        (await f.CalculateDayAsync(noLog, D0)).ShouldMatch(ExemptFullDay, f, "exempt shift");
        (await f.CalculateDayAsync(lateLog, D0)).ShouldMatch(ExemptFullDay, f, "exempt shift, log ignored");
    }

    [TaEngineFact]
    public async Task ExemptProfile_WithEveryCardMode_StillGetsTheFullCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        foreach (var rule in new[] { "GR_HS_FLOOR", "GR_TH", "GR_PF", "GR_M05", "GR_WR30F" })
        {
            var employee = await f.NewEmployeeAsync();
            await f.ExemptProfileAsync(employee);
            await f.OverrideAsync(employee, D0, "D_HC", generalRule: rule);

            (await f.CalculateDayAsync(employee, D0)).ShouldMatch(ExemptFullDay, f, $"exempt + {rule}");
        }
    }

    [TaEngineFact]
    public async Task ExemptProfile_OnADayOffOrAnOptionalDay_EarnsNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var dayOff = await f.NewEmployeeAsync();
        var optional = await f.NewEmployeeAsync();
        await f.ExemptProfileAsync(dayOff);
        await f.ExemptProfileAsync(optional);
        await f.OverrideAsync(optional, Saturday, "D_HC_OPT");

        (await f.CalculateDayAsync(dayOff, Saturday)).ShouldMatch(GoldenExpected.OffDay, f, "exempt, day off");
        // Ca không bắt buộc: không có giờ làm giả, không công; trạng thái vẫn cho biết ngày này không đọc log.
        (await f.CalculateDayAsync(optional, Saturday)).ShouldMatch(
            new GoldenExpected { Pattern = "D_HC_OPT", ShiftCardCount = 0m, Status = "Exempt" }, f, "exempt, optional day");
    }

    [TaEngineFact]
    public async Task DebugMode_ExemptDay_ShowsTheSyntheticPair_WithoutALogWindow()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExemptProfileAsync(employee);

        var debug = await f.CalculateAsync(new[] { employee }, D0, D0, debug: true);

        var pair = debug.DebugSets[0].Should().ContainSingle().Subject;
        new[] { pair["ActualIn"], pair["ActualOut"], pair["IsValid"], pair["IsSynthetic"] }.Should().Equal(
            At(D0, "08:00"), At(D0, "17:30"), true, true);
        pair["MinIn"].Should().BeNull("ngày miễn chấm công không có cửa sổ log");
    }
}
