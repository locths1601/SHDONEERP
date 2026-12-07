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
using ShdOneErp.Domain.Enums;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T19 — nhân duyệt + đơn nghỉ ở tầng service (EF InMemory; SP lịch được thay bằng lịch cố định):
/// quy tắc loại nghỉ, chồng lấn, định tuyến quản lý trực tiếp, chỉ người được giao / người có quyền duyệt mới quyết định,
/// tự phục vụ không nhận mã nhân viên, HR theo pháp nhân, hủy đơn.
/// </summary>
public class TaRequestsLeaveServiceTests
{
    /// <summary>Cùng nội dung với quy trình TA_LEAVE_REQUEST_APPROVAL seed ở migration 20261205_0112.</summary>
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

    private const string View = "ta.leave_request.view";
    private const string Create = "ta.leave_request.create";
    private const string Approve = "ta.leave_request.approve";

    // Thứ Hai 05/01/2099 … Chủ nhật 11/01/2099 (01/01/2099 là thứ Năm).
    private static readonly DateOnly Mon = new(2099, 1, 5);
    private static readonly DateOnly Tue = Mon.AddDays(1);
    private static readonly DateOnly Wed = Mon.AddDays(2);
    private static readonly DateOnly Fri = Mon.AddDays(4);
    private static readonly DateOnly Sat = Mon.AddDays(5);
    private static readonly DateOnly Sun = Mon.AddDays(6);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<IDocumentStorageService> _storage = new();
    private readonly FixedSchedule _schedule = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    private readonly ShdOneErpDbContext _c;
    private readonly User _employeeUser, _managerUser, _hrUser, _strangerUser;
    private readonly Employee _employee, _manager;
    private readonly TaLeaveType _annual;

    public TaRequestsLeaveServiceTests()
    {
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _employeeUser = AddUser("nv");
        _managerUser = AddUser("ql");
        _hrUser = AddUser("hr");
        _strangerUser = AddUser("khac");
        _manager = AddEmployee("QL001", _le, _managerUser.Id, managerId: null);
        _employee = AddEmployee("NV001", _le, _employeeUser.Id, _manager.Id);
        _annual = AddLeaveType("PN", new TaLeaveTypeValues(TaLeavePayTypes.Paid, true, true, true, true, false, null, 0));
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

    private Employee AddEmployee(string code, Guid legalEntityId, Guid? userId, Guid? managerId)
    {
        var e = new Employee(code, Guid.NewGuid(), userId, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", managerId,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        _c.Employees.Add(e);
        _c.SaveChanges();
        return e;
    }

    private TaLeaveType AddLeaveType(string code, TaLeaveTypeValues values, Guid? legalEntityId = null)
    {
        var type = new TaLeaveType(legalEntityId, code, $"Loại {code}", values, null);
        _c.TaLeaveTypes.Add(type);
        _c.SaveChanges();
        return type;
    }

    private void SignIn(User user) => _currentUser.Setup(u => u.UserId).Returns(user.Id);

    private void Grant(User user, string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(user.Id, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private TaLeaveRequestService Service()
    {
        var kernel = new TaApprovalKernel(_c, _currentUser.Object, _permissions.Object, new TaCurrentEmployeeResolver(_c, _currentUser.Object),
            new WorkflowExecutionService(_c, _currentUser.Object, _permissions.Object));
        var attachments = new TaRequestAttachmentService(_c, _currentUser.Object, kernel, _storage.Object, Mock.Of<ITaRequestAttachmentListReader>());
        return new TaLeaveRequestService(_c, kernel, attachments, _schedule);
    }

    private static CreateMyTaLeaveRequestRequest Days(DateOnly from, DateOnly to, Guid leaveTypeId, bool submit = true) => new()
    {
        LeaveTypeId = leaveTypeId, FromDate = from.ToDateTime(TimeOnly.MinValue), ToDate = to.ToDateTime(TimeOnly.MinValue), Unit = "Day", Submit = submit
    };

    private static CreateMyTaLeaveRequestRequest Half(DateOnly day, string session, Guid leaveTypeId) => new()
    {
        LeaveTypeId = leaveTypeId, FromDate = day.ToDateTime(TimeOnly.MinValue), ToDate = day.ToDateTime(TimeOnly.MinValue), Unit = "HalfDay", HalfDaySession = session
    };

    private async Task<TaLeaveRequest> SubmittedAsync(DateOnly from, DateOnly to)
    {
        SignIn(_employeeUser);
        var created = await Service().CreateMineAsync(Days(from, to, _annual.Id));
        created.Success.Should().BeTrue(created.Message);
        return await Load(created.Data!.Id);
    }

    private Task<TaLeaveRequest> Load(Guid id) => _c.TaLeaveRequests.Include(r => r.Intervals).SingleAsync(r => r.Id == id);

    private Task<WorkflowInstance> Instance(TaLeaveRequest request) => _c.WorkflowInstances.SingleAsync(i => i.Id == request.WorkflowInstanceId);

    private static TaRequestDecisionRequest Decision(string? comment = null, string? rowVersion = "") => new() { Comment = comment, RowVersionBase64 = rowVersion };

    // ------------------------------------------------------------------ Lập đơn + khoảng nghỉ

    [Fact]
    public async Task CreateMine_GeneratesOneIntervalPerWorkingDay_AndSubmitsToTheDirectManager()
    {
        _schedule.Holidays.Add(Wed); // Thứ Hai → Chủ nhật: thứ Tư là lễ, thứ Bảy / Chủ nhật nghỉ tuần → còn 4 ngày làm

        var result = await Service().CreateMineAsync(Days(Mon, Sun, _annual.Id));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Status.Should().Be("Submitted");
        result.Data.TotalMinutes.Should().Be(1920);
        result.Data.TotalDays.Should().Be(4m);
        result.Data.ApproverUserId.Should().Be(_managerUser.Id);

        var request = await Load(result.Data.Id);
        request.EmployeeId.Should().Be(_employee.Id);
        request.LegalEntityId.Should().Be(_le);
        request.Intervals.Select(i => i.WorkDate).Should().Equal(Mon, Tue, Mon.AddDays(3), Fri);
        request.Intervals.Should().OnlyContain(i => i.Unit == "Day" && i.Minutes == 480);

        var instance = await Instance(request);
        instance.Status.Should().Be(WorkflowStatus.Pending);
        instance.AssignedUserId.Should().Be(_managerUser.Id);
        instance.EntityId.Should().Be(request.Id.ToString());
        (await _c.WorkflowHistories.SingleAsync(h => h.InstanceId == instance.Id)).Action.Should().Be("Submit");
    }

    [Fact]
    public async Task CreateMine_IgnoresAnyEmployeeIdInThePayload()
    {
        var other = AddEmployee("NV002", _le, null, null);
        var payload = new CreateTaLeaveRequestRequest { EmployeeId = other.Id, LeaveTypeId = _annual.Id, FromDate = Mon.ToDateTime(TimeOnly.MinValue), ToDate = Mon.ToDateTime(TimeOnly.MinValue), Unit = "Day" };

        var result = await Service().CreateMineAsync(payload);

        result.Success.Should().BeTrue(result.Message);
        (await Load(result.Data!.Id)).EmployeeId.Should().Be(_employee.Id);
    }

    [Fact]
    public async Task CreateMine_Fails_WhenTheAccountHasNoEmployeeProfile()
    {
        SignIn(_strangerUser);

        var result = await Service().CreateMineAsync(Days(Mon, Mon, _annual.Id));

        result.ErrorCode.Should().Be("NO_EMPLOYEE_PROFILE");
        _c.TaLeaveRequests.Should().BeEmpty();
    }

    [Fact]
    public async Task Create_Fails_WhenTheRangeHasNoWorkingTime()
    {
        var result = await Service().CreateMineAsync(Days(Sat, Sun, _annual.Id));

        result.ErrorCode.Should().Be("NO_WORKING_TIME");
        _c.TaLeaveRequests.Should().BeEmpty();
    }

    [Fact]
    public async Task Create_AsDraft_StartsNoWorkflow_AndCanBeSubmittedLater()
    {
        var draft = await Service().CreateMineAsync(Days(Mon, Mon, _annual.Id, submit: false));

        draft.Data!.Status.Should().Be("Draft");
        _c.WorkflowInstances.Should().BeEmpty();

        var submitted = await Service().SubmitAsync(draft.Data.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" });

        submitted.Success.Should().BeTrue(submitted.Message);
        (await Load(draft.Data.Id)).Status.Should().Be("Submitted");
        _c.WorkflowInstances.Should().ContainSingle();
    }

    // ------------------------------------------------------------------ Quy tắc loại nghỉ

    [Fact]
    public async Task Create_Fails_WhenTheLeaveTypeDoesNotAllowTheUnit()
    {
        var dayOnly = AddLeaveType("NGAY", new TaLeaveTypeValues(TaLeavePayTypes.Paid, false, true, false, false, false, null, 0));

        var result = await Service().CreateMineAsync(Half(Mon, "AM", dayOnly.Id));

        result.ErrorCode.Should().Be("LEAVE_UNIT_NOT_ALLOWED");
    }

    [Fact]
    public async Task Submit_Fails_WhenTheLeaveTypeRequiresAnAttachment_AndNoneIsGiven()
    {
        var sick = AddLeaveType("OM", new TaLeaveTypeValues(TaLeavePayTypes.SocialInsurance, false, true, true, false, true, null, 0));

        var result = await Service().CreateMineAsync(Days(Mon, Mon, sick.Id));

        result.ErrorCode.Should().Be("ATTACHMENT_REQUIRED");
        _c.TaLeaveRequests.Should().BeEmpty();
        _c.WorkflowInstances.Should().BeEmpty();
    }

    [Fact]
    public async Task Create_Fails_WhenTheRequestExceedsTheMaximumDaysOfTheLeaveType()
    {
        var wedding = AddLeaveType("CUOI", new TaLeaveTypeValues(TaLeavePayTypes.Paid, false, true, false, false, false, 3m, 0));

        (await Service().CreateMineAsync(Days(Mon, Mon.AddDays(3), wedding.Id))).ErrorCode.Should().Be("MAX_DAYS_EXCEEDED"); // 4 ngày làm
        (await Service().CreateMineAsync(Days(Mon, Wed, wedding.Id))).Success.Should().BeTrue();                              // đúng 3 ngày
    }

    [Fact]
    public async Task Create_Fails_ForAnInactiveLeaveType_OrOneOfAnotherLegalEntity()
    {
        var inactive = AddLeaveType("CU", new TaLeaveTypeValues(TaLeavePayTypes.Paid, false, true, true, false, false, null, 0));
        inactive.Deactivate(null);
        var foreign = AddLeaveType("PNK", new TaLeaveTypeValues(TaLeavePayTypes.Paid, false, true, true, false, false, null, 0), _otherLe);
        _c.SaveChanges();

        (await Service().CreateMineAsync(Days(Mon, Mon, inactive.Id))).ErrorCode.Should().Be("REFERENCE_INACTIVE");
        (await Service().CreateMineAsync(Days(Mon, Mon, foreign.Id))).ErrorCode.Should().Be("REFERENCE_SCOPE_MISMATCH");
        (await Service().CreateMineAsync(Days(Mon, Mon, Guid.NewGuid()))).ErrorCode.Should().Be("REFERENCE_NOT_FOUND");
    }

    [Fact]
    public async Task HalfDayAndHourLeave_MustBeASingleDay()
    {
        var request = Half(Mon, "AM", _annual.Id);
        request.ToDate = Tue.ToDateTime(TimeOnly.MinValue);

        (await Service().CreateMineAsync(request)).ErrorCode.Should().Be("SINGLE_DAY_REQUIRED");
    }

    // ------------------------------------------------------------------ Chồng lấn

    [Fact]
    public async Task Submit_Fails_WhenItOverlapsAnotherPendingOrApprovedLeaveOfTheSameEmployee()
    {
        await SubmittedAsync(Mon, Tue);

        var overlapping = await Service().CreateMineAsync(Days(Tue, Wed, _annual.Id));

        overlapping.ErrorCode.Should().Be("LEAVE_OVERLAP");
        _c.TaLeaveRequests.Should().ContainSingle();
    }

    [Fact]
    public async Task MorningAndAfternoonHalves_OfTheSameDay_DoNotOverlap_ButTheSameHalfTwiceDoes()
    {
        (await Service().CreateMineAsync(Half(Mon, "AM", _annual.Id))).Success.Should().BeTrue();
        (await Service().CreateMineAsync(Half(Mon, "PM", _annual.Id))).Success.Should().BeTrue();

        (await Service().CreateMineAsync(Half(Mon, "AM", _annual.Id))).ErrorCode.Should().Be("LEAVE_OVERLAP");
    }

    [Fact]
    public async Task CancelledLeave_NoLongerBlocksTheSameDays()
    {
        var first = await SubmittedAsync(Mon, Tue);
        (await Service().CancelAsync(first.Id, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" })).Success.Should().BeTrue();

        (await Service().CreateMineAsync(Days(Mon, Tue, _annual.Id))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task AnotherEmployeesLeave_OnTheSameDays_IsNotAnOverlap()
    {
        await SubmittedAsync(Mon, Tue);
        SignIn(_managerUser);

        (await Service().CreateMineAsync(Days(Mon, Tue, _annual.Id))).Success.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Định tuyến người duyệt (Q-APPR-1)

    [Fact]
    public async Task Routing_UsesTheReportingManagerOfTheCurrentPrimaryWorkAssignment_BeforeTheEmployeeRecord()
    {
        var lead = AddEmployee("TN001", _le, AddUser("tn").Id, null);
        _c.WorkAssignments.Add(new WorkAssignment(Guid.NewGuid(), _employee.Id, null, null, "Phòng thử", null, "Nhân viên", null, lead.Id, true, new DateTime(2024, 1, 1)));
        _c.SaveChanges();

        var request = await SubmittedAsync(Mon, Mon);

        (await Instance(request)).AssignedUserId.Should().Be(lead.UserId);
    }

    [Fact]
    public async Task Routing_FallsBackToThePermissionHolders_WhenThereIsNoUsableManager()
    {
        // Người không có quản lý trực tiếp
        SignIn(_managerUser);
        var noManager = await Service().CreateMineAsync(Days(Mon, Mon, _annual.Id));
        noManager.Data!.ApproverUserId.Should().BeNull();
        (await Instance(await Load(noManager.Data.Id))).AssignedUserId.Should().BeNull();

        // Quản lý chưa có tài khoản
        var managerWithoutAccount = AddEmployee("QL002", _le, null, null);
        var staffUser = AddUser("nv2");
        AddEmployee("NV002", _le, staffUser.Id, managerWithoutAccount.Id);
        SignIn(staffUser);
        (await Service().CreateMineAsync(Days(Mon, Mon, _annual.Id))).Data!.ApproverUserId.Should().BeNull();

        // Tài khoản của quản lý đã bị vô hiệu
        _managerUser.SetActive(false);
        _c.SaveChanges();
        SignIn(_employeeUser);
        (await Service().CreateMineAsync(Days(Mon, Mon, _annual.Id))).Data!.ApproverUserId.Should().BeNull();
    }

    // ------------------------------------------------------------------ Chỉ người được giao / người có quyền mới duyệt

    [Fact]
    public async Task Approve_ByTheAssignedManager_ApprovesAndRaisesTheApprovedEvent()
    {
        var request = await SubmittedAsync(Mon, Tue);
        SignIn(_managerUser);

        var result = await Service().ApproveAsync(request.Id, Decision("Đồng ý"));

        result.Success.Should().BeTrue(result.Message);
        request.Status.Should().Be("Approved");
        request.DecidedByUserId.Should().Be(_managerUser.Id);
        request.DecisionNote.Should().Be("Đồng ý");
        var instance = await Instance(request);
        instance.Status.Should().Be(WorkflowStatus.Approved);
        instance.CurrentState.Should().Be("Approved");
        _c.WorkflowHistories.Where(h => h.InstanceId == instance.Id).Select(h => h.Action).Should().BeEquivalentTo("Submit", "Approve");
        request.DomainEvents.OfType<TaRequestApprovedEvent>().Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { RequestType = "Leave", RequestId = request.Id, EmployeeId = _employee.Id, LegalEntityId = _le, FromDate = Mon, ToDate = Tue, ActorUserId = _managerUser.Id });
    }

    [Fact]
    public async Task Approve_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing()
    {
        var request = await SubmittedAsync(Mon, Tue);
        SignIn(_strangerUser);

        var result = await Service().ApproveAsync(request.Id, Decision());

        result.ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Pending);
        request.DomainEvents.Should().BeEmpty();
    }

    [Fact]
    public async Task Approve_ByAnApproverOfAnotherLegalEntity_WhoIsNotTheAssignee_IsForbidden()
    {
        var request = await SubmittedAsync(Mon, Tue);
        Grant(_hrUser, Approve, _otherLe);
        SignIn(_hrUser);

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task Approve_ByAHolderOfTheApprovePermissionInTheLegalEntity_DecidesInsteadOfTheManager()
    {
        var request = await SubmittedAsync(Mon, Tue);
        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);

        (await Service().ApproveAsync(request.Id, Decision())).Success.Should().BeTrue();
        request.Status.Should().Be("Approved");
        request.DecidedByUserId.Should().Be(_hrUser.Id);
    }

    [Fact]
    public async Task TheRequester_CannotApproveTheirOwnRequest_EvenWithTheApprovePermission()
    {
        var request = await SubmittedAsync(Mon, Tue);
        Grant(_employeeUser, Approve, _le);

        var result = await Service().ApproveAsync(request.Id, Decision());

        result.ErrorCode.Should().Be("FORBIDDEN");
        result.Message.Should().Contain("tự duyệt");
        request.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task Reject_RequiresAComment_AndRaisesNoEvent()
    {
        var request = await SubmittedAsync(Mon, Tue);
        SignIn(_managerUser);

        (await Service().RejectAsync(request.Id, Decision(" "))).ErrorCode.Should().Be("COMMENT_REQUIRED");
        request.Status.Should().Be("Submitted");

        (await Service().RejectAsync(request.Id, Decision("Trùng lịch bàn giao"))).Success.Should().BeTrue();
        request.Status.Should().Be("Rejected");
        request.DecisionNote.Should().Be("Trùng lịch bàn giao");
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Rejected);
        request.DomainEvents.Should().BeEmpty();
    }

    [Fact]
    public async Task Approve_WithAStaleRowVersion_IsAConflict()
    {
        var request = await SubmittedAsync(Mon, Tue);
        SignIn(_managerUser);

        var result = await Service().ApproveAsync(request.Id, Decision(rowVersion: Convert.ToBase64String(new byte[] { 0, 0, 0, 0, 0, 0, 0, 9 })));

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        request.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task Approve_Twice_FailsTheSecondTime()
    {
        var request = await SubmittedAsync(Mon, Tue);
        SignIn(_managerUser);
        (await Service().ApproveAsync(request.Id, Decision())).Success.Should().BeTrue();

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("REQUEST_NOT_PENDING");
    }

    // ------------------------------------------------------------------ HR lập thay (quyền theo pháp nhân)

    [Fact]
    public async Task CreateForEmployee_NeedsTheCreatePermission_InTheEmployeesLegalEntity()
    {
        SignIn(_hrUser);
        var payload = new CreateTaLeaveRequestRequest { EmployeeId = _employee.Id, LeaveTypeId = _annual.Id, FromDate = Mon.ToDateTime(TimeOnly.MinValue), ToDate = Mon.ToDateTime(TimeOnly.MinValue), Unit = "Day" };

        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN");

        Grant(_hrUser, Create, _otherLe);
        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN");
        _c.TaLeaveRequests.Should().BeEmpty();

        Grant(_hrUser, Create, _le);
        var created = await Service().CreateForEmployeeAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        var request = await Load(created.Data!.Id);
        request.EmployeeId.Should().Be(_employee.Id);
        request.CreatedByUserId.Should().Be(_hrUser.Id);
        (await Instance(request)).AssignedUserId.Should().Be(_managerUser.Id);
    }

    private CreateTaLeaveRequestRequest ApproveNowPayload(Guid employeeId, bool approveNow = true, bool submit = true) => new()
    {
        EmployeeId = employeeId, LeaveTypeId = _annual.Id, FromDate = Mon.ToDateTime(TimeOnly.MinValue), ToDate = Mon.ToDateTime(TimeOnly.MinValue),
        Unit = "Day", Submit = submit, ApproveNow = approveNow
    };

    [Fact]
    public async Task CreateForEmployee_ApproveNow_WithTheApprovePermission_CreatesSubmitsAndApproves()
    {
        Grant(_hrUser, Create, _le);
        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);

        var result = await Service().CreateForEmployeeAsync(ApproveNowPayload(_employee.Id));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Status.Should().Be("Approved");
        result.Data.ApproveNowFailedReason.Should().BeNull();
        result.Message.Should().Contain("duyệt");
        var request = await Load(result.Data.Id);
        request.Status.Should().Be("Approved");
        request.DecidedByUserId.Should().Be(_hrUser.Id);
    }

    [Fact]
    public async Task CreateForEmployee_ApproveNow_WithoutTheApprovePermission_KeepsTheRequestSubmitted_WithAReason()
    {
        Grant(_hrUser, Create, _le);
        SignIn(_hrUser);

        var result = await Service().CreateForEmployeeAsync(ApproveNowPayload(_employee.Id));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Status.Should().Be("Submitted");
        result.Data.ApproveNowFailedReason.Should().NotBeNullOrWhiteSpace();
        (await Load(result.Data.Id)).Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task CreateForEmployee_ApproveNow_ForTheHrUsersOwnEmployee_IsSelfApproval_AndStaysSubmitted()
    {
        var hrEmployee = AddEmployee("HR001", _le, _hrUser.Id, _manager.Id);
        Grant(_hrUser, Create, _le);
        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);

        var result = await Service().CreateForEmployeeAsync(ApproveNowPayload(hrEmployee.Id));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Status.Should().Be("Submitted");
        result.Data.ApproveNowFailedReason.Should().Contain("tự duyệt");
    }

    [Fact]
    public async Task CreateForEmployee_ApproveNow_WithoutSubmit_Fails_AndSavesNothing()
    {
        Grant(_hrUser, Create, _le);
        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);

        var result = await Service().CreateForEmployeeAsync(ApproveNowPayload(_employee.Id, submit: false));

        result.ErrorCode.Should().Be("APPROVE_NOW_REQUIRES_SUBMIT");
        _c.TaLeaveRequests.Should().BeEmpty();
    }

    [Fact]
    public async Task CreateForEmployee_WithoutApproveNow_DoesNotApprove_EvenWithTheApprovePermission()
    {
        Grant(_hrUser, Create, _le);
        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);

        var result = await Service().CreateForEmployeeAsync(ApproveNowPayload(_employee.Id, approveNow: false));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Status.Should().Be("Submitted");
        result.Data.ApproveNowFailedReason.Should().BeNull();
    }

    [Fact]
    public async Task ViewOrCreatePermission_DoesNotAllowDeciding()
    {
        var request = await SubmittedAsync(Mon, Tue);
        Grant(_hrUser, View, _le);
        Grant(_hrUser, Create, _le);
        SignIn(_hrUser);

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("FORBIDDEN");
        (await Service().CancelAsync(request.Id, TaRequestActor.Hr, new TaRequestCancelRequest { Reason = "Nhầm", RowVersionBase64 = "" })).ErrorCode.Should().Be("FORBIDDEN");
    }

    // ------------------------------------------------------------------ Hủy đơn (Q-LEAVE-1)

    [Fact]
    public async Task Employee_CancelsAPendingRequest_TheWorkflowIsCancelledToo()
    {
        var request = await SubmittedAsync(Mon, Tue);

        var result = await Service().CancelAsync(request.Id, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" });

        result.Success.Should().BeTrue(result.Message);
        request.Status.Should().Be("Cancelled");
        var instance = await Instance(request);
        instance.Status.Should().Be(WorkflowStatus.Cancelled);
        _c.WorkflowHistories.Where(h => h.InstanceId == instance.Id).Select(h => h.Action).Should().BeEquivalentTo("Submit", "Cancel");
        request.DomainEvents.OfType<TaRequestCancelledAfterApprovalEvent>().Should().BeEmpty();
    }

    [Fact]
    public async Task AnotherEmployee_CannotCancelSomeoneElsesRequest_ThroughTheSelfServicePath()
    {
        var request = await SubmittedAsync(Mon, Tue);
        SignIn(_managerUser);

        (await Service().CancelAsync(request.Id, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        request.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task Employee_CancelsAnApprovedRequest_OnlyBeforeItsFirstDay_AndTheCancellationRaisesAnEvent()
    {
        var future = await ApprovedAsync(Mon, Tue);
        SignIn(_employeeUser);

        (await Service().CancelAsync(future.Id, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("REASON_REQUIRED");
        (await Service().CancelAsync(future.Id, TaRequestActor.Self, new TaRequestCancelRequest { Reason = "Đổi kế hoạch", RowVersionBase64 = "" })).Success.Should().BeTrue();

        future.Status.Should().Be("Cancelled");
        future.DomainEvents.OfType<TaRequestCancelledAfterApprovalEvent>().Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { RequestType = "Leave", RequestId = future.Id, EmployeeId = _employee.Id, FromDate = Mon, ToDate = Tue, ActorUserId = _employeeUser.Id });
        (await Instance(future)).Status.Should().Be(WorkflowStatus.Approved, "quy trình đã kết thúc ở bước duyệt; việc hủy được ghi vào lịch sử");
        _c.WorkflowHistories.Where(h => h.InstanceId == future.WorkflowInstanceId).Select(h => h.Action).Should().BeEquivalentTo("Submit", "Approve", "Cancel");
    }

    [Fact]
    public async Task Employee_CannotCancelAnApprovedRequest_OnceItsFirstDayHasCome_ButHrCan()
    {
        var today = TaClock.Today();
        var started = await ApprovedAsync(today, today); // ngày đầu của đơn là hôm nay (đơn cho ngày đã qua vẫn lập được)
        SignIn(_employeeUser);

        var own = await Service().CancelAsync(started.Id, TaRequestActor.Self, new TaRequestCancelRequest { Reason = "Đổi ý", RowVersionBase64 = "" });
        own.ErrorCode.Should().Be("CANCEL_REQUIRES_HR");
        started.Status.Should().Be("Approved");

        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);
        (await Service().CancelAsync(started.Id, TaRequestActor.Hr, new TaRequestCancelRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("REASON_REQUIRED");
        (await Service().CancelAsync(started.Id, TaRequestActor.Hr, new TaRequestCancelRequest { Reason = "Nhân viên đã đi làm", RowVersionBase64 = "" })).Success.Should().BeTrue();
        started.Status.Should().Be("Cancelled");
        started.DomainEvents.OfType<TaRequestCancelledAfterApprovalEvent>().Should().ContainSingle();
    }

    // ------------------------------------------------------------------ Tự phục vụ chỉ chạm được dữ liệu của chính mình
    // (căn cứ để các action của MyTaRequestsController nằm trong danh sách "chỉ cần đăng nhập" của ControllerActionPolicyGuardTests)

    [Fact]
    public async Task AnotherEmployee_CannotSubmitSomeoneElsesDraft_ThroughTheSelfServicePath()
    {
        var draft = await Service().CreateMineAsync(Days(Mon, Mon, _annual.Id, submit: false));
        SignIn(_managerUser);

        var result = await Service().SubmitAsync(draft.Data!.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" });

        result.ErrorCode.Should().Be("NOT_FOUND");
        (await Load(draft.Data.Id)).Status.Should().Be("Draft");
        _c.WorkflowInstances.Should().BeEmpty();
    }

    [Fact]
    public async Task Reject_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing()
    {
        var request = await SubmittedAsync(Mon, Tue);
        SignIn(_strangerUser);

        var result = await Service().RejectAsync(request.Id, Decision("Không đồng ý"));

        result.ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Pending);
    }

    [Fact]
    public async Task Create_Fails_WhenAnAttachmentWasUploadedByAnotherUser_OrForAnotherLegalEntity()
    {
        var mine = AddAttachment(_employeeUser, _le);
        var someoneElses = AddAttachment(_managerUser, _le);
        var otherEntity = AddAttachment(_employeeUser, _otherLe);

        var withForeign = Days(Mon, Mon, _annual.Id);
        withForeign.AttachmentDocumentIds = new() { mine, someoneElses };
        (await Service().CreateMineAsync(withForeign)).ErrorCode.Should().Be("INVALID_ATTACHMENT");

        var withOtherEntity = Days(Mon, Mon, _annual.Id);
        withOtherEntity.AttachmentDocumentIds = new() { otherEntity };
        (await Service().CreateMineAsync(withOtherEntity)).ErrorCode.Should().Be("INVALID_ATTACHMENT");
        _c.TaLeaveRequests.Should().BeEmpty();

        var withOwn = Days(Mon, Mon, _annual.Id);
        withOwn.AttachmentDocumentIds = new() { mine };
        (await Service().CreateMineAsync(withOwn)).Success.Should().BeTrue();
    }

    private Guid AddAttachment(User owner, Guid legalEntityId)
    {
        var document = new Document(legalEntityId, "giay.pdf", TaRequestAttachmentService.DocumentType, DataClassification.Confidential, owner.Id,
            $"ta/{Guid.NewGuid():N}.pdf", "giay.pdf", "application/pdf", 10, "sha");
        _c.Documents.Add(document);
        _c.SaveChanges();
        return document.Id;
    }

    private async Task<TaLeaveRequest> ApprovedAsync(DateOnly from, DateOnly to)
    {
        _schedule.EveryDayIsAWorkday = true;
        var request = await SubmittedAsync(from, to);
        SignIn(_managerUser);
        (await Service().ApproveAsync(request.Id, Decision())).Success.Should().BeTrue();
        return request;
    }

    /// <summary>Lịch cố định thay cho sp_Ta_Request_ScheduleDay_GetList: ca hành chính thứ Hai – thứ Sáu, trừ ngày lễ khai báo.</summary>
    private sealed class FixedSchedule : ITaRequestScheduleReader
    {
        public HashSet<DateOnly> Holidays { get; } = new();
        public bool EveryDayIsAWorkday { get; set; }

        public Task<IReadOnlyList<TaRequestScheduleDay>> GetDaysAsync(Guid employeeId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
        {
            var days = new List<TaRequestScheduleDay>();
            for (var d = fromDate; d <= toDate; d = d.AddDays(1))
            {
                var weekend = !EveryDayIsAWorkday && d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday;
                days.Add(new TaRequestScheduleDay
                {
                    WorkDate = d,
                    HasEmployment = true,
                    DayType = Holidays.Contains(d) ? "Holiday" : weekend ? "Weekend" : "Workday",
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
