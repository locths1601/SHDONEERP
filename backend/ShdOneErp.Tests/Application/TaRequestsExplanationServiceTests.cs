using System.Text.Json;
using FluentAssertions;
using FluentValidation.TestHelper;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Infrastructure.Events;
using ShdOneErp.Infrastructure.Extensions;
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

/// <summary>T28 — hình dạng của request đơn giải trình (FluentValidation): mỗi phía bị thiếu có đúng ô giờ bắt buộc của nó.</summary>
public class TaRequestsExplanationValidatorTests
{
    private static CreateMyTaExplanationRequest Both(string? inTime = "08:00", string? outTime = "17:00", bool nextDay = false) => new()
    {
        WorkDate = new DateTime(2026, 12, 1), MissingType = "Both", ProposedInTime = inTime, ProposedOutTime = outTime, OutNextDay = nextDay, Reason = "Quên chấm"
    };

    private static TestValidationResult<CreateMyTaExplanationRequest> Validate(CreateMyTaExplanationRequest r) => new CreateMyTaExplanationValidator().TestValidate(r);

    [Fact]
    public void EachMissingSide_NeedsItsProposedTime_AndAReason()
    {
        Validate(Both()).ShouldNotHaveAnyValidationErrors();
        Validate(Both(inTime: null)).ShouldHaveValidationErrorFor(x => x.ProposedInTime);
        Validate(Both(outTime: "25:00")).ShouldHaveValidationErrorFor(x => x.ProposedOutTime);
        Validate(new CreateMyTaExplanationRequest { WorkDate = new DateTime(2026, 12, 1), MissingType = "In", ProposedInTime = "08:00", Reason = "x" })
            .ShouldNotHaveAnyValidationErrors();
        Validate(new CreateMyTaExplanationRequest { WorkDate = new DateTime(2026, 12, 1), MissingType = "Out", ProposedOutTime = "17:00", Reason = " " })
            .ShouldHaveValidationErrorFor(x => x.Reason);
        Validate(new CreateMyTaExplanationRequest { WorkDate = new DateTime(2026, 12, 1), MissingType = "Late", Reason = "x" })
            .ShouldHaveValidationErrorFor(x => x.MissingType);
    }

    [Fact]
    public void Both_OutMustFollowIn_UnlessItIsOnTheNextDay()
    {
        Validate(Both("22:00", "06:00")).ShouldHaveValidationErrorFor(x => x.ProposedOutTime);
        Validate(Both("22:00", "06:00", nextDay: true)).ShouldNotHaveAnyValidationErrors();
    }

    [Fact]
    public void HrRequest_AlsoNeedsAnEmployee()
        => new CreateTaExplanationValidator().TestValidate(new CreateTaExplanationRequest
        {
            WorkDate = new DateTime(2026, 12, 1), MissingType = "In", ProposedInTime = "08:00", Reason = "x"
        }).ShouldHaveValidationErrorFor(x => x.EmployeeId);
}

/// <summary>
/// T28 — đơn giải trình công ở tầng service (EF InMemory + interceptor outbox như lúc chạy thật): lập / gửi / duyệt / hủy qua
/// nhân duyệt của T19; duyệt tạo một log nguồn <c>Explanation</c> cho mỗi giờ đề xuất, gắn với đơn, trong CÙNG lần lưu với việc
/// đổi trạng thái; hủy đơn đã duyệt hủy đúng các log đó với lý do tự động; log tạo / hủy phát <see cref="TaAttendanceLogChangedEvent"/>
/// qua outbox như log của T05 (T18 tính lại công từ đó). Quyền theo pháp nhân; tự phục vụ không nhận mã nhân viên.
/// </summary>
public class TaRequestsExplanationServiceTests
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
            { ""id"": ""approve"", ""fromState"": ""PendingApproval"", ""toState"": ""Approved"", ""action"": ""Approve"", ""requiredPermission"": ""ta.explanation.approve"", ""targetStatus"": 2, ""requiresComment"": false },
            { ""id"": ""reject"", ""fromState"": ""PendingApproval"", ""toState"": ""Rejected"", ""action"": ""Reject"", ""requiredPermission"": ""ta.explanation.approve"", ""targetStatus"": 3, ""requiresComment"": true }
        ]
    }";

    private const string Create = "ta.explanation.create";
    private const string Approve = "ta.explanation.approve";

    private static readonly DateOnly Today = TaClock.Today();
    /// <summary>Ngày đã qua cần giải trình.</summary>
    private static readonly DateOnly Day = Today.AddDays(-3);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    private readonly string _db = Guid.NewGuid().ToString();
    private readonly RecordingContext _c;
    private readonly User _employeeUser, _managerUser, _hrUser, _strangerUser;
    private readonly Employee _employee;

    public TaRequestsExplanationServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(() => _signedIn);
        _c = new RecordingContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(_db)
            .AddInterceptors(new AuditSaveChangesInterceptor(_currentUser.Object))
            .Options);
        _employeeUser = AddUser("nv");
        _managerUser = AddUser("ql");
        _hrUser = AddUser("hr");
        _strangerUser = AddUser("khac");
        var manager = AddEmployee("QL001", _le, _managerUser.Id, null);
        _employee = AddEmployee("NV001", _le, _employeeUser.Id, manager.Id);
        _c.WorkflowDefinitions.Add(new WorkflowDefinition("TA_EXPLANATION_APPROVAL", "Duyệt giải trình công", "TaAttendanceExplanation", "PendingApproval", WorkflowJson));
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

    private TaExplanationService Service() => new(_c, new TaApprovalKernel(_c, _currentUser.Object, _permissions.Object, new TaCurrentEmployeeResolver(_c, _currentUser.Object),
        new WorkflowExecutionService(_c, _currentUser.Object, _permissions.Object, new[] { new TaRequestWorkflowOwner() })));

    private static DateTime At(DateOnly d, int hour, int minute = 0) => d.ToDateTime(new TimeOnly(hour, minute));

    private static CreateMyTaExplanationRequest Forgot(DateOnly day, string missing = "Both", string? inTime = "08:00", string? outTime = "17:30",
        bool outNextDay = false, bool submit = true) => new()
    {
        WorkDate = day.ToDateTime(TimeOnly.MinValue), MissingType = missing, ProposedInTime = inTime, ProposedOutTime = outTime, OutNextDay = outNextDay,
        Reason = "Quên chấm công", Submit = submit
    };

    private Task<TaAttendanceExplanation> Load(Guid id) => _c.TaAttendanceExplanations.SingleAsync(r => r.Id == id);

    private Task<WorkflowInstance> Instance(TaAttendanceExplanation request) => _c.WorkflowInstances.SingleAsync(i => i.Id == request.WorkflowInstanceId);

    private static TaRequestDecisionRequest Decision(string? comment = null) => new() { Comment = comment, RowVersionBase64 = "" };

    private static TaRequestCancelRequest Cancel(string? reason = null) => new() { Reason = reason, RowVersionBase64 = "" };

    private Task<List<TaAttendanceLog>> LogsOf(Guid explanationId) => _c.TaAttendanceLogs.Where(l => l.ExplanationId == explanationId).OrderBy(l => l.LogTime).ToListAsync();

    private Task<List<TaAttendanceLogChangedEvent>> LogChangedEventsAsync() => OutboxPayloadsAsync<TaAttendanceLogChangedEvent>();

    private async Task<List<TEvent>> OutboxPayloadsAsync<TEvent>()
    {
        var messages = await _c.Set<OutboxMessage>().Where(m => m.EventType == typeof(TEvent).FullName).ToListAsync();
        return messages.Select(m => JsonSerializer.Deserialize<TEvent>(m.PayloadJson)!).ToList();
    }

    private async Task<TaAttendanceExplanation> SubmittedAsync(CreateMyTaExplanationRequest payload)
    {
        SignIn(_employeeUser);
        var created = await Service().CreateMineAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        return await Load(created.Data!.Id);
    }

    private async Task<TaAttendanceExplanation> ApprovedAsync(CreateMyTaExplanationRequest payload)
    {
        var request = await SubmittedAsync(payload);
        SignIn(_managerUser);
        var approved = await Service().ApproveAsync(request.Id, Decision());
        approved.Success.Should().BeTrue(approved.Message);
        return request;
    }

    private async Task<TaAttendanceLog> AddManualLogAsync(DateTime at)
    {
        var log = TaAttendanceLog.CreateManual(_employee.Id, _le, at, _hrUser.Id);
        _c.TaAttendanceLogs.Add(log);
        await _c.SaveChangesAsync();
        return log;
    }

    // ------------------------------------------------------------------ Lập đơn

    [Fact]
    public async Task CreateMine_Both_StoresTheProposedTimesOnTheWorkDate_AndSubmitsToTheDirectManager()
    {
        var result = await Service().CreateMineAsync(Forgot(Day));

        result.Success.Should().BeTrue(result.Message);
        result.Data.Should().BeEquivalentTo(new { Status = "Submitted", ApproverUserId = (Guid?)_managerUser.Id });
        var request = await Load(result.Data!.Id);
        request.Should().BeEquivalentTo(new
        {
            EmployeeId = _employee.Id, LegalEntityId = _le, WorkDate = Day, MissingType = "Both",
            ProposedIn = (DateTime?)At(Day, 8), ProposedOut = (DateTime?)At(Day, 17, 30), Reason = "Quên chấm công"
        });
        (await Instance(request)).Should().BeEquivalentTo(new { Status = WorkflowStatus.Pending, AssignedUserId = (Guid?)_managerUser.Id, EntityType = "TaAttendanceExplanation" });
        _c.TaAttendanceLogs.Should().BeEmpty("chưa duyệt thì chưa có log");
    }

    [Fact]
    public async Task CreateMine_OutOnTheNextDay_IsStoredOnTheNextDay_AndOnlyTheMissingSideIsKept()
    {
        var result = await Service().CreateMineAsync(Forgot(Day, "Out", inTime: "22:00", outTime: "06:00", outNextDay: true));

        result.Success.Should().BeTrue(result.Message);
        (await Load(result.Data!.Id)).Should().BeEquivalentTo(new { MissingType = "Out", ProposedIn = (DateTime?)null, ProposedOut = (DateTime?)At(Day.AddDays(1), 6) });
    }

    [Theory]
    [InlineData("Both", "22:00", "06:00", "proposedOutTime", "INVALID_TIME_RANGE")]
    [InlineData("In", null, null, "proposedInTime", "INVALID_TIME")]
    [InlineData("Out", null, "5pm", "proposedOutTime", "INVALID_TIME")]
    [InlineData("Late", "08:00", null, "missingType", "INVALID_MISSING_TYPE")]
    public async Task RefusesWhatTheTableCheckRefuses_WithAFieldError_AndStoresNothing(string missing, string? inTime, string? outTime, string field, string code)
    {
        var result = await Service().CreateMineAsync(Forgot(Day, missing, inTime, outTime));

        result.ErrorCode.Should().Be(code);
        result.Details.Should().ContainSingle().Which.Field.Should().Be(field);
        _c.TaAttendanceExplanations.Should().BeEmpty();
        _c.WorkflowInstances.Should().BeEmpty();
    }

    [Fact]
    public async Task ADayThatHasNotCome_CannotBeExplained()
    {
        var result = await Service().CreateMineAsync(Forgot(Today.AddDays(1)));

        result.ErrorCode.Should().Be("WORK_DATE_IN_FUTURE");
        result.Details!.Single().Field.Should().Be("workDate");
        _c.TaAttendanceExplanations.Should().BeEmpty();
    }

    [Fact]
    public async Task CreateMine_IgnoresAnyEmployeeIdInThePayload()
    {
        var other = AddEmployee("NV002", _le, null, null);
        var payload = new CreateTaExplanationRequest { EmployeeId = other.Id, WorkDate = Day.ToDateTime(TimeOnly.MinValue), MissingType = "In", ProposedInTime = "08:00", Reason = "Quên" };

        var result = await Service().CreateMineAsync(payload);

        result.Success.Should().BeTrue(result.Message);
        (await Load(result.Data!.Id)).EmployeeId.Should().Be(_employee.Id);
    }

    [Fact]
    public async Task ASecondPendingExplanation_ForTheSameSideOfTheSameDay_IsRefused_ButTheOtherSideIsAccepted()
    {
        await SubmittedAsync(Forgot(Day, "In", "08:00", null));

        (await Service().CreateMineAsync(Forgot(Day, "Both"))).ErrorCode.Should().Be("EXPLANATION_OVERLAP");
        (await Service().CreateMineAsync(Forgot(Day, "Out", null, "17:30"))).Success.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Duyệt → log

    [Fact]
    public async Task Approve_CreatesOneExplanationLogPerProposedTime_LinkedToTheRequest()
    {
        var request = await SubmittedAsync(Forgot(Day));
        SignIn(_managerUser);

        var result = await Service().ApproveAsync(request.Id, Decision("Đồng ý"));

        result.Success.Should().BeTrue(result.Message);
        request.Status.Should().Be("Approved");
        (await LogsOf(request.Id)).Should().SatisfyRespectively(
            first => first.Should().BeEquivalentTo(new { EmployeeId = _employee.Id, LegalEntityId = _le, LogTime = At(Day, 8), Source = "Explanation", Status = "Active", CreatedByUserId = (Guid?)_managerUser.Id }),
            second => second.Should().BeEquivalentTo(new { LogTime = At(Day, 17, 30), Source = "Explanation", Status = "Active" }));
    }

    [Fact]
    public async Task Approve_SavesTheStatusChangeAndTheLogsInOneSave()
    {
        var request = await SubmittedAsync(Forgot(Day, "Out", null, "17:30"));
        SignIn(_managerUser);
        _c.Saves.Clear();

        (await Service().ApproveAsync(request.Id, Decision())).Success.Should().BeTrue();

        _c.Saves.Should().ContainSingle("trạng thái đơn, quy trình và log đi chung một SaveChanges = một transaction")
            .Which.Should().Contain(new[] { "TaAttendanceExplanation:Modified", "TaAttendanceLog:Added", "WorkflowInstance:Modified" });
    }

    [Fact]
    public async Task Approve_TheCreatedLogsGoThroughTheSameLogChangedPathAsAManualLog()
    {
        var request = await ApprovedAsync(Forgot(Day));
        var logs = await LogsOf(request.Id);

        (await LogChangedEventsAsync()).Should().BeEquivalentTo(logs.Select(l => new
        {
            LogId = l.Id, EmployeeId = _employee.Id, LegalEntityId = _le, LogDate = Day, LogTime = l.LogTime, Change = "Added", ActorUserId = (Guid?)_managerUser.Id
        }));
        (await OutboxPayloadsAsync<TaRequestApprovedEvent>()).Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { RequestType = "Explanation", RequestId = request.Id, FromDate = Day, ToDate = Day });
    }

    [Fact]
    public async Task ApprovingThenCancelling_QueuesATimecardRecalculation_ThroughTheOutboxHandlerOfT18()
    {
        var request = await ApprovedAsync(Forgot(Day, "In", "08:00", null));
        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);
        (await Service().CancelAsync(request.Id, TaRequestActor.Hr, Cancel("Khai nhầm"))).Success.Should().BeTrue();

        // Outbox thật → handler "log thay đổi" của khu vực bảng công → worker gộp thành lần chạy LogChanged.
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDbContext<ShdOneErpDbContext>(o => o.UseInMemoryDatabase(_db));
        services.AddScoped<IShdOneErpDbContext>(sp => sp.GetRequiredService<ShdOneErpDbContext>());
        services.AddTaModule(new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Ta:CalcRunWorker:Enabled"] = "false" }).Build());
        await using var provider = services.BuildServiceProvider();
        await using (var scope = provider.CreateAsyncScope())
            await new OutboxProcessor(scope.ServiceProvider.GetRequiredService<ShdOneErpDbContext>(), provider.GetRequiredService<IServiceScopeFactory>(),
                NullLogger<OutboxProcessor>.Instance).ProcessPendingMessagesAsync();
        await using (var scope = provider.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<ITaLogChangeRecalc>().QueuePendingRunsAsync();

        await using var check = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(_db).Options);
        check.TaCalcLogChanges.Should().HaveCount(2, "một thay đổi cho log được tạo lúc duyệt, một cho log bị hủy lúc hủy đơn");
        var run = check.TaCalcRuns.Should().ContainSingle().Subject;
        (run.Trigger, run.LegalEntityId, run.FromDate, run.ToDate).Should().Be((TaCalcTriggers.LogChanged, _le, Day.AddDays(-1), Day));
        TaCalcRunParameters.TryParse(run.ParametersJson)!.EmployeeIds.Should().Equal(_employee.Id);
    }

    [Fact]
    public async Task Approve_DoesNotDuplicateAPunchThatAlreadyExists()
    {
        var existing = await AddManualLogAsync(At(Day, 8));
        var request = await ApprovedAsync(Forgot(Day));

        (await LogsOf(request.Id)).Select(l => l.LogTime).Should().Equal(At(Day, 17, 30));
        _c.TaAttendanceLogs.Count(l => l.EmployeeId == _employee.Id && l.LogTime == At(Day, 8) && l.Status == "Active").Should().Be(1);
        existing.Status.Should().Be("Active");
    }

    [Fact]
    public async Task Approve_WhenAConcurrentWriterWinsTheUniqueIndex_FailsCleanly_AndCanBeRetried()
    {
        var request = await SubmittedAsync(Forgot(Day, "In", "08:00", null));
        SignIn(_managerUser);
        _c.RejectNextSave = "Cannot insert duplicate key row in object 'dbo.Ta_AttendanceLogs' with unique index 'UX_Ta_AttendanceLogs_ActiveEmployeeMinute'.";

        var result = await Service().ApproveAsync(request.Id, Decision());

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task Reject_CreatesNoLog()
    {
        var request = await SubmittedAsync(Forgot(Day));
        SignIn(_managerUser);

        (await Service().RejectAsync(request.Id, Decision("Không đúng"))).Success.Should().BeTrue();

        request.Status.Should().Be("Rejected");
        _c.TaAttendanceLogs.Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Hủy đơn đã duyệt → hủy log

    [Fact]
    public async Task HrCancel_OfAnApprovedExplanation_VoidsExactlyItsLogs_WithAnAutomaticReason_InTheSameSave()
    {
        var other = await ApprovedAsync(Forgot(Day.AddDays(-1)));
        var manual = await AddManualLogAsync(At(Day, 12));
        var request = await ApprovedAsync(Forgot(Day));
        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);
        _c.Saves.Clear();

        var result = await Service().CancelAsync(request.Id, TaRequestActor.Hr, Cancel("Nhân viên khai nhầm"));

        result.Success.Should().BeTrue(result.Message);
        request.Status.Should().Be("Cancelled");
        (await LogsOf(request.Id)).Should().AllSatisfy(l =>
        {
            l.Status.Should().Be("Voided");
            l.VoidReason.Should().Contain("đơn giải trình").And.Contain(Day.ToString("dd/MM/yyyy"));
            l.VoidedByUserId.Should().Be(_hrUser.Id);
        }).And.HaveCount(2);
        (await LogsOf(other.Id)).Should().OnlyContain(l => l.Status == "Active");
        manual.Status.Should().Be("Active");
        _c.Saves.Should().ContainSingle().Which.Should().Contain(new[] { "TaAttendanceExplanation:Modified", "TaAttendanceLog:Modified" });
        (await LogChangedEventsAsync()).Where(e => e.Change == "Voided").Select(e => e.LogTime).Should().BeEquivalentTo(new[] { At(Day, 8), At(Day, 17, 30) });
        (await OutboxPayloadsAsync<TaRequestCancelledAfterApprovalEvent>()).Should().ContainSingle().Which.RequestId.Should().Be(request.Id);
    }

    [Fact]
    public async Task HrCancel_LeavesALogThatWasAlreadyVoidedByHand_AsItWas()
    {
        var request = await ApprovedAsync(Forgot(Day));
        var first = (await LogsOf(request.Id)).First();
        first.Void("HR hủy tay", _hrUser.Id);
        await _c.SaveChangesAsync();
        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);

        (await Service().CancelAsync(request.Id, TaRequestActor.Hr, Cancel("Khai nhầm"))).Success.Should().BeTrue();

        first.VoidReason.Should().Be("HR hủy tay");
        (await LogsOf(request.Id)).Should().OnlyContain(l => l.Status == "Voided");
    }

    [Fact]
    public async Task CancellingAPendingExplanation_TouchesNoLog()
    {
        var existing = await AddManualLogAsync(At(Day, 8));
        var request = await SubmittedAsync(Forgot(Day));

        (await Service().CancelAsync(request.Id, TaRequestActor.Self, Cancel())).Success.Should().BeTrue();

        request.Status.Should().Be("Cancelled");
        existing.Status.Should().Be("Active");
    }

    [Fact]
    public async Task TheEmployee_CannotCancelAnApprovedExplanation_OnlyHrCan()
    {
        var request = await ApprovedAsync(Forgot(Day));
        SignIn(_employeeUser);

        (await Service().CancelAsync(request.Id, TaRequestActor.Self, Cancel("Đổi ý"))).ErrorCode.Should().Be("CANCEL_REQUIRES_HR");

        request.Status.Should().Be("Approved");
        (await LogsOf(request.Id)).Should().OnlyContain(l => l.Status == "Active");
    }

    // ------------------------------------------------------------------ Quyền

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndCreatesNoLog(bool approve)
    {
        var request = await SubmittedAsync(Forgot(Day));
        SignIn(_strangerUser);

        var result = approve ? await Service().ApproveAsync(request.Id, Decision()) : await Service().RejectAsync(request.Id, Decision("Không"));

        result.ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
        _c.TaAttendanceLogs.Should().BeEmpty();
    }

    [Fact]
    public async Task ApprovePermission_IsCheckedInTheLegalEntityOfTheRequest_AndAnotherTypesPermissionDoesNotCount()
    {
        var request = await SubmittedAsync(Forgot(Day));
        Grant(_hrUser, Approve, _otherLe);
        Grant(_hrUser, "ta.ot_request.approve", _le);
        Grant(_hrUser, "ta.log.create", _le);
        Grant(_hrUser, Create, _le);
        SignIn(_hrUser);

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("FORBIDDEN");
        _c.TaAttendanceLogs.Should().BeEmpty();

        Grant(_hrUser, Approve, _le);
        (await Service().ApproveAsync(request.Id, Decision())).Success.Should().BeTrue();
        (await LogsOf(request.Id)).Should().HaveCount(2);
    }

    [Fact]
    public async Task TheRequester_CannotApproveTheirOwnExplanation_EvenWithTheApprovePermission()
    {
        var request = await SubmittedAsync(Forgot(Day));
        Grant(_employeeUser, Approve, _le);

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("FORBIDDEN");
        _c.TaAttendanceLogs.Should().BeEmpty();
    }

    [Fact]
    public async Task CreateForEmployee_NeedsTheCreatePermission_InTheEmployeesLegalEntity()
    {
        SignIn(_hrUser);
        var payload = new CreateTaExplanationRequest
        {
            EmployeeId = _employee.Id, WorkDate = Day.ToDateTime(TimeOnly.MinValue), MissingType = "In", ProposedInTime = "08:00", Reason = "Máy hỏng"
        };

        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN");
        Grant(_hrUser, Create, _otherLe);
        Grant(_hrUser, Approve, _le);
        Grant(_hrUser, "ta.log.create", _le);
        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN");
        _c.TaAttendanceExplanations.Should().BeEmpty();

        Grant(_hrUser, Create, _le);
        var created = await Service().CreateForEmployeeAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        (await Load(created.Data!.Id)).Should().BeEquivalentTo(new { EmployeeId = _employee.Id, CreatedByUserId = (Guid?)_hrUser.Id });
    }

    [Fact]
    public async Task AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesExplanation_ThroughTheSelfServicePath()
    {
        var draft = await Service().CreateMineAsync(Forgot(Day, submit: false));
        var submitted = await SubmittedAsync(Forgot(Day.AddDays(-1)));
        SignIn(_managerUser);

        (await Service().SubmitAsync(draft.Data!.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await Service().CancelAsync(submitted.Id, TaRequestActor.Self, Cancel("Không phải của tôi"))).ErrorCode.Should().Be("NOT_FOUND");

        (await Load(draft.Data.Id)).Status.Should().Be("Draft");
        submitted.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task HrCancel_NeedsTheApprovePermission_InTheLegalEntityOfTheRequest()
    {
        var request = await ApprovedAsync(Forgot(Day));
        Grant(_hrUser, Approve, _otherLe);
        Grant(_hrUser, "ta.log.delete", _le);
        SignIn(_hrUser);

        (await Service().CancelAsync(request.Id, TaRequestActor.Hr, Cancel("Khai nhầm"))).ErrorCode.Should().Be("FORBIDDEN");
        (await LogsOf(request.Id)).Should().OnlyContain(l => l.Status == "Active");
    }

    /// <summary>Ghi lại, ở mỗi lần SaveChanges, những entity nào đang được thêm / sửa; giả lập được lỗi trùng khóa của SQL Server.</summary>
    private sealed class RecordingContext : ShdOneErpDbContext
    {
        public RecordingContext(DbContextOptions<ShdOneErpDbContext> options) : base(options) { }

        public List<List<string>> Saves { get; } = new();
        public string? RejectNextSave { get; set; }

        public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            Saves.Add(ChangeTracker.Entries()
                .Where(e => e.State is EntityState.Added or EntityState.Modified)
                .Select(e => $"{e.Entity.GetType().Name}:{e.State}")
                .Distinct().ToList());
            if (RejectNextSave is { } message)
            {
                RejectNextSave = null;
                throw new DbUpdateException("An error occurred while saving the entity changes.", new InvalidOperationException(message));
            }
            return base.SaveChangesAsync(cancellationToken);
        }
    }
}
