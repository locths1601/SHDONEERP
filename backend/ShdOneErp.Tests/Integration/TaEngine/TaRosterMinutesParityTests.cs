using Dapper;
using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>Theory chạy trên SQL Server thật có engine tính công; không có thì SKIP, không PASS (như <see cref="TaEngineFactAttribute"/>).</summary>
public sealed class TaEngineTheoryAttribute : TheoryAttribute
{
    public TaEngineTheoryAttribute()
    {
        Skip = TestDatabase.SkipReason(
            "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Timecard_Calculate') IS NULL THEN 0 ELSE 1 END",
            "DB chưa chạy migration 20261205_0108 (sp_Ta_Timecard_Calculate).");
    }
}

/// <summary>Một dòng của <c>fn_Ta_RosterDayMinutes</c>.</summary>
public sealed class RosterDayMinutesRow
{
    public DateTime WorkDate { get; set; }
    public Guid? ShiftId { get; set; }
    public string? ShiftCode { get; set; }
    public bool IsEmployed { get; set; }
    public bool IsHoliday { get; set; }
    public bool IsRequiredDay { get; set; }
    public int RequiredMinutes { get; set; }
}

/// <summary>Một dòng của <c>fn_Ta_RosterLeaveDayMinutes</c>.</summary>
public sealed class RosterLeaveMinutesRow
{
    public Guid LeaveRequestId { get; set; }
    public DateTime WorkDate { get; set; }
    public string Status { get; set; } = string.Empty;
    public string Unit { get; set; } = string.Empty;
    public string? HalfDaySession { get; set; }
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }
    public int Minutes { get; set; }
}

/// <summary>
/// Roster tổng hợp, Task 1 (migration 20261206_0181): giờ chuẩn theo ngày và phút nghỉ theo (đơn, ngày) của roster phải bằng
/// đúng số của bộ tính công cho cùng nhân viên, cùng ngày. Lệch = hàm roster sai; không sửa engine, không sửa golden.
/// Phút nghỉ tính lại theo ca HIỆN TẠI (như pha nghỉ 0143), không đọc <c>Ta_LeaveRequestIntervals.Minutes</c>.
/// </summary>
[Collection("SqlServer")]
public class TaRosterMinutesParityTests
{
    private static async Task<RosterDayMinutesRow> RosterDayAsync(TaGoldenFixture f, Guid employeeId, DateOnly date)
    {
        var rows = (await f.Connection.QueryAsync<RosterDayMinutesRow>(
            "SELECT * FROM [dbo].[fn_Ta_RosterDayMinutes](@Emp, @Date, @Date);",
            new { Emp = employeeId, Date = date.ToDateTime(TimeOnly.MinValue) }, f.Transaction)).ToList();
        rows.Should().ContainSingle();
        return rows[0];
    }

    private static async Task<List<RosterLeaveMinutesRow>> RosterLeaveAsync(TaGoldenFixture f, Guid employeeId, DateOnly from, DateOnly to)
        => (await f.Connection.QueryAsync<RosterLeaveMinutesRow>(
            "SELECT * FROM [dbo].[fn_Ta_RosterLeaveDayMinutes](@Emp, @From, @To) ORDER BY [WorkDate], [LeaveRequestId];",
            new { Emp = employeeId, From = from.ToDateTime(TimeOnly.MinValue), To = to.ToDateTime(TimeOnly.MinValue) }, f.Transaction)).ToList();

    private static int EngineLeave(GoldenDayRow day) => day.PaidLeaveMinutes + day.UnpaidLeaveMinutes + day.SocialInsuranceLeaveMinutes;

    // ------------------------------------------------------------------ Giờ chuẩn

    [TaEngineTheory]
    [InlineData("D_HC", "D0", true)]
    [InlineData("D_HC_SANG", "D0", true)]
    [InlineData("D_CTCT", "D0", true)]
    [InlineData("D_NIGHT", "D0", true)]
    [InlineData("D_HC_LUNCH", "D0", true)]
    [InlineData("D_HC_OT9", "D0", true)]
    [InlineData("D_HC", "Holiday", true)]
    [InlineData("D_HC_OPT", "D0", false)]
    [InlineData("D_OFF", "D0", false)]
    public async Task RequiredMinutes_EqualsEngine(string pattern, string dateName, bool positive)
    {
        var date = dateName == "Holiday" ? Holiday : D0;
        await using var f = await CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, date, pattern);

        var engine = await f.CalculateDayAsync(employee, date);
        var roster = await RosterDayAsync(f, employee, date);

        roster.RequiredMinutes.Should().Be(engine.RequiredMinutes);
        if (positive) roster.RequiredMinutes.Should().BeGreaterThan(0);
        else roster.RequiredMinutes.Should().Be(0);
        roster.IsHoliday.Should().Be(dateName == "Holiday");
    }

    [TaEngineFact]
    public async Task RequiredMinutes_IsZero_OnAnEmploymentGapDay()
    {
        await using var f = await CreateAsync();
        var employee = await f.NewEmployeeAsync(employmentEnd: "2099-03-01");

        var engine = await f.CalculateDayAsync(employee, D0);
        var roster = await RosterDayAsync(f, employee, D0);

        engine.RequiredMinutes.Should().Be(0);
        roster.RequiredMinutes.Should().Be(0);
        roster.IsEmployed.Should().BeFalse();
        roster.IsRequiredDay.Should().BeTrue("ngày vẫn có ca HC bắt buộc; chỉ ngoài hợp đồng");
    }

    // ------------------------------------------------------------------ Phút nghỉ

    public static IEnumerable<object?[]> LeaveCases()
    {
        var shapes = new (string Pattern, string Unit, string? Session, string Start, string End)[]
        {
            ("D_HC", "Day", null, "08:00", "17:30"),
            ("D_HC", "HalfDay", "AM", "08:00", "12:00"),
            ("D_HC", "HalfDay", "PM", "13:30", "17:30"),
            ("D_HC_SANG", "HalfDay", "AM", "08:00", "10:00"),
            ("D_HC_SANG", "HalfDay", "PM", "10:00", "12:00"),
            ("D_HC", "Hour", null, "10:00", "15:00"),
        };
        foreach (var type in new[] { "T_PAID", "T_UNPAID", "T_SI" })
            foreach (var s in shapes)
                yield return new object?[] { s.Pattern, type, s.Unit, s.Session, s.Start, s.End };
    }

    [TaEngineTheory]
    [MemberData(nameof(LeaveCases))]
    public async Task LeaveMinutes_EqualEngine(string pattern, string leaveType, string unit, string? session, string start, string end)
    {
        await using var f = await CreateAsync();
        var employee = await f.NewEmployeeAsync();
        if (pattern != "D_HC") await f.OverrideAsync(employee, D0, pattern);
        var request = await f.LeaveAsync(employee, D0, leaveType, unit, session, start, end);

        var engine = await f.CalculateDayAsync(employee, D0);
        var rows = await RosterLeaveAsync(f, employee, D0, D0);

        var row = rows.Should().ContainSingle().Subject;
        row.LeaveRequestId.Should().Be(request);
        row.WorkDate.Should().Be(D0.ToDateTime(TimeOnly.MinValue));
        row.Status.Should().Be("Approved");
        row.Unit.Should().Be(unit);
        row.HalfDaySession.Should().Be(session);
        row.Minutes.Should().Be(EngineLeave(engine)).And.BeGreaterThan(0);
        row.StartAt.Should().NotBeNull();
        row.EndAt.Should().BeAfter(row.StartAt!.Value);
    }

    [TaEngineFact]
    public async Task NightShift_DayLeave_IsTheWholeShift()
    {
        await using var f = await CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0, "D_NIGHT");
        await f.LeaveAsync(employee, D0, "T_PAID", "Day", null, "22:00", "2099-03-03 06:00");

        var engine = await f.CalculateDayAsync(employee, D0);
        var rows = await RosterLeaveAsync(f, employee, D0, D0.AddDays(1));

        var row = rows.Should().ContainSingle().Subject;
        row.WorkDate.Should().Be(D0.ToDateTime(TimeOnly.MinValue));
        row.Minutes.Should().Be(engine.RequiredMinutes).And.Be(480).And.Be(EngineLeave(engine));
        row.StartAt.Should().Be(At(D0, "22:00"));
        row.EndAt.Should().Be(At(D0, "2099-03-03 06:00"));
    }

    [TaEngineFact]
    public async Task LeaveMinutes_FollowTheCurrentShift_AfterAnOverride()
    {
        await using var f = await CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var request = await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "PM", "13:30", "17:30");
        await f.OverrideAsync(employee, D0, "D_HC_SANG");

        var engine = await f.CalculateDayAsync(employee, D0);
        var row = (await RosterLeaveAsync(f, employee, D0, D0)).Should().ContainSingle().Subject;
        var stored = await f.Connection.ExecuteScalarAsync<int>(
            "SELECT SUM([Minutes]) FROM [dbo].[Ta_LeaveRequestIntervals] WHERE [LeaveRequestId] = @Id;", new { Id = request }, f.Transaction);

        row.Minutes.Should().Be(EngineLeave(engine)).And.Be(120);
        row.Minutes.Should().NotBe(stored);
        row.StartAt.Should().Be(At(D0, "10:00"));
        row.EndAt.Should().Be(At(D0, "12:00"));
    }

    [TaEngineFact]
    public async Task LeaveOnHolidayOrDayOff_HasZeroMinutes_ButIsReturned()
    {
        await using var f = await CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var onHoliday = await f.LeaveAsync(employee, Holiday, "T_PAID", "Day", null, "08:00", "17:30");
        var onSaturday = await f.LeaveAsync(employee, Saturday, "T_PAID", "Day", null, "08:00", "17:30");

        (await f.CalculateDayAsync(employee, Holiday)).PaidLeaveMinutes.Should().Be(0);
        (await f.CalculateDayAsync(employee, Saturday)).PaidLeaveMinutes.Should().Be(0);
        var rows = await RosterLeaveAsync(f, employee, D0, Holiday);

        rows.Select(r => r.LeaveRequestId).Should().BeEquivalentTo(new[] { onSaturday, onHoliday });
        rows.Should().OnlyContain(r => r.Minutes == 0 && r.StartAt == null && r.EndAt == null);
    }

    [TaEngineFact]
    public async Task PendingLeave_IsReturned_WithStatusSubmitted()
    {
        await using var f = await CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var request = await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00", status: "Submitted");

        var row = (await RosterLeaveAsync(f, employee, D0, D0)).Should().ContainSingle().Subject;

        row.LeaveRequestId.Should().Be(request);
        row.Status.Should().Be("Submitted");
        row.Minutes.Should().Be(240);
    }

    [TaEngineFact]
    public async Task DraftRejectedCancelled_AreNotReturned()
    {
        await using var f = await CreateAsync();
        var employee = await f.NewEmployeeAsync();
        foreach (var status in new[] { "Draft", "Rejected", "Cancelled" })
            await f.LeaveAsync(employee, D0, "T_PAID", "Day", null, "08:00", "17:30", status: status);

        (await RosterLeaveAsync(f, employee, D0, D0)).Should().BeEmpty();
    }

    [TaEngineFact]
    public async Task LeaveDaysOutsideTheRange_AreNotReturned_AndIntervalsOfOneDayMerge()
    {
        await using var f = await CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var request = await f.LeaveAsync(employee, D0, "T_PAID", "Hour", null, "08:00", "09:00");
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_LeaveRequestIntervals] ([LeaveRequestId],[WorkDate],[Unit],[HalfDaySession],[StartAt],[EndAt],[Minutes])
              VALUES (@Id, @Date, N'Hour', NULL, @S, @E, 60);",
            new { Id = request, Date = D0.ToDateTime(TimeOnly.MinValue), S = At(D0, "15:00"), E = At(D0, "16:00") });

        var row = (await RosterLeaveAsync(f, employee, D0, D0)).Should().ContainSingle().Subject;
        var engine = await f.CalculateDayAsync(employee, D0);

        row.Minutes.Should().Be(120).And.Be(EngineLeave(engine));
        row.StartAt.Should().Be(At(D0, "08:00"));
        row.EndAt.Should().Be(At(D0, "16:00"));
        (await RosterLeaveAsync(f, employee, D0.AddDays(1), D0.AddDays(3))).Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Bảng phân ca

    [TaEngineFact]
    public async Task Roster_DaysJson_CarriesRequiredMinutes()
    {
        await using var f = await CreateAsync();
        var admin = await f.Connection.ExecuteScalarAsync<Guid?>(
            @"SELECT TOP 1 u.[Id] FROM [dbo].[Identity_Users] u
              JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
              JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              WHERE g.[Code] = N'ADMINISTRATORS' AND u.[IsActive] = 1", transaction: f.Transaction);
        admin.Should().NotBeNull("lane database phải có tài khoản quản trị từ seed");

        var employee = await f.NewEmployeeAsync();
        await f.OverrideAsync(employee, D0.AddDays(1), "D_HC_SANG");
        await f.OverrideAsync(employee, D0.AddDays(2), "D_HC_OPT");
        await f.OverrideAsync(employee, D0.AddDays(3), "D_NIGHT");

        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(admin!.Value);
        var service = new TaScheduleReadService(new TaTransactionSpExecutor(f.Connection, f.Transaction), user.Object);
        var page = await service.GetRosterAsync(new TaRosterQuery
        {
            EmployeeIds = new List<Guid> { employee },
            FromDate = D0.ToDateTime(TimeOnly.MinValue), ToDate = D0.AddDays(6).ToDateTime(TimeOnly.MinValue),
            PageNumber = 1, PageSize = 100
        });

        var days = page.Items.Should().ContainSingle().Subject.Days;
        var expected = (await f.Connection.QueryAsync<RosterDayMinutesRow>(
            "SELECT * FROM [dbo].[fn_Ta_RosterDayMinutes](@Emp, @From, @To) ORDER BY [WorkDate];",
            new { Emp = employee, From = D0.ToDateTime(TimeOnly.MinValue), To = D0.AddDays(6).ToDateTime(TimeOnly.MinValue) }, f.Transaction)).ToList();

        days.Select(d => (d.WorkDate, d.RequiredMinutes)).Should().Equal(expected.Select(e => (e.WorkDate, e.RequiredMinutes)));
        days.Select(d => d.RequiredMinutes).Should().Equal(480, 240, 0, 480, 480, 0, 0);
    }
}
