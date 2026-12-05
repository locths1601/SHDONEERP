using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// S3 — giả lập ca qua service + <see cref="TaShiftSimulator"/> thật trên SQL Server (<c>sp_Ta_Timecard_Simulate</c>, migration 0178),
/// trong transaction của <see cref="TaGoldenFixture"/>. Kiểm hợp đồng JSON của đầu vào (tên khóa mà OPENJSON đọc), ánh xạ bốn
/// result set, và rằng phạm vi pháp nhân được thủ tục tự giữ (service ở đây được cho một bộ phân quyền cho phép tất cả).
/// </summary>
[Collection("SqlServer")]
public class TaShiftSimulationSqlIntegrationTests
{
    private static TaShiftSimulator Simulator(TaGoldenFixture f) => new(new TaTransactionSpExecutor(f.Connection, f.Transaction));

    /// <summary>Service với người gọi <paramref name="userId"/> và bộ phân quyền trả "có" cho mọi câu hỏi: chỉ thủ tục chặn phạm vi.</summary>
    private static TaShiftSimulationService Service(TaGoldenFixture f, Guid userId)
    {
        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(userId);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(),
            It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return new TaShiftSimulationService(Simulator(f), currentUser.Object, permissions.Object);
    }

    private static TaShiftSimulationRequest Request(TaGoldenFixture f, params int[] punches) => new()
    {
        LegalEntityId = f.LegalEntityId,
        DayKind = "Required",
        Punches = punches.Select(m => new TaSimPunch { Minute = m }).ToList(),
    };

    [TaEngineFact]
    public async Task Service_EndToEnd_FullDay()
    {
        await using var f = await CreateAsync();

        var result = await Service(f, f.SetupUserId).SimulateAsync(f.Shifts["HC"], Request(f, 475, 1055));

        result.Success.Should().BeTrue($"{result.ErrorCode}: {result.Message}");
        var data = result.Data!;
        data.Day.ShiftId.Should().Be(f.Shifts["HC"]);
        data.Day.ShiftCardCount.Should().Be(1.000m);
        data.Day.RecognizedCardCount.Should().Be(data.Day.ShiftCardCount, "đủ giờ cả ngày = đủ công của ca");
        data.Day.DayType.Should().Be("Workday");
        data.Day.DailyPatternId.Should().BeNull("mẫu ngày ảo của thủ tục không được trả ra");
        data.Day.EmployeeId.Should().Be(Guid.Empty, "nhân viên ảo của thủ tục không được trả ra");
        data.Day.FirstIn.Should().Be(TaShiftSimulation.NominalWorkDate.ToDateTime(new TimeOnly(7, 55)));
        data.Periods.Select(p => p.PeriodSeq).Should().Equal(1, 2, 3, 4);
        data.Periods[0].PStart.Should().Be(TaShiftSimulation.NominalWorkDate.ToDateTime(new TimeOnly(8, 0)));
        data.Segments.Should().NotBeEmpty().And.Contain(s => s.SegType == "Working");
        data.CompOffCreditMinutes.Should().Be(0);
    }

    [TaEngineFact]
    public async Task Service_EndToEnd_EveryInputKind_ReachesTheProcedure()
    {
        await using var f = await CreateAsync();
        var request = Request(f, 475, 1145);
        request.Leaves = [new TaSimLeave { LeaveTypeId = f.LeaveTypes["T_PAID"], Unit = "Hour", StartMinute = 480, EndMinute = 540 }];
        request.Missions = [new TaSimMission { Unit = "Hour", StartMinute = 600, EndMinute = 660 }];
        request.Ots = [new TaSimOt { Mode = "TimeRange", StartMinute = 1050, EndMinute = 1140, Compensation = "CompOff" }];
        request.LateEarly = new TaSimLateEarly { LateInMinutes = 5, EarlyOutMinutes = 0 };

        var result = await Service(f, f.SetupUserId).SimulateAsync(f.Shifts["HC"], request);

        result.Success.Should().BeTrue($"{result.ErrorCode}: {result.Message}");
        var data = result.Data!;
        data.Day.PaidLeaveMinutes.Should().Be(60, "nghỉ có lương theo giờ 08:00–09:00");
        data.Day.MissionMinutes.Should().Be(60, "công tác 10:00–11:00");
        data.OtRows.Should().Contain(o => o.Compensation == "CompOff" && o.ApprovedMinutes == 90 && o.RatePercent == 150m);
        data.CompOffCreditMinutes.Should().Be(135, "90 phút OT nghỉ bù ở mức 150 % = 135 phút ghi sổ");
        data.Segments.Should().Contain(s => s.SegType == "Leave").And.Contain(s => s.SegType == "Mission");
    }

    [TaEngineFact]
    public async Task LeaveTypeNotAllowedForTheUnit_Is_TA_SIMULATION_NOT_FOUND()
    {
        await using var f = await CreateAsync();
        await f.ExecAsync("UPDATE [dbo].[Ta_LeaveTypes] SET [AllowHour] = 0 WHERE [Id] = @Id", new { Id = f.LeaveTypes["T_PAID"] });
        var request = Request(f, 475, 1055);
        request.Leaves = [new TaSimLeave { LeaveTypeId = f.LeaveTypes["T_PAID"], Unit = "Hour", StartMinute = 480, EndMinute = 540 }];

        var result = await Service(f, f.SetupUserId).SimulateAsync(f.Shifts["HC"], request);

        result.ErrorCode.Should().Be("TA_SIMULATION_NOT_FOUND");
    }

    [TaEngineFact]
    public async Task UnknownShift_Is_TA_SIMULATION_NOT_FOUND()
    {
        await using var f = await CreateAsync();

        (await Service(f, f.SetupUserId).SimulateAsync(Guid.NewGuid(), Request(f, 475, 1055))).ErrorCode.Should().Be("TA_SIMULATION_NOT_FOUND");
    }

    /// <summary>
    /// Reviewer M6: người chỉ có <c>ta.setup.view</c> ở pháp nhân A gửi LegalEntityId = pháp nhân B (cùng một ca của B) — thủ tục
    /// tự chặn dù service được cho phép tất cả: simulator trả null, service trả <c>TA_SIMULATION_NOT_FOUND</c>.
    /// </summary>
    [TaEngineFact]
    public async Task SetupViewOnlyInLegalEntityA_PassingLegalEntityB_GetsNothing()
    {
        await using var f = await CreateAsync();
        var shiftOfB = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name],[ShiftCardCount],[TheoryNonOtMinutes])
              VALUES (@Id, @Le, @Code, N'Ca của pháp nhân B', 1, 480);
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired],[OtIndex],[AutoApproveOt])
              VALUES (NEWID(), @Id, 1, 480, 960, 1, 1, 1, 0, 0);",
            new { Id = shiftOfB, Le = f.OtherLegalEntityId, Code = f.Tag + "SHIFT_B" });
        var request = Request(f, 475, 965);
        request.LegalEntityId = f.OtherLegalEntityId;

        (await Simulator(f).SimulateAsync(f.SetupUserId, shiftOfB, request)).Should().BeNull("không có ta.setup.view ở pháp nhân B");
        (await Service(f, f.SetupUserId).SimulateAsync(shiftOfB, request)).ErrorCode.Should().Be("TA_SIMULATION_NOT_FOUND");

        // Đổi sang pháp nhân A (nơi người gọi có quyền) cũng không mượn được ca của B.
        request.LegalEntityId = f.LegalEntityId;
        (await Simulator(f).SimulateAsync(f.SetupUserId, shiftOfB, request)).Should().BeNull("ca của pháp nhân B không giả lập được dưới pháp nhân A");
    }
}
