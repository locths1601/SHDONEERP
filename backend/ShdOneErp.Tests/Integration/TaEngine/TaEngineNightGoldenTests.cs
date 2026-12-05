using FluentAssertions;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Golden test của ticket T14 (migration 20261205_0131): ca qua đêm và phút đêm.
/// Giá trị mong đợi chép từ notes 12 (G14, N2); các test không mang mã golden là test biên.
/// </summary>
[Collection("SqlServer")]
public class TaEngineNightGoldenTests
{
    private static readonly DateOnly D1 = D0.AddDays(1);

    /// <summary>G14 — ca NIGHT 22:00–06:00 (offset 1320–1800), log 02/03 21:55 và 03/03 06:05: một dòng ở ngày bắt đầu ca.</summary>
    private static GoldenExpected G14 => new()
    {
        Pattern = "D_NIGHT", Shift = "NIGHT",
        FirstIn = "2099-03-02 21:55", LastOut = "2099-03-03 06:05",
        Required = 480, RawLog = 480, Working = 480, NonOt = 480, TotalForCard = 480,
        Night = 480, NightNonOt = 480,
        WorkingCard = 1.00m, RecognizedCard = 1.000m,
    };

    private static async Task<Guid> NightWorkerAsync(TaGoldenFixture f, string outTime = "2099-03-03 06:05")
    {
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_NIGHT");
        await f.LogsAsync(employee, D0, "21:55", outTime);
        return employee;
    }

    private static Task SetNightWindowAsync(TaGoldenFixture f, int start, int end)
        => f.ExecAsync("UPDATE [dbo].[Ta_LegalEntitySettings] SET [NightStartMinutes] = @Start, [NightEndMinutes] = @End WHERE [LegalEntityId] = @Le",
            new { Start = start, End = end, Le = f.LegalEntityId });

    // ------------------------------------------------------------------ Golden

    [TaEngineFact]
    [GoldenCase("G14")]
    public async Task G14_OvernightShift_IsOneRowOnTheStartDate_AllNight()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await NightWorkerAsync(f);

        // Chỉ tính D0: ngày 03/03 (ca HC) có cửa sổ vào [06:00, 14:00] cũng chứa log 06:05 (một log thuộc hai ngày công — A26).
        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(G14, f, "G14");
    }

    [TaEngineFact]
    [GoldenCase("N2")]
    public async Task N2_OvernightShift_Leaving30MinutesEarly_IsEarlyAndLessNight()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await NightWorkerAsync(f, outTime: "2099-03-03 05:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(G14 with
        {
            LastOut = "2099-03-03 05:30",
            RawLog = 450, Working = 450, NonOt = 450, Absent = 30, TotalForCard = 460,
            Night = 450, NightNonOt = 450,
            RealEarly = 30, CalcEarly = 20,
            WorkingCard = 0.96m, AbsentCard = 0.042m, RecognizedCard = 0.960m,
        }, f, "N2");
    }

    // ------------------------------------------------------------------ Log sau nửa đêm thuộc ca của hôm trước

    [TaEngineFact]
    public async Task LogsAfterMidnight_PairWithThePreviousDaysShift_NotTheNextDays()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_NIGHT");
        await f.OverrideAsync(employee, D1, "D_NIGHT");
        await f.LogsAsync(employee, D0, "21:55", "2099-03-03 06:05", "2099-03-03 21:58", "2099-03-04 06:02");

        var result = await f.CalculateAsync(new[] { employee }, D0, D1);

        result.Days.Should().HaveCount(2, "mỗi ca qua đêm là đúng một dòng, ở ngày bắt đầu ca");
        result.Days[0].ShouldMatch(G14, f, "ca đêm D0");
        result.Days[1].ShouldMatch(G14 with { FirstIn = "2099-03-03 21:58", LastOut = "2099-03-04 06:02" }, f, "ca đêm D1");
    }

    [TaEngineFact]
    public async Task OvernightShift_FollowedByADayOff_KeepsItsMorningLogs_AndTheDayOffStaysEmpty()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await NightWorkerAsync(f);
        await f.OverrideAsync(employee, D1, "D_OFF");

        var result = await f.CalculateAsync(new[] { employee }, D0, D1);

        result.Days.Should().HaveCount(2);
        result.Days[0].ShouldMatch(G14, f, "ca đêm D0");
        result.Days[1].ShouldMatch(GoldenExpected.OffDay, f, "ngày nghỉ D1");
    }

    // ------------------------------------------------------------------ Khung giờ đêm theo pháp nhân (D7)

    [TaEngineFact]
    public async Task NightWindow_IsReadFromTheLegalEntitySetting()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await SetNightWindowAsync(f, 1380, 300);   // 23:00–05:00
        var employee = await NightWorkerAsync(f);

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(G14 with { Night = 360, NightNonOt = 360 }, f, "khung 23:00–05:00");
    }

    [TaEngineFact]
    public async Task NightWindow_NotCrossingMidnight_IsAlsoHonoured()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await SetNightWindowAsync(f, 0, 300);   // 00:00–05:00
        var employee = await NightWorkerAsync(f);

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(G14 with { Night = 300, NightNonOt = 300 }, f, "khung 00:00–05:00");
    }

    [TaEngineFact]
    public async Task NightWindow_WithoutALegalEntitySetting_Defaults22To06()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.ExecAsync("DELETE FROM [dbo].[Ta_LegalEntitySettings] WHERE [LegalEntityId] = @Le", new { Le = f.LegalEntityId });
        var employee = await NightWorkerAsync(f);

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(G14, f, "không có thiết lập pháp nhân");
    }

    // ------------------------------------------------------------------ Ca ngày

    [TaEngineFact]
    public async Task DayShift_KeepsNightZero()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(GoldenExpected.G1, f, "ca ngày G1");
    }

    [TaEngineFact]
    public async Task DayShift_OverlappingAnEveningNightWindow_CountsOnlyTheWorkedOverlap()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await SetNightWindowAsync(f, 1020, 360);   // 17:00–06:00
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");

        var day = await f.CalculateDayAsync(employee, D0);

        // Chỉ 17:00–17:30 của period chiều là giờ làm; 17:30–17:35 nằm trong period OT không có đơn nên không phải giờ làm (A1).
        day.ShouldMatch(GoldenExpected.G1 with { Night = 30, NightNonOt = 30 }, f, "khung 17:00–06:00");
    }

    [TaEngineFact]
    public async Task EarlyMorningShift_CountsTheNightWindowThatStartedTheEveningBefore()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await f.ShiftAsync("EARLY", 1m, null, new GoldenPeriod(1, 240, 720, true, true, true));   // 04:00–12:00
        await f.PatternAsync("D_EARLY", "EARLY", required: true);
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_EARLY");
        await f.LogsAsync(employee, D0, "04:00", "12:00");

        var day = await f.CalculateDayAsync(employee, D0);

        // Khung đêm neo ở D0 − 1 (01/03 22:00 → 02/03 06:00) phủ 04:00–06:00.
        day.ShouldMatch(new GoldenExpected
        {
            Pattern = "D_EARLY", Shift = "EARLY", FirstIn = "04:00", LastOut = "12:00",
            Required = 480, RawLog = 480, Working = 480, NonOt = 480, TotalForCard = 480,
            Night = 120, NightNonOt = 120,
            WorkingCard = 1.00m, RecognizedCard = 1.000m,
        }, f, "ca sáng sớm");
    }

    // ------------------------------------------------------------------ Miễn chấm công trên ca đêm

    [TaEngineFact]
    public async Task ExemptEmployee_OnTheNightShift_GetsTheFullNightOfTheSyntheticPresence()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExemptProfileAsync(employee);
        await f.OverrideAsync(employee, D0, "D_NIGHT");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            Pattern = "D_NIGHT", Shift = "NIGHT",
            Required = 480, Working = 480, NonOt = 480, TotalForCard = 480,
            Night = 480, NightNonOt = 480,
            WorkingCard = 1.00m, RecognizedCard = 1.000m,
            Status = "Exempt",
        }, f, "miễn chấm công, ca đêm");
    }
}
