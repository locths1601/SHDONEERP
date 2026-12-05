using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T21 — đơn nghỉ bị chặn khi vượt quỹ, kiểm QUA dịch vụ đơn nghỉ thật (EF InMemory, lịch cố định 8 giờ / ngày thứ Hai–thứ Sáu):
/// đơn chờ duyệt giữ chỗ, đơn bị từ chối / hủy trả lại quỹ, HR lập thay theo cùng quy tắc (Q-BAL-1); nghỉ theo giờ quy đổi theo
/// phút chuẩn của ca (Q-BAL-2); quỹ theo tháng chỉ dùng từ tháng đó và không chuyển sang năm sau (Q-BAL-3).
/// </summary>
public class TaBalanceLeaveGuardTests
{
    private const string WorkflowJson = @"{
        ""version"": 1, ""initialState"": ""PendingApproval"",
        ""states"": [
            { ""code"": ""PendingApproval"", ""name"": ""Chờ duyệt"", ""stateType"": 1 },
            { ""code"": ""Approved"", ""name"": ""Đã duyệt"", ""stateType"": 3 },
            { ""code"": ""Rejected"", ""name"": ""Từ chối"", ""stateType"": 4 },
            { ""code"": ""Cancelled"", ""name"": ""Đã hủy"", ""stateType"": 5 }
        ],
        ""transitions"": [
            { ""id"": ""approve"", ""fromState"": ""PendingApproval"", ""toState"": ""Approved"", ""action"": ""Approve"", ""requiredPermission"": ""ta.leave_request.approve"", ""targetStatus"": 2, ""requiresComment"": false },
            { ""id"": ""reject"", ""fromState"": ""PendingApproval"", ""toState"": ""Rejected"", ""action"": ""Reject"", ""requiredPermission"": ""ta.leave_request.approve"", ""targetStatus"": 3, ""requiresComment"": true }
        ]
    }";

    private const string Exceeded = "LEAVE_BALANCE_EXCEEDED";

    // Thứ Hai 05/01/2099 (01/01/2099 là thứ Năm); thứ Hai 02/02/2099.
    private static readonly DateOnly Mon = new(2099, 1, 5);
    private static readonly DateOnly FebMon = new(2099, 2, 2);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly ShdOneErpDbContext _c;
    private readonly User _employeeUser, _managerUser, _hrUser;
    private readonly Employee _employee;
    private readonly TaLeaveType _annual, _unpaid;

    public TaBalanceLeaveGuardTests()
    {
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _employeeUser = AddUser("nv");
        _managerUser = AddUser("ql");
        _hrUser = AddUser("hr");
        var manager = AddEmployee("QL001", _managerUser.Id, null);
        _employee = AddEmployee("NV001", _employeeUser.Id, manager.Id);
        // Phép năm: có trừ quỹ, cho nghỉ cả ngày / nửa ngày / theo giờ. Nghỉ không lương: không trừ quỹ.
        _annual = AddLeaveType("PN", new TaLeaveTypeValues(TaLeavePayTypes.Paid, true, true, true, true, false, null, 0));
        _unpaid = AddLeaveType("KL", new TaLeaveTypeValues(TaLeavePayTypes.Unpaid, false, true, true, true, false, null, 1));
        _c.WorkflowDefinitions.Add(new WorkflowDefinition("TA_LEAVE_REQUEST_APPROVAL", "Duyệt đơn nghỉ", "TaLeaveRequest", "PendingApproval", WorkflowJson));
        _c.SaveChanges();
        SignIn(_employeeUser);
    }

    // ------------------------------------------------------------------ Dựng dữ liệu

    private User AddUser(string name)
    {
        var user = new User($"{name}{Guid.NewGuid():N}"[..12], $"{name}@thu.local", "x", $"Người {name}");
        _c.Users.Add(user);
        _c.SaveChanges();
        return user;
    }

    private Employee AddEmployee(string code, Guid? userId, Guid? managerId)
    {
        var e = new Employee(code, Guid.NewGuid(), userId, _le, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", managerId,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        _c.Employees.Add(e);
        _c.SaveChanges();
        return e;
    }

    private TaLeaveType AddLeaveType(string code, TaLeaveTypeValues values)
    {
        var type = new TaLeaveType(null, code, $"Loại {code}", values, null);
        _c.TaLeaveTypes.Add(type);
        _c.SaveChanges();
        return type;
    }

    private void Entitle(decimal days, int year = 2099, int? month = null, TaLeaveType? type = null)
    {
        _c.TaLeaveEntitlements.Add(new TaLeaveEntitlement(_employee.Id, _le, (type ?? _annual).Id, year, month, days, null, null));
        _c.SaveChanges();
    }

    private void SignIn(User user) => _currentUser.Setup(u => u.UserId).Returns(user.Id);

    /// <summary>Dịch vụ đơn nghỉ thật của khu vực Đơn từ, nối với cổng quỹ phép thật như DI làm.</summary>
    private TaLeaveRequestService Leave()
    {
        var kernel = new TaApprovalKernel(_c, _currentUser.Object, _permissions.Object, new TaCurrentEmployeeResolver(_c, _currentUser.Object),
            new WorkflowExecutionService(_c, _currentUser.Object, _permissions.Object));
        var attachments = new TaRequestAttachmentService(_c, _currentUser.Object, kernel, Mock.Of<IDocumentStorageService>(), Mock.Of<ITaRequestAttachmentListReader>());
        return new TaLeaveRequestService(_c, kernel, attachments, new WeekdaySchedule(), new TaLeaveBalanceGuard(_c));
    }

    private static CreateTaLeaveRequestRequest Days(DateOnly from, int days, Guid leaveTypeId, bool submit = true) => new()
    {
        LeaveTypeId = leaveTypeId, FromDate = from.ToDateTime(TimeOnly.MinValue), ToDate = from.AddDays(days - 1).ToDateTime(TimeOnly.MinValue),
        Unit = "Day", Submit = submit
    };

    private static CreateTaLeaveRequestRequest Half(DateOnly day, string session, Guid leaveTypeId) => new()
    {
        LeaveTypeId = leaveTypeId, FromDate = day.ToDateTime(TimeOnly.MinValue), ToDate = day.ToDateTime(TimeOnly.MinValue),
        Unit = "HalfDay", HalfDaySession = session, Submit = true
    };

    private static CreateTaLeaveRequestRequest Hours(DateOnly day, string start, string end, Guid leaveTypeId) => new()
    {
        LeaveTypeId = leaveTypeId, FromDate = day.ToDateTime(TimeOnly.MinValue), ToDate = day.ToDateTime(TimeOnly.MinValue),
        Unit = "Hour", StartTime = start, EndTime = end, Submit = true
    };

    private async Task<Guid> SubmittedAsync(CreateTaLeaveRequestRequest request)
    {
        SignIn(_employeeUser);
        var created = await Leave().CreateMineAsync(request);
        created.Success.Should().BeTrue(created.Message);
        return created.Data!.Id;
    }

    private async Task ApproveAsync(Guid id)
    {
        SignIn(_managerUser);
        var approved = await Leave().ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = "" });
        approved.Success.Should().BeTrue(approved.Message);
        SignIn(_employeeUser);
    }

    // ------------------------------------------------------------------ Q-BAL-1: chặn khi vượt, đơn chờ duyệt giữ chỗ

    [Fact]
    public async Task Submit_IsBlocked_WhenADeductingLeaveTypeHasNoEntitlement()
    {
        var result = await Leave().CreateMineAsync(Days(Mon, 1, _annual.Id));

        result.ErrorCode.Should().Be(Exceeded);
        result.Message.Should().Contain("còn 0 ngày").And.Contain("cần 1 ngày");
        _c.TaLeaveRequests.Should().BeEmpty();
        _c.WorkflowInstances.Should().BeEmpty();
    }

    [Fact]
    public async Task PendingRequests_ReserveBalance()
    {
        Entitle(3m);
        await SubmittedAsync(Days(Mon, 3, _annual.Id)); // thứ Hai–thứ Tư, đang chờ duyệt

        var result = await Leave().CreateMineAsync(Days(Mon.AddDays(3), 1, _annual.Id));

        result.ErrorCode.Should().Be(Exceeded);
        (await _c.TaLeaveRequests.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task Request_IsAllowedExactlyUpToTheRemainingBalance_AndBlockedJustAboveIt()
    {
        Entitle(2.5m);
        await ApproveAsync(await SubmittedAsync(Days(Mon, 2, _annual.Id))); // đã duyệt 2 ngày → còn 0,5

        var oneDay = await Leave().CreateMineAsync(Days(Mon.AddDays(2), 1, _annual.Id));
        oneDay.ErrorCode.Should().Be(Exceeded, "1 ngày > 0,5 ngày còn lại");
        oneDay.Message.Should().Contain("còn 0,5 ngày").And.Contain("cần 1 ngày");

        var half = await Leave().CreateMineAsync(Half(Mon.AddDays(2), "AM", _annual.Id));
        half.Success.Should().BeTrue("0,5 ngày đúng bằng số còn lại: " + half.Message);

        var anotherHalf = await Leave().CreateMineAsync(Half(Mon.AddDays(2), "PM", _annual.Id));
        anotherHalf.ErrorCode.Should().Be(Exceeded, "quỹ đã hết sau nửa ngày đang chờ duyệt");
    }

    [Fact]
    public async Task RejectedAndCancelledRequests_GiveTheBalanceBack()
    {
        Entitle(1m);
        var rejected = await SubmittedAsync(Days(Mon, 1, _annual.Id));
        SignIn(_managerUser);
        (await Leave().RejectAsync(rejected, new TaRequestDecisionRequest { Comment = "Trùng lịch họp", RowVersionBase64 = "" })).Success.Should().BeTrue();

        var cancelled = await SubmittedAsync(Days(Mon.AddDays(1), 1, _annual.Id)); // được gửi vì đơn bị từ chối không chiếm quỹ
        (await Leave().CancelAsync(cancelled, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" })).Success.Should().BeTrue();

        var again = await Leave().CreateMineAsync(Days(Mon.AddDays(2), 1, _annual.Id));
        again.Success.Should().BeTrue("đơn đã hủy không chiếm quỹ: " + again.Message);
    }

    [Fact]
    public async Task LeaveTypeThatDoesNotDeduct_IsNeverChecked()
    {
        var result = await Leave().CreateMineAsync(Days(Mon, 5, _unpaid.Id));

        result.Success.Should().BeTrue(result.Message);
    }

    [Fact]
    public async Task OtherLeaveTypes_DoNotConsumeThisBalance()
    {
        Entitle(1m);
        await SubmittedAsync(Days(Mon, 3, _unpaid.Id));

        var result = await Leave().CreateMineAsync(Days(Mon.AddDays(3), 1, _annual.Id));

        result.Success.Should().BeTrue(result.Message);
    }

    [Fact]
    public async Task HrCreatingOnBehalf_FollowsTheSameRule_AtTheExactBoundary()
    {
        Entitle(2m);
        SignIn(_hrUser);
        _permissions.Setup(p => p.HasPermissionAsync(_hrUser.Id, "ta.leave_request.create", _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var tooMany = Days(Mon, 3, _annual.Id);
        tooMany.EmployeeId = _employee.Id;
        (await Leave().CreateForEmployeeAsync(tooMany)).ErrorCode.Should().Be(Exceeded);

        var exact = Days(Mon, 2, _annual.Id);
        exact.EmployeeId = _employee.Id;
        var ok = await Leave().CreateForEmployeeAsync(exact);
        ok.Success.Should().BeTrue(ok.Message);
    }

    [Fact]
    public async Task Draft_IsNotChecked_ButSubmittingItIs()
    {
        Entitle(1m);
        var draft = await Leave().CreateMineAsync(Days(Mon, 2, _annual.Id, submit: false));
        draft.Success.Should().BeTrue("đơn nháp chưa chiếm quỹ: " + draft.Message);

        var submitted = await Leave().SubmitAsync(draft.Data!.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" });

        submitted.ErrorCode.Should().Be(Exceeded);
        (await _c.TaLeaveRequests.SingleAsync()).Status.Should().Be(TaRequestStatuses.Draft);
    }

    // ------------------------------------------------------------------ Q-BAL-2: nghỉ theo giờ

    [Theory]
    [InlineData("0.13", true)]  // 60 phút ÷ 480 phút chuẩn = 0,125 ngày ≤ 0,13
    [InlineData("0.12", false)] // 0,125 > 0,12
    public async Task HourLeave_ConsumesMinutesOverTheShiftsStandardMinutes(string entitled, bool allowed)
    {
        Entitle(decimal.Parse(entitled, System.Globalization.CultureInfo.InvariantCulture));

        var result = await Leave().CreateMineAsync(Hours(Mon, "08:00", "09:00", _annual.Id));

        result.Success.Should().Be(allowed, result.Message);
        if (allowed) result.Data!.TotalDays.Should().Be(0.125m);
        else result.Message.Should().Contain("cần 0,125 ngày");
    }

    [Fact]
    public async Task HourLeave_AlreadyPending_ReservesItsDayFraction()
    {
        Entitle(0.25m);
        await SubmittedAsync(Hours(Mon, "08:00", "09:00", _annual.Id));              // 0,125
        await SubmittedAsync(Hours(Mon.AddDays(1), "08:00", "09:00", _annual.Id));   // 0,125 → vừa hết

        var result = await Leave().CreateMineAsync(Hours(Mon.AddDays(2), "08:00", "09:00", _annual.Id));

        result.ErrorCode.Should().Be(Exceeded);
    }

    // ------------------------------------------------------------------ Q-BAL-3: quỹ theo tháng, không chuyển năm

    [Fact]
    public async Task MonthlyEntitlement_IsUsableOnlyFromItsMonthOn()
    {
        Entitle(1m, month: 2);

        var january = await Leave().CreateMineAsync(Days(Mon, 1, _annual.Id));
        january.ErrorCode.Should().Be(Exceeded, "quỹ của tháng 2 chưa dùng được cho ngày nghỉ tháng 1");
        january.Message.Should().Contain("tháng 1");

        var february = await Leave().CreateMineAsync(Days(FebMon, 1, _annual.Id));
        february.Success.Should().BeTrue(february.Message);
    }

    [Fact]
    public async Task UnusedBalance_IsNotCarriedOverToTheNextYear()
    {
        Entitle(12m, year: 2098);

        var result = await Leave().CreateMineAsync(Days(Mon, 1, _annual.Id));

        result.ErrorCode.Should().Be(Exceeded);
        result.Message.Should().Contain("năm 2099");
    }

    [Fact]
    public async Task RequestSpanningTwoYears_IsCheckedAgainstEachYearsOwnBalance()
    {
        // Thứ Năm 31/12/2099 và thứ Sáu 01/01/2100: mỗi năm cần 1 ngày.
        Entitle(1m, year: 2099);
        var from = new DateOnly(2099, 12, 31);

        (await Leave().CreateMineAsync(Days(from, 2, _annual.Id))).ErrorCode.Should().Be(Exceeded, "năm 2100 chưa có quỹ");

        Entitle(1m, year: 2100);
        var ok = await Leave().CreateMineAsync(Days(from, 2, _annual.Id));
        ok.Success.Should().BeTrue(ok.Message);
    }

    /// <summary>Thứ Hai–thứ Sáu làm 08:00–12:00 và 13:00–17:00 (480 phút chuẩn); thứ Bảy, Chủ nhật nghỉ.</summary>
    private sealed class WeekdaySchedule : ITaRequestScheduleReader
    {
        public Task<IReadOnlyList<TaRequestScheduleDay>> GetDaysAsync(Guid employeeId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
        {
            var days = new List<TaRequestScheduleDay>();
            for (var d = fromDate; d <= toDate; d = d.AddDays(1))
            {
                var weekend = d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday;
                days.Add(new TaRequestScheduleDay
                {
                    WorkDate = d,
                    HasEmployment = true,
                    DayType = weekend ? "Weekend" : "Workday",
                    Periods = weekend ? new() : new()
                    {
                        new() { StartOffsetMinutes = 480, EndOffsetMinutes = 720, IsWorking = true },
                        new() { StartOffsetMinutes = 720, EndOffsetMinutes = 780, IsWorking = false },
                        new() { StartOffsetMinutes = 780, EndOffsetMinutes = 1020, IsWorking = true },
                    }
                });
            }
            return Task.FromResult<IReadOnlyList<TaRequestScheduleDay>>(days);
        }
    }
}
