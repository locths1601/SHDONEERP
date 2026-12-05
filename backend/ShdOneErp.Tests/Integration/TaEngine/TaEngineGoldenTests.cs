using Dapper;
using FluentAssertions;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Golden test của engine tính công <c>sp_Ta_Timecard_Calculate</c> (migration 20261205_0108) trên SQL Server thật.
/// Giá trị mong đợi chép từ notes 12 (tính tay); mỗi ca một nhân viên riêng, dữ liệu F0 của <see cref="TaGoldenFixture"/>,
/// tất cả trong một transaction được rollback. Ca chưa bật: xem <see cref="TaGoldenCatalogue.Pending"/>.
/// </summary>
[Collection("SqlServer")]
public class TaEngineGoldenTests
{
    // ------------------------------------------------------------------ Ngày thường

    [TaEngineFact]
    [GoldenCase("G1")]
    public async Task G1_NormalDay_TimeInsideAnOtPeriodWithoutApprovedOt_IsNotWorkingTime()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(GoldenExpected.G1, f, "G1");
        // Quyết định A1 của chủ sản phẩm: 480 (engine cũ cho 485); phút log thô vẫn được báo đủ 575.
        day.WorkingMinutes.Should().Be(480);
        day.RawLogMinutes.Should().Be(575);
        day.LogPairsJson.Should().Be(@"[{""in"":""2099-03-02T07:55:00"",""out"":""2099-03-02T17:35:00""}]");
        day.LegalEntityId.Should().Be(f.LegalEntityId);
        day.PeriodId.Should().BeNull("fixture không tạo kỳ công");
    }

    // ------------------------------------------------------------------ Ngày nghỉ theo lịch

    [TaEngineFact]
    [GoldenCase("G11a")]
    public async Task G11a_SaturdayOffPatternWithoutShift_IsAZeroRow_NotNoSchedule()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();

        var day = await f.CalculateDayAsync(employee, Saturday);

        day.ShouldMatch(GoldenExpected.OffDay, f, "G11a");
    }

    [TaEngineFact]
    [GoldenCase("G11b")]
    public async Task G11b_SaturdayOptionalDayWithShift_RequiresNothing_AndEarnsNoCard()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, Saturday, "D_HC_OPT");

        var day = await f.CalculateDayAsync(employee, Saturday);

        // DayType là giá trị của hàm resolve lịch (mẫu ngày có ca → Workday); ngày không bắt buộc → không vắng, không công.
        day.ShouldMatch(new GoldenExpected { Pattern = "D_HC_OPT", Shift = "HC", ShiftCardCount = 0m }, f, "G11b");
    }

    // ------------------------------------------------------------------ Log đã hủy

    [TaEngineFact]
    [GoldenCase("G18")]
    public async Task G18_VoidedLog_IsIgnored()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");
        await f.LogAsync(employee, D0, "19:45", voided: true);

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(GoldenExpected.G1, f, "G18");
    }

    [TaEngineFact]
    [GoldenCase("G18b")]
    public async Task G18b_OnlyOutLogVoided_DayIsMissingOut_AndWhollyAbsent()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogAsync(employee, D0, "08:00");
        await f.LogAsync(employee, D0, "17:30", voided: true);

        var day = await f.CalculateDayAsync(employee, D0);

        day.ShouldMatch(GoldenExpected.G4, f, "G18b");
        day.LogPairsJson.Should().Be(@"[{""in"":""2099-03-02T08:00:00"",""out"":null}]");
    }

    // ------------------------------------------------------------------ Phạm vi (fail-closed)

    [TaEngineFact]
    [GoldenCase("G19")]
    public async Task G19_Scope_IsFailClosed()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var otherEntityEmployee = await f.NewEmployeeAsync(f.OtherLegalEntityId);
        await f.LogsAsync(employee, D0, "07:55", "17:35");
        var one = new[] { employee };

        // Đối chứng: cùng dữ liệu, người có quyền → có dòng.
        (await f.CalculateAsync(one, D0, D0)).Days.Should().ContainSingle();

        // (a) người dùng không tồn tại, (b) không có người dùng
        (await f.CalculateAsync(one, D0, D0, GoldenCaller.UnknownUser)).Days.Should().BeEmpty();
        (await f.CalculateAsync(one, D0, D0, GoldenCaller.Nobody)).Days.Should().BeEmpty();

        // (c) danh sách có nhân viên của pháp nhân khác → chỉ đúng 1 dòng của pháp nhân được hỏi
        var mixed = await f.CalculateAsync(new[] { employee, otherEntityEmployee }, D0, D0);
        mixed.Days.Should().ContainSingle().Which.EmployeeId.Should().Be(employee);
        mixed.Days[0].ShouldMatch(GoldenExpected.G1, f, "G19c");

        // (d) hỏi pháp nhân khác bằng nhân viên của pháp nhân này → không có dòng nào
        (await f.CalculateAsync(one, D0, D0, legalEntityId: f.OtherLegalEntityId)).Days.Should().BeEmpty();

        // (e) khoảng 63 ngày → rỗng; 62 ngày là tối đa còn được tính
        (await f.CalculateAsync(one, D0, D0.AddDays(62))).Days.Should().BeEmpty();
        (await f.CalculateAsync(one, D0, D0.AddDays(61))).Days.Should().HaveCount(62);
    }

    [TaEngineFact]
    public async Task Scope_UserWithoutThePermissionAtTheLegalEntity_GetsNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");
        var one = new[] { employee };

        // Người dùng đang hoạt động, có quyền ta.timecard.view nhưng chỉ ở pháp nhân KHÁC.
        (await f.CalculateAsync(one, D0, D0, GoldenCaller.User(f.OtherEntityHrUserId))).Days.Should().BeEmpty();

        // Người dùng bị khoá (IsActive = 0) dù còn trong nhóm có quyền.
        await f.ExecAsync("UPDATE [dbo].[Identity_Users] SET [IsActive] = 0 WHERE [Id] = @Id", new { Id = f.HrUserId });
        (await f.CalculateAsync(one, D0, D0)).Days.Should().BeEmpty();
    }

    [TaEngineFact]
    public async Task Guards_InvalidRange_ReturnsBothResultSetsEmpty()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();

        var reversed = await f.CalculateAsync(new[] { employee }, D0, D0.AddDays(-1));

        reversed.Days.Should().BeEmpty();
        reversed.OtRows.Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Hợp đồng lao động và lịch

    [TaEngineFact]
    [GoldenCase("E1")]
    public async Task E1_BeforeJoining_IsNotAWorkingDay_EvenWithLogs()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var tuesday = new DateOnly(2099, 3, 3);
        var employee = await f.NewEmployeeAsync(employmentStart: "2099-03-04");
        await f.LogsAsync(employee, tuesday, "07:55", "17:35");

        var day = await f.CalculateDayAsync(employee, tuesday);

        day.ShouldMatch(new GoldenExpected { ContextSpecified = false, ShiftCardCount = 0m, Status = "BeforeJoinedDate" }, f, "E1");
    }

    [TaEngineFact]
    [GoldenCase("E2")]
    public async Task E2_AfterLeaving_IsNotAWorkingDay()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var wednesday = new DateOnly(2099, 3, 11);
        var employee = await f.NewEmployeeAsync(employmentEnd: "2099-03-10");
        await f.LogsAsync(employee, wednesday, "07:55", "17:35");

        var day = await f.CalculateDayAsync(employee, wednesday);

        day.ShouldMatch(new GoldenExpected { ContextSpecified = false, ShiftCardCount = 0m, Status = "AfterStoppedDate" }, f, "E2");
        // Ngày cuối còn hợp đồng vẫn là ngày làm việc bình thường.
        (await f.CalculateDayAsync(employee, new DateOnly(2099, 3, 10))).CalculationStatus.Should().BeNull();
    }

    [TaEngineFact]
    [GoldenCase("E3")]
    public async Task E3_NoSchedule_IsNotAWorkingDay()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync(f.OtherLegalEntityId);
        await f.LogsAsync(employee, D0, "07:55", "17:35");

        var day = await f.CalculateDayAsync(employee, D0, f.OtherLegalEntityId);

        // Cùng điều kiện với TaScheduleResolveSqlIntegrationTests: nếu database có gán lịch Global phủ năm 2099 thì nhân viên
        // này CÓ lịch và ca E3 không dựng được — khi đó chỉ khẳng định engine vẫn trả đúng một dòng.
        var globalAssignments = await f.Connection.ExecuteScalarAsync<int>(
            @"SELECT COUNT(1) FROM [dbo].[Ta_ScheduleAssignments]
              WHERE [ScopeType] = N'Global' AND [EffectiveFrom] <= '2099-03-02' AND ([EffectiveTo] IS NULL OR [EffectiveTo] >= '2099-03-02')",
            transaction: f.Transaction);
        if (globalAssignments > 0) return;

        day.ShouldMatch(new GoldenExpected { Pattern = null, Shift = null, ShiftCardCount = 0m, Status = "NoSchedule" }, f, "E3");
    }

    // ------------------------------------------------------------------ Hợp đồng của thủ tục

    [TaEngineFact]
    public async Task EmptyEmployeeList_MeansEveryEmployeeOfTheLegalEntity()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var first = await f.NewEmployeeAsync();
        var second = await f.NewEmployeeAsync();
        var resigned = await f.NewEmployeeAsync(employmentEnd: "2098-12-31");
        await f.NewEmployeeAsync(f.OtherLegalEntityId);

        var all = await f.CalculateAsync(Array.Empty<Guid>(), D0, D0);

        all.Days.Select(d => d.EmployeeId).Should().BeEquivalentTo(new[] { first, second },
            "danh sách rỗng = mọi nhân viên còn hợp đồng trong khoảng tính của pháp nhân; " + resigned + " đã nghỉ trước đó");
    }

    [TaEngineFact]
    public async Task Rows_AreOrderedByWorkDateThenEmployee_OneRowPerEmployeeAndDay()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employees = new[] { await f.NewEmployeeAsync(), await f.NewEmployeeAsync() };

        var week = await f.CalculateAsync(employees, D0, D0.AddDays(6));

        week.Days.Should().HaveCount(14);
        week.Days.Select(d => (d.WorkDate, d.EmployeeId)).Should().OnlyHaveUniqueItems();
        week.Days.Select(d => d.WorkDate).Should().BeInAscendingOrder();
        // T2–T6 đi làm không log → vắng cả ngày; T7, CN nghỉ → không vắng.
        week.Days.Where(d => d.EmployeeId == employees[0]).Select(d => d.AbsentMinutes).Should().Equal(480, 480, 480, 480, 480, 0, 0);
    }

    [TaEngineFact]
    public async Task MissingLogRule_FallsBackToDefaultWindows_AndSaysSo()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.ExecAsync("UPDATE [dbo].[Ta_Shifts] SET [LogRuleId] = NULL WHERE [Id] = @Id", new { Id = f.Shifts["HC"] });
        // Mặc định 120/240/240/360 quanh 08:00 và 17:30: vào [06:00, 12:00], ra [13:30, 23:30].
        await f.LogsAsync(employee, D0, "05:59", "06:00", "23:30", "23:31");

        var day = await f.CalculateDayAsync(employee, D0);

        day.FirstIn.Should().Be(At(D0, "06:00"));
        day.LastOut.Should().Be(At(D0, "23:30"));
        day.DebugNote.Should().Contain("DefaultLogRule");
        day.WorkingMinutes.Should().Be(480);
    }

    [TaEngineFact]
    public async Task DebugMode_AddsTheSevenDebugResultSets_AfterTheTwoStandardOnes()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");

        var normal = await f.CalculateAsync(new[] { employee }, D0, D0);
        var debug = await f.CalculateAsync(new[] { employee }, D0, D0, debug: true);

        normal.DebugSets.Should().BeEmpty();
        debug.Days.Should().ContainSingle();
        // LogPair, PeriodCalculation, LeaveInterval, MissionInterval, OtCalculation, RoundingResult, Timeline
        debug.DebugSets.Should().HaveCount(7);
        debug.DebugSets[0].Should().ContainSingle().Which["ActualIn"].Should().Be(At(D0, "07:55"));
        debug.DebugSets[1].Should().HaveCount(4, "ca HC có 4 period");
        debug.DebugSets[6].Sum(segment => (int)segment["SegMinutes"]).Should().Be(720, "timeline phủ kín 08:00–20:00");
    }

    [TaEngineFact]
    public async Task Fixture_BuildsEveryRequestShape_LaterEngineTicketsNeed()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();

        await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00");
        await f.MissionAsync(employee, D0, "Hour", "14:00", "17:30");
        await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30");
        await f.OtByHourAsync(employee, D0, center: 1.5m, compensation: "CompOff");
        await f.LateEarlyRequestAsync(employee, D0, D0, 30, 0);
        await f.ExemptProfileAsync(employee);
        await f.OverrideAsync(employee, D0, "D_HC_LUNCH", lateEarlyRule: "LE_0", generalRule: "GR_M05");

        // Engine vẫn chạy được trên đủ loại dữ liệu này (các phase chưa làm trả 0 — xem TaGoldenCatalogue.Pending).
        (await f.CalculateAsync(new[] { employee }, D0, D0)).Days.Should().ContainSingle();
    }
}
