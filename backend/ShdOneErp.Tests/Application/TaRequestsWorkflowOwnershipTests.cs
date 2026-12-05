using System.Text.RegularExpressions;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T22 (prefactor) — quy trình duyệt của đơn TA thuộc về NHÂN DUYỆT: endpoint workflow chung
/// (<c>api/v1/workflows/instances…</c> → <see cref="WorkflowExecutionService"/>) không khởi tạo, không chuyển bước và không
/// hủy được instance của đơn TA, kể cả với người có quyền duyệt thay hay quản trị viên. Nhờ vậy không đường nào làm
/// đơn và quy trình của nó lệch nhau: quyết định chỉ đi qua <see cref="ITaApprovalKernel"/>, nơi đơn và instance đổi cùng lúc.
/// </summary>
public class TaRequestsWorkflowOwnershipTests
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

    private const string Approve = "ta.leave_request.approve";
    private const string OwnedCode = "WORKFLOW_OWNED_BY_MODULE";
    private static readonly DateOnly Mon = new(2099, 1, 5);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly ShdOneErpDbContext _c;
    private readonly User _employeeUser, _managerUser, _hrUser;
    private readonly Employee _employee;
    private readonly TaLeaveType _annual;

    public TaRequestsWorkflowOwnershipTests()
    {
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _employeeUser = AddUser("nv");
        _managerUser = AddUser("ql");
        _hrUser = AddUser("hr");
        var manager = AddEmployee("QL001", _managerUser.Id, null);
        _employee = AddEmployee("NV001", _employeeUser.Id, manager.Id);
        _annual = new TaLeaveType(null, "PN", "Phép năm", new TaLeaveTypeValues(TaLeavePayTypes.Paid, true, true, true, true, false, null, 0), null);
        _c.TaLeaveTypes.Add(_annual);
        _c.WorkflowDefinitions.Add(new WorkflowDefinition("TA_LEAVE_REQUEST_APPROVAL", "Duyệt đơn nghỉ", "TaLeaveRequest", "PendingApproval", WorkflowJson));
        _c.SaveChanges();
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

    private void SignIn(User user, bool admin = false)
    {
        _currentUser.Setup(u => u.UserId).Returns(user.Id);
        _currentUser.Setup(u => u.IsAdmin).Returns(admin);
    }

    /// <summary>Engine chung như API dựng: có khai báo chủ sở hữu quy trình của TA.</summary>
    private WorkflowExecutionService Engine()
        => new(_c, _currentUser.Object, _permissions.Object, new IWorkflowInstanceOwner[] { new TaRequestWorkflowOwner() });

    private TaLeaveRequestService Leave()
    {
        var kernel = new TaApprovalKernel(_c, _currentUser.Object, _permissions.Object, new TaCurrentEmployeeResolver(_c, _currentUser.Object), Engine());
        return new TaLeaveRequestService(_c, kernel, new TaRequestAttachmentService(_c, _currentUser.Object, kernel, Mock.Of<IDocumentStorageService>(), Mock.Of<ITaRequestAttachmentListReader>()), new OfficeHours());
    }

    private async Task<TaLeaveRequest> SubmittedAsync()
    {
        SignIn(_employeeUser);
        var created = await Leave().CreateMineAsync(new CreateMyTaLeaveRequestRequest
        {
            LeaveTypeId = _annual.Id, FromDate = Mon.ToDateTime(TimeOnly.MinValue), ToDate = Mon.ToDateTime(TimeOnly.MinValue), Unit = "Day"
        });
        created.Success.Should().BeTrue(created.Message);
        return await _c.TaLeaveRequests.SingleAsync(r => r.Id == created.Data!.Id);
    }

    private Task<WorkflowInstance> Instance(TaLeaveRequest request) => _c.WorkflowInstances.SingleAsync(i => i.Id == request.WorkflowInstanceId);

    // ------------------------------------------------------------------ Endpoint workflow chung không chạm được instance của đơn TA

    [Theory]
    [InlineData("Approve", false)]
    [InlineData("Reject", false)]
    [InlineData("Approve", true)] // quản trị viên cũng không đi vòng được
    public async Task GenericWorkflowAction_OnATaRequestInstance_IsRefused_AndRequestAndInstanceStayInAgreement(string action, bool admin)
    {
        var request = await SubmittedAsync();
        _permissions.Setup(p => p.HasPermissionAsync(_hrUser.Id, Approve, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        SignIn(_hrUser, admin);

        var result = await Engine().ExecuteActionAsync(request.WorkflowInstanceId!.Value, new ExecuteWorkflowActionRequest { Action = action, Comments = "đi vòng" });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be(OwnedCode);
        request.Status.Should().Be("Submitted");
        var instance = await Instance(request);
        instance.Status.Should().Be(WorkflowStatus.Pending);
        instance.CurrentState.Should().Be("PendingApproval");
        _c.WorkflowHistories.Where(h => h.InstanceId == instance.Id).Select(h => h.Action).Should().Equal("Submit");
        _c.ChangeTracker.HasChanges().Should().BeFalse("yêu cầu bị từ chối không được để lại thay đổi chờ lưu");
    }

    [Fact]
    public async Task GenericWorkflowCancel_ByTheRequester_IsRefused_SoTheRequestCannotLoseItsWorkflow()
    {
        var request = await SubmittedAsync();
        SignIn(_employeeUser); // người khởi tạo instance: engine chung vốn cho họ hủy

        var result = await Engine().CancelAsync(request.WorkflowInstanceId!.Value, new CancelWorkflowRequest { Reason = "đi vòng" });

        result.ErrorCode.Should().Be(OwnedCode);
        request.Status.Should().Be("Submitted");
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Pending);
    }

    [Theory]
    [InlineData("TA_LEAVE_REQUEST_APPROVAL", "Generic")]  // đúng mã quy trình của TA, loại thực thể bịa
    [InlineData("ta_leave_request_approval", "TaLeaveRequest")]
    public async Task GenericWorkflowStart_ForATaRequestWorkflow_IsRefused_SoNoStrayInstanceBlocksTheRealSubmit(string workflowCode, string entityType)
    {
        SignIn(_employeeUser);
        var draftId = Guid.NewGuid();

        var result = await Engine().StartAsync(new StartWorkflowRequest { WorkflowCode = workflowCode, LegalEntityId = _le, EntityType = entityType, EntityId = draftId.ToString() });

        result.ErrorCode.Should().Be(OwnedCode);
        _c.WorkflowInstances.Should().BeEmpty();
    }

    [Fact]
    public async Task GenericAvailableActions_OfATaRequestInstance_AreEmpty()
    {
        var request = await SubmittedAsync();
        SignIn(_hrUser, admin: true);

        (await Engine().GetAvailableTransitionsAsync(request.WorkflowInstanceId!.Value)).Should().BeEmpty();
    }

    [Fact]
    public async Task TheKernel_StillDecides_AndMovesRequestAndInstanceTogether()
    {
        var request = await SubmittedAsync();
        SignIn(_managerUser);

        var result = await Leave().ApproveAsync(request.Id, new TaRequestDecisionRequest { RowVersionBase64 = "" });

        result.Success.Should().BeTrue(result.Message);
        request.Status.Should().Be("Approved");
        (await Instance(request)).Status.Should().Be(WorkflowStatus.Approved);
    }

    [Fact]
    public async Task AnInstanceOfAnotherModule_IsStillHandledByTheGenericEngine()
    {
        _c.WorkflowDefinitions.Add(new WorkflowDefinition("SAMPLE_APPROVAL", "Quy trình khác", "SampleEntity", "PendingApproval", WorkflowJson.Replace(@"""requiredPermission"": ""ta.leave_request.approve"", ", "")));
        _c.SaveChanges();
        SignIn(_hrUser);

        var started = await Engine().StartAsync(new StartWorkflowRequest { WorkflowCode = "SAMPLE_APPROVAL", LegalEntityId = _le, EntityType = "SampleEntity", EntityId = "1" });
        started.Success.Should().BeTrue(started.Message);

        (await Engine().ExecuteActionAsync(started.Data, new ExecuteWorkflowActionRequest { Action = "Approve" })).Success.Should().BeTrue();
    }

    // ------------------------------------------------------------------ Mọi loại đơn đều được che, và API thật có đăng ký

    [Fact]
    public void TheOwner_CoversEveryTaRequestType_ByWorkflowCodeAndByEntityType()
    {
        var owner = new TaRequestWorkflowOwner();

        foreach (var type in TaRequestTypes.All)
        {
            owner.Owns(type.WorkflowCode, "Generic").Should().BeTrue($"{type.Code}: theo mã quy trình");
            owner.Owns(type.WorkflowCode.ToLowerInvariant(), "Generic").Should().BeTrue($"{type.Code}: mã quy trình không phân biệt hoa thường");
            owner.Owns("SOMETHING_ELSE", type.WorkflowEntityType).Should().BeTrue($"{type.Code}: theo loại thực thể");
        }
        owner.Owns("HRM_ACTION_APPROVAL", "HrAction").Should().BeFalse();
    }

    [Fact]
    public void AddInfrastructure_GivesTheGenericEngineTheTaOwner()
    {
        var services = new ServiceCollection().AddInfrastructure(new ConfigurationBuilder().Build());

        services.Should().Contain(d => d.ServiceType == typeof(IWorkflowInstanceOwner) && d.ImplementationType == typeof(TaRequestWorkflowOwner));
        typeof(WorkflowExecutionService).GetConstructors().Should().ContainSingle()
            .Which.GetParameters().Should().Contain(p => p.ParameterType == typeof(IEnumerable<IWorkflowInstanceOwner>));
    }

    // ------------------------------------------------------------------ Chỉ nhân duyệt đổi trạng thái đơn

    [Fact]
    public void OnlyTheApprovalKernel_ChangesTheStatusOfATaRequest()
    {
        var root = FindBackendRoot();
        var callers = new[] { "ShdOneErp.Api", "ShdOneErp.Application", "ShdOneErp.Infrastructure" }
            .SelectMany(project => Directory.EnumerateFiles(Path.Combine(root, project), "*.cs", SearchOption.AllDirectories))
            .Where(file => !file.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}") && !file.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}"))
            .Where(file => Regex.IsMatch(File.ReadAllText(file), @"\.(MarkSubmitted|MarkApproved|MarkRejected|MarkCancelled)\("))
            .Select(Path.GetFileName)
            .ToList();

        callers.Should().Equal(new[] { "TaRequestsApprovalKernel.cs" },
            "trạng thái đơn và quy trình duyệt chỉ đổi cùng nhau trong nhân duyệt; loại đơn không tự gọi các hàm Mark* của TaRequestBase");
    }

    private static string FindBackendRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !Directory.Exists(Path.Combine(dir.FullName, "ShdOneErp.Application"))) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("Không tìm thấy thư mục backend.");
    }

    /// <summary>Ca hành chính mọi ngày — thay cho sp_Ta_Request_ScheduleDay_GetList.</summary>
    private sealed class OfficeHours : ITaRequestScheduleReader
    {
        public Task<IReadOnlyList<TaRequestScheduleDay>> GetDaysAsync(Guid employeeId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
        {
            var days = new List<TaRequestScheduleDay>();
            for (var d = fromDate; d <= toDate; d = d.AddDays(1))
                days.Add(new TaRequestScheduleDay
                {
                    WorkDate = d, HasEmployment = true, DayType = "Workday",
                    Periods = new() { new() { StartOffsetMinutes = 480, EndOffsetMinutes = 1020, IsWorking = true } }
                });
            return Task.FromResult<IReadOnlyList<TaRequestScheduleDay>>(days);
        }
    }
}
