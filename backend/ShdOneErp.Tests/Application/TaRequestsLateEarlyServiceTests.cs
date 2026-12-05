using System.Text.Json;
using FluentAssertions;
using FluentValidation.TestHelper;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>T27 — hình dạng của request đơn vào trễ / ra sớm (FluentValidation): cùng giới hạn với các CHECK của bảng.</summary>
public class TaRequestsLateEarlyValidatorTests
{
    private static CreateMyTaLateEarlyRequestRequest Valid(int late = 30, int early = 0, string reasonType = "ChildCare", string? reason = null) => new()
    {
        FromDate = new DateTime(2026, 12, 1), ToDate = new DateTime(2026, 12, 31), LateInMinutes = late, EarlyOutMinutes = early,
        ReasonType = reasonType, Reason = reason
    };

    private static TestValidationResult<CreateMyTaLateEarlyRequestRequest> Validate(CreateMyTaLateEarlyRequestRequest r)
        => new CreateMyTaLateEarlyRequestValidator().TestValidate(r);

    [Fact]
    public void Minutes_AreEach0To480_AndTogetherAboveZero()
    {
        Validate(Valid()).ShouldNotHaveAnyValidationErrors();
        Validate(Valid(late: 0, early: 480)).ShouldNotHaveAnyValidationErrors();
        Validate(Valid(late: 481)).ShouldHaveValidationErrorFor(x => x.LateInMinutes);
        Validate(Valid(late: -1)).ShouldHaveValidationErrorFor(x => x.LateInMinutes);
        Validate(Valid(early: 481)).ShouldHaveValidationErrorFor(x => x.EarlyOutMinutes);
        Validate(Valid(late: 0, early: 0)).ShouldHaveValidationErrorFor(x => x.LateInMinutes);
    }

    [Fact]
    public void DateRange_MustNotRunBackwards_NorExceedTheMaximum()
    {
        Validate(Valid().WithDates(new DateTime(2026, 12, 2), new DateTime(2026, 12, 1))).ShouldHaveValidationErrorFor(x => x.ToDate);
        Validate(Valid().WithDates(new DateTime(2026, 1, 1), new DateTime(2027, 1, 1))).ShouldNotHaveAnyValidationErrors();
        Validate(Valid().WithDates(new DateTime(2026, 1, 1), new DateTime(2027, 1, 2))).ShouldHaveValidationErrorFor(x => x.ToDate);
    }

    [Fact]
    public void ReasonType_IsOneOfThree_AndOtherNeedsAWrittenReason()
    {
        Validate(Valid(reasonType: "Sick")).ShouldHaveValidationErrorFor(x => x.ReasonType);
        Validate(Valid(reasonType: "Other")).ShouldHaveValidationErrorFor(x => x.Reason);
        Validate(Valid(reasonType: "Other", reason: "Đưa con đi học")).ShouldNotHaveAnyValidationErrors();
        Validate(Valid(reason: new string('x', 1001))).ShouldHaveValidationErrorFor(x => x.Reason);
    }

    [Fact]
    public void HrRequest_AlsoNeedsAnEmployee()
        => new CreateTaLateEarlyRequestValidator().TestValidate(new CreateTaLateEarlyRequestRequest
        {
            FromDate = new DateTime(2026, 12, 1), ToDate = new DateTime(2026, 12, 1), LateInMinutes = 30, ReasonType = "Personal"
        }).ShouldHaveValidationErrorFor(x => x.EmployeeId);
}

internal static class LateEarlyRequestTestExtensions
{
    // DTO là class (không phải record) nên không dùng được "with".
    public static CreateMyTaLateEarlyRequestRequest WithDates(this CreateMyTaLateEarlyRequestRequest r, DateTime from, DateTime to)
    {
        r.FromDate = from;
        r.ToDate = to;
        return r;
    }
}

/// <summary>
/// T27 — đơn vào trễ / ra sớm ở tầng service (EF InMemory + interceptor outbox như lúc chạy thật): lập / gửi / duyệt / hủy qua
/// nhân duyệt của T19, cùng luồng với các loại đơn khác. Duyệt và hủy đơn đã duyệt phát event (RequestType = LateEarly, khoảng
/// ngày của đơn) để handler chung của T20 tính lại công. Quyền theo pháp nhân; tự phục vụ không nhận mã nhân viên.
/// </summary>
public class TaRequestsLateEarlyServiceTests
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
            { ""id"": ""approve"", ""fromState"": ""PendingApproval"", ""toState"": ""Approved"", ""action"": ""Approve"", ""requiredPermission"": ""ta.late_early_request.approve"", ""targetStatus"": 2, ""requiresComment"": false },
            { ""id"": ""reject"", ""fromState"": ""PendingApproval"", ""toState"": ""Rejected"", ""action"": ""Reject"", ""requiredPermission"": ""ta.late_early_request.approve"", ""targetStatus"": 3, ""requiresComment"": true }
        ]
    }";

    private const string Create = "ta.late_early_request.create";
    private const string Approve = "ta.late_early_request.approve";

    private static readonly DateOnly Today = TaClock.Today();

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    private readonly ShdOneErpDbContext _c;
    private readonly User _employeeUser, _managerUser, _hrUser, _strangerUser;
    private readonly Employee _employee;

    public TaRequestsLateEarlyServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(() => _signedIn);
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(new AuditSaveChangesInterceptor(_currentUser.Object))
            .Options);
        _employeeUser = AddUser("nv");
        _managerUser = AddUser("ql");
        _hrUser = AddUser("hr");
        _strangerUser = AddUser("khac");
        var manager = AddEmployee("QL001", _le, _managerUser.Id, null);
        _employee = AddEmployee("NV001", _le, _employeeUser.Id, manager.Id);
        _c.WorkflowDefinitions.Add(new WorkflowDefinition("TA_LATE_EARLY_REQUEST_APPROVAL", "Duyệt đơn vào trễ / ra sớm", "TaLateEarlyRequest", "PendingApproval", WorkflowJson));
        _c.SaveChanges();
        SignIn(_employeeUser);
    }

    // ------------------------------------------------------------------ Dựng dữ liệu

    private Guid? _signedIn;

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

    private void SignIn(User user) => _signedIn = user.Id;

    private void Grant(User user, string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(user.Id, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private TaLateEarlyRequestService Service() => new(_c, new TaApprovalKernel(_c, _currentUser.Object, _permissions.Object, new TaCurrentEmployeeResolver(_c, _currentUser.Object),
        new WorkflowExecutionService(_c, _currentUser.Object, _permissions.Object, new[] { new TaRequestWorkflowOwner() })));

    private static CreateMyTaLateEarlyRequestRequest Ask(DateOnly from, DateOnly to, int late = 30, int early = 0, string reasonType = "ChildCare",
        string? reason = "Đưa con đi học", bool submit = true) => new()
    {
        FromDate = from.ToDateTime(TimeOnly.MinValue), ToDate = to.ToDateTime(TimeOnly.MinValue), LateInMinutes = late, EarlyOutMinutes = early,
        ReasonType = reasonType, Reason = reason, Submit = submit
    };

    private Task<TaLateEarlyRequest> Load(Guid id) => _c.TaLateEarlyRequests.SingleAsync(r => r.Id == id);

    private Task<WorkflowInstance> Instance(TaLateEarlyRequest request) => _c.WorkflowInstances.SingleAsync(i => i.Id == request.WorkflowInstanceId);

    private static TaRequestDecisionRequest Decision(string? comment = null) => new() { Comment = comment, RowVersionBase64 = "" };

    private static TaRequestCancelRequest Cancel(string? reason = null) => new() { Reason = reason, RowVersionBase64 = "" };

    private async Task<List<TEvent>> OutboxPayloadsAsync<TEvent>()
    {
        var messages = await _c.Set<OutboxMessage>().Where(m => m.EventType == typeof(TEvent).FullName).ToListAsync();
        return messages.Select(m => JsonSerializer.Deserialize<TEvent>(m.PayloadJson)!).ToList();
    }

    private async Task<TaLateEarlyRequest> SubmittedAsync(CreateMyTaLateEarlyRequestRequest payload)
    {
        SignIn(_employeeUser);
        var created = await Service().CreateMineAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        return await Load(created.Data!.Id);
    }

    private async Task<TaLateEarlyRequest> ApprovedAsync(CreateMyTaLateEarlyRequestRequest payload)
    {
        var request = await SubmittedAsync(payload);
        SignIn(_managerUser);
        var approved = await Service().ApproveAsync(request.Id, Decision());
        approved.Success.Should().BeTrue(approved.Message);
        return request;
    }

    // ------------------------------------------------------------------ Lập đơn

    [Fact]
    public async Task CreateMine_StoresTheRangeAndMinutes_AndSubmitsToTheDirectManager()
    {
        var from = Today.AddDays(1);
        var result = await Service().CreateMineAsync(Ask(from, from.AddDays(29), late: 60, early: 15));

        result.Success.Should().BeTrue(result.Message);
        result.Data.Should().BeEquivalentTo(new { Status = "Submitted", ApproverUserId = (Guid?)_managerUser.Id });
        var request = await Load(result.Data!.Id);
        request.Should().BeEquivalentTo(new
        {
            EmployeeId = _employee.Id, LegalEntityId = _le, FromDate = from, ToDate = from.AddDays(29),
            LateInMinutes = 60, EarlyOutMinutes = 15, ReasonType = "ChildCare", Reason = "Đưa con đi học", DayCount = 30
        });
        (await Instance(request)).Should().BeEquivalentTo(new { Status = WorkflowStatus.Pending, AssignedUserId = (Guid?)_managerUser.Id, EntityType = "TaLateEarlyRequest" });
    }

    [Fact]
    public async Task CreateMine_AsDraft_IsNotRouted()
    {
        var result = await Service().CreateMineAsync(Ask(Today, Today, submit: false));

        result.Success.Should().BeTrue(result.Message);
        (await Load(result.Data!.Id)).Status.Should().Be("Draft");
        _c.WorkflowInstances.Should().BeEmpty();
    }

    [Fact]
    public async Task PastDates_AreAllowed_AsForLeave()
    {
        var result = await Service().CreateMineAsync(Ask(Today.AddDays(-10), Today.AddDays(-5)));

        result.Success.Should().BeTrue(result.Message);
    }

    [Theory]
    [InlineData(0, 0, "Personal", null, 0, "lateInMinutes", "MINUTES_REQUIRED")]
    [InlineData(481, 0, "Personal", null, 0, "lateInMinutes", "INVALID_MINUTES")]
    [InlineData(0, 481, "Personal", null, 0, "earlyOutMinutes", "INVALID_MINUTES")]
    [InlineData(30, 0, "Sick", null, 0, "reasonType", "INVALID_REASON_TYPE")]
    [InlineData(30, 0, "Other", "  ", 0, "reason", "REASON_REQUIRED")]
    [InlineData(30, 0, "Personal", null, -1, "toDate", "INVALID_DATE_RANGE")]
    [InlineData(30, 0, "Personal", null, 366, "toDate", "DATE_RANGE_TOO_LONG")]
    public async Task RefusesWhatTheTableCheckRefuses_WithAFieldError_AndStoresNothing(int late, int early, string reasonType, string? reason,
        int extraDays, string field, string code)
    {
        var result = await Service().CreateMineAsync(Ask(Today, Today.AddDays(extraDays), late, early, reasonType, reason));

        result.ErrorCode.Should().Be(code);
        result.Details.Should().ContainSingle().Which.Field.Should().Be(field);
        _c.TaLateEarlyRequests.Should().BeEmpty();
        _c.WorkflowInstances.Should().BeEmpty();
    }

    [Fact]
    public async Task CreateMine_IgnoresAnyEmployeeIdInThePayload()
    {
        var other = AddEmployee("NV002", _le, null, null);
        var payload = new CreateTaLateEarlyRequestRequest
        {
            EmployeeId = other.Id, FromDate = Today.ToDateTime(TimeOnly.MinValue), ToDate = Today.ToDateTime(TimeOnly.MinValue), LateInMinutes = 30, ReasonType = "Personal"
        };

        var result = await Service().CreateMineAsync(payload);

        result.Success.Should().BeTrue(result.Message);
        (await Load(result.Data!.Id)).EmployeeId.Should().Be(_employee.Id);
    }

    [Fact]
    public async Task AnOverlappingPendingOrApprovedRequest_IsRefused_ButAnAdjacentRangeIsAccepted()
    {
        var from = Today.AddDays(5);
        await SubmittedAsync(Ask(from, from.AddDays(9)));

        (await Service().CreateMineAsync(Ask(from.AddDays(9), from.AddDays(12)))).ErrorCode.Should().Be("LATE_EARLY_OVERLAP", "ngày cuối trùng");
        (await Service().CreateMineAsync(Ask(from.AddDays(-3), from))).ErrorCode.Should().Be("LATE_EARLY_OVERLAP", "ngày đầu trùng");
        (await Service().CreateMineAsync(Ask(from.AddDays(10), from.AddDays(12)))).Success.Should().BeTrue("liền kề, không trùng");
        // Bản nháp chồng ngày thì được lưu, chỉ bị chặn khi gửi duyệt.
        (await Service().CreateMineAsync(Ask(from, from, submit: false))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task ARejectedOrCancelledRequest_DoesNotBlockANewOneOnTheSameDays()
    {
        var first = await SubmittedAsync(Ask(Today.AddDays(3), Today.AddDays(4)));
        (await Service().CancelAsync(first.Id, TaRequestActor.Self, Cancel())).Success.Should().BeTrue();

        (await Service().CreateMineAsync(Ask(Today.AddDays(3), Today.AddDays(4)))).Success.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Duyệt → event tính lại công

    [Fact]
    public async Task Approve_ByTheAssignedManager_EmitsTheApprovedEvent_WithTheRequestDateRange()
    {
        var request = await SubmittedAsync(Ask(Today.AddDays(1), Today.AddDays(3)));
        SignIn(_managerUser);

        var result = await Service().ApproveAsync(request.Id, Decision("Đồng ý"));

        result.Success.Should().BeTrue(result.Message);
        request.Should().BeEquivalentTo(new { Status = "Approved", DecidedByUserId = (Guid?)_managerUser.Id, DecisionNote = "Đồng ý" });
        (await OutboxPayloadsAsync<TaRequestApprovedEvent>()).Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            RequestType = "LateEarly", RequestId = request.Id, EmployeeId = _employee.Id, LegalEntityId = _le, FromDate = Today.AddDays(1), ToDate = Today.AddDays(3)
        });
    }

    [Fact]
    public async Task Reject_NeedsAComment_AndEmitsNoEvent()
    {
        var request = await SubmittedAsync(Ask(Today, Today));
        SignIn(_managerUser);

        (await Service().RejectAsync(request.Id, Decision())).Success.Should().BeFalse();
        (await Service().RejectAsync(request.Id, Decision("Không hợp lý"))).Success.Should().BeTrue();

        request.Status.Should().Be("Rejected");
        (await OutboxPayloadsAsync<TaRequestApprovedEvent>()).Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Hủy (Q-LEAVE-1, như đơn nghỉ)

    [Fact]
    public async Task TheEmployee_CanCancelAnApprovedRequest_BeforeItsFirstDay_WhichEmitsTheCancelledEvent()
    {
        var request = await ApprovedAsync(Ask(Today.AddDays(2), Today.AddDays(4)));
        SignIn(_employeeUser);

        var result = await Service().CancelAsync(request.Id, TaRequestActor.Self, Cancel("Không cần nữa"));

        result.Success.Should().BeTrue(result.Message);
        request.Status.Should().Be("Cancelled");
        (await OutboxPayloadsAsync<TaRequestCancelledAfterApprovalEvent>()).Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            RequestType = "LateEarly", RequestId = request.Id, FromDate = Today.AddDays(2), ToDate = Today.AddDays(4)
        });
    }

    [Fact]
    public async Task TheEmployee_CannotCancelAnApprovedRequest_FromItsFirstDayOn_OnlyHrCan()
    {
        var request = await ApprovedAsync(Ask(Today, Today.AddDays(4)));
        SignIn(_employeeUser);

        (await Service().CancelAsync(request.Id, TaRequestActor.Self, Cancel("Đổi ý"))).ErrorCode.Should().Be("CANCEL_REQUIRES_HR");
        request.Status.Should().Be("Approved");

        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);
        (await Service().CancelAsync(request.Id, TaRequestActor.Hr, Cancel("Nhân viên nghỉ việc"))).Success.Should().BeTrue();
        request.Status.Should().Be("Cancelled");
    }

    [Fact]
    public async Task CancellingAPendingRequest_EmitsNoCancelledAfterApprovalEvent()
    {
        var request = await SubmittedAsync(Ask(Today.AddDays(1), Today.AddDays(1)));

        (await Service().CancelAsync(request.Id, TaRequestActor.Self, Cancel())).Success.Should().BeTrue();

        (await OutboxPayloadsAsync<TaRequestCancelledAfterApprovalEvent>()).Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Quyền

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden(bool approve)
    {
        var request = await SubmittedAsync(Ask(Today, Today));
        SignIn(_strangerUser);

        var result = approve ? await Service().ApproveAsync(request.Id, Decision()) : await Service().RejectAsync(request.Id, Decision("Không"));

        result.ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task ApprovePermission_IsCheckedInTheLegalEntityOfTheRequest_AndAnotherTypesPermissionDoesNotCount()
    {
        var request = await SubmittedAsync(Ask(Today, Today));
        Grant(_hrUser, Approve, _otherLe);
        Grant(_hrUser, "ta.leave_request.approve", _le);
        Grant(_hrUser, "ta.explanation.approve", _le);
        Grant(_hrUser, Create, _le);
        SignIn(_hrUser);

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");

        Grant(_hrUser, Approve, _le);
        (await Service().ApproveAsync(request.Id, Decision())).Success.Should().BeTrue();
        request.Status.Should().Be("Approved");
    }

    [Fact]
    public async Task TheRequester_CannotApproveTheirOwnRequest_EvenWithTheApprovePermission()
    {
        var request = await SubmittedAsync(Ask(Today, Today));
        Grant(_employeeUser, Approve, _le);

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task CreateForEmployee_NeedsTheCreatePermission_InTheEmployeesLegalEntity()
    {
        SignIn(_hrUser);
        var payload = new CreateTaLateEarlyRequestRequest
        {
            EmployeeId = _employee.Id, FromDate = Today.ToDateTime(TimeOnly.MinValue), ToDate = Today.AddDays(30).ToDateTime(TimeOnly.MinValue),
            LateInMinutes = 60, ReasonType = "ChildCare"
        };

        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN");
        Grant(_hrUser, Create, _otherLe);
        Grant(_hrUser, Approve, _le);
        Grant(_hrUser, "ta.leave_request.create", _le);
        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN");
        _c.TaLateEarlyRequests.Should().BeEmpty();

        Grant(_hrUser, Create, _le);
        var created = await Service().CreateForEmployeeAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        (await Load(created.Data!.Id)).Should().BeEquivalentTo(new { EmployeeId = _employee.Id, CreatedByUserId = (Guid?)_hrUser.Id });
    }

    [Fact]
    public async Task AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesRequest_ThroughTheSelfServicePath()
    {
        var draft = await Service().CreateMineAsync(Ask(Today, Today, submit: false));
        var submitted = await SubmittedAsync(Ask(Today.AddDays(1), Today.AddDays(1)));
        SignIn(_managerUser);

        (await Service().SubmitAsync(draft.Data!.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await Service().CancelAsync(submitted.Id, TaRequestActor.Self, Cancel("Không phải của tôi"))).ErrorCode.Should().Be("NOT_FOUND");

        (await Load(draft.Data.Id)).Status.Should().Be("Draft");
        submitted.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task HrCancel_NeedsTheApprovePermission_InTheLegalEntityOfTheRequest()
    {
        var request = await ApprovedAsync(Ask(Today, Today));
        Grant(_hrUser, Approve, _otherLe);
        Grant(_hrUser, Create, _le);
        SignIn(_hrUser);

        (await Service().CancelAsync(request.Id, TaRequestActor.Hr, Cancel("Khai nhầm"))).ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Approved");
    }
}
