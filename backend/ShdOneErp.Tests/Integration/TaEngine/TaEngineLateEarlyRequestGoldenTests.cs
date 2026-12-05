using FluentAssertions;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Golden test của ticket T27 (migration 20261205_0168): đơn vào trễ / ra sớm ĐÃ DUYỆT cộng phút của đơn vào ngưỡng miễn trễ / sớm
/// của ngày (spec D4, ShiftAllowTimeRule). Giá trị G3 chép từ notes 12; các test không mang mã golden là test biên
/// (khoảng ngày của đơn, trạng thái, ra sớm, ngày không có quy tắc, cờ theo period, nhân viên khác).
/// </summary>
[Collection("SqlServer")]
public class TaEngineLateEarlyRequestGoldenTests
{
    /// <summary>Log 08:12 / 17:30 trên ca HC (quy tắc LE_10): trễ thực tế 12 phút, phút vắng không bao giờ được cộng vào giờ làm.</summary>
    private static GoldenExpected Late12 => new()
    {
        FirstIn = "08:12", LastOut = "17:30",
        Required = 480, RawLog = 558, Working = 468, NonOt = 468, Absent = 12,
        RealLate = 12,
    };

    [TaEngineFact]
    [GoldenCase("G3")]
    public async Task G3_Late12_WithApprovedLateIn30_CalculatedLateIs0_RealLateStays12()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LateEarlyRequestAsync(employee, D0, D0, lateInMinutes: 30, earlyOutMinutes: 0);
        await f.LogsAsync(employee, D0, "08:12", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        // Ngưỡng = 10 (quy tắc) + 30 (đơn) = 40 ≥ 12 ⇒ trễ sau miễn 0; châm chước 12 phút trả về tử số công ⇒ đủ công.
        day.ShouldMatch(Late12 with { CalcLate = 0, TotalForCard = 480, WorkingCard = 1.00m, AbsentCard = 0m, RecognizedCard = 1.000m }, f, "G3");
    }

    [TaEngineFact]
    public async Task G3_NotApprovedYet_RequestIsIgnored_OnlyTheRuleAllowanceApplies()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LateEarlyRequestAsync(employee, D0, D0, lateInMinutes: 30, earlyOutMinutes: 0, status: "Submitted");
        await f.LogsAsync(employee, D0, "08:12", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        // notes 12 G3: "A Submitted request must leave CalcLate 2, card (468+10)/480 = 0.9958 → 1.00, Absent card 0.004".
        day.ShouldMatch(Late12 with { CalcLate = 2, TotalForCard = 478, WorkingCard = 1.00m, AbsentCard = 0.004m, RecognizedCard = 1.000m }, f, "G3 submitted");
    }

    [TaEngineFact]
    public async Task RequestThatIsNotApproved_NeverExtendsTheAllowance()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        foreach (var status in new[] { "Draft", "Rejected", "Cancelled" })
        {
            var employee = await f.NewEmployeeAsync();
            await f.LateEarlyRequestAsync(employee, D0, D0, lateInMinutes: 30, earlyOutMinutes: 0, status: status);
            await f.LogsAsync(employee, D0, "08:12", "17:30");

            var day = await f.CalculateDayAsync(employee, D0);

            (day.RealLateMinutes, day.CalculatedLateMinutes).Should().Be((12, 2), $"đơn {status} không có hiệu lực");
        }
    }

    [TaEngineFact]
    public async Task Allowance_AppliesOnlyInsideTheRequestDateRange_BothEdgesIncluded()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        // D0 = thứ Hai. Đơn phủ thứ Ba → thứ Tư; thứ Hai và thứ Năm nằm ngoài.
        await f.LateEarlyRequestAsync(employee, D0.AddDays(1), D0.AddDays(2), lateInMinutes: 30, earlyOutMinutes: 0);
        for (var i = 0; i < 4; i++) await f.LogsAsync(employee, D0.AddDays(i), "08:12", "17:30");

        var days = (await f.CalculateAsync(new[] { employee }, D0, D0.AddDays(3))).Days
            .ToDictionary(d => DateOnly.FromDateTime(d.WorkDate), d => d.CalculatedLateMinutes);

        days[D0].Should().Be(2, "ngày trước FromDate: chỉ ngưỡng của quy tắc");
        days[D0.AddDays(1)].Should().Be(0, "FromDate nằm trong đơn");
        days[D0.AddDays(2)].Should().Be(0, "ToDate nằm trong đơn");
        days[D0.AddDays(3)].Should().Be(2, "ngày sau ToDate: chỉ ngưỡng của quy tắc");
    }

    [TaEngineFact]
    public async Task EarlyOutMinutes_ExtendTheEarlyAllowance_AndNotTheLateOne()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LateEarlyRequestAsync(employee, D0, D0, lateInMinutes: 0, earlyOutMinutes: 5);
        await f.LogsAsync(employee, D0, "08:12", "17:10");

        var day = await f.CalculateDayAsync(employee, D0);

        // Sớm 20: ngưỡng 10 + 5 = 15 ⇒ 5. Trễ 12: đơn không có phút trễ ⇒ chỉ ngưỡng 10 ⇒ 2.
        (day.RealEarlyMinutes, day.CalculatedEarlyMinutes).Should().Be((20, 5));
        (day.RealLateMinutes, day.CalculatedLateMinutes).Should().Be((12, 2));
        day.AbsentMinutes.Should().Be(32, "đơn không bao giờ giảm phút vắng");
    }

    [TaEngineFact]
    public async Task DayWithoutLateEarlyRule_ApprovedRequestAloneGivesTheAllowance()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExecAsync("UPDATE [dbo].[Ta_Shifts] SET [LateEarlyRuleId] = NULL WHERE [Id] = @Id", new { Id = f.Shifts["HC"] });
        await f.LateEarlyRequestAsync(employee, D0, D0, lateInMinutes: 10, earlyOutMinutes: 0);
        await f.LogsAsync(employee, D0, "08:12", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        (day.RealLateMinutes, day.CalculatedLateMinutes).Should().Be((12, 2), "không quy tắc: ngưỡng = phút của đơn, trừ một lần theo ngày");
    }

    [TaEngineFact]
    public async Task PerPeriodRule_RequestMinutesAreAddedToTheAllowanceOfEachPeriod()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", lateEarlyRule: "LE_10P");
        await f.LateEarlyRequestAsync(employee, D0, D0, lateInMinutes: 5, earlyOutMinutes: 0);
        await f.LogsAsync(employee, D0, "13:45", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        // LE2 không đơn: (240 − 10) + (15 − 10) = 235. Đơn 5 phút: (240 − 15) + (15 − 15) = 225.
        (day.RealLateMinutes, day.CalculatedLateMinutes).Should().Be((255, 225));
    }

    [TaEngineFact]
    public async Task AnotherEmployeesApprovedRequest_DoesNotApply()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var colleague = await f.NewEmployeeAsync();
        await f.LateEarlyRequestAsync(colleague, D0, D0, lateInMinutes: 30, earlyOutMinutes: 0);
        await f.LogsAsync(employee, D0, "08:12", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.CalculatedLateMinutes.Should().Be(2);
    }

    [TaEngineFact]
    public async Task Holiday_ApprovedRequestChangesNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LateEarlyRequestAsync(employee, Holiday, Holiday, lateInMinutes: 30, earlyOutMinutes: 30);
        await f.LogsAsync(employee, Holiday, "08:12", "17:30");

        var day = await f.CalculateDayAsync(employee, Holiday);

        // Ngày lễ không có đoạn vắng nên không có trễ / sớm (A17); đơn không đổi điều đó.
        (day.RealLateMinutes, day.CalculatedLateMinutes, day.RealEarlyMinutes, day.CalculatedEarlyMinutes).Should().Be((0, 0, 0, 0));
    }
}
