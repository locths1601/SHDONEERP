using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Giả lập ca (S3): service kiểm tra đầu vào TRƯỚC khi gọi thủ tục — thủ tục fail-closed trả rỗng cho mọi đầu vào sai, nên mỗi
/// luật mà <c>sp_Ta_Timecard_Simulate</c> (0178) kiểm phải được báo ở đây thành <c>TA_SIMULATION_INVALID_INPUT</c> với đường dẫn
/// trường; chỉ phần còn lại (ca / loại nghỉ không dùng được, không có quyền) là <c>TA_SIMULATION_NOT_FOUND</c>.
/// Thủ tục thật: <c>Integration/TaEngine/TaShiftSimulationSqlIntegrationTests</c>.
/// </summary>
public class TaShiftSimulationServiceTests
{
    private const string SetupView = "ta.setup.view";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaShiftSimulator> _simulator = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _shiftId = Guid.NewGuid();

    public TaShiftSimulationServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _permissions.Setup(p => p.HasPermissionAsync(_userId, SetupView, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        _simulator.Setup(s => s.SimulateAsync(_userId, _shiftId, It.IsAny<TaShiftSimulationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(SimResult());
    }

    private TaShiftSimulationService Service() => new(_simulator.Object, _currentUser.Object, _permissions.Object);

    private TaShiftSimulationRequest Valid() => new() { LegalEntityId = _le, DayKind = "Required" };

    private static TaShiftSimulationResult SimResult(IReadOnlyList<TaTimecardEngineOtRow>? otRows = null)
        => new(new TaTimecardEngineDayRow { EmployeeId = Guid.NewGuid(), DailyPatternId = Guid.NewGuid(), RecognizedCardCount = 1m },
            otRows ?? Array.Empty<TaTimecardEngineOtRow>(), 0, Array.Empty<TaSimPeriodRow>(), Array.Empty<TaSimSegmentRow>());

    private async Task<Result<TaShiftSimulationResult>> Run(Action<TaShiftSimulationRequest> edit)
    {
        var request = Valid();
        edit(request);
        return await Service().SimulateAsync(_shiftId, request);
    }

    /// <summary>Đầu vào sai: 400 với đúng trường đó, và thủ tục không bao giờ được gọi.</summary>
    private async Task ShouldBeInvalid(Action<TaShiftSimulationRequest> edit, string field)
    {
        _simulator.Invocations.Clear();
        var result = await Run(edit);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("TA_SIMULATION_INVALID_INPUT");
        result.Details.Should().NotBeNull();
        result.Details!.Select(d => d.Field).Should().Contain(field);
        _simulator.Verify(s => s.SimulateAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<TaShiftSimulationRequest>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    private async Task ShouldBeValid(Action<TaShiftSimulationRequest> edit)
    {
        var result = await Run(edit);
        result.Success.Should().BeTrue($"{result.ErrorCode}: {string.Join("; ", result.Details?.Select(d => d.Field + " " + d.Message) ?? [])}");
    }

    // ------------------------------------------------------------------ Kiểm tra đầu vào

    [Theory]
    [InlineData("Required", true)]
    [InlineData("Optional", true)]
    [InlineData("Holiday", true)]
    [InlineData("Weekend", false)]
    [InlineData("required", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public async Task DayKind_MustBe_Required_Optional_Holiday(string? dayKind, bool valid)
    {
        if (valid) await ShouldBeValid(r => r.DayKind = dayKind!);
        else await ShouldBeInvalid(r => r.DayKind = dayKind!, "dayKind");
    }

    [Fact]
    public async Task LegalEntity_IsRequired()
        => await ShouldBeInvalid(r => r.LegalEntityId = Guid.Empty, "legalEntityId");

    [Fact]
    public async Task Minutes_MustBe_0_To_2880()
    {
        await ShouldBeValid(r => r.Punches = [new TaSimPunch { Minute = 0 }, new TaSimPunch { Minute = 2880 }]);
        await ShouldBeInvalid(r => r.Punches = [new TaSimPunch { Minute = 480 }, new TaSimPunch { Minute = 2881 }], "punches[1].minute");
        await ShouldBeInvalid(r => r.Punches = [new TaSimPunch { Minute = -1 }], "punches[0].minute");
        await ShouldBeInvalid(r => r.Missions = [new TaSimMission { Unit = "Hour", StartMinute = -5, EndMinute = 600 }], "missions[0].startMinute");
        await ShouldBeInvalid(r => r.Missions = [new TaSimMission { Unit = "Day", EndMinute = 3000 }], "missions[0].endMinute");
        await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = Guid.NewGuid(), Unit = "Day", StartMinute = 2881 }], "leaves[0].startMinute");
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "TimeRange", StartMinute = 1080, EndMinute = 2900, Compensation = "Pay" }], "ots[0].endMinute");
        await ShouldBeInvalid(r => r.LateEarly = new TaSimLateEarly { LateInMinutes = -1 }, "lateEarly.lateInMinutes");
        await ShouldBeInvalid(r => r.LateEarly = new TaSimLateEarly { EarlyOutMinutes = -1 }, "lateEarly.earlyOutMinutes");
    }

    /// <summary>
    /// Final review M3: phút trễ / sớm cộng với phút của quy định trong <c>Calc_Allowance</c> dưới dạng INT — số quá lớn làm tràn
    /// (500). Trần 1440 phút / ngày, trả 400 đúng trường.
    /// </summary>
    [Fact]
    public async Task LateEarly_Minutes_AreCapped_At_1440()
    {
        await ShouldBeValid(r => r.LateEarly = new TaSimLateEarly { LateInMinutes = 1440, EarlyOutMinutes = 1440 });
        await ShouldBeInvalid(r => r.LateEarly = new TaSimLateEarly { LateInMinutes = 1441 }, "lateEarly.lateInMinutes");
        await ShouldBeInvalid(r => r.LateEarly = new TaSimLateEarly { EarlyOutMinutes = 1441 }, "lateEarly.earlyOutMinutes");
        await ShouldBeInvalid(r => r.LateEarly = new TaSimLateEarly { LateInMinutes = int.MaxValue }, "lateEarly.lateInMinutes");

        var result = await Run(r => r.LateEarly = new TaSimLateEarly { LateInMinutes = 2000 });
        result.Details!.Single(d => d.Field == "lateEarly.lateInMinutes").Message.Should().Be("Tối đa 1440 phút.");
    }

    [Fact]
    public async Task Leave_HalfDay_NeedsSession_AM_PM()
    {
        var type = Guid.NewGuid();
        await ShouldBeValid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "HalfDay", HalfDaySession = "AM" }]);
        await ShouldBeValid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "HalfDay", HalfDaySession = "PM" }]);
        await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "HalfDay" }], "leaves[0].halfDaySession");
        await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "HalfDay", HalfDaySession = "XX" }], "leaves[0].halfDaySession");
        await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "Week" }], "leaves[0].unit");
        await ShouldBeValid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "Day", HalfDaySession = "AM" }]);
        await ShouldBeValid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "Day" }]);
        await ShouldBeValid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "Hour", StartMinute = 480, EndMinute = 540 }]);
        await ShouldBeValid(r => r.Missions = [new TaSimMission { Unit = "Day", HalfDaySession = null }]);
        await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = Guid.Empty, Unit = "Day" }], "leaves[0].leaveTypeId");
        await ShouldBeInvalid(r => r.Missions = [new TaSimMission { Unit = "HalfDay", HalfDaySession = "XX", StartMinute = 480, EndMinute = 720 }],
            "missions[0].halfDaySession");
        await ShouldBeInvalid(r => r.Missions = [new TaSimMission { Unit = "Trip" }], "missions[0].unit");
    }

    /// <summary>
    /// Review I1: buổi của đơn nghỉ đi vào cột NVARCHAR(2) của thủ tục với MỌI đơn vị — chuỗi lạ trên đơn Day / Hour phải là 400,
    /// không phải lỗi SQL Msg 2628 (500).
    /// </summary>
    [Theory]
    [InlineData("Day")]
    [InlineData("Hour")]
    [InlineData("HalfDay")]
    public async Task Leave_Session_IsCheckedForEveryUnit(string unit)
        => await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave
        {
            LeaveTypeId = Guid.NewGuid(), Unit = unit, HalfDaySession = "MORNING", StartMinute = 480, EndMinute = 540,
        }], "leaves[0].halfDaySession");

    /// <summary>Mọi chuỗi đi vào cột độ dài cố định của thủ tục (đơn vị, buổi, chế độ, hình thức bù, loại ngày) đều bị chặn ở 400.</summary>
    [Fact]
    public async Task OverlongStrings_InEveryFixedWidthField_Are400()
    {
        var longText = new string('X', 40);
        await ShouldBeInvalid(r => r.DayKind = longText, "dayKind");
        await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = Guid.NewGuid(), Unit = longText }], "leaves[0].unit");
        await ShouldBeInvalid(r => r.Missions = [new TaSimMission { Unit = longText }], "missions[0].unit");
        await ShouldBeInvalid(r => r.Missions = [new TaSimMission { Unit = "Day", HalfDaySession = longText }], "missions[0].halfDaySession");
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = longText, Compensation = "Pay" }], "ots[0].mode");
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "TimeRange", StartMinute = 1050, EndMinute = 1100, Compensation = longText }],
            "ots[0].compensation");
    }

    [Fact]
    public async Task Leave_Hour_NeedsStartBeforeEnd()
    {
        var type = Guid.NewGuid();
        await ShouldBeValid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "Hour", StartMinute = 480, EndMinute = 600 }]);
        await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "Hour", StartMinute = 600, EndMinute = 600 }], "leaves[0].endMinute");
        await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "Hour", StartMinute = 480 }], "leaves[0].endMinute");
        await ShouldBeInvalid(r => r.Leaves = [new TaSimLeave { LeaveTypeId = type, Unit = "Hour", EndMinute = 600 }], "leaves[0].startMinute");
        // Công tác Hour / HalfDay giữ giờ nhập nên cũng cần khoảng giờ; Day / MultiDay lấy giờ từ ca.
        await ShouldBeInvalid(r => r.Missions = [new TaSimMission { Unit = "HalfDay", HalfDaySession = "AM", StartMinute = 720, EndMinute = 480 }],
            "missions[0].endMinute");
        await ShouldBeValid(r => r.Missions = [new TaSimMission { Unit = "Day" }, new TaSimMission { Unit = "MultiDay" }]);
    }

    [Fact]
    public async Task Ot_TimeRange_NeedsStartBeforeEnd()
    {
        await ShouldBeValid(r => r.Ots = [new TaSimOt { Mode = "TimeRange", StartMinute = 1050, EndMinute = 1200, Compensation = "Pay" }]);
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "TimeRange", StartMinute = 1200, EndMinute = 1050, Compensation = "Pay" }], "ots[0].endMinute");
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "TimeRange", EndMinute = 1200, Compensation = "Pay" }], "ots[0].startMinute");
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "Shift", Compensation = "Pay" }], "ots[0].mode");
    }

    [Fact]
    public async Task Ot_ByHour_NeedsAtLeastOneHourValue()
    {
        await ShouldBeValid(r => r.Ots = [new TaSimOt { Mode = "ByHour", AfterHours = 2m, Compensation = "CompOff" }]);
        await ShouldBeValid(r => r.Ots = [new TaSimOt { Mode = "ByHour", BeforeHours = 0m, CenterHours = 0.5m, Compensation = "Pay" }]);
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "ByHour", Compensation = "Pay" }], "ots[0]");
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "ByHour", BeforeHours = 0m, AfterHours = 0m, Compensation = "Pay" }], "ots[0]");
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "ByHour", BeforeHours = -1m, AfterHours = 2m, Compensation = "Pay" }], "ots[0].beforeHours");
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "ByHour", CenterHours = 25m, Compensation = "Pay" }], "ots[0].centerHours");
    }

    [Fact]
    public async Task Compensation_MustBe_Pay_CompOff()
    {
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "TimeRange", StartMinute = 1050, EndMinute = 1200, Compensation = "Cash" }],
            "ots[0].compensation");
        await ShouldBeInvalid(r => r.Ots = [new TaSimOt { Mode = "TimeRange", StartMinute = 1050, EndMinute = 1200, Compensation = "" }],
            "ots[0].compensation");
    }

    [Fact]
    public async Task Limits_10Punches_3Leaves_2Missions_3Ots()
    {
        var leave = new TaSimLeave { LeaveTypeId = Guid.NewGuid(), Unit = "Day" };
        var mission = new TaSimMission { Unit = "Day" };
        var ot = new TaSimOt { Mode = "TimeRange", StartMinute = 1050, EndMinute = 1100, Compensation = "Pay" };

        await ShouldBeValid(r =>
        {
            r.Punches = Enumerable.Range(0, 10).Select(i => new TaSimPunch { Minute = 480 + i }).ToList();
            r.Leaves = [leave, leave, leave];
            r.Missions = [mission, mission];
            r.Ots = [ot, ot, ot];
        });
        await ShouldBeInvalid(r => r.Punches = Enumerable.Range(0, 11).Select(i => new TaSimPunch { Minute = 480 + i }).ToList(), "punches");
        await ShouldBeInvalid(r => r.Leaves = [leave, leave, leave, leave], "leaves");
        await ShouldBeInvalid(r => r.Missions = [mission, mission, mission], "missions");
        await ShouldBeInvalid(r => r.Ots = [ot, ot, ot, ot], "ots");
    }

    [Fact]
    public async Task NullLists_AreTreatedAsEmpty()
        => await ShouldBeValid(r => { r.Punches = null!; r.Leaves = null!; r.Missions = null!; r.Ots = null!; });

    // ------------------------------------------------------------------ Người gọi / phạm vi

    [Fact]
    public async Task NotSignedIn_IsUnauthorized()
    {
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        (await Service().SimulateAsync(_shiftId, Valid())).ErrorCode.Should().Be("UNAUTHORIZED");
    }

    [Fact]
    public async Task NoSetupViewAtTheLegalEntity_Is_TA_SIMULATION_NOT_FOUND_AndTheProcedureIsNotCalled()
    {
        var request = Valid();
        request.LegalEntityId = Guid.NewGuid();

        var result = await Service().SimulateAsync(_shiftId, request);

        result.ErrorCode.Should().Be("TA_SIMULATION_NOT_FOUND");
        _simulator.Verify(s => s.SimulateAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<TaShiftSimulationRequest>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public async Task EmptySpResult_Maps_To_TA_SIMULATION_NOT_FOUND()
    {
        _simulator.Setup(s => s.SimulateAsync(_userId, _shiftId, It.IsAny<TaShiftSimulationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((TaShiftSimulationResult?)null);

        var result = await Service().SimulateAsync(_shiftId, Valid());

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("TA_SIMULATION_NOT_FOUND");
    }

    // ------------------------------------------------------------------ Kết quả

    [Fact]
    public async Task CompOffCredit_Is_Sum_Of_TaCompOffConversion_Earnings()
    {
        var request = Guid.NewGuid();
        var otRows = new[]
        {
            new TaTimecardEngineOtRow { OtRequestId = request, Compensation = "CompOff", PeriodSeq = 4, OtIndex = 1, RatePercent = 150m, ApprovedMinutes = 90 },
            new TaTimecardEngineOtRow { OtRequestId = Guid.NewGuid(), Compensation = "Pay", PeriodSeq = 4, OtIndex = 1, RatePercent = 150m, ApprovedMinutes = 60 },
        };
        _simulator.Setup(s => s.SimulateAsync(_userId, _shiftId, It.IsAny<TaShiftSimulationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(SimResult(otRows));

        var result = await Service().SimulateAsync(_shiftId, Valid());

        result.Success.Should().BeTrue();
        result.Data!.CompOffCreditMinutes.Should().Be(135, "90 phút nghỉ bù ở mức 150 % = 135 phút; OT trả tiền không vào sổ");
        result.Data.CompOffCreditMinutes.Should().Be(TaCompOffConversion.Earnings(otRows).Sum(e => e.Minutes));
        result.Data.OtRows.Should().HaveCount(2);
    }

    [Fact]
    public async Task TheVirtualEmployeeAndRandomDailyPattern_AreNotExposed()
    {
        var otRows = new[] { new TaTimecardEngineOtRow { EmployeeId = Guid.NewGuid(), OtRequestId = Guid.NewGuid(), Compensation = "Pay", ApprovedMinutes = 30 } };
        _simulator.Setup(s => s.SimulateAsync(_userId, _shiftId, It.IsAny<TaShiftSimulationRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(SimResult(otRows));

        var result = await Service().SimulateAsync(_shiftId, Valid());

        result.Data!.Day.DailyPatternId.Should().BeNull("mẫu ngày của giả lập là NEWID() ngẫu nhiên — không có ý nghĩa với người dùng");
        result.Data.Day.EmployeeId.Should().Be(Guid.Empty, "nhân viên ảo của giả lập là NEWID() ngẫu nhiên");
        result.Data.Day.RecognizedCardCount.Should().Be(1m);
        result.Data.OtRows.Should().OnlyContain(o => o.EmployeeId == Guid.Empty);
    }

    [Fact]
    public async Task AValidRequest_IsPassedToTheSimulator_WithTheCallerAndShift()
    {
        var request = Valid();
        request.Punches = [new TaSimPunch { Minute = 475 }, new TaSimPunch { Minute = 1055 }];

        (await Service().SimulateAsync(_shiftId, request)).Success.Should().BeTrue();

        _simulator.Verify(s => s.SimulateAsync(_userId, _shiftId, request, It.IsAny<CancellationToken>()), Times.Once);
    }
}
