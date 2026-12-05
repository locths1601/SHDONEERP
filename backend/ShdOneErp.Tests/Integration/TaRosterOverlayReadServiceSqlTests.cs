using Dapper;
using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.Integration.TaEngine;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Roster tổng hợp, Task 4 — <see cref="TaScheduleReadService"/> ánh xạ hai SP mới (0182, 0183) sang DTO và
/// <c>RequiredMinutes</c> của ô roster (0181). Dữ liệu golden (ca HC 480 phút, T2–T6; năm 2099; rollback cuối test).
/// </summary>
[Collection("SqlServer")]
public class TaRosterOverlayReadServiceSqlTests
{
    public sealed class RosterOverlayFactAttribute : FactAttribute
    {
        public RosterOverlayFactAttribute() => Skip = TestDatabase.SkipReason(
            @"SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Schedule_RosterRequests_GetList') IS NOT NULL
                           AND OBJECT_ID(N'dbo.sp_Ta_Schedule_RosterSummary_Get') IS NOT NULL
                           AND OBJECT_ID(N'dbo.fn_Ta_RosterDayMinutes') IS NOT NULL THEN 1 ELSE 0 END",
            "DB chưa chạy migration 20261206_0181..0183.");
    }

    [RosterOverlayFact]
    public async Task ReadService_MapsRequestsAndSummary()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var admin = await f.Connection.QuerySingleAsync<Guid>(
            @"SELECT TOP 1 u.[Id] FROM [dbo].[Identity_Users] u
              JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
              JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              WHERE g.[Code] = N'ADMINISTRATORS' AND u.[IsActive] = 1", transaction: f.Transaction);
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00", status: "Approved");
        await f.MissionAsync(employee, D0.AddDays(1), "Hour", "09:00", "11:00", status: "Submitted");

        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(admin);
        var read = new TaScheduleReadService(new TaTransactionSpExecutor(f.Connection, f.Transaction), user.Object);
        var from = D0.ToDateTime(TimeOnly.MinValue);
        var to = D0.AddDays(6).ToDateTime(TimeOnly.MinValue);

        var requests = await read.GetRosterRequestsAsync(
            new TaRosterRequestsQuery { EmployeeIds = new List<Guid> { employee, employee }, FromDate = from, ToDate = to });

        requests.Should().HaveCount(2);
        var leave = requests.Single(r => r.RequestType == "Leave");
        leave.EmployeeId.Should().Be(employee);
        leave.WorkDate.Should().Be(from);
        leave.Status.Should().Be("Approved");
        leave.Minutes.Should().BePositive();
        leave.RowVersion.Should().NotBeNullOrEmpty();
        leave.RowVersionBase64.Should().Be(Convert.ToBase64String(leave.RowVersion!));
        leave.Unit.Should().Be("HalfDay");
        leave.HalfDaySession.Should().Be("AM");
        leave.LeaveTypeName.Should().NotBeNull("quản trị có ta.leave_request.view");
        var mission = requests.Single(r => r.RequestType == "Mission");
        mission.Status.Should().Be("Submitted");
        mission.WorkDate.Should().Be(from.AddDays(1));
        mission.RowVersionBase64.Should().NotBeNullOrEmpty();

        var summary = await read.GetRosterSummaryAsync(
            new TaRosterSummaryQuery { EmployeeIds = new List<Guid> { employee }, FromDate = from, ToDate = to });

        summary.EmployeeCount.Should().Be(1);
        summary.TooLarge.Should().BeFalse();
        summary.MaxEmployees.Should().Be(500);
        summary.Days.Should().HaveCount(7);
        summary.Days[0].WorkDate.Should().Be(from);
        summary.Days[0].ScheduledCount.Should().Be(1);
        summary.ShiftCounts.Should().Contain(s => s.WorkDate == from && s.ShiftCode == f.Tag + "HC" && s.Count == 1);

        var roster = await read.GetRosterAsync(
            new TaRosterQuery { EmployeeIds = new List<Guid> { employee }, FromDate = from, ToDate = to, PageNumber = 1, PageSize = 25 });

        var days = roster.Items.Should().ContainSingle().Subject.Days;
        days.Single(d => d.WorkDate == from).RequiredMinutes.Should().Be(480);
        days.Single(d => d.WorkDate == from.AddDays(5)).RequiredMinutes.Should().Be(0, "thứ Bảy không bắt buộc");
    }
}
