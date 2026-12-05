using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// P0 bảo mật — quyết định nhân sự / quá trình công tác / biến động hàng loạt phải kiểm tra quyền tại ĐÚNG pháp nhân
/// (không dùng "có quyền ở bất kỳ scope nào"), và bước duyệt thiếu requiredPermission phải fail-closed.
/// Người dùng trong các test chỉ có quyền ở pháp nhân B, còn nhân sự thuộc pháp nhân A.
/// </summary>
public class HrActionScopeSecurityTests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private static readonly Guid LegalEntityB = Guid.NewGuid();
    private static readonly DateTime Today = DateTime.UtcNow.Date;
    private static readonly DateTime HireDate = Today.AddDays(-60);

    private const string View = HrActionService.EmployeeViewPermission;
    private const string Create = HrActionService.CreatePermission;
    private const string Approve = HrActionService.ApprovePermission;
    private const string CompView = HrActionService.CompensationViewPermission;

    private readonly Guid _creator = Guid.NewGuid();
    private readonly Guid _approver = Guid.NewGuid();
    private Guid _currentUserId;
    private readonly HashSet<(string Code, Guid LegalEntityId)> _grants = new();
    private readonly RecordingRead _read = new();

    public HrActionScopeSecurityTests() => _currentUserId = _creator;

    private void Grant(params (string Code, Guid LegalEntityId)[] grants)
    {
        _grants.Clear();
        foreach (var g in grants) _grants.Add(g);
    }

    private sealed class RecordingRead : IHrActionReadService
    {
        public List<HrTimelineItemDto> Timeline { get; } = new();
        public HrActionBatchDetailDto? BatchDetail { get; set; }
        public List<HrActionBatchListItemDto> Batches { get; } = new();
        public WorkHistoryQuery? LastWorkHistoryQuery { get; private set; }
        public Guid? LastCurrentUserId { get; private set; }
        public int Calls { get; private set; }

        public Task<IReadOnlyList<HrTimelineItemDto>> GetTimelineAsync(Guid employeeId, CancellationToken ct = default)
        { Calls++; return Task.FromResult<IReadOnlyList<HrTimelineItemDto>>(Timeline); }
        public Task<IReadOnlyList<HrPendingActionDto>> GetPendingAsync(Guid? legalEntityId, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrPendingActionDto>>(Array.Empty<HrPendingActionDto>());
        public Task<PagedResult<WorkHistoryItemDto>> GetWorkHistoryPagedAsync(WorkHistoryQuery query, Guid? currentUserId, CancellationToken ct = default)
        {
            Calls++; LastWorkHistoryQuery = query; LastCurrentUserId = currentUserId;
            return Task.FromResult(new PagedResult<WorkHistoryItemDto>(Array.Empty<WorkHistoryItemDto>(), 1, 25, 0));
        }
        public Task<WorkHistorySummaryDto> GetWorkHistorySummaryAsync(Guid? legalEntityId, Guid? orgUnitId, Guid? currentUserId, CancellationToken ct = default)
        { Calls++; LastCurrentUserId = currentUserId; return Task.FromResult(new WorkHistorySummaryDto()); }
        public Task<PagedResult<HrActionBatchListItemDto>> GetBatchesPagedAsync(HrActionBatchQuery query, Guid? currentUserId, CancellationToken ct = default)
        { Calls++; LastCurrentUserId = currentUserId; return Task.FromResult(new PagedResult<HrActionBatchListItemDto>(Batches, 1, 20, Batches.Count)); }
        public Task<HrActionBatchDetailDto?> GetBatchDetailAsync(Guid batchId, CancellationToken ct = default)
        { Calls++; return Task.FromResult(BatchDetail); }
    }

    private Mock<IPermissionResolver> Permissions()
    {
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, Guid? le, Guid? _, Guid? _, CancellationToken _) => le.HasValue && _grants.Contains((code, le.Value)));
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => _grants.Any(g => g.Code == code));
        permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);
        return permissions;
    }

    private (HrActionService Service, HrActionBulkService Bulk) Services(ShdOneErpDbContext context)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(() => _currentUserId);
        var permissions = Permissions();
        var service = new HrActionService(context, user.Object, permissions.Object, new AssignmentCatalogResolver(context), _read);
        return (service, new HrActionBulkService(context, user.Object, permissions.Object, service, _read));
    }

    private sealed class World
    {
        public ShdOneErpDbContext Context = null!;
        public OrgUnit Sales = null!;
        public OrgUnitPosition SalesStaff = null!, SalesHead = null!;
        public Employee Employee = null!;
        public DecisionType Promote = null!;
    }

    private static async Task<World> CreateWorldAsync()
    {
        var w = new World();
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        w.Context = context;
        foreach (var (id, code) in new[] { (LegalEntityA, "LEA"), (LegalEntityB, "LEB") })
        {
            var le = new LegalEntity(code, code, status: EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }

        w.Sales = new OrgUnit(LegalEntityA, null, "DEPT-SALES", "Phòng Tuyển sinh", null, "Department");
        context.OrgUnits.Add(w.Sales);
        var head = new PositionType("DEPT_HEAD", "Trưởng phòng", null, 30, 3, true, true);
        var staff = new PositionType("STAFF", "Nhân viên", null, 90, 9, false, false);
        context.PositionTypes.AddRange(head, staff);
        w.SalesHead = new OrgUnitPosition(LegalEntityA, w.Sales.Id, head.Id, "HEAD", "Trưởng Phòng Tuyển sinh", null, 10, true, 1);
        w.SalesStaff = new OrgUnitPosition(LegalEntityA, w.Sales.Id, staff.Id, "STAFF", "Nhân viên Phòng Tuyển sinh", null, 90, false, null);
        context.OrgUnitPositions.AddRange(w.SalesHead, w.SalesStaff);

        w.Promote = new DecisionType(null, "PROMOTE", "PROMOTE", null, 10, DecisionCategories.Movement, HrSystemActions.Promote,
            LegalDocumentModes.None, DecisionNumberModes.Hidden, null, ApprovalModes.RequiresApproval, 30, true, null, isSystem: true);
        context.DecisionTypes.Add(w.Promote);

        // Quy trình duyệt cấu hình THIẾU requiredPermission ở Approve / Reject.
        context.WorkflowDefinitions.Add(new WorkflowDefinition(HrActionService.WorkflowCode, "Duyệt quyết định nhân sự", "HrmHrAction", "PendingApproval", """
            { "version": 1, "initialState": "PendingApproval",
              "states": [ { "code": "PendingApproval", "name": "Chờ duyệt", "stateType": 1 }, { "code": "Approved", "name": "Đã duyệt", "stateType": 3 },
                          { "code": "Rejected", "name": "Trả lại", "stateType": 4 } ],
              "transitions": [
                { "id": "a1", "fromState": "PendingApproval", "toState": "Approved", "action": "Approve", "targetStatus": 2 },
                { "id": "a2", "fromState": "PendingApproval", "toState": "Rejected", "action": "Reject", "targetStatus": 3 } ] }
            """));
        await context.SaveChangesAsync();

        var onboard = await HrmTestServices.CreateEmployeeWriteService(context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = "NV001", FirstName = "An", LastName = "Nguyễn Văn", LegalEntityId = LegalEntityA,
                OrgUnitId = w.Sales.Id, OrgUnitPositionId = w.SalesStaff.Id, JoinedDate = HireDate, Status = "Active"
            },
            Contract = new CreateEmploymentContractRequest
            {
                ContractNumber = "HD-001", ContractType = "DefinitePeriod", SignDate = HireDate, EffectiveFrom = HireDate, EffectiveTo = HireDate.AddMonths(12)
            },
            Compensation = new CreateCompensationPackageRequest
            {
                PackageName = "Gói ban đầu", EffectiveFrom = HireDate,
                Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương cơ bản", Amount = 12_000_000 } }
            }
        }, Guid.NewGuid());
        onboard.Success.Should().BeTrue(onboard.Message);
        w.Employee = context.Employees.Single(e => e.Id == onboard.Data);
        context.ChangeTracker.Clear();
        return w;
    }

    // ================================================================== Bug 1: ngữ cảnh "Ghi nhận thay đổi"

    [Fact]
    public async Task GetContext_CreatePermissionOnlyAtOtherLegalEntity_IsForbidden()
    {
        var w = await CreateWorldAsync();
        Grant((Create, LegalEntityB), (CompView, LegalEntityB));

        var result = await Services(w.Context).Service.GetContextAsync(w.Employee.Id, null);

        result.ErrorCode.Should().Be("FORBIDDEN");
        result.Data.Should().BeNull("không được trả ảnh chụp lương của nhân sự pháp nhân khác");
    }

    [Fact]
    public async Task GetContext_CompensationViewOnlyAtOtherLegalEntity_HidesSalary()
    {
        var w = await CreateWorldAsync();
        Grant((Create, LegalEntityA), (CompView, LegalEntityB));
        var hidden = await Services(w.Context).Service.GetContextAsync(w.Employee.Id, null);
        hidden.Success.Should().BeTrue(hidden.Message);
        hidden.Data!.CanViewCompensation.Should().BeFalse();
        hidden.Data.Current.BaseSalary.Should().BeNull();

        Grant((Create, LegalEntityA), (CompView, LegalEntityA));
        var shown = await Services(w.Context).Service.GetContextAsync(w.Employee.Id, null);
        shown.Data!.CanViewCompensation.Should().BeTrue();
        shown.Data.Current.BaseSalary.Should().Be(12_000_000);
    }

    // ================================================================== Bug 2: dòng thời gian

    [Fact]
    public async Task GetTimeline_EmployeeViewOnlyAtOtherLegalEntity_IsForbidden()
    {
        var w = await CreateWorldAsync();
        Grant((View, LegalEntityB), (CompView, LegalEntityB));

        var result = await Services(w.Context).Service.GetTimelineAsync(w.Employee.Id);

        result.ErrorCode.Should().Be("FORBIDDEN");
        _read.Calls.Should().Be(0, "không được đọc SP khi chưa qua cổng phạm vi");
    }

    [Fact]
    public async Task GetTimeline_CompensationViewOnlyAtOtherLegalEntity_StripsCompensation()
    {
        var w = await CreateWorldAsync();
        _read.Timeline.Add(new HrTimelineItemDto
        {
            Kind = "Action", Id = Guid.NewGuid(), Status = HrActionStatuses.Applied, SystemAction = HrSystemActions.ChangeCompensation,
            PayloadJson = """{"compensation":{"baseSalary":15000000}}""", BeforeJson = """{"baseSalary":12000000}""", Summary = "lương 12.000.000 → 15.000.000"
        });
        Grant((View, LegalEntityA), (CompView, LegalEntityB));

        var result = await Services(w.Context).Service.GetTimelineAsync(w.Employee.Id);

        result.Success.Should().BeTrue(result.Message);
        var item = result.Data!.Single();
        (item.PayloadJson ?? "").Should().NotContain("15000000");
        (item.BeforeJson ?? "").Should().NotContain("12000000");
        item.Summary.Should().NotContain("15.000.000");
    }

    // ================================================================== Bug 5: duyệt fail-closed khi bước thiếu requiredPermission

    [Fact]
    public async Task ApproveReject_TransitionWithoutRequiredPermission_RequiresApprovePermissionAtLegalEntity()
    {
        var w = await CreateWorldAsync();
        var (service, _) = Services(w.Context);
        Grant((Create, LegalEntityA), (View, LegalEntityA));
        var submitted = await service.CreateAsync(w.Employee.Id, new CreateHrActionRequest
        {
            DecisionTypeId = w.Promote.Id, EffectiveDate = Today, Changes = new HrActionChanges { OrgUnitPositionId = w.SalesHead.Id }
        });
        submitted.Success.Should().BeTrue(submitted.Message);
        submitted.Data!.Status.Should().Be(HrActionStatuses.Submitted);

        _currentUserId = _approver;
        Grant((Approve, LegalEntityB));
        (await service.ApproveAsync(submitted.Data.Id, new DecideHrActionRequest { Comment = "OK" })).ErrorCode.Should().Be("FORBIDDEN");
        (await service.RejectAsync(submitted.Data.Id, new DecideHrActionRequest { Comment = "Không" })).ErrorCode.Should().Be("FORBIDDEN");
        w.Context.HrActions.AsNoTracking().Single().Status.Should().Be(HrActionStatuses.Submitted);

        Grant((Approve, LegalEntityA));
        var approved = await service.ApproveAsync(submitted.Data.Id, new DecideHrActionRequest { Comment = "OK" });
        approved.Success.Should().BeTrue(approved.Message);
    }

    // ================================================================== Bug 3: quá trình công tác / xuất Excel

    [Fact]
    public async Task WorkHistory_RequestingLegalEntityWithoutPermission_IsForbidden_EvenWithPermissionElsewhere()
    {
        var w = await CreateWorldAsync();
        Grant((View, LegalEntityA));
        var bulk = Services(w.Context).Bulk;

        (await bulk.GetWorkHistoryPagedAsync(new WorkHistoryQuery { LegalEntityId = LegalEntityB })).ErrorCode.Should().Be("FORBIDDEN");
        (await bulk.ExportWorkHistoryExcelAsync(new WorkHistoryQuery { LegalEntityId = LegalEntityB })).ErrorCode.Should().Be("FORBIDDEN");
        _read.Calls.Should().Be(0);
    }

    [Fact]
    public async Task WorkHistory_NoLegalEntity_PassesCurrentUserToSpForMembershipFilter_AndFailsClosedWithoutAnyGrant()
    {
        var w = await CreateWorldAsync();
        Grant((View, LegalEntityA));
        var bulk = Services(w.Context).Bulk;

        var ok = await bulk.GetWorkHistoryPagedAsync(new WorkHistoryQuery());
        ok.Success.Should().BeTrue(ok.Message);
        _read.LastCurrentUserId.Should().Be(_creator, "SP lọc theo membership của @CurrentUserId");
        _read.LastWorkHistoryQuery!.LegalEntityId.Should().BeNull();

        Grant();
        (await bulk.GetWorkHistoryPagedAsync(new WorkHistoryQuery())).ErrorCode.Should().Be("FORBIDDEN");
    }

    // ================================================================== Bug 4: summary / danh sách lô / chi tiết lô

    [Fact]
    public async Task SummaryAndBatchList_RequestingLegalEntityWithoutPermission_AreForbidden()
    {
        var w = await CreateWorldAsync();
        Grant((View, LegalEntityA));
        var bulk = Services(w.Context).Bulk;

        (await bulk.GetWorkHistorySummaryAsync(LegalEntityB, null)).ErrorCode.Should().Be("FORBIDDEN");
        (await bulk.GetBatchesPagedAsync(new HrActionBatchQuery { LegalEntityId = LegalEntityB })).ErrorCode.Should().Be("FORBIDDEN");
        _read.Calls.Should().Be(0);

        (await bulk.GetWorkHistorySummaryAsync(LegalEntityA, null)).Success.Should().BeTrue();
        (await bulk.GetBatchesPagedAsync(new HrActionBatchQuery())).Success.Should().BeTrue();
    }

    [Fact]
    public async Task BatchList_MasksPayrollDelta_WithoutCompensationViewAtBatchLegalEntity()
    {
        var w = await CreateWorldAsync();
        _read.Batches.Add(new HrActionBatchListItemDto { Id = Guid.NewGuid(), LegalEntityId = LegalEntityA, EstimatedPayrollDelta = 5_000_000 });
        Grant((View, LegalEntityA), (CompView, LegalEntityB));

        var result = await Services(w.Context).Bulk.GetBatchesPagedAsync(new HrActionBatchQuery());

        result.Data!.Items.Single().EstimatedPayrollDelta.Should().BeNull();
    }

    [Fact]
    public async Task BatchDetail_SingleLegalEntityBatchOutsideScope_IsForbidden()
    {
        var w = await CreateWorldAsync();
        _read.BatchDetail = new HrActionBatchDetailDto
        {
            Header = new HrActionBatchListItemDto { Id = Guid.NewGuid(), LegalEntityId = LegalEntityA },
            Items = { new HrActionBatchItemDto { Id = Guid.NewGuid(), LegalEntityId = LegalEntityA, PayloadJson = "{}" } }
        };
        Grant((View, LegalEntityB), (CompView, LegalEntityB));

        (await Services(w.Context).Bulk.GetBatchDetailAsync(Guid.NewGuid())).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task BatchDetail_MultiLegalEntityBatch_ReturnsOnlyItemsInScope_AndMasksCompensationPerLegalEntity()
    {
        var w = await CreateWorldAsync();
        var itemA = new HrActionBatchItemDto { Id = Guid.NewGuid(), LegalEntityId = LegalEntityA, PayloadJson = """{"compensation":{"baseSalary":1}}""", BeforeJson = "{}" };
        var itemB = new HrActionBatchItemDto { Id = Guid.NewGuid(), LegalEntityId = LegalEntityB, PayloadJson = "{}" };
        _read.BatchDetail = new HrActionBatchDetailDto
        {
            Header = new HrActionBatchListItemDto { Id = Guid.NewGuid(), LegalEntityId = null, EstimatedPayrollDelta = 1_000_000 },
            Items = { itemA, itemB }
        };
        Grant((View, LegalEntityA), (CompView, LegalEntityB));

        var result = await Services(w.Context).Bulk.GetBatchDetailAsync(Guid.NewGuid());

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Items.Should().ContainSingle().Which.Id.Should().Be(itemA.Id);
        result.Data.Items[0].PayloadJson.Should().BeNull("quyền xem lương ở pháp nhân B không áp cho dòng pháp nhân A");
        result.Data.Header.EstimatedPayrollDelta.Should().BeNull();

        Grant((View, LegalEntityB));
        _read.BatchDetail.Items.Clear();
        _read.BatchDetail.Items.Add(itemA);
        (await Services(w.Context).Bulk.GetBatchDetailAsync(Guid.NewGuid())).ErrorCode.Should().Be("FORBIDDEN");
    }

    // ================================================================== Tái cơ cấu: danh sách ứng viên

    [Fact]
    public async Task OrgCandidates_OnlyReturnEmployeesInLegalEntitiesWithCreatePermission()
    {
        var w = await CreateWorldAsync();
        Grant((Create, LegalEntityB), (CompView, LegalEntityB));
        var bulk = Services(w.Context).Bulk;

        (await bulk.GetOrgRestructureCandidatesAsync(new OrgRestructureCandidatesRequest { LegalEntityId = LegalEntityA }))
            .ErrorCode.Should().Be("FORBIDDEN");
        var all = await bulk.GetOrgRestructureCandidatesAsync(new OrgRestructureCandidatesRequest());
        all.Success.Should().BeTrue(all.Message);
        all.Data.Should().BeEmpty("nhân sự pháp nhân A không được lộ cho người chỉ có quyền ở pháp nhân B");

        Grant((Create, LegalEntityA));
        var own = await bulk.GetOrgRestructureCandidatesAsync(new OrgRestructureCandidatesRequest());
        own.Data.Should().ContainSingle().Which.BaseSalary.Should().BeNull("không có quyền xem lương tại pháp nhân A");
    }

    // ================================================================== Bug 6: payloadJson sai không bị nuốt lỗi

    [Fact]
    public async Task ParseExcelMatrix_InvalidPayloadJson_ReturnsInvalidPayload()
    {
        var w = await CreateWorldAsync();
        Grant((Create, LegalEntityA));
        using var stream = new MemoryStream(new byte[] { 1, 2, 3 });

        var result = await Services(w.Context).Bulk.ParseExcelMatrixAsync(stream, "x.xlsx", "{not-json", CancellationToken.None);

        result.ErrorCode.Should().Be("INVALID_PAYLOAD");
    }
}
