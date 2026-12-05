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
/// T22 — khoảng của đơn công tác theo từng đơn vị (hàm thuần). Giá trị mong đợi tính tay từ giờ ca / giờ đã nhập.
/// </summary>
public class TaRequestsMissionIntervalTests
{
    // Thứ Hai 05/01/2099 … Chủ nhật 11/01/2099.
    private static readonly DateOnly Mon = new(2099, 1, 5);
    private static readonly DateOnly Wed = Mon.AddDays(2);
    private static readonly DateOnly Sat = Mon.AddDays(5);
    private static readonly DateOnly Sun = Mon.AddDays(6);

    private static DateTime At(DateOnly date, int hour, int minute = 0) => date.ToDateTime(new TimeOnly(hour, minute));

    /// <summary>Tuần hành chính 08:00–12:00 · nghỉ · 13:00–17:00; thứ Tư là lễ; thứ Bảy / Chủ nhật nghỉ tuần.</summary>
    private static List<TaRequestScheduleDay> Week()
    {
        var days = new List<TaRequestScheduleDay>();
        for (var d = Mon; d <= Sun; d = d.AddDays(1))
        {
            var weekend = d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday;
            days.Add(new TaRequestScheduleDay
            {
                WorkDate = d, HasEmployment = true, DayType = d == Wed ? "Holiday" : weekend ? "Weekend" : "Workday",
                Periods = weekend ? new() : new()
                {
                    new() { StartOffsetMinutes = 480, EndOffsetMinutes = 720, IsWorking = true },
                    new() { StartOffsetMinutes = 720, EndOffsetMinutes = 780, IsWorking = false },
                    new() { StartOffsetMinutes = 780, EndOffsetMinutes = 1020, IsWorking = true },
                }
            });
        }
        return days;
    }

    private static IReadOnlyList<TaRequestIntervalValues> Generate(TaMissionIntervalSpec spec, DateOnly from, DateOnly to, IEnumerable<TaRequestScheduleDay>? days = null)
        => TaMissionIntervalGenerator.Generate(spec, from, to, days ?? Week());

    [Fact]
    public void MultiDay_YieldsOneFullShiftPerWorkingDayOfTheSchedule_SkippingHolidaysAndDaysOff()
    {
        var intervals = Generate(new TaMissionIntervalSpec("MultiDay", null, null, null), Mon, Sun);

        intervals.Select(i => (i.WorkDate, i.StartAt, i.EndAt, i.Minutes)).Should().Equal(
            (Mon, At(Mon, 8), At(Mon, 17), 480),
            (Mon.AddDays(1), At(Mon.AddDays(1), 8), At(Mon.AddDays(1), 17), 480),
            (Mon.AddDays(3), At(Mon.AddDays(3), 8), At(Mon.AddDays(3), 17), 480),
            (Mon.AddDays(4), At(Mon.AddDays(4), 8), At(Mon.AddDays(4), 17), 480));
    }

    [Fact]
    public void Day_YieldsTheShiftOfThatDayOnly_EvenWhenTheScheduleCoversMoreDays()
    {
        var intervals = Generate(new TaMissionIntervalSpec("Day", null, null, null), Mon, Mon);

        intervals.Select(i => (i.WorkDate, i.StartAt, i.EndAt, i.Minutes)).Should().Equal((Mon, At(Mon, 8), At(Mon, 17), 480));
    }

    [Theory]
    [InlineData("AM", 8, 12)]
    [InlineData("PM", 13, 17)]
    public void HalfDay_SplitsAtTheBreakOfTheShift(string session, int fromHour, int toHour)
    {
        var intervals = Generate(new TaMissionIntervalSpec("HalfDay", session, null, null), Mon, Mon);

        intervals.Select(i => (i.WorkDate, i.StartAt, i.EndAt, i.Minutes)).Should().Equal((Mon, At(Mon, fromHour), At(Mon, toHour), 240));
    }

    [Theory]
    [InlineData("Day")]
    [InlineData("HalfDay")]
    public void ScheduleBasedUnits_YieldNothing_OnADayOffOrAHoliday(string unit)
    {
        Generate(new TaMissionIntervalSpec(unit, "AM", null, null), Sat, Sat).Should().BeEmpty();
        Generate(new TaMissionIntervalSpec(unit, "AM", null, null), Wed, Wed).Should().BeEmpty();
    }

    [Fact]
    public void Hour_UsesExactlyTheEnteredTimes_NotClippedToTheShift_AndWorksOnADayOff()
    {
        // 16:30–19:15 của ngày làm việc: ca kết thúc 17:00 nhưng khoảng công tác giữ nguyên 165 phút.
        Generate(new TaMissionIntervalSpec("Hour", null, 16 * 60 + 30, 19 * 60 + 15), Mon, Mon)
            .Select(i => (i.WorkDate, i.StartAt, i.EndAt, i.Minutes)).Should().Equal((Mon, At(Mon, 16, 30), At(Mon, 19, 15), 165));

        // Thứ Bảy (nghỉ tuần), không cần lịch.
        Generate(new TaMissionIntervalSpec("Hour", null, 9 * 60, 11 * 60), Sat, Sat, Array.Empty<TaRequestScheduleDay>())
            .Select(i => (i.WorkDate, i.StartAt, i.EndAt, i.Minutes)).Should().Equal((Sat, At(Sat, 9), At(Sat, 11), 120));
    }

    [Fact]
    public void Hour_EndingBeforeItStarts_RunsPastMidnight_AndStaysOnTheWorkDateOfTheRequest()
    {
        var intervals = Generate(new TaMissionIntervalSpec("Hour", null, 22 * 60, 2 * 60), Mon, Mon);

        intervals.Select(i => (i.WorkDate, i.StartAt, i.EndAt, i.Minutes)).Should().Equal((Mon, At(Mon, 22), At(Mon.AddDays(1), 2), 240));
    }

    [Fact]
    public void Hour_WithoutTimes_OrWithEqualTimes_YieldsNothing()
    {
        Generate(new TaMissionIntervalSpec("Hour", null, null, 600), Mon, Mon).Should().BeEmpty();
        Generate(new TaMissionIntervalSpec("Hour", null, 600, 600), Mon, Mon).Should().BeEmpty();
    }
}

/// <summary>
/// T22 — đơn công tác ở tầng service (EF InMemory; SP lịch thay bằng lịch cố định): quy tắc trường, khoảng theo đơn vị,
/// cùng luồng gửi / duyệt / hủy với đơn nghỉ qua nhân duyệt, quyền theo pháp nhân, tự phục vụ không nhận mã nhân viên,
/// tệp đính kèm liệt kê và tải theo quyền xem đơn.
/// </summary>
public class TaRequestsMissionServiceTests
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
            { ""id"": ""approve"", ""fromState"": ""PendingApproval"", ""toState"": ""Approved"", ""action"": ""Approve"", ""requiredPermission"": ""ta.mission_request.approve"", ""targetStatus"": 2, ""requiresComment"": false },
            { ""id"": ""reject"", ""fromState"": ""PendingApproval"", ""toState"": ""Rejected"", ""action"": ""Reject"", ""requiredPermission"": ""ta.mission_request.approve"", ""targetStatus"": 3, ""requiresComment"": true }
        ]
    }";

    private const string View = "ta.mission_request.view";
    private const string Create = "ta.mission_request.create";
    private const string Approve = "ta.mission_request.approve";

    private static readonly DateOnly Mon = new(2099, 1, 5);
    private static readonly DateOnly Tue = Mon.AddDays(1);
    private static readonly DateOnly Fri = Mon.AddDays(4);
    private static readonly DateOnly Sat = Mon.AddDays(5);
    private static readonly DateOnly Sun = Mon.AddDays(6);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<IDocumentStorageService> _storage = new();
    private readonly FakeAttachmentReader _attachmentReader = new();
    private readonly OfficeWeek _schedule = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    private readonly ShdOneErpDbContext _c;
    private readonly User _employeeUser, _managerUser, _hrUser, _strangerUser;
    private readonly Employee _employee, _manager;

    public TaRequestsMissionServiceTests()
    {
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _employeeUser = AddUser("nv");
        _managerUser = AddUser("ql");
        _hrUser = AddUser("hr");
        _strangerUser = AddUser("khac");
        _manager = AddEmployee("QL001", _le, _managerUser.Id, null);
        _employee = AddEmployee("NV001", _le, _employeeUser.Id, _manager.Id);
        _c.WorkflowDefinitions.Add(new WorkflowDefinition("TA_MISSION_REQUEST_APPROVAL", "Duyệt đơn công tác", "TaMissionRequest", "PendingApproval", WorkflowJson));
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

    private Guid AddAttachment(User owner, Guid legalEntityId)
    {
        var document = new Document(legalEntityId, "giay-moi.pdf", TaRequestAttachmentService.DocumentType, DataClassification.Confidential, owner.Id,
            $"ta/{Guid.NewGuid():N}.pdf", "giay-moi.pdf", "application/pdf", 10, "sha");
        _c.Documents.Add(document);
        _c.SaveChanges();
        return document.Id;
    }

    private void SignIn(User user) => _currentUser.Setup(u => u.UserId).Returns(user.Id);

    private void Grant(User user, string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(user.Id, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private TaRequestAttachmentService Attachments(ITaApprovalKernel kernel) => new(_c, _currentUser.Object, kernel, _storage.Object, _attachmentReader);

    private TaApprovalKernel Kernel() => new(_c, _currentUser.Object, _permissions.Object, new TaCurrentEmployeeResolver(_c, _currentUser.Object),
        new WorkflowExecutionService(_c, _currentUser.Object, _permissions.Object, new[] { new TaRequestWorkflowOwner() }));

    private TaMissionRequestService Service()
    {
        var kernel = Kernel();
        return new TaMissionRequestService(_c, kernel, Attachments(kernel), _schedule);
    }

    private static DateTime D(DateOnly d) => d.ToDateTime(TimeOnly.MinValue);

    /// <summary>Đơn hợp lệ: công tác trong nước, cả ngày thứ Hai, có địa điểm.</summary>
    private static CreateMyTaMissionRequestRequest Trip(DateOnly from, DateOnly? to = null, string unit = "Day", bool submit = true) => new()
    {
        MissionKind = "Domestic", Unit = unit, FromDate = D(from), ToDate = D(to ?? from), Location = "Chi nhánh Đà Nẵng", Purpose = "Làm việc với khách hàng", Submit = submit
    };

    private Task<TaMissionRequest> Load(Guid id) => _c.TaMissionRequests.Include(r => r.Intervals).SingleAsync(r => r.Id == id);

    private Task<WorkflowInstance> Instance(TaMissionRequest request) => _c.WorkflowInstances.SingleAsync(i => i.Id == request.WorkflowInstanceId);

    private static TaRequestDecisionRequest Decision(string? comment = null) => new() { Comment = comment, RowVersionBase64 = "" };

    private static TaRequestCancelRequest Cancel(string? reason = null) => new() { Reason = reason, RowVersionBase64 = "" };

    private async Task<TaMissionRequest> SubmittedAsync(DateOnly from, DateOnly? to = null)
    {
        SignIn(_employeeUser);
        var created = await Service().CreateMineAsync(Trip(from, to, to.HasValue && to != from ? "MultiDay" : "Day"));
        created.Success.Should().BeTrue(created.Message);
        return await Load(created.Data!.Id);
    }

    private async Task<TaMissionRequest> ApprovedAsync(DateOnly day)
    {
        _schedule.EveryDayIsAWorkday = true;
        var request = await SubmittedAsync(day);
        SignIn(_managerUser);
        (await Service().ApproveAsync(request.Id, Decision())).Success.Should().BeTrue();
        return request;
    }

    // ------------------------------------------------------------------ Lập đơn + khoảng theo đơn vị

    [Fact]
    public async Task CreateMine_MultiDay_GeneratesOneIntervalPerWorkingDay_AndSubmitsToTheDirectManager()
    {
        var payload = Trip(Mon, Sun, "MultiDay");
        payload.ContactName = " Chị Lan ";
        payload.ContactPhone = "0905 000 111";

        var result = await Service().CreateMineAsync(payload);

        result.Success.Should().BeTrue(result.Message);
        result.Data.Should().BeEquivalentTo(new { Status = "Submitted", TotalMinutes = 2400, DayCount = 5, ApproverUserId = (Guid?)_managerUser.Id });
        var request = await Load(result.Data!.Id);
        request.Should().BeEquivalentTo(new
        {
            EmployeeId = _employee.Id, LegalEntityId = _le, MissionKind = "Domestic", Unit = "MultiDay", FromDate = Mon, ToDate = Sun,
            Location = "Chi nhánh Đà Nẵng", Purpose = "Làm việc với khách hàng", ContactName = "Chị Lan", ContactPhone = "0905 000 111", CountryCode = (string?)null
        });
        request.Intervals.Select(i => i.WorkDate).Should().Equal(Mon, Tue, Mon.AddDays(2), Mon.AddDays(3), Fri);
        request.Intervals.Should().OnlyContain(i => i.Minutes == 480);

        var instance = await Instance(request);
        instance.Should().BeEquivalentTo(new { Status = WorkflowStatus.Pending, AssignedUserId = (Guid?)_managerUser.Id, EntityType = "TaMissionRequest", EntityId = request.Id.ToString() });
    }

    [Fact]
    public async Task CreateMine_ByHour_StoresTheEnteredTimes_EvenOnADayOff()
    {
        var payload = Trip(Sat, unit: "Hour");
        payload.StartTime = "18:30";
        payload.EndTime = "21:00";

        var result = await Service().CreateMineAsync(payload);

        result.Success.Should().BeTrue(result.Message);
        result.Data!.TotalMinutes.Should().Be(150);
        (await Load(result.Data.Id)).Intervals.Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { WorkDate = Sat, StartAt = D(Sat).AddHours(18.5), EndAt = D(Sat).AddHours(21), Minutes = 150 });
    }

    [Fact]
    public async Task Create_FullDayOnADayOff_Fails_BecauseTheScheduleHasNoWorkingTime()
    {
        var result = await Service().CreateMineAsync(Trip(Sat));

        result.ErrorCode.Should().Be("NO_WORKING_TIME");
        _c.TaMissionRequests.Should().BeEmpty();
    }

    [Fact]
    public async Task CreateMine_IgnoresAnyEmployeeIdInThePayload()
    {
        var other = AddEmployee("NV002", _le, null, null);
        var payload = new CreateTaMissionRequestRequest { EmployeeId = other.Id, MissionKind = "Wfh", Unit = "Day", FromDate = D(Mon), ToDate = D(Mon) };

        var result = await Service().CreateMineAsync(payload);

        result.Success.Should().BeTrue(result.Message);
        (await Load(result.Data!.Id)).EmployeeId.Should().Be(_employee.Id);
    }

    [Fact]
    public async Task Draft_OfAnAfternoonHalfDay_KeepsTheAfternoon_WhenItIsSubmittedLater()
    {
        var payload = Trip(Mon, unit: "HalfDay", submit: false);
        payload.HalfDaySession = "PM";
        var draft = await Service().CreateMineAsync(payload);
        draft.Data!.Status.Should().Be("Draft");
        _c.WorkflowInstances.Should().BeEmpty();

        var submitted = await Service().SubmitAsync(draft.Data.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" });

        submitted.Success.Should().BeTrue(submitted.Message);
        var request = await Load(draft.Data.Id);
        request.Status.Should().Be("Submitted");
        request.Intervals.Should().ContainSingle().Which.Should().BeEquivalentTo(new { StartAt = D(Mon).AddHours(13), EndAt = D(Mon).AddHours(17), Minutes = 240 });
    }

    // ------------------------------------------------------------------ Quy tắc trường

    [Fact]
    public async Task ACost_RequiresACurrency()
    {
        var withoutCurrency = Trip(Mon);
        withoutCurrency.EstimatedCost = 1_500_000m;
        (await Service().CreateMineAsync(withoutCurrency)).ErrorCode.Should().Be("CURRENCY_REQUIRED");

        var badCurrency = Trip(Mon);
        badCurrency.EstimatedCost = 1_500_000m;
        badCurrency.CurrencyCode = "đồng";
        (await Service().CreateMineAsync(badCurrency)).ErrorCode.Should().Be("INVALID_CURRENCY_CODE");

        var negative = Trip(Mon);
        negative.EstimatedCost = -1m;
        negative.CurrencyCode = "VND";
        (await Service().CreateMineAsync(negative)).ErrorCode.Should().Be("INVALID_COST");
        _c.TaMissionRequests.Should().BeEmpty();

        var valid = Trip(Mon);
        valid.EstimatedCost = 1_500_000.50m;
        valid.CurrencyCode = " vnd ";
        var created = await Service().CreateMineAsync(valid);
        created.Success.Should().BeTrue(created.Message);
        (await Load(created.Data!.Id)).Should().BeEquivalentTo(new { EstimatedCost = (decimal?)1_500_000.50m, CurrencyCode = "VND" });
    }

    [Fact]
    public async Task ACurrencyWithoutACost_IsNotStored()
    {
        var payload = Trip(Mon);
        payload.CurrencyCode = "USD";

        var created = await Service().CreateMineAsync(payload);

        (await Load(created.Data!.Id)).Should().BeEquivalentTo(new { EstimatedCost = (decimal?)null, CurrencyCode = (string?)null });
    }

    [Fact]
    public async Task AnOverseasMission_RequiresACountry_AndOnlyAnOverseasMissionKeepsOne()
    {
        var overseas = Trip(Mon);
        overseas.MissionKind = "Overseas";
        overseas.Location = "Tokyo";
        (await Service().CreateMineAsync(overseas)).ErrorCode.Should().Be("COUNTRY_REQUIRED");

        overseas.CountryCode = "Nhật Bản";
        (await Service().CreateMineAsync(overseas)).ErrorCode.Should().Be("INVALID_COUNTRY_CODE");
        _c.TaMissionRequests.Should().BeEmpty();

        overseas.CountryCode = "jp";
        var created = await Service().CreateMineAsync(overseas);
        created.Success.Should().BeTrue(created.Message);
        (await Load(created.Data!.Id)).CountryCode.Should().Be("JP");

        var domestic = Trip(Tue);
        domestic.CountryCode = "JP";
        var domesticCreated = await Service().CreateMineAsync(domestic);
        (await Load(domesticCreated.Data!.Id)).CountryCode.Should().BeNull("quốc gia chỉ có nghĩa với công tác nước ngoài");
    }

    [Fact]
    public async Task ATrip_RequiresAPlace_ButWorkingFromHomeDoesNot()
    {
        var trip = Trip(Mon);
        trip.Location = "  ";
        (await Service().CreateMineAsync(trip)).ErrorCode.Should().Be("LOCATION_REQUIRED");

        var wfh = Trip(Mon);
        wfh.MissionKind = "Wfh";
        wfh.Location = null;
        (await Service().CreateMineAsync(wfh)).Success.Should().BeTrue();
    }

    [Theory]
    [InlineData("Teleport", "Day", 0, "INVALID_MISSION_KIND")]
    [InlineData("Domestic", "Week", 0, "INVALID_MISSION_UNIT")]
    [InlineData("Domestic", "Day", 1, "SINGLE_DAY_REQUIRED")]
    [InlineData("Domestic", "HalfDay", 1, "SINGLE_DAY_REQUIRED")]
    [InlineData("Domestic", "Hour", 1, "SINGLE_DAY_REQUIRED")]
    [InlineData("Domestic", "MultiDay", 0, "MULTI_DAY_REQUIRES_RANGE")]
    [InlineData("Domestic", "MultiDay", -1, "INVALID_DATE_RANGE")]
    public async Task KindUnitAndDateRange_MustAgree(string kind, string unit, int extraDays, string expectedCode)
    {
        var payload = Trip(Mon);
        payload.MissionKind = kind;
        payload.Unit = unit;
        payload.ToDate = D(Mon.AddDays(extraDays));
        payload.HalfDaySession = "AM";
        payload.StartTime = "08:00";
        payload.EndTime = "10:00";

        (await Service().CreateMineAsync(payload)).ErrorCode.Should().Be(expectedCode);
        _c.TaMissionRequests.Should().BeEmpty();
    }

    [Fact]
    public async Task HalfDayNeedsASession_AndHourNeedsTwoDifferentTimes()
    {
        (await Service().CreateMineAsync(Trip(Mon, unit: "HalfDay"))).ErrorCode.Should().Be("INVALID_HALF_DAY_SESSION");

        var hour = Trip(Mon, unit: "Hour");
        hour.StartTime = "09:00";
        (await Service().CreateMineAsync(hour)).ErrorCode.Should().Be("INVALID_TIME_RANGE");
        hour.EndTime = "09:00";
        (await Service().CreateMineAsync(hour)).ErrorCode.Should().Be("INVALID_TIME_RANGE");
    }

    // ------------------------------------------------------------------ Chồng lấn

    [Fact]
    public async Task Submit_Fails_WhenItOverlapsAnotherPendingOrApprovedMissionOfTheSameEmployee()
    {
        await SubmittedAsync(Mon, Tue);

        (await Service().CreateMineAsync(Trip(Tue))).ErrorCode.Should().Be("MISSION_OVERLAP");

        // Cùng ngày nhưng khác giờ thì không chồng: 18:00–20:00 sau ca 08:00–17:00.
        var evening = Trip(Tue, unit: "Hour");
        evening.StartTime = "18:00";
        evening.EndTime = "20:00";
        (await Service().CreateMineAsync(evening)).Success.Should().BeTrue();
        _c.TaMissionRequests.Should().HaveCount(2);
    }

    [Fact]
    public async Task ACancelledMission_NoLongerBlocksTheSameDays_AndAnotherEmployeesMissionNeverDoes()
    {
        var first = await SubmittedAsync(Mon);
        SignIn(_managerUser);
        (await Service().CreateMineAsync(Trip(Mon))).Success.Should().BeTrue("đơn của người khác không chồng lấn");

        SignIn(_employeeUser);
        (await Service().CancelAsync(first.Id, TaRequestActor.Self, Cancel())).Success.Should().BeTrue();
        (await Service().CreateMineAsync(Trip(Mon))).Success.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Duyệt / từ chối qua nhân duyệt, sự kiện

    [Fact]
    public async Task Approve_ByTheAssignedManager_ApprovesRequestAndWorkflow_AndRaisesTheApprovedEventOfTypeMission()
    {
        var request = await SubmittedAsync(Mon, Tue);
        SignIn(_managerUser);

        var result = await Service().ApproveAsync(request.Id, Decision("Đồng ý"));

        result.Success.Should().BeTrue(result.Message);
        request.Should().BeEquivalentTo(new { Status = "Approved", DecidedByUserId = (Guid?)_managerUser.Id, DecisionNote = "Đồng ý" });
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Approved);
        _c.WorkflowHistories.Where(h => h.InstanceId == request.WorkflowInstanceId).Select(h => h.Action).Should().BeEquivalentTo("Submit", "Approve");
        request.DomainEvents.OfType<TaRequestApprovedEvent>().Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { RequestType = "Mission", RequestId = request.Id, EmployeeId = _employee.Id, LegalEntityId = _le, FromDate = Mon, ToDate = Tue, ActorUserId = _managerUser.Id });
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Decide_ByAUserWhoIsNeitherTheAssigneeNorAPermissionHolder_IsForbidden_AndChangesNothing(bool approve)
    {
        var request = await SubmittedAsync(Mon);
        SignIn(_strangerUser);

        var result = approve ? await Service().ApproveAsync(request.Id, Decision()) : await Service().RejectAsync(request.Id, Decision("Không"));

        result.ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Pending);
        request.DomainEvents.Should().BeEmpty();
    }

    [Fact]
    public async Task ApprovePermission_IsCheckedInTheLegalEntityOfTheRequest_AndTheLeavePermissionDoesNotCount()
    {
        var request = await SubmittedAsync(Mon);
        Grant(_hrUser, Approve, _otherLe);
        Grant(_hrUser, "ta.leave_request.approve", _le);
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
    public async Task TheRequester_CannotApproveTheirOwnMission_EvenWithTheApprovePermission()
    {
        var request = await SubmittedAsync(Mon);
        Grant(_employeeUser, Approve, _le);

        (await Service().ApproveAsync(request.Id, Decision())).ErrorCode.Should().Be("FORBIDDEN");
        request.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task Reject_RequiresAComment_AndRaisesNoEvent()
    {
        var request = await SubmittedAsync(Mon);
        SignIn(_managerUser);

        (await Service().RejectAsync(request.Id, Decision())).ErrorCode.Should().Be("COMMENT_REQUIRED");
        (await Service().RejectAsync(request.Id, Decision("Trùng lịch họp"))).Success.Should().BeTrue();

        request.Should().BeEquivalentTo(new { Status = "Rejected", DecisionNote = "Trùng lịch họp" });
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Rejected);
        request.DomainEvents.Should().BeEmpty();
    }

    // ------------------------------------------------------------------ HR theo pháp nhân

    [Fact]
    public async Task CreateForEmployee_NeedsTheCreatePermission_InTheEmployeesLegalEntity()
    {
        SignIn(_hrUser);
        var payload = new CreateTaMissionRequestRequest { EmployeeId = _employee.Id, MissionKind = "Wfh", Unit = "Day", FromDate = D(Mon), ToDate = D(Mon) };

        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN");
        Grant(_hrUser, Create, _otherLe);
        Grant(_hrUser, View, _le);
        Grant(_hrUser, Approve, _le);
        (await Service().CreateForEmployeeAsync(payload)).ErrorCode.Should().Be("FORBIDDEN", "quyền xem / duyệt, hoặc quyền lập ở pháp nhân khác, không cho lập thay");
        _c.TaMissionRequests.Should().BeEmpty();

        Grant(_hrUser, Create, _le);
        var created = await Service().CreateForEmployeeAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        (await Load(created.Data!.Id)).Should().BeEquivalentTo(new { EmployeeId = _employee.Id, LegalEntityId = _le, CreatedByUserId = (Guid?)_hrUser.Id });
    }

    [Fact]
    public async Task HrCancel_NeedsTheApprovePermission_InTheLegalEntityOfTheRequest_AndAReason()
    {
        var request = await SubmittedAsync(Mon);
        Grant(_hrUser, Approve, _otherLe);
        Grant(_hrUser, Create, _le);
        SignIn(_hrUser);

        (await Service().CancelAsync(request.Id, TaRequestActor.Hr, Cancel("Hủy thay"))).ErrorCode.Should().Be("FORBIDDEN");
        Grant(_hrUser, Approve, _le);
        (await Service().CancelAsync(request.Id, TaRequestActor.Hr, Cancel())).ErrorCode.Should().Be("REASON_REQUIRED");
        (await Service().CancelAsync(request.Id, TaRequestActor.Hr, Cancel("Hoãn chuyến đi"))).Success.Should().BeTrue();
        request.Status.Should().Be("Cancelled");
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Cancelled);
    }

    // ------------------------------------------------------------------ Hủy và ngày đã qua — như đơn nghỉ (Q-LEAVE-1)

    [Fact]
    public async Task AnotherEmployee_CanNeitherSubmitNorCancelSomeoneElsesMission_ThroughTheSelfServicePath()
    {
        var draft = await Service().CreateMineAsync(Trip(Mon, submit: false));
        var submitted = await SubmittedAsync(Tue);
        SignIn(_managerUser); // một nhân viên khác — kể cả khi là người duyệt được giao

        (await Service().SubmitAsync(draft.Data!.Id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await Service().CancelAsync(submitted.Id, TaRequestActor.Self, Cancel("Không phải của tôi"))).ErrorCode.Should().Be("NOT_FOUND");

        (await Load(draft.Data.Id)).Status.Should().Be("Draft");
        submitted.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task Employee_CancelsAnApprovedMission_OnlyBeforeItsFirstDay_AndTheCancellationRaisesAnEvent()
    {
        var future = await ApprovedAsync(Mon);
        SignIn(_employeeUser);

        (await Service().CancelAsync(future.Id, TaRequestActor.Self, Cancel())).ErrorCode.Should().Be("REASON_REQUIRED");
        (await Service().CancelAsync(future.Id, TaRequestActor.Self, Cancel("Khách dời lịch"))).Success.Should().BeTrue();

        future.Status.Should().Be("Cancelled");
        future.DomainEvents.OfType<TaRequestCancelledAfterApprovalEvent>().Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { RequestType = "Mission", RequestId = future.Id, EmployeeId = _employee.Id, FromDate = Mon, ToDate = Mon, ActorUserId = _employeeUser.Id });
    }

    [Fact]
    public async Task AMissionForADayAlreadyStarted_CanBeCreatedAndApproved_ButThenOnlyHrCancelsIt()
    {
        var today = TaClock.Today();
        var started = await ApprovedAsync(today); // đơn cho ngày đã tới vẫn lập và duyệt được (kỳ chưa khóa — T31)
        SignIn(_employeeUser);

        (await Service().CancelAsync(started.Id, TaRequestActor.Self, Cancel("Đổi ý"))).ErrorCode.Should().Be("CANCEL_REQUIRES_HR");
        started.Status.Should().Be("Approved");

        Grant(_hrUser, Approve, _le);
        SignIn(_hrUser);
        (await Service().CancelAsync(started.Id, TaRequestActor.Hr, Cancel("Nhân viên không đi"))).Success.Should().BeTrue();
        started.DomainEvents.OfType<TaRequestCancelledAfterApprovalEvent>().Should().ContainSingle();
    }

    // ------------------------------------------------------------------ Tệp đính kèm: gắn, liệt kê, tải

    [Fact]
    public async Task Attachments_AreStoredOnTheRequest_OnlyWhenTheCallerUploadedThemForTheSameLegalEntity()
    {
        var mine = AddAttachment(_employeeUser, _le);
        var someoneElses = AddAttachment(_managerUser, _le);

        var withForeign = Trip(Mon);
        withForeign.AttachmentDocumentIds = new() { mine, someoneElses };
        (await Service().CreateMineAsync(withForeign)).ErrorCode.Should().Be("INVALID_ATTACHMENT");
        _c.TaMissionRequests.Should().BeEmpty();

        var withOwn = Trip(Mon);
        withOwn.AttachmentDocumentIds = new() { mine };
        var created = await Service().CreateMineAsync(withOwn);
        created.Success.Should().BeTrue(created.Message);
        (await Load(created.Data!.Id)).GetAttachmentDocumentIds().Should().Equal(mine);
    }

    [Fact]
    public async Task Upload_StoresTheFileThroughTheDocumentStorage_ForTheCallersOwnLegalEntity()
    {
        var stored = new StoredDocumentResult { DocumentId = Guid.NewGuid(), FileSizeBytes = 3 };
        _storage.Setup(s => s.StoreDocumentAsync(It.IsAny<Stream>(), "giay-moi.pdf", "application/pdf", DataClassification.Confidential, _le, _employeeUser.Id,
            null, TaRequestAttachmentService.DocumentType, It.IsAny<CancellationToken>())).ReturnsAsync(stored);

        var result = await Attachments(Kernel()).UploadAsync(TaRequestTypes.Mission, TaRequestActor.Self, null, new FakeUpload("giay-moi.pdf", "application/pdf", 3));

        result.Success.Should().BeTrue(result.Message);
        result.Data.Should().BeEquivalentTo(new { stored.DocumentId, FileName = "giay-moi.pdf", FileSizeBytes = 3L });
        (await Attachments(Kernel()).UploadAsync(TaRequestTypes.Mission, TaRequestActor.Self, null, new FakeUpload("virus.exe", "application/octet-stream", 3)))
            .ErrorCode.Should().Be("FILE_TYPE_NOT_ALLOWED");
    }

    [Fact]
    public async Task Listing_ReturnsWhatTheReaderAllowsForThatRequestTypeAndActor()
    {
        var requestId = Guid.NewGuid();
        var file = new TaRequestAttachmentFileDto { DocumentId = Guid.NewGuid(), FileName = "giay-moi.pdf", ContentType = "application/pdf", FileSizeBytes = 10 };
        _attachmentReader.Allow("Mission", requestId, TaRequestActor.Self, file);

        (await Attachments(Kernel()).ListAsync(TaRequestTypes.Mission, requestId, TaRequestActor.Self)).Should().Equal(file);
        (await Attachments(Kernel()).ListAsync(TaRequestTypes.Mission, requestId, TaRequestActor.Hr)).Should().BeEmpty("đường HR không có quyền xem đơn này");
        (await Attachments(Kernel()).ListAsync(TaRequestTypes.Leave, requestId, TaRequestActor.Self)).Should().BeEmpty("mã đơn này không phải đơn nghỉ");
    }

    [Fact]
    public async Task Download_OpensAFile_OnlyWhenItIsListedForThatRequestAndCaller()
    {
        var requestId = Guid.NewGuid();
        var listed = new TaRequestAttachmentFileDto { DocumentId = Guid.NewGuid(), FileName = "giay-moi.pdf", ContentType = "application/pdf", FileSizeBytes = 3 };
        var notListed = Guid.NewGuid();
        _attachmentReader.Allow("Mission", requestId, TaRequestActor.Self, listed);
        _storage.Setup(s => s.GetDocumentStreamForModuleAsync(It.IsAny<Guid>(), TaRequestAttachmentService.DocumentType, It.IsAny<CancellationToken>()))
            .ReturnsAsync(() => new MemoryStream(new byte[] { 1, 2, 3 }));

        var opened = await Attachments(Kernel()).OpenAsync(TaRequestTypes.Mission, requestId, listed.DocumentId, TaRequestActor.Self);
        opened.Success.Should().BeTrue(opened.Message);
        opened.Data.Should().BeEquivalentTo(new { FileName = "giay-moi.pdf", ContentType = "application/pdf" });
        opened.Data!.Content.Length.Should().Be(3);

        // Tệp có thật trong kho nhưng không thuộc đơn này / người gọi không xem được đơn → không mở, không chạm tới kho.
        _storage.Invocations.Clear();
        (await Attachments(Kernel()).OpenAsync(TaRequestTypes.Mission, requestId, notListed, TaRequestActor.Self)).ErrorCode.Should().Be("NOT_FOUND");
        (await Attachments(Kernel()).OpenAsync(TaRequestTypes.Mission, requestId, listed.DocumentId, TaRequestActor.Hr)).ErrorCode.Should().Be("NOT_FOUND");
        (await Attachments(Kernel()).OpenAsync(TaRequestTypes.Mission, Guid.NewGuid(), listed.DocumentId, TaRequestActor.Self)).ErrorCode.Should().Be("NOT_FOUND");
        _storage.Invocations.Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Đồ giả

    /// <summary>Thay sp_Ta_Request_Attachment_GetList: chỉ trả tệp đã khai cho đúng (loại đơn, đơn, đường gọi).</summary>
    private sealed class FakeAttachmentReader : ITaRequestAttachmentListReader
    {
        private readonly Dictionary<(string, Guid, TaRequestActor), List<TaRequestAttachmentFileDto>> _files = new();

        public void Allow(string requestType, Guid requestId, TaRequestActor actor, params TaRequestAttachmentFileDto[] files)
            => _files[(requestType, requestId, actor)] = files.ToList();

        public Task<IReadOnlyList<TaRequestAttachmentFileDto>> GetListAsync(string requestType, Guid requestId, TaRequestActor actor, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<TaRequestAttachmentFileDto>>(
                _files.TryGetValue((requestType, requestId, actor), out var files) ? files : new List<TaRequestAttachmentFileDto>());
    }

    private sealed class FakeUpload : ShdOneErp.Application.Modules.Hrm.Legal.IUploadedFile
    {
        public FakeUpload(string fileName, string contentType, long length) => (FileName, ContentType, Length) = (fileName, contentType, length);
        public string FileName { get; }
        public string ContentType { get; }
        public long Length { get; }
        public Stream OpenReadStream() => new MemoryStream(new byte[Length]);
    }

    /// <summary>Lịch cố định thay cho sp_Ta_Request_ScheduleDay_GetList: ca hành chính 08–12, 13–17, thứ Hai – thứ Sáu.</summary>
    private sealed class OfficeWeek : ITaRequestScheduleReader
    {
        public bool EveryDayIsAWorkday { get; set; }

        public Task<IReadOnlyList<TaRequestScheduleDay>> GetDaysAsync(Guid employeeId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
        {
            var days = new List<TaRequestScheduleDay>();
            for (var d = fromDate; d <= toDate; d = d.AddDays(1))
            {
                var weekend = !EveryDayIsAWorkday && d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday;
                days.Add(new TaRequestScheduleDay
                {
                    WorkDate = d, HasEmployment = true, DayType = weekend ? "Weekend" : "Workday",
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
