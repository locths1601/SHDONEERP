using FluentAssertions;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Golden test của ticket T23 (migration 20261205_0155): phase công tác của engine.
/// Giá trị mong đợi chép từ notes 12 (G7, G7b, G12, G13, L6, MW1); các test không mang mã golden là test biên.
/// Mặc định đang áp (TBD – default applied): A2 (khoảng hở giữa log ra cuối và đầu công tác là vắng / về sớm theo thuật toán),
/// D12 (công tác chỉ phủ period bắt buộc không OT; ngày không có ca → 0, HR đổi ca "công tác cuối tuần"), A10 cho công tác
/// (Day / MultiDay tính lại từ ca đã resolve; HalfDay / Hour giữ giờ đã lưu), công tác trên ngày lễ / ngày không bắt buộc bị bỏ qua.
/// </summary>
[Collection("SqlServer")]
public class TaEngineMissionGoldenTests
{
    // ------------------------------------------------------------------ Golden

    [TaEngineFact]
    [GoldenCase("G7b")]
    public async Task G7b_MissionFromTheBreakEnd_PlusMorningLogs_GivesHalfWorkHalfMission_AndNoEarly()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.MissionAsync(employee, D0, "Hour", "13:30", "17:30");
        await f.LogsAsync(employee, D0, "08:00", "12:00");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "12:00",
            Required = 480, RawLog = 240, Working = 240, NonOt = 240, Mission = 240, TotalForCard = 240,
            WorkingCard = 0.50m, MissionCard = 0.500m, RecognizedCard = 1.000m,
        }, f, "G7b");
    }

    [TaEngineFact]
    [GoldenCase("G7")]
    public async Task G7_GapBetweenTheBreakEndAndTheMissionStart_IsAbsentAndEarly_ByTheAlgorithm()
    {
        // A2 — TBD – default applied (2026-12-05): thay "Late/Early 0" của spec §10.
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.MissionAsync(employee, D0, "Hour", "14:00", "17:30");
        await f.LogsAsync(employee, D0, "08:00", "12:00");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "12:00",
            Required = 480, RawLog = 240, Working = 240, NonOt = 240, Mission = 210, Absent = 30, TotalForCard = 250,
            RealEarly = 30, CalcEarly = 20,
            WorkingCard = 0.52m, MissionCard = 0.438m, AbsentCard = 0.042m, RecognizedCard = 0.958m,
        }, f, "G7");
    }

    [TaEngineFact]
    [GoldenCase("G12")]
    public async Task G12_MissionOnASaturdayDayOffWithoutAShiftChange_CountsNothing_AndIsNoted()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.MissionAsync(employee, Saturday, "Day", "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, Saturday);

        day.ShouldMatch(GoldenExpected.OffDay, f, "G12");
        day.DebugNote.Should().Contain("MissionIgnored_NoRequiredPeriod");
    }

    [TaEngineFact]
    [GoldenCase("G13")]
    public async Task G13_SaturdayMissionWithTheWeekendMissionShiftAssigned_CountsTheFullShiftAsMission()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Saturday, "D_CTCT", source: "MissionWeekend");
        await f.MissionAsync(employee, Saturday, "Day", "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, Saturday);

        day.ShouldMatch(new GoldenExpected
        {
            Pattern = "D_CTCT", Shift = "CTCT",
            Required = 480, Mission = 480,
            MissionCard = 1.000m, RecognizedCard = 1.000m,
        }, f, "G13");
    }

    [TaEngineFact]
    [GoldenCase("L6")]
    public async Task L6_MorningPaidLeavePlusFullDayMission_LeaveWinsTheMorning_MissionTakesTheAfternoon()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00");
        await f.MissionAsync(employee, D0, "Day", "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            Required = 480, PaidLeave = 240, Mission = 240,
            LeavePaidCard = 0.500m, MissionCard = 0.500m, RecognizedCard = 1.000m,
        }, f, "L6");
        day.DebugNote.Should().Contain("MissionUnderLeave");
    }

    [TaEngineFact]
    [GoldenCase("MW1")]
    public async Task MW1_HourMissionInsideLoggedTime_MissionBeatsTheLog()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.MissionAsync(employee, D0, "Hour", "08:00", "10:00");
        await f.LogsAsync(employee, D0, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "17:30",
            Required = 480, RawLog = 570, Working = 360, NonOt = 360, Mission = 120, TotalForCard = 360,
            WorkingCard = 0.75m, MissionCard = 0.250m, RecognizedCard = 1.000m,
        }, f, "MW1");
    }

    // ------------------------------------------------------------------ Chỉ đơn đã duyệt

    [TaEngineFact]
    public async Task OnlyApprovedMissionsAreRead_PendingRejectedCancelledAndDraftAreIgnored()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employees = new List<Guid>();
        foreach (var status in new[] { "Draft", "Submitted", "Rejected", "Cancelled" })
        {
            var employee = await f.NewEmployeeAsync();
            await f.MissionAsync(employee, D0, "Day", "08:00", "17:30", status);
            employees.Add(employee);
        }

        var result = await f.CalculateAsync(employees, D0, D0);

        result.Days.Should().HaveCount(4);
        foreach (var day in result.Days)
            day.ShouldMatch(new GoldenExpected { Required = 480, Absent = 480, AbsentCard = 1.000m }, f, "đơn chưa / không được duyệt");
    }

    // ------------------------------------------------------------------ A10: Day / MultiDay theo ca đã resolve, HalfDay / Hour theo giờ đã lưu

    [TaEngineFact]
    public async Task DayAndMultiDayMissions_FollowTheResolvedShift_NotTheStoredTimes()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var staleDay = await f.NewEmployeeAsync();
        await f.MissionAsync(staleDay, D0, "Day", "09:00", "10:00");
        var multiDay = await f.NewEmployeeAsync();
        await f.MissionAsync(multiDay, D0, "MultiDay", "08:00", "12:00");
        // Ca đổi sau khi lập đơn: đơn lưu giờ ca HC, ngày đó đổi sang ca đêm 22:00–06:00.
        var shiftChanged = await f.NewEmployeeAsync();
        await f.MissionAsync(shiftChanged, D0, "Day", "08:00", "17:30");
        await f.OverrideAsync(shiftChanged, D0, "D_NIGHT");

        var result = await f.CalculateAsync(new[] { staleDay, multiDay, shiftChanged }, D0, D0, debug: true);

        var fullMission = new GoldenExpected { Required = 480, Mission = 480, MissionCard = 1.000m, RecognizedCard = 1.000m };
        result.Days.Single(d => d.EmployeeId == staleDay).ShouldMatch(fullMission, f, "Day lưu giờ cũ");
        result.Days.Single(d => d.EmployeeId == multiDay).ShouldMatch(fullMission, f, "MultiDay");
        result.Days.Single(d => d.EmployeeId == shiftChanged)
            .ShouldMatch(fullMission with { Pattern = "D_NIGHT", Shift = "NIGHT" }, f, "đổi sang ca đêm");

        // Debug set 4 = MissionInterval: khoảng sau khi tính lại.
        var night = result.DebugSets[3].Where(x => (Guid)x["EmployeeId"] == shiftChanged).Should().ContainSingle().Subject;
        ((DateTime)night["MStart"], (DateTime)night["MEnd"]).Should().Be((At(D0, "22:00"), At(D0, "22:00").AddHours(8)));
    }

    [TaEngineFact]
    public async Task HalfDayMission_KeepsItsStoredTimes_AndLateAfterTheMissionIsLate()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.MissionAsync(employee, D0, "HalfDay", "08:00", "12:00");
        await f.LogsAsync(employee, D0, "13:45", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        // 13:30–13:45 không có công tác, trước log vào ⇒ vắng 15 = trễ 15 (miễn 10 ⇒ 5); châm chước 10.
        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "13:45", LastOut = "17:30",
            Required = 480, RawLog = 225, Working = 225, NonOt = 225, Mission = 240, Absent = 15, TotalForCard = 235,
            RealLate = 15, CalcLate = 5,
            WorkingCard = 0.49m, MissionCard = 0.500m, AbsentCard = 0.010m, RecognizedCard = 0.990m,
        }, f, "công tác sáng, vào trễ");
    }

    [TaEngineFact]
    public async Task HourMissionOutsideRequiredPeriods_CountsNothing_AndIsNoted()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        // Nghỉ trưa 12:00–13:30 và OT 17:30–20:00 không nhận công tác (D12).
        await f.MissionAsync(employee, D0, "Hour", "12:00", "13:30");
        await f.MissionAsync(employee, D0, "Hour", "17:30", "20:00");
        await f.LogsAsync(employee, D0, "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "17:30",
            Required = 480, RawLog = 570, Working = 480, NonOt = 480, TotalForCard = 480,
            WorkingCard = 1.00m, RecognizedCard = 1.000m,
        }, f, "công tác ngoài giờ bắt buộc");
        day.DebugNote.Should().Contain("MissionIgnored_NoRequiredPeriod");
    }

    // ------------------------------------------------------------------ Ngày lễ, ngày không bắt buộc (TBD – default applied)

    [TaEngineFact]
    public async Task MissionOnAHoliday_IsIgnored_AndTheHolidayCardStays()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.MissionAsync(employee, Holiday, "Day", "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, Holiday);

        day.ShouldMatch(new GoldenExpected
        {
            DayType = "Holiday", HolidayName = "Lễ thử",
            Required = 480,
            HolidayCard = 1.000m, RecognizedCard = 1.000m,
        }, f, "công tác ngày lễ");
        day.DebugNote.Should().Contain("MissionIgnored_NoRequiredDay");
    }

    [TaEngineFact]
    public async Task MissionOnAnOptionalDay_IsIgnored_AndNoted()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Saturday, "D_HC_OPT");
        await f.MissionAsync(employee, Saturday, "Day", "08:00", "17:30");

        var day = await f.CalculateDayAsync(employee, Saturday);

        day.ShouldMatch(new GoldenExpected { Pattern = "D_HC_OPT", ShiftCardCount = 0m }, f, "ngày không bắt buộc");
        day.DebugNote.Should().Contain("MissionIgnored_NoRequiredDay");
    }

    // ------------------------------------------------------------------ Phối hợp với các phase khác

    [TaEngineFact]
    public async Task MissionOnAPresenceFixedDay_LeavesTheRestOfTheShiftCardToWork()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_HC", generalRule: "GR_PF");
        await f.MissionAsync(employee, D0, "Hour", "13:30", "17:30");
        await f.LogsAsync(employee, D0, "08:00", "12:00");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            FirstIn = "08:00", LastOut = "12:00",
            Required = 480, RawLog = 240, Working = 240, NonOt = 240, Mission = 240, TotalForCard = 240,
            WorkingCard = 0.50m, MissionCard = 0.500m, RecognizedCard = 1.000m,
        }, f, "PresenceFixed + công tác chiều");
    }

    [TaEngineFact]
    public async Task ExemptEmployeeOnAMission_SplitsTheDayBetweenMissionAndWork()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExemptProfileAsync(employee);
        await f.MissionAsync(employee, D0, "Hour", "08:00", "12:00");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(new GoldenExpected
        {
            Required = 480, Working = 240, NonOt = 240, Mission = 240, TotalForCard = 240,
            WorkingCard = 0.50m, MissionCard = 0.500m, RecognizedCard = 1.000m,
            Status = "Exempt",
        }, f, "miễn chấm công + công tác sáng");
    }
}
