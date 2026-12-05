using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T29 — cấp duyệt bổ sung theo điều kiện (TA-DEC-04) ở tầng service (EF InMemory). Đơn nghỉ đi trọn luồng qua nhân duyệt;
/// điều kiện của đơn công tác / OT / trễ-sớm kiểm ở bộ lập chuỗi cấp (<see cref="ITaApprovalLevelPlanner"/>).
/// Không cấu hình = y như T19; cấu hình chỉ đọc lúc gửi duyệt (chuỗi cấp của đơn đã gửi đã chốt);
/// người quyết định cấp bổ sung bị nhân duyệt kiểm như cấp 1.
/// </summary>
public class TaRequestsApprovalLevelsTests
{
    /// <summary>Cùng nội dung với phiên bản 2 của TA_LEAVE_REQUEST_APPROVAL ở migration 20261205_0169.</summary>
    private const string WorkflowJsonV2 = @"{
        ""version"": 2, ""initialState"": ""PendingApproval"",
        ""states"": [
            { ""code"": ""PendingApproval"", ""name"": ""Chờ duyệt"", ""stateType"": 1 },
            { ""code"": ""PendingExtraApproval"", ""name"": ""Chờ duyệt cấp bổ sung"", ""stateType"": 2 },
            { ""code"": ""Approved"", ""name"": ""Đã duyệt"", ""stateType"": 3 },
            { ""code"": ""Rejected"", ""name"": ""Từ chối"", ""stateType"": 4 },
            { ""code"": ""Cancelled"", ""name"": ""Đã hủy"", ""stateType"": 5 }
        ],
        ""transitions"": [
            { ""id"": ""approve"", ""fromState"": ""PendingApproval"", ""toState"": ""Approved"", ""action"": ""Approve"", ""requiredPermission"": ""ta.leave_request.approve"", ""targetStatus"": 2 },
            { ""id"": ""reject"", ""fromState"": ""PendingApproval"", ""toState"": ""Rejected"", ""action"": ""Reject"", ""requiredPermission"": ""ta.leave_request.approve"", ""targetStatus"": 3, ""requiresComment"": true },
            { ""id"": ""approve-level"", ""fromState"": ""PendingApproval"", ""toState"": ""PendingExtraApproval"", ""action"": ""ApproveLevel"", ""requiredPermission"": ""ta.leave_request.approve"", ""targetStatus"": 1 },
            { ""id"": ""approve-level-next"", ""fromState"": ""PendingExtraApproval"", ""toState"": ""PendingExtraApproval"", ""action"": ""ApproveLevel"", ""requiredPermission"": ""ta.leave_request.approve"", ""targetStatus"": 1 },
            { ""id"": ""approve-extra"", ""fromState"": ""PendingExtraApproval"", ""toState"": ""Approved"", ""action"": ""Approve"", ""requiredPermission"": ""ta.leave_request.approve"", ""targetStatus"": 2 },
            { ""id"": ""reject-extra"", ""fromState"": ""PendingExtraApproval"", ""toState"": ""Rejected"", ""action"": ""Reject"", ""requiredPermission"": ""ta.leave_request.approve"", ""targetStatus"": 3, ""requiresComment"": true }
        ]
    }";

    /// <summary>Phiên bản 1 (0112): chỉ một cấp.</summary>
    private const string WorkflowJsonV1 = @"{
        ""version"": 1, ""initialState"": ""PendingApproval"",
        ""states"": [
            { ""code"": ""PendingApproval"", ""name"": ""Chờ duyệt"", ""stateType"": 1 },
            { ""code"": ""Approved"", ""name"": ""Đã duyệt"", ""stateType"": 3 },
            { ""code"": ""Rejected"", ""name"": ""Từ chối"", ""stateType"": 4 }
        ],
        ""transitions"": [
            { ""id"": ""approve"", ""fromState"": ""PendingApproval"", ""toState"": ""Approved"", ""action"": ""Approve"", ""targetStatus"": 2 },
            { ""id"": ""reject"", ""fromState"": ""PendingApproval"", ""toState"": ""Rejected"", ""action"": ""Reject"", ""targetStatus"": 3, ""requiresComment"": true }
        ]
    }";

    private const string Approve = "ta.leave_request.approve";

    // Thứ Hai 05/01/2099 … thứ Sáu 09/01/2099.
    private static readonly DateOnly Mon = new(2099, 1, 5);
    private static readonly DateOnly Tue = Mon.AddDays(1);
    private static readonly DateOnly Thu = Mon.AddDays(3);
    private static readonly DateOnly Fri = Mon.AddDays(4);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    private readonly ShdOneErpDbContext _c;
    private readonly User _employeeUser, _managerUser, _directorUser, _hrUser, _hr2User, _strangerUser;
    private readonly Employee _employee, _manager, _director;
    private readonly TaLeaveType _annual;

    public TaRequestsApprovalLevelsTests()
    {
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _employeeUser = AddUser("nv");
        _managerUser = AddUser("ql");
        _directorUser = AddUser("gd");
        _hrUser = AddUser("hr");
        _hr2User = AddUser("hr2");
        _strangerUser = AddUser("khac");
        _director = AddEmployee("GD001", _le, _directorUser.Id, managerId: null);
        _manager = AddEmployee("QL001", _le, _managerUser.Id, _director.Id);
        _employee = AddEmployee("NV001", _le, _employeeUser.Id, _manager.Id);
        _annual = new TaLeaveType(null, "PN", "Phép năm", new TaLeaveTypeValues(TaLeavePayTypes.Paid, true, true, true, true, false, null, 0), null);
        _c.TaLeaveTypes.Add(_annual);
        _c.WorkflowDefinitions.Add(new WorkflowDefinition("TA_LEAVE_REQUEST_APPROVAL", "Duyệt đơn nghỉ", "TaLeaveRequest", "PendingApproval", WorkflowJsonV2));
        _c.SaveChanges();
        Grant(_hrUser, Approve, _le);
        Grant(_hr2User, Approve, _le);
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

    private Employee AddEmployee(string code, Guid legalEntityId, Guid? userId, Guid? managerId)
    {
        var e = new Employee(code, Guid.NewGuid(), userId, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", managerId,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        _c.Employees.Add(e);
        _c.SaveChanges();
        return e;
    }

    private TaApprovalLevelRule AddRule(string requestType, string condition, decimal? threshold, Guid? approverEmployeeId, Guid? legalEntityId = null,
        int sortOrder = 1, bool active = true)
    {
        var rule = new TaApprovalLevelRule(legalEntityId ?? _le, new TaApprovalLevelRuleValues(requestType, condition, threshold, approverEmployeeId, sortOrder, active, null), null);
        _c.TaApprovalLevelRules.Add(rule);
        _c.SaveChanges();
        return rule;
    }

    private void SignIn(User user) => _currentUser.Setup(u => u.UserId).Returns(user.Id);

    private void Grant(User user, string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(user.Id, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private TaApprovalKernel Kernel() => new(_c, _currentUser.Object, _permissions.Object, new TaCurrentEmployeeResolver(_c, _currentUser.Object),
        new WorkflowExecutionService(_c, _currentUser.Object, _permissions.Object));

    private TaLeaveRequestService Leave()
    {
        var kernel = Kernel();
        var attachments = new TaRequestAttachmentService(_c, _currentUser.Object, kernel, Mock.Of<IDocumentStorageService>(), Mock.Of<ITaRequestAttachmentListReader>());
        return new TaLeaveRequestService(_c, kernel, attachments, new WorkdaysOnly());
    }

    private async Task<TaLeaveRequest> SubmitLeaveAsync(DateOnly from, DateOnly to)
    {
        SignIn(_employeeUser);
        var created = await Leave().CreateMineAsync(new CreateMyTaLeaveRequestRequest
        {
            LeaveTypeId = _annual.Id, FromDate = from.ToDateTime(TimeOnly.MinValue), ToDate = to.ToDateTime(TimeOnly.MinValue), Unit = "Day", Submit = true
        });
        created.Success.Should().BeTrue(created.Message);
        return await Load(created.Data!.Id);
    }

    private Task<TaLeaveRequest> Load(Guid id) => _c.TaLeaveRequests.SingleAsync(r => r.Id == id);

    private Task<WorkflowInstance> Instance(TaRequestBase request) => _c.WorkflowInstances.SingleAsync(i => i.Id == request.WorkflowInstanceId);

    private Task<List<TaRequestApprovalStep>> Steps(TaRequestBase request)
        => _c.TaRequestApprovalSteps.Where(s => s.WorkflowInstanceId == request.WorkflowInstanceId).OrderBy(s => s.LevelNo).ToListAsync();

    private async Task<Result> DecideAsync(User user, Guid requestId, bool approve, string? comment = null)
    {
        SignIn(user);
        var request = await Load(requestId);
        var decision = new TaRequestDecisionRequest { Comment = comment, RowVersionBase64 = Convert.ToBase64String(request.RowVersion) };
        return approve ? await Leave().ApproveAsync(requestId, decision) : await Leave().RejectAsync(requestId, decision);
    }

    private Task<List<(string Action, Guid Actor)>> HistoryAsync(TaRequestBase request)
        => _c.WorkflowHistories.Where(h => h.InstanceId == request.WorkflowInstanceId).OrderBy(h => h.OccurredAtUtc)
            .Select(h => ValueTuple.Create(h.Action, h.ActorUserId)).ToListAsync();

    // ------------------------------------------------------------------ Không cấu hình = T19

    [Fact]
    public async Task WithoutAnyRule_TheDirectManagerAloneApproves_AndNoLevelIsRecorded()
    {
        var request = await SubmitLeaveAsync(Mon, Fri);

        (await DecideAsync(_managerUser, request.Id, approve: true)).Success.Should().BeTrue();

        (await Load(request.Id)).Status.Should().Be(TaRequestStatuses.Approved);
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Approved);
        (await Steps(request)).Should().BeEmpty("một cấp như T19: không ghi chuỗi cấp");
    }

    [Fact]
    public async Task ARuleThatDoesNotMatch_LeavesTheRequestAtOneLevel()
    {
        AddRule("Leave", TaApprovalConditions.LeaveDaysAbove, 3m, _director.Id);
        var request = await SubmitLeaveAsync(Mon, Tue); // 2 ngày ≤ 3

        (await DecideAsync(_managerUser, request.Id, approve: true)).Success.Should().BeTrue();

        (await Load(request.Id)).Status.Should().Be(TaRequestStatuses.Approved);
    }

    // ------------------------------------------------------------------ Hai cấp

    [Fact]
    public async Task ALongLeave_IsApprovedOnlyAfterTheExtraLevel_AndEachLevelsDeciderIsInTheHistory()
    {
        AddRule("Leave", TaApprovalConditions.LeaveDaysAbove, 3m, _director.Id);
        var request = await SubmitLeaveAsync(Mon, Fri); // 5 ngày > 3

        var steps = await Steps(request);
        steps.Select(s => (s.LevelNo, s.ApproverUserId, s.Status)).Should().Equal(
            (1, (Guid?)_managerUser.Id, TaApprovalStepStatuses.Pending),
            (2, (Guid?)_directorUser.Id, TaApprovalStepStatuses.Waiting));
        steps[1].Description.Should().Be("Nghỉ trên 3 ngày");

        var first = await DecideAsync(_managerUser, request.Id, approve: true, comment: "Đồng ý cấp 1");
        first.Success.Should().BeTrue(first.Message);
        var afterFirst = await Load(request.Id);
        afterFirst.Status.Should().Be(TaRequestStatuses.Submitted, "còn cấp bổ sung");
        afterFirst.DecidedByUserId.Should().BeNull();
        var instance = await Instance(request);
        instance.Status.Should().Be(WorkflowStatus.Pending);
        instance.CurrentState.Should().Be("PendingExtraApproval");
        instance.AssignedUserId.Should().Be(_directorUser.Id);

        var second = await DecideAsync(_directorUser, request.Id, approve: true);
        second.Success.Should().BeTrue(second.Message);

        var approved = await Load(request.Id);
        approved.Status.Should().Be(TaRequestStatuses.Approved);
        approved.DecidedByUserId.Should().Be(_directorUser.Id);
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Approved);
        (await HistoryAsync(request)).Should().Equal(("Submit", _employeeUser.Id), ("ApproveLevel", _managerUser.Id), ("Approve", _directorUser.Id));
        (await Steps(request)).Select(s => (s.Status, s.DecidedByUserId)).Should().Equal(
            (TaApprovalStepStatuses.Approved, (Guid?)_managerUser.Id), (TaApprovalStepStatuses.Approved, (Guid?)_directorUser.Id));
    }

    [Fact]
    public async Task RejectingAtTheExtraLevel_RejectsTheRequest()
    {
        AddRule("Leave", TaApprovalConditions.Always, null, _director.Id);
        var request = await SubmitLeaveAsync(Mon, Mon);
        (await DecideAsync(_managerUser, request.Id, approve: true)).Success.Should().BeTrue();

        var rejected = await DecideAsync(_directorUser, request.Id, approve: false, comment: "Không đủ người");

        rejected.Success.Should().BeTrue(rejected.Message);
        var r = await Load(request.Id);
        r.Status.Should().Be(TaRequestStatuses.Rejected);
        r.DecidedByUserId.Should().Be(_directorUser.Id);
        (await Steps(request)).Select(s => s.Status).Should().Equal(TaApprovalStepStatuses.Approved, TaApprovalStepStatuses.Rejected);
    }

    [Fact]
    public async Task TwoMatchingRules_AddTwoLevelsInTheirOrder_AndARuleOfAnotherLegalEntityOrInactiveOneIsIgnored()
    {
        var deputy = AddEmployee("PGD01", _le, _hr2User.Id, null);
        AddRule("Leave", TaApprovalConditions.Always, null, _director.Id, sortOrder: 2);
        AddRule("Leave", TaApprovalConditions.LeaveDaysAbove, 1m, deputy.Id, sortOrder: 1);
        AddRule("Leave", TaApprovalConditions.Always, null, _director.Id, legalEntityId: _otherLe);
        AddRule("Leave", TaApprovalConditions.Always, null, null, active: false);

        var request = await SubmitLeaveAsync(Mon, Tue);

        (await Steps(request)).Select(s => s.ApproverUserId).Should().Equal(_managerUser.Id, _hr2User.Id, _directorUser.Id);
    }

    [Fact]
    public async Task AnExtraLevelWhoseApproverAlreadyDecidesAnEarlierLevel_IsNotAddedTwice()
    {
        AddRule("Leave", TaApprovalConditions.Always, null, _manager.Id);

        var request = await SubmitLeaveAsync(Mon, Mon);

        (await Steps(request)).Should().BeEmpty("quản lý trực tiếp đã là cấp 1");
        (await DecideAsync(_managerUser, request.Id, approve: true)).Success.Should().BeTrue();
        (await Load(request.Id)).Status.Should().Be(TaRequestStatuses.Approved);
    }

    [Fact]
    public async Task AnExtraLevelWithoutANamedApprover_OrWhoseApproverIsTheRequester_GoesToTheLegalEntitysApprovers()
    {
        AddRule("Leave", TaApprovalConditions.Always, null, null, sortOrder: 1);
        var request = await SubmitLeaveAsync(Mon, Mon);
        (await Steps(request)).Select(s => s.ApproverUserId).Should().Equal(_managerUser.Id, null);

        (await DecideAsync(_managerUser, request.Id, approve: true)).Success.Should().BeTrue();
        (await Instance(request)).AssignedUserId.Should().BeNull();
        (await DecideAsync(_directorUser, request.Id, approve: true)).ErrorCode.Should().Be("FORBIDDEN", "không được giao, không có quyền duyệt thay");
        (await DecideAsync(_hrUser, request.Id, approve: true)).Success.Should().BeTrue();
        (await Load(request.Id)).Status.Should().Be(TaRequestStatuses.Approved);
    }

    [Fact]
    public async Task ARuleNamingTheRequesterAsApprover_SendsThatLevelToTheLegalEntitysApprovers()
    {
        AddRule("Leave", TaApprovalConditions.Always, null, _employee.Id);

        var request = await SubmitLeaveAsync(Mon, Mon);

        (await Steps(request)).Select(s => s.ApproverUserId).Should().Equal(_managerUser.Id, null);
    }

    // ------------------------------------------------------------------ Cấu hình đổi sau khi gửi

    [Fact]
    public async Task ChangingTheConfiguration_DoesNotAlterARequestAlreadySubmitted()
    {
        var rule = AddRule("Leave", TaApprovalConditions.LeaveDaysAbove, 3m, _director.Id);
        var withLevel = await SubmitLeaveAsync(Mon, Fri);
        // HR nâng ngưỡng rồi xóa hẳn quy tắc sau khi đơn đã gửi.
        rule.Update(new TaApprovalLevelRuleValues("Leave", TaApprovalConditions.LeaveDaysAbove, 10m, _director.Id, 1, true, null), null);
        _c.SaveChanges();
        _c.TaApprovalLevelRules.Remove(rule);
        _c.SaveChanges();

        (await DecideAsync(_managerUser, withLevel.Id, approve: true)).Success.Should().BeTrue();
        (await Load(withLevel.Id)).Status.Should().Be(TaRequestStatuses.Submitted, "đơn đã chốt hai cấp lúc gửi");
        (await Instance(withLevel)).AssignedUserId.Should().Be(_directorUser.Id);

        // Ngược lại: đơn gửi khi chưa có quy tắc, quy tắc thêm sau → vẫn một cấp.
        var withoutLevel = await SubmitLeaveAsync(Mon.AddDays(14), Mon.AddDays(18));
        AddRule("Leave", TaApprovalConditions.Always, null, _director.Id);
        (await DecideAsync(_managerUser, withoutLevel.Id, approve: true)).Success.Should().BeTrue();
        (await Load(withoutLevel.Id)).Status.Should().Be(TaRequestStatuses.Approved);
    }

    // ------------------------------------------------------------------ Ai được quyết định cấp bổ sung

    [Fact]
    public async Task TheExtraLevelIsEnforcedLikeTheFirst_OnlyItsApproverOrALegalEntityApproverDecides()
    {
        AddRule("Leave", TaApprovalConditions.Always, null, _director.Id);
        var request = await SubmitLeaveAsync(Mon, Mon);

        (await DecideAsync(_directorUser, request.Id, approve: true)).ErrorCode.Should().Be("FORBIDDEN", "cấp 1 chưa xong, giám đốc chưa được giao");
        (await DecideAsync(_managerUser, request.Id, approve: true)).Success.Should().BeTrue();

        (await DecideAsync(_managerUser, request.Id, approve: true)).ErrorCode.Should().Be("FORBIDDEN", "cấp 2 không giao cho quản lý");
        (await DecideAsync(_strangerUser, request.Id, approve: false, comment: "x")).ErrorCode.Should().Be("FORBIDDEN");
        (await DecideAsync(_employeeUser, request.Id, approve: true)).ErrorCode.Should().Be("FORBIDDEN");
        (await Load(request.Id)).Status.Should().Be(TaRequestStatuses.Submitted);

        (await DecideAsync(_hrUser, request.Id, approve: true)).Success.Should().BeTrue("HR có quyền duyệt thay tại pháp nhân của đơn");
        (await Load(request.Id)).Status.Should().Be(TaRequestStatuses.Approved);
    }

    [Fact]
    public async Task WhoDecidedOneLevel_CannotAlsoDecideTheNext_EvenWithTheApprovePermission()
    {
        AddRule("Leave", TaApprovalConditions.Always, null, null);
        var request = await SubmitLeaveAsync(Mon, Mon);
        (await DecideAsync(_hrUser, request.Id, approve: true)).Success.Should().BeTrue("HR duyệt thay cấp 1");

        var again = await DecideAsync(_hrUser, request.Id, approve: true);

        again.ErrorCode.Should().Be("FORBIDDEN");
        (await DecideAsync(_hr2User, request.Id, approve: true)).Success.Should().BeTrue();
        (await Load(request.Id)).Status.Should().Be(TaRequestStatuses.Approved);
    }

    [Fact]
    public async Task CancellingARequestWaitingForTheExtraLevel_ClosesItsOpenLevels()
    {
        AddRule("Leave", TaApprovalConditions.Always, null, _director.Id);
        var request = await SubmitLeaveAsync(Mon, Mon);
        (await DecideAsync(_managerUser, request.Id, approve: true)).Success.Should().BeTrue();

        SignIn(_employeeUser);
        var current = await Load(request.Id);
        var cancelled = await Leave().CancelAsync(request.Id, TaRequestActor.Self,
            new TaRequestCancelRequest { RowVersionBase64 = Convert.ToBase64String(current.RowVersion) });

        cancelled.Success.Should().BeTrue(cancelled.Message);
        (await Steps(request)).Select(s => s.Status).Should().Equal(TaApprovalStepStatuses.Approved, TaApprovalStepStatuses.Cancelled);
    }

    [Fact]
    public async Task ARequestThatNeedsAnExtraLevel_IsRefused_WhenTheWorkflowVersionCannotCarryIt()
    {
        var definition = await _c.WorkflowDefinitions.SingleAsync();
        definition.UpdateDefinition(definition.Name, null, WorkflowJsonV1, 3);
        _c.SaveChanges();
        AddRule("Leave", TaApprovalConditions.Always, null, _director.Id);

        SignIn(_employeeUser);
        var created = await Leave().CreateMineAsync(new CreateMyTaLeaveRequestRequest
        {
            LeaveTypeId = _annual.Id, FromDate = Mon.ToDateTime(TimeOnly.MinValue), ToDate = Mon.ToDateTime(TimeOnly.MinValue), Unit = "Day", Submit = true
        });

        created.ErrorCode.Should().Be("APPROVAL_LEVELS_UNSUPPORTED");
        _c.TaRequestApprovalSteps.Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Điều kiện của từng loại đơn (bộ lập chuỗi cấp)

    [Fact]
    public async Task OverseasMission_GetsTheExtraLevel_ADomesticOneDoesNot()
    {
        AddRule("Mission", TaApprovalConditions.MissionOverseas, null, _director.Id);
        var overseas = new TaMissionRequest(_employee.Id, _le, new TaMissionValues("Overseas", "Day", Mon, Mon, "Tokyo", "JP", "Họp", null, null, null, null), null, null);
        var domestic = new TaMissionRequest(_employee.Id, _le, new TaMissionValues("Domestic", "Day", Mon, Mon, "Hà Nội", null, "Họp", null, null, null, null), null, null);

        var planner = new TaApprovalLevelPlanner(_c);

        (await planner.PlanAsync(overseas)).Should().ContainSingle().Which.Should().BeEquivalentTo(new { ApproverUserId = (Guid?)_directorUser.Id, Description = "Công tác nước ngoài" });
        (await planner.PlanAsync(domestic)).Should().BeEmpty();
    }

    [Fact]
    public async Task OtAboveNHoursInTheMonth_CountsTheMonthsApprovedAndPendingOtUpToTheWorkDate_PlusThisRequest()
    {
        AddRule("Ot", TaApprovalConditions.OtMonthHoursAbove, 10m, _director.Id);
        var day = new DateOnly(2099, 1, 20);
        AddOt(new DateOnly(2099, 1, 5), 17, 23, TaRequestStatuses.Approved);    // 6 h
        AddOt(new DateOnly(2099, 1, 12), 17, 20, TaRequestStatuses.Submitted);  // 3 h → 9 h
        AddOt(new DateOnly(2099, 1, 13), 17, 23, TaRequestStatuses.Rejected);   // không tính
        AddOt(new DateOnly(2098, 12, 30), 17, 23, TaRequestStatuses.Approved);  // tháng trước
        AddOt(new DateOnly(2099, 1, 25), 17, 23, TaRequestStatuses.Approved);   // sau ngày làm thêm
        var planner = new TaApprovalLevelPlanner(_c);

        var exactlyTen = Ot(day, 17, 18);   // 9 h + 1 h = 10 h → không vượt
        var aboveTen = Ot(day, 17, 19);     // 9 h + 2 h = 11 h → vượt

        (await planner.PlanAsync(exactlyTen)).Should().BeEmpty();
        (await planner.PlanAsync(aboveTen)).Should().ContainSingle().Which.Description.Should().Be("OT trong tháng trên 10 giờ");
    }

    [Fact]
    public async Task AlwaysRule_AppliesToItsOwnRequestTypeOnly()
    {
        AddRule("LateEarly", TaApprovalConditions.Always, null, _director.Id);
        var lateEarly = new TaLateEarlyRequest(_employee.Id, _le, new TaLateEarlyValues(Mon, Fri, 30, 0, "ChildCare", null), null);
        var planner = new TaApprovalLevelPlanner(_c);

        (await planner.PlanAsync(lateEarly)).Should().ContainSingle();
        (await planner.PlanAsync(Ot(Mon, 17, 18))).Should().BeEmpty();
    }

    private TaOtRequest Ot(DateOnly day, int fromHour, int toHour)
        => new(_employee.Id, _le, new TaOtValues(day, "TimeRange", day.ToDateTime(new TimeOnly(fromHour, 0)), day.ToDateTime(new TimeOnly(toHour, 0)),
            null, null, null, "Pay", null), false, null);

    private void AddOt(DateOnly day, int fromHour, int toHour, string status)
    {
        var ot = Ot(day, fromHour, toHour);
        if (status != TaRequestStatuses.Draft) ot.MarkSubmitted(Guid.NewGuid(), _employeeUser.Id);
        if (status == TaRequestStatuses.Approved) ot.MarkApproved(_managerUser.Id, null);
        if (status == TaRequestStatuses.Rejected) ot.MarkRejected(_managerUser.Id, "không");
        _c.TaOtRequests.Add(ot);
        _c.SaveChanges();
    }

    /// <summary>Thứ Hai–thứ Sáu là ngày làm 08:00–17:00 (nghỉ trưa 12–13); thứ Bảy, Chủ nhật nghỉ.</summary>
    private sealed class WorkdaysOnly : ITaRequestScheduleReader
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
