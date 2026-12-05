using System.Globalization;
using System.Text.RegularExpressions;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

// ---------------------------------------------------------------------- Đầu vào giả lập (JSON camelCase của sp_Ta_Timecard_Simulate)

public sealed record SimPunch(int Minute, bool OutOfZone = false);
public sealed record SimLeave(Guid LeaveTypeId, string Unit, string? HalfDaySession = null, int? StartMinute = null, int? EndMinute = null);
public sealed record SimMission(string Unit, int? StartMinute, int? EndMinute, string? HalfDaySession = null);
public sealed record SimOt(string Mode, int? StartMinute = null, int? EndMinute = null, decimal? BeforeHours = null, decimal? CenterHours = null,
    decimal? AfterHours = null, string Compensation = "Pay");
public sealed record SimLateEarly(int LateInMinutes, int EarlyOutMinutes);
public sealed record SimInput(SimPunch[]? Punches = null, SimLeave[]? Leaves = null, SimMission[]? Missions = null, SimOt[]? Ots = null,
    SimLateEarly? LateEarly = null);

/// <summary>
/// Giả lập một ngày của ca đã lưu (migration 20261206_0178, spec 2026-12-05-ta-shift-copy-simulation §6.2).
/// Mỗi test parity dựng một nhân viên thật bằng fixture, tính công thật một ngày cùng loại, rồi giả lập cùng đầu vào trên ca
/// của ngày đó: mọi giá trị TÍNH được phải bằng nhau. Không so ngữ cảnh nhân viên (nhân viên, ngày, kỳ công, chi nhánh,
/// đơn vị, mẫu ngày) — giả lập không có nhân viên theo thiết kế. Giờ vào / ra so theo phút kể từ 00:00 của ngày công.
/// Lệch = bước điền bảng nguồn của giả lập sai; không sửa phase, không sửa kỳ vọng golden.
/// </summary>
[Collection("SqlServer")]
public class TaEngineSimulateParityTests
{
    private const string HolidaySimName = "Ngày lễ (giả lập)";

    /// <summary>"HH:mm" → phút từ 00:00 của ngày công; "+HH:mm" = hôm sau.</summary>
    private static int M(string time)
        => time.StartsWith('+') ? 1440 + M(time[1..]) : (int)TimeSpan.Parse(time, CultureInfo.InvariantCulture).TotalMinutes;

    private static SimPunch[] Punches(params string[] times) => times.Select(t => new SimPunch(M(t))).ToArray();

    // ------------------------------------------------------------------ Parity

    [TaEngineFact]
    public async Task Parity_FullDay_OnTime()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LogsAsync(e, D0, "07:55", "17:35");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("07:55", "17:35")));
    }

    [TaEngineFact]
    public async Task Parity_LateAndEarly()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LogsAsync(e, D0, "08:25", "16:40");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("08:25", "16:40")));
    }

    [TaEngineFact]
    public async Task Parity_MissingOutPunch()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LogsAsync(e, D0, "07:55");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("07:55")));
    }

    /// <summary>Review Focus 2, nửa còn thiếu: chỉ một lần chấm nằm trong cửa sổ ra (có ra, không có vào).</summary>
    [TaEngineFact]
    public async Task Parity_OutWithoutIn()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LogsAsync(e, D0, "17:35");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("17:35")));
    }

    [TaEngineFact]
    public async Task Parity_LeaveDay_Paid()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LeaveAsync(e, D0, "T_PAID", "Day", null, "08:00", "17:30");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Leaves: [new SimLeave(f.LeaveTypes["T_PAID"], "Day")]));
    }

    [TaEngineFact]
    public async Task Parity_LeaveHalfDay_Unpaid_PM()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LeaveAsync(e, D0, "T_UNPAID", "HalfDay", "PM", "13:30", "17:30");
        await f.LogsAsync(e, D0, "07:55", "12:05");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("07:55", "12:05"),
            Leaves: [new SimLeave(f.LeaveTypes["T_UNPAID"], "HalfDay", "PM")]));
    }

    [TaEngineFact]
    public async Task Parity_LeaveHour_SocialInsurance()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LeaveAsync(e, D0, "T_SI", "Hour", null, "08:00", "10:00");
        await f.LogsAsync(e, D0, "09:55", "17:35");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("09:55", "17:35"),
            Leaves: [new SimLeave(f.LeaveTypes["T_SI"], "Hour", null, M("08:00"), M("10:00"))]));
    }

    [TaEngineFact]
    public async Task Parity_MissionHour()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.MissionAsync(e, D0, "Hour", "08:00", "12:00");
        await f.LogsAsync(e, D0, "13:25", "17:35");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("13:25", "17:35"),
            Missions: [new SimMission("Hour", M("08:00"), M("12:00"))]));
    }

    [TaEngineFact]
    public async Task Parity_OtTimeRange_Pay()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(e, D0, "17:30", "20:00");
        await f.LogsAsync(e, D0, "07:55", "20:05");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("07:55", "20:05"),
            Ots: [new SimOt("TimeRange", M("17:30"), M("20:00"))]), expectOt: true);
    }

    [TaEngineFact]
    public async Task Parity_OtByHour_CompOff()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.OtByHourAsync(e, D0, after: 2m, compensation: "CompOff");
        await f.LogsAsync(e, D0, "07:55", "19:40");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("07:55", "19:40"),
            Ots: [new SimOt("ByHour", AfterHours: 2m, Compensation: "CompOff")]), expectOt: true);
    }

    /// <summary>
    /// Review Focus 4: hai đơn OT chồng lấn. Tính công thật chia phần chồng lấn theo <c>CreatedAtUtc</c> (đơn tạo trước thắng);
    /// giả lập lấy thứ tự trong mảng. Hai đơn khác hình thức bù để RS2 cho thấy đơn nào sở hữu phần chồng lấn.
    /// </summary>
    [TaEngineFact]
    public async Task Parity_TwoOverlappingOtRanges()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        var first = await f.OtTimeRangeAsync(e, D0, "17:30", "19:00");
        var second = await f.OtTimeRangeAsync(e, D0, "18:00", "20:00", compensation: "CompOff");
        await f.ExecAsync("UPDATE [dbo].[Ta_OtRequests] SET [CreatedAtUtc] = DATEADD(HOUR, -2, SYSUTCDATETIME()) WHERE [Id] = @Id", new { Id = first });
        await f.ExecAsync("UPDATE [dbo].[Ta_OtRequests] SET [CreatedAtUtc] = DATEADD(HOUR, -1, SYSUTCDATETIME()) WHERE [Id] = @Id", new { Id = second });
        await f.LogsAsync(e, D0, "07:55", "20:05");

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("07:55", "20:05"),
            Ots: [new SimOt("TimeRange", M("17:30"), M("19:00")), new SimOt("TimeRange", M("18:00"), M("20:00"), Compensation: "CompOff")]),
            expectOt: true);

        // Đơn tạo trước (trả tiền) giữ phần chồng lấn 18:00–19:00: đơn nghỉ bù chỉ còn 19:00–20:00.
        var real = await f.CalculateAsync([e], D0, D0);
        real.OtRows.Where(o => o.OtRequestId == second).Sum(o => o.RawMinutes).Should().Be(60, "phần chồng lấn thuộc đơn tạo trước");
        real.OtRows.Where(o => o.OtRequestId == first).Sum(o => o.RawMinutes).Should().Be(90);
    }

    [TaEngineFact]
    public async Task Parity_NightShift_OutAfterMidnight()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.OverrideAsync(e, D0, "D_NIGHT");
        await f.LogAsync(e, D0, "21:55");
        await f.LogAsync(e, D0, "2099-03-03 06:05");

        await AssertParityAsync(f, e, D0, "NIGHT", "Required", new SimInput(Punches("21:55", "+06:05")));
    }

    [TaEngineFact]
    public async Task Parity_OptionalDay_Ot()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.OverrideAsync(e, Saturday, "D_HC_OPT");
        await f.OtTimeRangeAsync(e, Saturday, "08:00", "12:00");
        await f.LogsAsync(e, Saturday, "07:50", "12:05");

        var (real, _) = await AssertParityAsync(f, e, Saturday, "HC", "Optional", new SimInput(Punches("07:50", "12:05"),
            Ots: [new SimOt("TimeRange", M("08:00"), M("12:00"))]), expectOt: true);
        real.Ot2Minutes.Should().Be(240, "golden OTD: OT ngày nghỉ tuần có ca dùng mức Weekend");
    }

    [TaEngineFact]
    public async Task Parity_Holiday_WorkAndOt()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(e, Holiday, "08:00", "19:30");
        await f.LogsAsync(e, Holiday, "07:55", "19:35");

        var (real, sim) = await AssertParityAsync(f, e, Holiday, "HC", "Holiday", new SimInput(Punches("07:55", "19:35"),
            Ots: [new SimOt("TimeRange", M("08:00"), M("19:30"))]), expectOt: true, holiday: true);
        real.HolidayCardCount.Should().Be(1.000m);
        sim.HolidayName.Should().Be(HolidaySimName);
    }

    [TaEngineFact]
    public async Task Parity_ExemptShift_IgnoresPunches()
    {
        await using var f = await CreateAsync();
        await f.ExecAsync("UPDATE [dbo].[Ta_Shifts] SET [IsAttendanceExempt] = 1 WHERE [Id] = @Id", new { Id = f.Shifts["HC"] });
        var e = await f.NewEmployeeAsync();
        await f.LogAsync(e, D0, "09:30", source: "Mobile", outOfZone: true);

        await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput([new SimPunch(M("09:30"), OutOfZone: true)]));
    }

    [TaEngineFact]
    public async Task Parity_LeaveOverlapsMission()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LeaveAsync(e, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00");
        await f.MissionAsync(e, D0, "Hour", "09:00", "11:00");
        await f.LogsAsync(e, D0, "13:25", "17:35");

        var (real, _) = await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("13:25", "17:35"),
            Leaves: [new SimLeave(f.LeaveTypes["T_PAID"], "HalfDay", "AM")],
            Missions: [new SimMission("Hour", M("09:00"), M("11:00"))]));
        real.DebugNote.Should().Contain("MissionUnderLeave");
    }

    [TaEngineFact]
    public async Task Parity_LateEarlyRequestAllowance()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LateEarlyRequestAsync(e, D0, D0, 30, 0);
        await f.LogsAsync(e, D0, "08:12", "17:35");

        var (real, _) = await AssertParityAsync(f, e, D0, "HC", "Required", new SimInput(Punches("08:12", "17:35"),
            LateEarly: new SimLateEarly(30, 0)));
        (real.RealLateMinutes, real.CalculatedLateMinutes).Should().Be((12, 0));
    }

    // ------------------------------------------------------------------ An toàn / fail closed

    [TaEngineFact]
    public async Task Simulate_WritesNothing()
    {
        await using var f = await CreateAsync();
        var tables = (await f.Connection.QueryAsync<string>(
            "SELECT t.[name] FROM sys.tables t WHERE t.[name] LIKE N'Ta[_]%' OR t.[name] LIKE N'Hrm[_]%' ORDER BY t.[name]",
            transaction: f.Transaction)).ToList();
        tables.Should().NotBeEmpty();
        var countSql = string.Join(" UNION ALL ", tables.Select(t => $"SELECT N'{t}' AS [T], COUNT_BIG(*) AS [C] FROM [dbo].[{t}]"));

        async Task<Dictionary<string, long>> CountAsync()
            => (await f.Connection.QueryAsync<(string T, long C)>(countSql, transaction: f.Transaction)).ToDictionary(x => x.T, x => x.C);

        var before = await CountAsync();
        var result = await f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Punches("07:55", "20:05"),
            Leaves: [new SimLeave(f.LeaveTypes["T_PAID"], "Hour", null, M("08:00"), M("09:00"))],
            Missions: [new SimMission("Hour", M("10:00"), M("11:00"))],
            Ots: [new SimOt("TimeRange", M("17:30"), M("20:00"), Compensation: "CompOff")],
            LateEarly: new SimLateEarly(5, 5)));
        var after = await CountAsync();

        result.Days.Should().ContainSingle();
        result.OtRows.Should().NotBeEmpty();
        after.Should().BeEquivalentTo(before);
    }

    [TaEngineFact]
    public async Task Simulate_NoSetupView_ReturnsEmpty()
    {
        await using var f = await CreateAsync();

        // HR chấm công có ta.timecard.view / manage nhưng KHÔNG có ta.setup.view.
        await ShouldBeEmptyAsync(f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Punches("07:55", "17:35")), f.HrUserId));
        await ShouldBeEmptyAsync(f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Punches("07:55", "17:35")), Guid.NewGuid()));
    }

    [TaEngineFact]
    public async Task Simulate_ShiftOfOtherLegalEntity_ReturnsEmpty()
    {
        await using var f = await CreateAsync();
        var foreign = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name],[ShiftCardCount],[TheoryNonOtMinutes])
              VALUES (@Id, @Le, @Code, N'Ca pháp nhân khác', 1, 480);
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired],[OtIndex],[AutoApproveOt])
              VALUES (NEWID(), @Id, 1, 480, 960, 1, 1, 1, 0, 0);",
            new { Id = foreign, Le = f.OtherLegalEntityId, Code = f.Tag + "FOREIGN" });

        await ShouldBeEmptyAsync(f.SimulateAsync(foreign, "Required", new SimInput(Punches("07:55", "16:05"))));
        await ShouldBeEmptyAsync(f.SimulateAsync(Guid.NewGuid(), "Required", new SimInput(Punches("07:55", "16:05"))));
    }

    [TaEngineFact]
    public async Task Simulate_GlobalShift_Works()
    {
        await using var f = await CreateAsync();
        await f.ExecAsync("UPDATE [dbo].[Ta_Shifts] SET [LegalEntityId] = NULL, [Code] = [Code] + N'G' WHERE [Id] = @Id", new { Id = f.Shifts["CTCT"] });

        var result = await f.SimulateAsync(f.Shifts["CTCT"], "Required", new SimInput(Punches("07:55", "17:35")));

        result.Days.Should().ContainSingle().Which.WorkingCardCount.Should().Be(1.000m);
    }

    [TaEngineFact]
    public async Task Simulate_InactiveShift_Works()
    {
        await using var f = await CreateAsync();
        await f.ExecAsync("UPDATE [dbo].[Ta_Shifts] SET [IsActive] = 0 WHERE [Id] = @Id", new { Id = f.Shifts["HC"] });

        var result = await f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Punches("07:55", "17:35")));

        var day = result.Days.Should().ContainSingle().Subject;
        (day.ShiftId, day.ShiftName, day.WorkingCardCount, day.DayType).Should().Be((f.Shifts["HC"], "HC", 1.000m, "Workday"));
    }

    [TaEngineFact]
    public async Task Simulate_TooManyPunches_ReturnsEmpty()
    {
        await using var f = await CreateAsync();
        var ten = Enumerable.Range(0, 10).Select(i => new SimPunch(475 + i * 60)).ToArray();
        var eleven = Enumerable.Range(0, 11).Select(i => new SimPunch(475 + i * 60)).ToArray();

        (await f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(ten))).Days.Should().ContainSingle("10 lần chấm vẫn trong giới hạn");
        await ShouldBeEmptyAsync(f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(eleven)));
    }

    [TaEngineFact]
    public async Task Simulate_TooManyRequests_ReturnsEmpty()
    {
        await using var f = await CreateAsync();
        var paid = f.LeaveTypes["T_PAID"];
        var hour = new SimLeave(paid, "Hour", null, M("08:00"), M("08:30"));
        var mission = new SimMission("Hour", M("09:00"), M("09:30"));
        var ot = new SimOt("TimeRange", M("17:30"), M("18:00"));

        await ShouldBeEmptyAsync(f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Leaves: [hour, hour, hour, hour])));
        await ShouldBeEmptyAsync(f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Missions: [mission, mission, mission])));
        await ShouldBeEmptyAsync(f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Ots: [ot, ot, ot, ot])));
    }

    [TaEngineFact]
    public async Task Simulate_MalformedJson_ReturnsEmpty()
    {
        await using var f = await CreateAsync();

        await ShouldBeEmptyAsync(f.SimulateRawAsync(f.Shifts["HC"], "Required", "{\"punches\": [ {\"minute\": 475 "));
        await ShouldBeEmptyAsync(f.SimulateRawAsync(f.Shifts["HC"], "Required", null));
        await ShouldBeEmptyAsync(f.SimulateRawAsync(f.Shifts["HC"], "Weekend", "{}"));
        await ShouldBeEmptyAsync(f.SimulateRawAsync(null, "Required", "{}"));
        await ShouldBeEmptyAsync(f.SimulateRawAsync(f.Shifts["HC"], "Required", "{\"punches\":[{\"minute\":3000}]}"));
        (await f.SimulateRawAsync(f.Shifts["HC"], "Required", "{}")).Days.Should().ContainSingle("đầu vào rỗng vẫn hợp lệ");
    }

    [TaEngineFact]
    public async Task Simulate_LeaveTypeNotUsableForTheLegalEntity_ReturnsEmpty()
    {
        await using var f = await CreateAsync();
        var foreignType = Guid.NewGuid();
        await f.ExecAsync(
            "INSERT INTO [dbo].[Ta_LeaveTypes] ([Id],[LegalEntityId],[Code],[Name],[PayType],[AllowHour]) VALUES (@Id, @Le, @Code, @Code, N'Paid', 1);",
            new { Id = foreignType, Le = f.OtherLegalEntityId, Code = f.Tag + "LT_FOREIGN" });
        var inactiveType = await f.LeaveTypeAsync("T_INACTIVE", "Paid");
        await f.ExecAsync("UPDATE [dbo].[Ta_LeaveTypes] SET [IsActive] = 0 WHERE [Id] = @Id", new { Id = inactiveType });

        await ShouldBeEmptyAsync(f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Leaves: [new SimLeave(foreignType, "Day")])));
        await ShouldBeEmptyAsync(f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Leaves: [new SimLeave(inactiveType, "Day")])));
        await ShouldBeEmptyAsync(f.SimulateAsync(f.Shifts["HC"], "Required", new SimInput(Leaves: [new SimLeave(Guid.NewGuid(), "Day")])));
    }

    [TaEngineFact]
    public async Task Simulate_Debug_ReturnsPeriodCalculationAndTimeline_InTheCalculateShapes()
    {
        await using var f = await CreateAsync();
        var e = await f.NewEmployeeAsync();
        await f.LogsAsync(e, D0, "07:55", "17:35");
        var real = await f.CalculateAsync([e], D0, D0, debug: true);

        var sim = await f.SimulateRawAsync(f.Shifts["HC"], "Required", "{\"punches\":[{\"minute\":475},{\"minute\":1055}]}", debug: true);
        var plain = await f.SimulateRawAsync(f.Shifts["HC"], "Required", "{\"punches\":[{\"minute\":475},{\"minute\":1055}]}");

        plain.DebugSets.Should().BeEmpty();
        sim.DebugSets.Should().HaveCount(2);
        real.DebugSets.Should().HaveCount(7);
        sim.DebugSets[0].Should().HaveCount(real.DebugSets[1].Count);
        sim.DebugSets[0][0].Keys.Should().Equal(real.DebugSets[1][0].Keys, "RS3 = PeriodCalculation của 0108");
        sim.DebugSets[1].Should().HaveCount(real.DebugSets[6].Count);
        sim.DebugSets[1][0].Keys.Should().Equal(real.DebugSets[6][0].Keys, "RS4 = Timeline của 0108");
    }

    // ------------------------------------------------------------------ Bảng nguồn của hai thủ tục điều phối không được lệch nhau

    [TaEngineFact]
    public async Task SourceAndWorkTables_AreDefinedIdentically_InCalculateAndSimulate()
    {
        await using var connection = new SqlConnection(TestDatabase.ConnectionString);
        var calculate = await connection.ExecuteScalarAsync<string?>("SELECT OBJECT_DEFINITION(OBJECT_ID(N'dbo.sp_Ta_Timecard_Calculate'))");
        var simulate = await connection.ExecuteScalarAsync<string?>("SELECT OBJECT_DEFINITION(OBJECT_ID(N'dbo.sp_Ta_Timecard_Simulate'))");
        calculate.Should().NotBeNull();
        simulate.Should().NotBeNull("sp_Ta_Timecard_Simulate phải tồn tại (migration 0178)");

        var calcTables = TempTableDefinitions(calculate!);
        var simTables = TempTableDefinitions(simulate!);
        calcTables.Keys.Should().Contain(["#DaySrc", "#LateEarlySrc", "#LeaveSrc", "#MissionSrc", "#LogSrc", "#OtSrc", "#Day", "#DayCalc"]);

        // #EmpInput chỉ là danh sách nhân viên đầu vào của tính công thật (Src_Context đọc); giả lập không có.
        simTables.Keys.Should().BeEquivalentTo(calcTables.Keys.Where(k => k != "#EmpInput"));
        foreach (var (name, definition) in simTables)
            definition.Should().Be(calcTables[name], $"{name} của sp_Ta_Timecard_Simulate phải chép nguyên văn từ sp_Ta_Timecard_Calculate");

        // Thứ tự phase và hai result set chính cũng phải giống hệt: thêm / đổi chỗ một phase hay thêm một cột RS1 / RS2 ở một
        // thủ tục mà quên thủ tục kia thì giả lập lệch bảng công mà không test parity nào bắt được (final review I4).
        var calcShape = OrchestratorShape(calculate!);
        var simShape = OrchestratorShape(simulate!);
        calcShape.Phases.Should().NotBeEmpty();
        simShape.Phases.Should().Equal(calcShape.Phases, "sp_Ta_Timecard_Simulate phải gọi đúng các phase Calc_* của sp_Ta_Timecard_Calculate, cùng thứ tự");
        simShape.DailyResult.Should().Be(calcShape.DailyResult, "RS1 (DailyResult) của hai thủ tục phải giống hệt");
        simShape.OtRequestResult.Should().Be(calcShape.OtRequestResult, "RS2 (OtRequestResult) của hai thủ tục phải giống hệt");
    }

    /// <summary>Bộ so sánh hình dạng phải thấy được đúng các thay đổi mà nó canh (không cần cơ sở dữ liệu).</summary>
    [Fact]
    public void OrchestratorShape_DetectsPhaseAndResultColumnDrift()
    {
        const string calc = """
            EXEC [dbo].[sp_Ta_Timecard_Src_Context] @Le, @F, @T;
            EXEC [dbo].[sp_Ta_Timecard_Calc_Context] @Le, @F, @T;
            EXEC [dbo].[sp_Ta_Timecard_Calc_Periods] @Le, @F, @T;
            -- RS1
            SELECT d.[EmployeeId], c.[WorkingMinutes]
            FROM #Day d
            JOIN #DayCalc c ON c.[EmployeeId] = d.[EmployeeId];
            SELECT o.[EmployeeId], o.[RawMinutes]
            FROM #OtResult o;
            """;
        var baseShape = OrchestratorShape(calc);
        baseShape.Phases.Should().Equal("sp_Ta_Timecard_Calc_Context", "sp_Ta_Timecard_Calc_Periods");
        baseShape.DailyResult.Should().Contain("c.[WorkingMinutes]");
        baseShape.OtRequestResult.Should().Contain("o.[RawMinutes]");

        // Khoảng trắng / chú thích khác nhau thì vẫn bằng nhau; Src_* bị bỏ qua.
        var reformatted = OrchestratorShape(calc.Replace("EXEC [dbo].[sp_Ta_Timecard_Src_Context] @Le, @F, @T;", "").Replace(", c.[WorkingMinutes]", ",\n   c.[WorkingMinutes] -- x"));
        reformatted.Phases.Should().Equal(baseShape.Phases);
        reformatted.DailyResult.Should().Be(baseShape.DailyResult);

        var extraPhase = OrchestratorShape(calc.Replace("EXEC [dbo].[sp_Ta_Timecard_Calc_Periods] @Le, @F, @T;",
            "EXEC [dbo].[sp_Ta_Timecard_Calc_Periods] @Le, @F, @T; EXEC [dbo].[sp_Ta_Timecard_Calc_New] @Le, @F, @T;"));
        extraPhase.Phases.Should().NotEqual(baseShape.Phases);
        var swapped = OrchestratorShape(calc.Replace("Calc_Context] @Le", "Calc_TMP] @Le").Replace("Calc_Periods] @Le", "Calc_Context] @Le").Replace("Calc_TMP] @Le", "Calc_Periods] @Le"));
        swapped.Phases.Should().NotEqual(baseShape.Phases);
        OrchestratorShape(calc.Replace("c.[WorkingMinutes]", "c.[WorkingMinutes], c.[NewColumn]")).DailyResult.Should().NotBe(baseShape.DailyResult);
        OrchestratorShape(calc.Replace("o.[RawMinutes]", "o.[RawMinutes], o.[NewColumn]")).OtRequestResult.Should().NotBe(baseShape.OtRequestResult);
    }

    /// <summary>
    /// Danh sách phase <c>sp_Ta_Timecard_Calc_*</c> theo thứ tự gọi (bỏ <c>Src_*</c>: chỉ tính công thật đọc bảng nhân viên),
    /// và câu SELECT của RS1 (<c>FROM #Day d JOIN #DayCalc</c>) / RS2 (<c>FROM #OtResult</c>), bỏ chú thích và khoảng trắng thừa.
    /// </summary>
    private static (List<string> Phases, string DailyResult, string OtRequestResult) OrchestratorShape(string procedure)
    {
        var text = Regex.Replace(procedure, @"--[^\r\n]*", "");
        var phases = Regex.Matches(text, @"EXEC\s+\[dbo\]\.\[(sp_Ta_Timecard_Calc_\w+)\]").Select(m => m.Groups[1].Value).ToList();
        string Block(string pattern)
        {
            var m = Regex.Match(text, pattern, RegexOptions.Singleline);
            return m.Success ? Regex.Replace(m.Value, @"\s+", " ").Trim() : "";
        }
        return (phases,
            Block(@"SELECT\s+d\.\[EmployeeId\][^;]*?FROM\s+#Day\s+d\s+JOIN\s+#DayCalc\s+c[^;]*;"),
            Block(@"SELECT\s+o\.\[EmployeeId\][^;]*?FROM\s+#OtResult\s+o[^;]*;"));
    }

    /// <summary>Mọi <c>CREATE TABLE #X (…)</c> và <c>CREATE CLUSTERED INDEX … ON #X (…)</c>, bỏ chú thích và khoảng trắng thừa.</summary>
    private static Dictionary<string, string> TempTableDefinitions(string procedure)
    {
        var text = Regex.Replace(procedure, @"--[^\r\n]*", "");
        var result = new Dictionary<string, string>();
        foreach (Match m in Regex.Matches(text, @"CREATE\s+TABLE\s+(#\w+)\s*\("))
        {
            var depth = 0;
            var i = m.Index + m.Length - 1;
            var start = i;
            for (; i < text.Length; i++)
            {
                if (text[i] == '(') depth++;
                else if (text[i] == ')' && --depth == 0) break;
            }
            result[m.Groups[1].Value] = Regex.Replace(text[start..(i + 1)], @"\s+", " ");
        }
        foreach (Match m in Regex.Matches(text, @"CREATE\s+CLUSTERED\s+INDEX\s+(\[\w+\])\s+ON\s+(#\w+)\s*(\([^)]*\))"))
            result[m.Groups[2].Value] += " INDEX " + m.Groups[1].Value + " " + Regex.Replace(m.Groups[3].Value, @"\s+", " ");
        return result;
    }

    // ------------------------------------------------------------------ So sánh

    /// <summary>Cột ngữ cảnh nhân viên: giả lập không có theo thiết kế (quyết định R2).</summary>
    private static readonly HashSet<string> ContextColumns =
    [
        nameof(GoldenDayRow.EmployeeId), nameof(GoldenDayRow.WorkDate), nameof(GoldenDayRow.PeriodId), nameof(GoldenDayRow.PeriodStatus),
        nameof(GoldenDayRow.BranchId), nameof(GoldenDayRow.OrgUnitId), nameof(GoldenDayRow.DailyPatternId),
    ];

    private static async Task<(GoldenDayRow Real, GoldenDayRow Sim)> AssertParityAsync(TaGoldenFixture f, Guid employee, DateOnly date,
        string shift, string dayKind, SimInput input, bool expectOt = false, bool holiday = false)
    {
        var real = await f.CalculateAsync([employee], date, date);
        var sim = await f.SimulateAsync(f.Shifts[shift], dayKind, input);

        real.Days.Should().ContainSingle();
        sim.Days.Should().ContainSingle("giả lập trả đúng một dòng ngày");
        var (r, s) = (real.Days[0], sim.Days[0]);
        r.ShiftId.Should().Be(f.Shifts[shift], "ca thật của ngày phải là ca được giả lập");

        var skip = new HashSet<string>(ContextColumns);
        if (holiday) skip.Add(nameof(GoldenDayRow.HolidayName));   // tên lễ của lịch thật ≠ tên lễ giả định
        foreach (var p in typeof(GoldenDayRow).GetProperties().Where(p => p.GetIndexParameters().Length == 0 && !skip.Contains(p.Name)))
        {
            object? rv = p.GetValue(r), sv = p.GetValue(s);
            switch (p.Name)
            {
                case nameof(GoldenDayRow.FirstIn) or nameof(GoldenDayRow.LastOut):
                    rv = Offset((DateTime?)rv, r.WorkDate);
                    sv = Offset((DateTime?)sv, s.WorkDate);
                    break;
                case nameof(GoldenDayRow.LogPairsJson):
                    rv = NormaliseJson((string?)rv, r.WorkDate);
                    sv = NormaliseJson((string?)sv, s.WorkDate);
                    break;
                case nameof(GoldenDayRow.OtLevels):
                    rv = string.Join(",", (int[])rv!);
                    sv = string.Join(",", (int[])sv!);
                    break;
            }
            sv.Should().Be(rv, $"cột {p.Name} của giả lập phải bằng tính công thật");
        }

        var realOt = OtShape(real.OtRows);
        var simOt = OtShape(sim.OtRows);
        simOt.Should().Equal(realOt, "result set 2 (OT theo đơn) phải bằng nhau");
        if (expectOt) realOt.Should().NotBeEmpty();
        return (r, s);
    }

    private static int? Offset(DateTime? t, DateTime workDate) => t.HasValue ? (int)(t.Value - workDate.Date).TotalMinutes : null;

    private static string? NormaliseJson(string? json, DateTime workDate)
        => json == null ? null : Regex.Replace(json, @"""(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})""",
            m => "+" + Offset(DateTime.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), workDate));

    private static List<string> OtShape(IEnumerable<GoldenOtRow> rows)
        => rows.Select(o => $"{(o.OtRequestId.HasValue ? "request" : "auto")}|{o.Compensation}|{o.PeriodSeq}|{o.OtIndex}|{o.RatePercent}|{o.RawMinutes}|{o.RealMinutes}|{o.ApprovedMinutes}")
            .OrderBy(x => x, StringComparer.Ordinal).ToList();

    private static async Task ShouldBeEmptyAsync(Task<GoldenEngineResult> call)
    {
        var result = await call;
        result.Days.Should().BeEmpty("fail closed: không trả dòng ngày");
        result.OtRows.Should().BeEmpty("fail closed: không trả dòng OT");
    }
}
