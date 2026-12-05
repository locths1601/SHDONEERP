using FluentAssertions;
using FluentValidation.TestHelper;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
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
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T24 — hình dạng của request đơn OT (FluentValidation): mỗi chế độ có đúng các ô bắt buộc của nó, lỗi gắn với ô để client
/// hiện dưới ô nhập (không bao giờ thành lỗi máy chủ). Bản giống hệt CHECK <c>CK_Ta_OtRequests_Mode</c> nằm ở
/// <see cref="TaOtRequest.Check"/> và được service kiểm lại (<see cref="TaRequestsOtServiceTests"/>).
/// </summary>
public class TaRequestsOtValidatorTests
{
    private static CreateMyTaOtRequestRequest TimeRange(string? start = "17:30", string? end = "20:00") => new()
    {
        WorkDate = new DateTime(2099, 1, 5), Mode = "TimeRange", StartTime = start, EndTime = end, Compensation = "Pay"
    };

    private static CreateMyTaOtRequestRequest ByHour(decimal? before, decimal? center, decimal? after) => new()
    {
        WorkDate = new DateTime(2099, 1, 5), Mode = "ByHour", BeforeNonOtHours = before, CenterNonOtHours = center, AfterNonOtHours = after, Compensation = "Pay"
    };

    private static TestValidationResult<CreateMyTaOtRequestRequest> Validate(CreateMyTaOtRequestRequest r) => new CreateMyTaOtRequestValidator().TestValidate(r);

    [Fact]
    public void TimeRange_NeedsAStartAndAnEndTimeInHHmm()
    {
        Validate(TimeRange()).ShouldNotHaveAnyValidationErrors();
        Validate(TimeRange(start: null)).ShouldHaveValidationErrorFor(x => x.StartTime);
        Validate(TimeRange(end: " ")).ShouldHaveValidationErrorFor(x => x.EndTime);
        Validate(TimeRange(start: "25:00")).ShouldHaveValidationErrorFor(x => x.StartTime);
        Validate(TimeRange(start: "18:00", end: "18:00")).ShouldHaveValidationErrorFor(x => x.EndTime);
    }

    [Fact]
    public void ByHour_NeedsAPositiveTotal_AndNoNegativeOrOverlongPart()
    {
        Validate(ByHour(null, null, 2.5m)).ShouldNotHaveAnyValidationErrors();
        Validate(ByHour(null, null, null)).ShouldHaveValidationErrorFor(x => x.AfterNonOtHours);
        Validate(ByHour(0, 0, 0)).ShouldHaveValidationErrorFor(x => x.AfterNonOtHours);
        Validate(ByHour(-1, null, 2)).ShouldHaveValidationErrorFor(x => x.BeforeNonOtHours);
        Validate(ByHour(null, 1.255m, null)).ShouldHaveValidationErrorFor(x => x.CenterNonOtHours);
        Validate(ByHour(12, 12, 1)).ShouldHaveValidationErrorFor(x => x.AfterNonOtHours);
    }

    [Fact]
    public void ByHour_DoesNotAskForTimes_AndUnknownModeOrCompensationAreFieldErrors()
    {
        Validate(ByHour(1, null, null)).ShouldNotHaveValidationErrorFor(x => x.StartTime);
        var bad = TimeRange();
        bad.Mode = "Shift";
        bad.Compensation = "Cash";
        var result = Validate(bad);
        result.ShouldHaveValidationErrorFor(x => x.Mode);
        result.ShouldHaveValidationErrorFor(x => x.Compensation);
    }

    [Fact]
    public void HrRequest_AlsoNeedsAnEmployee()
        => new CreateTaOtRequestValidator().TestValidate(new CreateTaOtRequestRequest
        {
            WorkDate = new DateTime(2099, 1, 5), Mode = "ByHour", AfterNonOtHours = 2, Compensation = "Pay"
        }).ShouldHaveValidationErrorFor(x => x.EmployeeId);
}

/// <summary>
/// T24 — đơn làm thêm giờ ở tầng service (EF InMemory): theo khoảng giờ hoặc theo số giờ trước / giữa / sau giờ làm, chọn
/// trả lương hoặc nghỉ bù (chỉ khi pháp nhân bật nghỉ bù), đăng ký bổ sung trong hạn cấu hình, cùng luồng gửi / duyệt / hủy
/// với đơn nghỉ qua nhân duyệt, quyền theo pháp nhân, tự phục vụ không nhận mã nhân viên.
/// </summary>
public class TaRequestsOtServiceTests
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
            { ""id"": ""approve"", ""fromState"": ""PendingApproval"", ""toState"": ""Approved"", ""action"": ""Approve"", ""requiredPermission"": ""ta.ot_request.approve"", ""targetStatus"": 2, ""requiresComment"": false },
            { ""id"": ""reject"", ""fromState"": ""PendingApproval"", ""toState"": ""Rejected"", ""action"": ""Reject"", ""requiredPermission"": ""ta.ot_request.approve"", ""targetStatus"": 3, ""requiresComment"": true }
        ]
    }";

    private const string View = "ta.ot_request.view";
    private const string Create = "ta.ot_request.create";
    private const string Approve = "ta.ot_request.approve";

    private static readonly DateOnly Today = TaClock.Today();
    /// <summary>Một ngày trong tương lai (đăng ký trước, không phải bổ sung).</summary>
    private static readonly DateOnly Next = Today.AddDays(7);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    private readonly ShdOneErpDbContext _c;
    private readonly User _employeeUser, _managerUser, _hrUser, _strangerUser;
    private readonly Employee _employee;

    public TaRequestsOtServiceTests()
    {
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _employeeUser = AddUser("nv");
        _managerUser = AddUser("ql");
        _hrUser = AddUser("hr");
        _strangerUser = AddUser("khac");
        var manager = AddEmployee("QL001", _le, _managerUser.Id, null);
        _employee = AddEmployee("NV001", _le, _employeeUser.Id, manager.Id);
        _c.WorkflowDefinitions.Add(new WorkflowDefinition("TA_OT_REQUEST_APPROVAL", "Duyệt đơn làm thêm giờ", "TaOtRequest", "PendingApproval", WorkflowJson));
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

    /// <summary>Cài đặt chấm công của pháp nhân thử: bật / tắt nghỉ bù và số ngày được đăng ký OT bổ sung.</summary>
    private void Settings(bool compOffEnabled, int lateDays, Guid? legalEntityId = null)
    {
        var le = legalEntityId ?? _le;
        var values = new TaLegalEntitySettingValues(22 * 60, 6 * 60, 1, compOffEnabled, 0, 3, lateDays, false, null);
        var existing = _c.TaLegalEntitySettings.SingleOrDefault(s => s.LegalEntityId == le);
        if (existing == null) _c.TaLegalEntitySettings.Add(new TaLegalEntitySetting(le, values, null));
        else existing.Update(values, null);
        _c.SaveChanges();
    }

    private void SignIn(User user) => _currentUser.Setup(u => u.UserId).Returns(user.Id);

    private void Grant(User user, string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(user.Id, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private TaOtRequestService Service() => new(_c, new TaApprovalKernel(_c, _currentUser.Object, _permissions.Object, new TaCurrentEmployeeResolver(_c, _currentUser.Object),
        new WorkflowExecutionService(_c, _currentUser.Object, _permissions.Object, new[] { new TaRequestWorkflowOwner() })));

    private static DateTime D(DateOnly d) => d.ToDateTime(TimeOnly.MinValue);

    /// <summary>Đơn hợp lệ: OT theo khoảng giờ 17:30–20:00, trả lương.</summary>
    private static CreateMyTaOtRequestRequest Evening(DateOnly day, string start = "17:30", string end = "20:00", bool submit = true) => new()
    {
        WorkDate = D(day), Mode = "TimeRange", StartTime = start, EndTime = end, Compensation = "Pay", Reason = "Chốt số liệu cuối tháng", Submit = submit
    };

    private static CreateMyTaOtRequestRequest Hours(DateOnly day, decimal? before, decimal? center, decimal? after) => new()
    {
        WorkDate = D(day), Mode = "ByHour", BeforeNonOtHours = before, CenterNonOtHours = center, AfterNonOtHours = after, Compensation = "Pay"
    };

    private Task<TaOtRequest> Load(Guid id) => _c.TaOtRequests.SingleAsync(r => r.Id == id);

    private Task<WorkflowInstance> Instance(TaOtRequest request) => _c.WorkflowInstances.SingleAsync(i => i.Id == request.WorkflowInstanceId);

    private static TaRequestDecisionRequest Decision(string? comment = null) => new() { Comment = comment, RowVersionBase64 = "" };

    private static TaRequestCancelRequest Cancel(string? reason = null) => new() { Reason = reason, RowVersionBase64 = "" };

    private async Task<TaOtRequest> SubmittedAsync(DateOnly day)
    {
        SignIn(_employeeUser);
        var created = await Service().CreateMineAsync(Evening(day));
        created.Success.Should().BeTrue(created.Message);
        return await Load(created.Data!.Id);
    }

    private async Task<TaOtRequest> ApprovedAsync(DateOnly day)
    {
        var request = await SubmittedAsync(day);
        SignIn(_managerUser);
        (await Service().ApproveAsync(request.Id, Decision())).Success.Should().BeTrue();
        return request;
    }

    // ------------------------------------------------------------------ Lập đơn theo từng chế độ

    [Fact]
    public async Task CreateMine_TimeRange_StoresTheEnteredTimes_AndSubmitsToTheDirectManager()
    {
        var result = await Service().CreateMineAsync(Evening(Next));

        result.Success.Should().BeTrue(result.Message);
        result.Data.Should().BeEquivalentTo(new { Status = "Submitted", RequestedMinutes = 150, IsLateRegistration = false, ApproverUserId = (Guid?)_managerUser.Id });
        var request = await Load(result.Data!.Id);
        request.Should().BeEquivalentTo(new
        {
            EmployeeId = _employee.Id, LegalEntityId = _le, WorkDate = Next, Mode = "TimeRange", StartAt = (DateTime?)D(Next).AddHours(17.5),
            EndAt = (DateTime?)D(Next).AddHours(20), BeforeNonOtHours = (decimal?)null, CenterNonOtHours = (decimal?)null, AfterNonOtHours = (decimal?)null,
            Compensation = "Pay", IsLateRegistration = false, Reason = "Chốt số liệu cuối tháng"
        });
        (await Instance(request)).Should().BeEquivalentTo(new { Status = WorkflowStatus.Pending, AssignedUserId = (Guid?)_managerUser.Id, EntityType = "TaOtRequest", EntityId = request.Id.ToString() });
    }

    [Fact]
    public async Task CreateMine_TimeRange_EndingBeforeItStarts_RunsPastMidnight_AndStaysOnTheWorkDate()
    {
        var result = await Service().CreateMineAsync(Evening(Next, "22:00", "02:00"));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.RequestedMinutes.Should().Be(240);
        (await Load(result.Data.Id)).Should().BeEquivalentTo(new { WorkDate = Next, StartAt = (DateTime?)D(Next).AddHours(22), EndAt = (DateTime?)D(Next).AddDays(1).AddHours(2) });
    }

    [Fact]
    public async Task CreateMine_ByHour_StoresTheHoursBeforeMiddleAndAfter_AndNoTimes()
    {
        var payload = Hours(Next, 1, 0.5m, 2);
        payload.StartTime = "08:00"; // thừa từ chế độ khác trên form: không được lưu
        var result = await Service().CreateMineAsync(payload);

        result.Success.Should().BeTrue(result.Message);
        result.Data!.RequestedMinutes.Should().Be(210);
        (await Load(result.Data.Id)).Should().BeEquivalentTo(new
        {
            Mode = "ByHour", StartAt = (DateTime?)null, EndAt = (DateTime?)null, BeforeNonOtHours = (decimal?)1m, CenterNonOtHours = (decimal?)0.5m, AfterNonOtHours = (decimal?)2m
        });
    }

    [Theory]
    [InlineData("TimeRange", null, "20:00", null, "startTime", "INVALID_TIME")]
    [InlineData("TimeRange", "17:30", "5pm", null, "endTime", "INVALID_TIME")]
    [InlineData("TimeRange", "18:00", "18:00", null, "endTime", "INVALID_TIME_RANGE")]
    [InlineData("ByHour", null, null, null, "afterNonOtHours", "OT_HOURS_REQUIRED")]
    [InlineData("ByHour", null, null, "-1", "afterNonOtHours", "INVALID_OT_HOURS")]
    [InlineData("ByHour", null, null, "24.5", "afterNonOtHours", "INVALID_OT_HOURS")]
    [InlineData("ByHour", null, null, "1.234", "afterNonOtHours", "INVALID_OT_HOURS")]
    [InlineData("Shift", null, null, null, "mode", "INVALID_OT_MODE")]
    public async Task EachMode_RefusesWhatTheTableCheckRefuses_WithAFieldError_AndStoresNothing(string mode, string? start, string? end, string? after, string field, string code)
    {
        var payload = new CreateMyTaOtRequestRequest
        {
            WorkDate = D(Next), Mode = mode, StartTime = start, EndTime = end, AfterNonOtHours = after == null ? null : decimal.Parse(after, System.Globalization.CultureInfo.InvariantCulture),
            Compensation = "Pay"
        };

        var result = await Service().CreateMineAsync(payload);

        result.ErrorCode.Should().Be(code);
        result.Details.Should().ContainSingle().Which.Field.Should().Be(field);
        _c.TaOtRequests.Should().BeEmpty();
        _c.WorkflowInstances.Should().BeEmpty();
    }

    [Fact]
    public async Task ByHour_ThePartsTogetherMayNotExceedADay()
    {
        var result = await Service().CreateMineAsync(Hours(Next, 10, 10, 5));

        result.ErrorCode.Should().Be("OT_TOO_LONG");
        result.Details!.Single().Field.Should().Be("afterNonOtHours");
    }

    [Fact]
    public async Task CreateMine_IgnoresAnyEmployeeIdInThePayload()
    {
        var other = AddEmployee("NV002", _le, null, null);
        var payload = new CreateTaOtRequestRequest { EmployeeId = other.Id, WorkDate = D(Next), Mode = "ByHour", AfterNonOtHours = 2, Compensation = "Pay" };

        var result = await Service().CreateMineAsync(payload);

        result.Success.Should().BeTrue(result.Message);
        (await Load(result.Data!.Id)).EmployeeId.Should().Be(_employee.Id);
    }

    // ------------------------------------------------------------------ Trả lương / nghỉ bù

    [Fact]
    public async Task CompOff_IsRefused_WhenTheLegalEntityHasNotEnabledIt_AndAccepted_OnceItHas()
    {
        var payload = Evening(Next);
        payload.Compensation = "CompOff";

        var refused = await Service().CreateMineAsync(payload);
        refused.ErrorCode.Should().Be("COMP_OFF_DISABLED");
        refused.Details!.Single().Field.Should().Be("compensation");
        Settings(compOffEnabled: false, lateDays: 0);
        (await Service().CreateMineAsync(payload)).ErrorCode.Should().Be("COMP_OFF_DISABLED");
        Settings(compOffEnabled: true, lateDays: 0, legalEntityId: _otherLe);
        (await Service().CreateMineAsync(payload)).ErrorCode.Should().Be("COMP_OFF_DISABLED", "chỉ cài đặt của pháp nhân của nhân viên mới tính");
        _c.TaOtRequests.Should().BeEmpty();

        Settings(compOffEnabled: true, lateDays: 0);
        var created = await Service().CreateMineAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        (await Load(created.Data!.Id)).Compensation.Should().Be("CompOff");
    }

    [Fact]
    public async Task ADraftChoosingCompOff_CannotBeSubmitted_AfterTheLegalEntityTurnedCompOffOff()
    {
        Settings(compOffEnabled: true, lateDays: 0);
        var payload = Evening(Next, submit: false);
        payload.Compensation = "CompOff";
        var draft = await Service().CreateMineAsync(payload);
        draft.Success.Should().BeTrue(draft.Message);

        Settings(compOffEnabled: false, lateDays: 0);
        var submitted = await Service().SubmitAsync(draft.Data!.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" });

        submitted.ErrorCode.Should().Be("COMP_OFF_DISABLED");
        (await Load(draft.Data.Id)).Status.Should().Be("Draft");
    }

    // ------------------------------------------------------------------ Đăng ký bổ sung (TA-DEC-09)

    [Fact]
    public async Task LateRegistration_IsAllowedUpToTheConfiguredNumberOfDays_FlaggedOnTheRequest_AndStillNeedsApproval()
    {
        Settings(compOffEnabled: false, lateDays: 3);

        var atTheLimit = await Service().CreateMineAsync(Evening(Today.AddDays(-3)));
        atTheLimit.Success.Should().BeTrue(atTheLimit.Message);
        atTheLimit.Data.Should().BeEquivalentTo(new { Status = "Submitted", IsLateRegistration = true });
        (await Load(atTheLimit.Data!.Id)).IsLateRegistration.Should().BeTrue();

        var tooLate = await Service().CreateMineAsync(Evening(Today.AddDays(-4)));
        tooLate.ErrorCode.Should().Be("OT_LATE_REGISTRATION_EXPIRED");
        tooLate.Details!.Single().Field.Should().Be("workDate");
        _c.TaOtRequests.Should().HaveCount(1);
    }

    [Fact]
    public async Task WithoutLateRegistration_OnlyTodayAndLaterCanBeRegistered_AndTodayIsNotLate()
    {
        (await Service().CreateMineAsync(Evening(Today.AddDays(-1)))).ErrorCode.Should().Be("OT_LATE_REGISTRATION_EXPIRED");

        var today = await Service().CreateMineAsync(Evening(Today));
        today.Success.Should().BeTrue(today.Message);
        today.Data!.IsLateRegistration.Should().BeFalse();
    }

    [Fact]
    public async Task TheWindow_AppliesToHrCreatingOnBehalf_Too()
    {
        Settings(compOffEnabled: false, lateDays: 1);
        Grant(_hrUser, Create, _le);
        SignIn(_hrUser);
        var payload = new CreateTaOtRequestRequest { EmployeeId = _employee.Id, WorkDate = D(Today.AddDays(-2)), Mode = "ByHour", AfterNonOtHours = 2, Compensation = "Pay" };

        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("OT_LATE_REGISTRATION_EXPIRED");
        payload.WorkDate = D(Today.AddDays(-1));
        var created = await Service().CreateForEmployeeAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        created.Data!.IsLateRegistration.Should().BeTrue();
    }

    [Fact]
    public async Task ADraft_IsCheckedAgainstTheWindowWhenItIsSubmitted()
    {
        Settings(compOffEnabled: false, lateDays: 2);
        var draft = await Service().CreateMineAsync(Evening(Today.AddDays(-2), submit: false));
        draft.Success.Should().BeTrue(draft.Message);

        Settings(compOffEnabled: false, lateDays: 1);
        (await Service().SubmitAsync(draft.Data!.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" }))
            .ErrorCode.Should().Be("OT_LATE_REGISTRATION_EXPIRED");

        Settings(compOffEnabled: false, lateDays: 5);
        var submitted = await Service().SubmitAsync(draft.Data.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" });
        submitted.Success.Should().BeTrue(submitted.Message);
        (await Load(draft.Data.Id)).Should().BeEquivalentTo(new { Status = "Submitted", IsLateRegistration = true });
    }

    // ------------------------------------------------------------------ Chồng lấn

    [Fact]
    public async Task Submit_Fails_WhenItOverlapsAnotherPendingOrApprovedOtRequestOfTheSameEmployee()
    {
        await SubmittedAsync(Next);

        (await Service().CreateMineAsync(Evening(Next, "19:00", "21:00"))).ErrorCode.Should().Be("OT_OVERLAP");
        (await Service().CreateMineAsync(Hours(Next, null, null, 1))).ErrorCode.Should().Be("OT_OVERLAP", "đơn theo số giờ không có giờ cụ thể nên chiếm cả ngày công");
        (await Service().CreateMineAsync(Evening(Next, "06:00", "08:00"))).Success.Should().BeTrue("khác giờ trong cùng ngày thì không chồng");
        (await Service().CreateMineAsync(Evening(Next.AddDays(1)))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task ACancelledOtRequest_NoLongerBlocksTheSameTime()
    {
        var first = await SubmittedAsync(Next);
        (await Service().CancelAsync(first.Id, TaRequestActor.Self, Cancel())).Success.Should().BeTrue();

        (await Service().CreateMineAsync(Evening(Next))).Success.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Duyệt / từ chối qua nhân duyệt, sự kiện

    [Fact]
    public async Task Approve_ByTheAssignedManager_ApprovesRequestAndWorkflow_AndRaisesTheApprovedEventOfTypeOt()
    {
        var request = await SubmittedAsync(Next);
        SignIn(_managerUser);

        var result = await Service().ApproveAsync(request.Id, Decision("Đồng ý"));

        result.Success.Should().BeTrue(result.Message);
        request.Should().BeEquivalentTo(new { Status = "Approved", DecidedByUserId = (Guid?)_managerUser.Id, DecisionNote = "Đồng ý" });
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Approved);
        request.DomainEvents.OfType<TaRequestApprovedEvent>().Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { RequestType = "Ot", RequestId = request.Id, EmployeeId = _employee.Id, LegalEntityId = _le, FromDate = Next, ToDate = Next, ActorUserId = _managerUser.Id });
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing(bool approve)
    {
        var request = await SubmittedAsync(Next);
        SignIn(_strangerUser);

        var result = approve ? await Service().ApproveAsync(request.Id, Decision()) : await Service().RejectAsync(request.Id, Decision("Không"));

        result.ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Pending);
        request.DomainEvents.Should().BeEmpty();
    }

    [Fact]
    public async Task ApprovePermission_IsCheckedInTheLegalEntityOfTheRequest_AndAnotherTypesPermissionDoesNotCount()
    {
        var request = await SubmittedAsync(Next);
        Grant(_hrUser, Approve, _otherLe);
        Grant(_hrUser, "ta.leave_request.approve", _le);
        Grant(_hrUser, "ta.mission_request.approve", _le);
        Grant(_hrUser, View, _le);
        Grant(_hrUser, Create, _le);
        SignIn(_hrUser);

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");

        Grant(_hrUser, Approve, _le);
        (await Service().ApproveAsync(request.Id, Decision())).Success.Should().BeTrue();
        request.DecidedByUserId.Should().Be(_hrUser.Id);
    }

    [Fact]
    public async Task TheRequester_CannotApproveTheirOwnOtRequest_EvenWithTheApprovePermission()
    {
        var request = await SubmittedAsync(Next);
        Grant(_employeeUser, Approve, _le);

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task Reject_RequiresAComment_AndRaisesNoEvent()
    {
        var request = await SubmittedAsync(Next);
        SignIn(_managerUser);

        (await Service().RejectAsync(request.Id, Decision())).ErrorCode.Should().Be("COMMENT_REQUIRED");
        (await Service().RejectAsync(request.Id, Decision("Không cần làm thêm"))).Success.Should().BeTrue();

        request.Should().BeEquivalentTo(new { Status = "Rejected", DecisionNote = "Không cần làm thêm" });
        request.DomainEvents.Should().BeEmpty();
    }

    // ------------------------------------------------------------------ HR theo pháp nhân

    [Fact]
    public async Task CreateForEmployee_NeedsTheCreatePermission_InTheEmployeesLegalEntity()
    {
        SignIn(_hrUser);
        var payload = new CreateTaOtRequestRequest { EmployeeId = _employee.Id, WorkDate = D(Next), Mode = "ByHour", AfterNonOtHours = 2, Compensation = "Pay" };

        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN");
        Grant(_hrUser, Create, _otherLe);
        Grant(_hrUser, View, _le);
        Grant(_hrUser, Approve, _le);
        Grant(_hrUser, "ta.mission_request.create", _le);
        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN", "quyền xem / duyệt, quyền của loại đơn khác, hoặc quyền lập ở pháp nhân khác không cho lập thay");
        _c.TaOtRequests.Should().BeEmpty();

        Grant(_hrUser, Create, _le);
        var created = await Service().CreateForEmployeeAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        (await Load(created.Data!.Id)).Should().BeEquivalentTo(new { EmployeeId = _employee.Id, LegalEntityId = _le, CreatedByUserId = (Guid?)_hrUser.Id });
    }

    [Fact]
    public async Task HrSubmitAndCancel_NeedTheirPermissions_InTheLegalEntityOfTheRequest()
    {
        var draft = await Service().CreateMineAsync(Evening(Next, submit: false));
        Grant(_hrUser, Create, _otherLe);
        Grant(_hrUser, Approve, _otherLe);
        SignIn(_hrUser);

        (await Service().SubmitAsync(draft.Data!.Id, TaRequestActor.Hr, new TaRequestSubmitRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("FORBIDDEN");
        (await Service().CancelAsync(draft.Data.Id, TaRequestActor.Hr, Cancel("Hủy thay"))).ErrorCode.Should().Be("FORBIDDEN");

        Grant(_hrUser, Create, _le);
        (await Service().SubmitAsync(draft.Data.Id, TaRequestActor.Hr, new TaRequestSubmitRequest { RowVersionBase64 = "" })).Success.Should().BeTrue();
        Grant(_hrUser, Approve, _le);
        (await Service().CancelAsync(draft.Data.Id, TaRequestActor.Hr, Cancel())).ErrorCode.Should().Be("REASON_REQUIRED");
        (await Service().CancelAsync(draft.Data.Id, TaRequestActor.Hr, Cancel("Không còn cần"))).Success.Should().BeTrue();
        (await Load(draft.Data.Id)).Status.Should().Be("Cancelled");
    }

    // ------------------------------------------------------------------ Hủy và ngày đã qua — như đơn nghỉ (Q-LEAVE-1)

    [Fact]
    public async Task AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesOtRequest_ThroughTheSelfServicePath()
    {
        var draft = await Service().CreateMineAsync(Evening(Next, submit: false));
        var submitted = await SubmittedAsync(Next.AddDays(1));
        SignIn(_managerUser); // một nhân viên khác — kể cả khi là người duyệt được giao

        (await Service().SubmitAsync(draft.Data!.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await Service().CancelAsync(submitted.Id, TaRequestActor.Self, Cancel("Không phải của tôi"))).ErrorCode.Should().Be("NOT_FOUND");

        (await Load(draft.Data.Id)).Status.Should().Be("Draft");
        submitted.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task Employee_CancelsAnApprovedOtRequest_OnlyBeforeItsWorkDate_AndTheCancellationRaisesAnEvent()
    {
        var future = await ApprovedAsync(Next);
        SignIn(_employeeUser);

        (await Service().CancelAsync(future.Id, TaRequestActor.Self, Cancel())).ErrorCode.Should().Be("REASON_REQUIRED");
        (await Service().CancelAsync(future.Id, TaRequestActor.Self, Cancel("Không phải làm thêm nữa"))).Success.Should().BeTrue();

        future.DomainEvents.OfType<TaRequestCancelledAfterApprovalEvent>().Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { RequestType = "Ot", RequestId = future.Id, FromDate = Next, ToDate = Next });
    }

    [Fact]
    public async Task AnApprovedOtRequestForToday_OnlyHrCancels()
    {
        var started = await ApprovedAsync(Today);
        SignIn(_employeeUser);

        (await Service().CancelAsync(started.Id, TaRequestActor.Self, Cancel("Đổi ý"))).ErrorCode.Should().Be("CANCEL_REQUIRES_HR");
        started.Status.Should().Be("Approved");

        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);
        (await Service().CancelAsync(started.Id, TaRequestActor.Hr, Cancel("Không làm thêm"))).Success.Should().BeTrue();
        started.DomainEvents.OfType<TaRequestCancelledAfterApprovalEvent>().Should().ContainSingle();
    }
}
