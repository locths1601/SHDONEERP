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
/// T26 — dùng nghỉ bù qua loại nghỉ có cờ "trừ sổ nghỉ bù" (Q-COMP-2, TBD – default applied): đơn bị chặn khi số dư sổ không đủ.
/// Kiểm QUA dịch vụ đơn nghỉ thật (EF InMemory, ca 8 giờ thứ Hai–thứ Sáu) như DI nối cổng quỹ phép. Số dư dùng được =
/// Σ sổ − đơn chờ duyệt − đơn đã duyệt mà tính công chưa ghi vào sổ (cùng công thức với <c>fn_Ta_CompOff_Pending</c>).
/// </summary>
public class TaBalanceCompOffGuardTests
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

    private const string Exceeded = "COMP_OFF_BALANCE_EXCEEDED";

    // Thứ Hai 05/01/2099.
    private static readonly DateOnly Mon = new(2099, 1, 5);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly ShdOneErpDbContext _c;
    private readonly User _employeeUser, _managerUser;
    private readonly Employee _employee;
    private readonly TaLeaveType _compOff, _paidNoBalance;

    public TaBalanceCompOffGuardTests()
    {
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _employeeUser = AddUser("nv");
        _managerUser = AddUser("ql");
        var manager = AddEmployee("QL001", _managerUser.Id, null);
        _employee = AddEmployee("NV001", _employeeUser.Id, manager.Id);
        _compOff = AddLeaveType("NB", new TaLeaveTypeValues(TaLeavePayTypes.Paid, false, true, true, true, false, null, 0, DebitsCompOff: true));
        _paidNoBalance = AddLeaveType("CL", new TaLeaveTypeValues(TaLeavePayTypes.Paid, false, true, true, true, false, null, 1));
        _c.WorkflowDefinitions.Add(new WorkflowDefinition("TA_LEAVE_REQUEST_APPROVAL", "Duyệt đơn nghỉ", "TaLeaveRequest", "PendingApproval", WorkflowJson));
        _c.SaveChanges();
        SignIn(_employeeUser);
    }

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

    private void Earned(int minutes, DateOnly? on = null)
    {
        _c.TaCompOffLedger.Add(TaCompOffLedgerEntry.Posted(TaCompOffSourceTypes.Ot, Guid.NewGuid(), _employee.Id, _le, on ?? Mon.AddDays(-10), minutes,
            null, null, DateTime.UtcNow));
        _c.SaveChanges();
    }

    private void SignIn(User user) => _currentUser.Setup(u => u.UserId).Returns(user.Id);

    private TaLeaveRequestService Leave()
    {
        var kernel = new TaApprovalKernel(_c, _currentUser.Object, _permissions.Object, new TaCurrentEmployeeResolver(_c, _currentUser.Object),
            new WorkflowExecutionService(_c, _currentUser.Object, _permissions.Object));
        var attachments = new TaRequestAttachmentService(_c, _currentUser.Object, kernel, Mock.Of<IDocumentStorageService>(), Mock.Of<ITaRequestAttachmentListReader>());
        return new TaLeaveRequestService(_c, kernel, attachments, new WeekdaySchedule(), new TaLeaveBalanceGuard(_c));
    }

    private static CreateTaLeaveRequestRequest Day(DateOnly day, Guid leaveTypeId) => new()
    {
        LeaveTypeId = leaveTypeId, FromDate = day.ToDateTime(TimeOnly.MinValue), ToDate = day.ToDateTime(TimeOnly.MinValue), Unit = "Day", Submit = true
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
        (await Leave().ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = "" })).Success.Should().BeTrue();
        SignIn(_employeeUser);
    }

    [Fact]
    public async Task ACompOffLeave_IsBlocked_WhenTheLedgerIsEmpty()
    {
        var result = await Leave().CreateMineAsync(Day(Mon, _compOff.Id));

        result.ErrorCode.Should().Be(Exceeded);
        result.Message.Should().Contain("còn 0 phút").And.Contain("cần 480 phút");
        _c.TaLeaveRequests.Should().BeEmpty();
    }

    [Fact]
    public async Task ALeaveTypeThatDebitsNeitherBalance_IsNeverChecked()
    {
        (await Leave().CreateMineAsync(Day(Mon, _paidNoBalance.Id))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task ACompOffLeave_IsAllowedUpToTheBalance_AndAPendingRequestReservesIt()
    {
        Earned(135);
        Earned(345);

        await SubmittedAsync(Day(Mon, _compOff.Id)); // 480 = toàn bộ số dư, đang chờ duyệt

        var next = await Leave().CreateMineAsync(Hours(Mon.AddDays(1), "08:00", "09:00", _compOff.Id));
        next.ErrorCode.Should().Be(Exceeded, "đơn chờ duyệt đã giữ hết 480 phút");
        next.Message.Should().Contain("còn 0 phút").And.Contain("cần 60 phút");
    }

    [Fact]
    public async Task AnApprovedLeave_CountsOnce_BeforeAndAfterRecalculationPostsItToTheLedger()
    {
        Earned(600);
        var approved = await SubmittedAsync(Day(Mon, _compOff.Id));
        await ApproveAsync(approved);

        // Đã duyệt, tính công chưa chạy: 600 − 480 = 120 còn lại.
        (await Leave().CreateMineAsync(Hours(Mon.AddDays(1), "08:00", "10:30", _compOff.Id))).ErrorCode.Should().Be(Exceeded);

        // Tính công ghi dòng dùng nghỉ bù −480: vẫn 120, không trừ hai lần.
        _c.TaCompOffLedger.Add(TaCompOffLedgerEntry.Posted(TaCompOffSourceTypes.LeaveUse, approved, _employee.Id, _le, Mon, -480, null, null, DateTime.UtcNow));
        await _c.SaveChangesAsync();
        (await Leave().CreateMineAsync(Hours(Mon.AddDays(1), "08:00", "10:30", _compOff.Id))).ErrorCode.Should().Be(Exceeded, "150 > 120");
        (await Leave().CreateMineAsync(Hours(Mon.AddDays(1), "08:00", "10:00", _compOff.Id))).Success.Should().BeTrue("120 phút đúng bằng số còn lại");
    }

    [Fact]
    public async Task HrAdjustments_CountInTheBalance_BothWays()
    {
        Earned(480);
        _c.TaCompOffLedger.Add(TaCompOffLedgerEntry.Adjustment(_employee.Id, _le, Mon.AddDays(-1), -240, "Thu hồi phần ghi nhầm", null, null, DateTime.UtcNow));
        await _c.SaveChangesAsync();

        (await Leave().CreateMineAsync(Day(Mon, _compOff.Id))).ErrorCode.Should().Be(Exceeded);
        (await Leave().CreateMineAsync(Hours(Mon, "08:00", "12:00", _compOff.Id))).Success.Should().BeTrue("240 phút còn lại");
    }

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
