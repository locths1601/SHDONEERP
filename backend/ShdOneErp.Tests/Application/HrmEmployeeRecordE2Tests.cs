using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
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

/// <summary>HRM-EMP-001 E2 — ghi nhận thay đổi qua quyết định nhân sự: áp dụng, duyệt, phụ lục, hủy, đính chính.</summary>
public class HrmEmployeeRecordE2Tests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private static readonly DateTime Today = DateTime.UtcNow.Date;
    private static readonly DateTime HireDate = Today.AddDays(-60);

    private readonly Guid _creator = Guid.NewGuid();
    private readonly Guid _approver = Guid.NewGuid();
    private Guid _currentUserId;
    private readonly HashSet<string> _anyScope = new() { "hrm.compensation.view" };
    private readonly HashSet<string> _denied = new();

    public HrmEmployeeRecordE2Tests()
    {
        _currentUserId = _creator;
    }

    private sealed class FakeRead : IHrActionReadService
    {
        public Task<IReadOnlyList<HrTimelineItemDto>> GetTimelineAsync(Guid employeeId, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrTimelineItemDto>>(Array.Empty<HrTimelineItemDto>());
        public Task<IReadOnlyList<HrPendingActionDto>> GetPendingAsync(Guid? legalEntityId, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrPendingActionDto>>(Array.Empty<HrPendingActionDto>());
        public Task<ShdOneErp.Application.Common.Models.PagedResult<WorkHistoryItemDto>> GetWorkHistoryPagedAsync(WorkHistoryQuery query, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new ShdOneErp.Application.Common.Models.PagedResult<WorkHistoryItemDto>(Array.Empty<WorkHistoryItemDto>(), 0, 1, 25));
        public Task<WorkHistorySummaryDto> GetWorkHistorySummaryAsync(Guid? legalEntityId, Guid? orgUnitId, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new WorkHistorySummaryDto());
        public Task<ShdOneErp.Application.Common.Models.PagedResult<HrActionBatchListItemDto>> GetBatchesPagedAsync(HrActionBatchQuery query, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new ShdOneErp.Application.Common.Models.PagedResult<HrActionBatchListItemDto>(Array.Empty<HrActionBatchListItemDto>(), 0, 1, 20));
        public Task<HrActionBatchDetailDto?> GetBatchDetailAsync(Guid batchId, CancellationToken ct = default)
            => Task.FromResult<HrActionBatchDetailDto?>(null);
    }

    private sealed class World
    {
        public ShdOneErpDbContext Context = null!;
        public OrgUnit Sales = null!, Visa = null!;
        public OrgUnitPosition SalesStaff = null!, SalesHead = null!, VisaStaff = null!;
        public Grade G1 = null!, G2 = null!, G3 = null!;
        public Employee Employee = null!;
        public Employment Employment = null!;
        public Dictionary<string, DecisionType> Types = new();
    }

    private HrActionService Service(ShdOneErpDbContext context)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(() => _currentUserId);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => !_denied.Contains(code));
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => _anyScope.Contains(code));
        return new HrActionService(context, user.Object, permissions.Object, new AssignmentCatalogResolver(context), new FakeRead());
    }

    private static DecisionType Type(string code, string action, string legal, string number, string approval, string category = DecisionCategories.Movement)
        => new(null, code, code, null, 10, category, action, legal, number, number == DecisionNumberModes.Auto ? "{SEQ:3}/{YYYY}/QĐ-{LE}" : null,
            approval, 30, true, null, isSystem: true);

    private async Task<World> CreateWorldAsync(bool withContract = true, string status = "Active")
    {
        var w = new World();
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        w.Context = context;
        var le = new LegalEntity("SHDHCM", "SHD HCM", status: EntityStatus.Active);
        typeof(LegalEntity).GetProperty("Id")!.SetValue(le, LegalEntityA);
        context.LegalEntities.Add(le);

        w.Sales = new OrgUnit(LegalEntityA, null, "DEPT-SALES", "Phòng Tuyển sinh", null, "Department");
        w.Visa = new OrgUnit(LegalEntityA, null, "DEPT-VISA", "Phòng Visa", null, "Department");
        context.OrgUnits.AddRange(w.Sales, w.Visa);
        var head = new PositionType("DEPT_HEAD", "Trưởng phòng", null, 30, 3, true, true);
        var staff = new PositionType("STAFF", "Nhân viên", null, 90, 9, false, false);
        context.PositionTypes.AddRange(head, staff);
        w.SalesHead = new OrgUnitPosition(LegalEntityA, w.Sales.Id, head.Id, "HEAD", "Trưởng Phòng Tuyển sinh", null, 10, true, 1);
        w.SalesStaff = new OrgUnitPosition(LegalEntityA, w.Sales.Id, staff.Id, "STAFF", "Nhân viên Phòng Tuyển sinh", null, 90, false, null);
        w.VisaStaff = new OrgUnitPosition(LegalEntityA, w.Visa.Id, staff.Id, "STAFF", "Nhân viên Phòng Visa", null, 90, false, null);
        context.OrgUnitPositions.AddRange(w.SalesHead, w.SalesStaff, w.VisaStaff);
        var scale = new GradeScale("SHD_COMMON", "Thang chung SHD", null, 10, GradeScaleScopes.Group, null, null);
        w.G1 = new Grade(scale.Id, "B1", "Bậc 1", null, 1);
        w.G2 = new Grade(scale.Id, "B2", "Bậc 2", null, 2);
        w.G3 = new Grade(scale.Id, "B3", "Bậc 3", null, 3);
        context.GradeScales.Add(scale);
        context.Grades.AddRange(w.G1, w.G2, w.G3);

        foreach (var t in new[]
                 {
                     Type("TRANSFER", HrSystemActions.Transfer, LegalDocumentModes.None, DecisionNumberModes.Optional, ApprovalModes.ApplyImmediately),
                     Type("PROMOTE", HrSystemActions.Promote, LegalDocumentModes.Amendment, DecisionNumberModes.Auto, ApprovalModes.RequiresApproval),
                     Type("CHANGE_GRADE", HrSystemActions.ChangeGrade, LegalDocumentModes.None, DecisionNumberModes.Optional, ApprovalModes.ApplyImmediately),
                     Type("CHANGE_COMPENSATION", HrSystemActions.ChangeCompensation, LegalDocumentModes.None, DecisionNumberModes.Required, ApprovalModes.ApplyImmediately, DecisionCategories.Compensation),
                     Type("CONFIRM_PROBATION", HrSystemActions.ConfirmProbation, LegalDocumentModes.NewContract, DecisionNumberModes.Hidden, ApprovalModes.ApplyImmediately, DecisionCategories.Contract),
                     Type("CONCURRENT_ASSIGN", HrSystemActions.ConcurrentAssign, LegalDocumentModes.Optional, DecisionNumberModes.Optional, ApprovalModes.ApplyImmediately),
                     Type("TERMINATE", HrSystemActions.Terminate, LegalDocumentModes.None, DecisionNumberModes.Auto, ApprovalModes.RequiresApproval, DecisionCategories.Termination),
                 })
        {
            w.Types[t.Code] = t;
            context.DecisionTypes.Add(t);
        }

        context.WorkflowDefinitions.Add(new WorkflowDefinition(HrActionService.WorkflowCode, "Duyệt quyết định nhân sự", "HrmHrAction", "PendingApproval", """
            { "version": 1, "initialState": "PendingApproval",
              "states": [ { "code": "PendingApproval", "name": "Chờ duyệt", "stateType": 1 }, { "code": "Approved", "name": "Đã duyệt", "stateType": 3 },
                          { "code": "Rejected", "name": "Trả lại", "stateType": 4 }, { "code": "Cancelled", "name": "Đã hủy", "stateType": 5 } ],
              "transitions": [
                { "id": "a1", "fromState": "PendingApproval", "toState": "Approved", "action": "Approve", "requiredPermission": "hrm.action.approve", "targetStatus": 2 },
                { "id": "a2", "fromState": "PendingApproval", "toState": "Rejected", "action": "Reject", "requiredPermission": "hrm.action.approve", "targetStatus": 3, "requiresComment": true },
                { "id": "a3", "fromState": "PendingApproval", "toState": "Cancelled", "action": "Cancel", "targetStatus": 4, "requiresComment": true } ] }
            """));
        await context.SaveChangesAsync();

        var onboard = await HrmTestServices.CreateEmployeeWriteService(context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = "NV001", FirstName = "An", LastName = "Nguyễn Văn", LegalEntityId = LegalEntityA,
                OrgUnitId = w.Sales.Id, OrgUnitPositionId = w.SalesStaff.Id, GradeId = w.G1.Id, JoinedDate = HireDate, Status = status
            },
            Contract = withContract
                ? new CreateEmploymentContractRequest
                {
                    ContractNumber = "HD-001", ContractType = status == "Probation" ? "ProbationAgreement" : "DefinitePeriod",
                    SignDate = HireDate, EffectiveFrom = HireDate, EffectiveTo = HireDate.AddMonths(status == "Probation" ? 2 : 12)
                }
                : null,
            Compensation = new CreateCompensationPackageRequest
            {
                PackageName = "Gói ban đầu", EffectiveFrom = HireDate,
                Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương cơ bản", Amount = 12_000_000 } }
            }
        }, _creator);
        onboard.Success.Should().BeTrue(onboard.Message);
        w.Employee = context.Employees.Single(e => e.Id == onboard.Data);
        w.Employment = context.Employments.Single(m => m.EmployeeId == w.Employee.Id);
        context.ChangeTracker.Clear();
        return w;
    }

    private static CreateHrActionRequest Request(DecisionType type, DateTime date, HrActionChanges changes, string? number = null)
        => new() { DecisionTypeId = type.Id, EffectiveDate = date, Changes = changes, DecisionNumber = number };

    private static List<WorkAssignment> Assignments(World w) => w.Context.WorkAssignments.AsNoTracking().Where(a => a.EmployeeId == w.Employee.Id).OrderBy(a => a.EffectiveFrom).ToList();

    // ================================================================== Áp dụng ngay

    [Fact]
    public async Task Transfer_AppliesImmediately_EndsOldAssignmentKeepsPrimaryFlag_UpdatesSnapshot()
    {
        var w = await CreateWorldAsync();
        var result = await Service(w.Context).CreateAsync(w.Employee.Id,
            Request(w.Types["TRANSFER"], Today, new HrActionChanges { OrgUnitId = w.Visa.Id, OrgUnitPositionId = w.VisaStaff.Id }));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Status.Should().Be(HrActionStatuses.Applied);
        result.Data.Summary.Should().Contain("Phòng Tuyển sinh → Phòng Visa");

        var rows = Assignments(w);
        rows.Should().HaveCount(2);
        rows[0].EffectiveTo.Should().Be(Today.AddDays(-1));
        rows[0].IsPrimary.Should().BeTrue("phân công cũ vẫn là vị trí chính trong lịch sử");
        rows[1].OrgUnitPositionId.Should().Be(w.VisaStaff.Id);
        rows[1].GradeId.Should().Be(w.G1.Id, "thang chung — bậc giữ nguyên");
        rows[1].HrActionId.Should().Be(result.Data.Id);
        w.Context.Employees.AsNoTracking().Single(e => e.Id == w.Employee.Id).Department.Should().Be("Phòng Visa");
        w.Context.EmploymentEvents.AsNoTracking().Should().Contain(e => e.HrActionId == result.Data.Id && e.EventCode == HrSystemActions.Transfer);
    }

    [Fact]
    public async Task Transfer_WithoutPosition_OrWithoutChange_IsRejected()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);

        (await service.CreateAsync(w.Employee.Id, Request(w.Types["TRANSFER"], Today, new HrActionChanges { OrgUnitId = w.Visa.Id })))
            .ErrorCode.Should().Be("POSITION_REQUIRED");
        (await service.CreateAsync(w.Employee.Id, Request(w.Types["TRANSFER"], Today,
                new HrActionChanges { OrgUnitId = w.Sales.Id, OrgUnitPositionId = w.SalesStaff.Id })))
            .ErrorCode.Should().Be("NO_CHANGE");
    }

    [Fact]
    public async Task Transfer_ToUnitWithOwnScale_RequiresChoosingGradeAgain()
    {
        var w = await CreateWorldAsync();
        var visaScale = new GradeScale("VISA", "Thang Visa", null, 1, GradeScaleScopes.OrgUnit, LegalEntityA, w.Visa.Id);
        var v1 = new Grade(visaScale.Id, "V1", "Visa 1", null, 1);
        w.Context.GradeScales.Add(visaScale);
        w.Context.Grades.Add(v1);
        await w.Context.SaveChangesAsync();
        var service = Service(w.Context);

        var keepOldGrade = await service.CreateAsync(w.Employee.Id, Request(w.Types["TRANSFER"], Today,
            new HrActionChanges { OrgUnitId = w.Visa.Id, OrgUnitPositionId = w.VisaStaff.Id }));
        keepOldGrade.ErrorCode.Should().Be("GRADE_NOT_IN_SCALE", "DEC-ORG-05: sang thang khác phải chọn lại bậc");

        var chooseNew = await service.CreateAsync(w.Employee.Id, Request(w.Types["TRANSFER"], Today,
            new HrActionChanges { OrgUnitId = w.Visa.Id, OrgUnitPositionId = w.VisaStaff.Id, GradeId = v1.Id }));
        chooseNew.Success.Should().BeTrue(chooseNew.Message);
    }

    [Fact]
    public async Task EffectiveDate_BeforeLatestAppliedChange_IsRejected()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);
        (await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_GRADE"], Today.AddDays(-5), new HrActionChanges { GradeId = w.G2.Id })))
            .Success.Should().BeTrue();

        var older = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_GRADE"], Today.AddDays(-10), new HrActionChanges { GradeId = w.G3.Id }));
        older.ErrorCode.Should().Be("EFFECTIVE_BEFORE_LATEST_CHANGE");
    }

    [Fact]
    public async Task Terminate_IsRedirectedToTerminationScreen()
    {
        var w = await CreateWorldAsync();
        var result = await Service(w.Context).CreateAsync(w.Employee.Id, Request(w.Types["TERMINATE"], Today, new HrActionChanges()));
        result.ErrorCode.Should().Be("USE_TERMINATION_SCREEN");
    }

    // ================================================================== Văn bản pháp lý đi kèm

    [Fact]
    public async Task CompensationChange_AutoAddsAmendment_WhenLegalEntityRuleOn_AndNotWhenOff()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);
        var changes = new HrActionChanges { Compensation = new CompensationInput { BaseSalary = 15_000_000, Allowances = { new AllowanceInput { Name = "Ăn trưa", Amount = 730_000 } } } };

        var missingNumber = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_COMPENSATION"], Today.AddDays(-20), changes));
        missingNumber.ErrorCode.Should().Be("DECISION_NUMBER_REQUIRED");

        var on = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_COMPENSATION"], Today.AddDays(-20), changes, "01/2026/QĐ"));
        on.Success.Should().BeTrue(on.Message);
        w.Context.ContractAmendments.AsNoTracking().Should().ContainSingle(a => a.HrActionId == on.Data!.Id && a.AmendmentNumber == "PL01");
        on.Data!.Summary.Should().Contain("lương 12.000.000 → 15.000.000").And.Contain("PL01");
        var packages = w.Context.CompensationPackages.AsNoTracking().Where(p => p.EmployeeId == w.Employee.Id).OrderBy(p => p.EffectiveFrom).ToList();
        packages[0].EffectiveTo.Should().Be(Today.AddDays(-21));
        packages[1].HrActionId.Should().Be(on.Data.Id);

        w.Context.HrmLegalEntitySettings.Add(new HrmLegalEntitySetting(LegalEntityA, requireAmendmentOnCompensationChange: false));
        await w.Context.SaveChangesAsync();
        var off = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_COMPENSATION"], Today,
            new HrActionChanges { Compensation = new CompensationInput { BaseSalary = 16_000_000 } }, "02/2026/QĐ"));
        off.Success.Should().BeTrue(off.Message);
        w.Context.ContractAmendments.AsNoTracking().Should().NotContain(a => a.HrActionId == off.Data!.Id);
    }

    [Fact]
    public async Task ConfirmProbation_CreatesNewContract_EndsProbationContract_SetsActive()
    {
        var w = await CreateWorldAsync(status: "Probation");
        var service = Service(w.Context);

        var noContract = await service.CreateAsync(w.Employee.Id, Request(w.Types["CONFIRM_PROBATION"], Today, new HrActionChanges()));
        noContract.ErrorCode.Should().Be("CONTRACT_REQUIRED");

        var result = await service.CreateAsync(w.Employee.Id, Request(w.Types["CONFIRM_PROBATION"], Today,
            new HrActionChanges { Contract = new NewContractInput { ContractNumber = "HDLD-002", ContractType = "DefinitePeriod", EffectiveTo = Today.AddYears(1) } }));
        result.Success.Should().BeTrue(result.Message);

        w.Context.Employments.AsNoTracking().Single(m => m.Id == w.Employment.Id).Status.Should().Be(EmploymentStatuses.Active);
        var contracts = w.Context.EmploymentContracts.AsNoTracking().Where(c => c.EmploymentId == w.Employment.Id).ToList();
        contracts.Single(c => c.ContractNumber == "HD-001").EffectiveTo.Should().Be(Today.AddDays(-1));
        contracts.Single(c => c.ContractNumber == "HDLD-002").HrActionId.Should().Be(result.Data!.Id);
    }

    // ================================================================== Duyệt

    [Fact]
    public async Task Promote_RequiresApproval_NoSelfApproval_ApproveAppliesWithAutoNumberAndAmendment()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);

        var submitted = await service.CreateAsync(w.Employee.Id, Request(w.Types["PROMOTE"], Today,
            new HrActionChanges { OrgUnitPositionId = w.SalesHead.Id, GradeId = w.G3.Id }));
        submitted.Success.Should().BeTrue(submitted.Message);
        submitted.Data!.Status.Should().Be(HrActionStatuses.Submitted);
        Assignments(w).Should().HaveCount(1, "chưa duyệt thì hồ sơ chưa đổi");
        w.Context.WorkflowInstances.AsNoTracking().Should().ContainSingle(i => i.EntityId == submitted.Data.Id.ToString());

        var blocked = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_GRADE"], Today, new HrActionChanges { GradeId = w.G2.Id }));
        blocked.ErrorCode.Should().Be("PENDING_ACTION_EXISTS");

        (await service.ApproveAsync(submitted.Data.Id, new DecideHrActionRequest())).ErrorCode.Should().Be("SELF_APPROVAL_NOT_ALLOWED");

        _currentUserId = _approver;
        var approved = await service.ApproveAsync(submitted.Data.Id, new DecideHrActionRequest { Comment = "Đồng ý" });
        approved.Success.Should().BeTrue(approved.Message);
        approved.Data!.Status.Should().Be(HrActionStatuses.Applied);
        approved.Data.DecisionNumber.Should().Be($"001/{Today.Year}/QĐ-SHDHCM");

        var rows = Assignments(w);
        rows.Last().OrgUnitPositionId.Should().Be(w.SalesHead.Id);
        w.Context.ContractAmendments.AsNoTracking().Should().ContainSingle(a => a.HrActionId == approved.Data.Id);
        w.Context.WorkflowInstances.AsNoTracking().Single().Status.Should().Be(WorkflowStatus.Approved);
    }

    [Fact]
    public async Task Reject_RequiresComment_AndLeavesRecordUnchanged()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);
        var submitted = await service.CreateAsync(w.Employee.Id, Request(w.Types["PROMOTE"], Today, new HrActionChanges { OrgUnitPositionId = w.SalesHead.Id }));

        _currentUserId = _approver;
        (await service.RejectAsync(submitted.Data!.Id, new DecideHrActionRequest())).ErrorCode.Should().Be("COMMENT_REQUIRED");
        var rejected = await service.RejectAsync(submitted.Data.Id, new DecideHrActionRequest { Comment = "Chưa đủ thâm niên" });
        rejected.Success.Should().BeTrue(rejected.Message);

        w.Context.HrActions.AsNoTracking().Single().Status.Should().Be(HrActionStatuses.Rejected);
        Assignments(w).Should().HaveCount(1);
    }

    [Fact]
    public async Task CreatorCanWithdrawPending()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);
        var submitted = await service.CreateAsync(w.Employee.Id, Request(w.Types["PROMOTE"], Today, new HrActionChanges { OrgUnitPositionId = w.SalesHead.Id }));

        var withdrawn = await service.CancelAsync(submitted.Data!.Id, new DecideHrActionRequest { Comment = "Nhập nhầm" });
        withdrawn.Success.Should().BeTrue(withdrawn.Message);
        w.Context.HrActions.AsNoTracking().Single().Status.Should().Be(HrActionStatuses.Cancelled);
        w.Context.WorkflowInstances.AsNoTracking().Single().Status.Should().Be(WorkflowStatus.Cancelled);
    }

    // ================================================================== Hủy / đính chính

    [Fact]
    public async Task CancelAppliedSameDay_RestoresPreviousAssignmentAndSnapshot()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);
        var applied = await service.CreateAsync(w.Employee.Id, Request(w.Types["TRANSFER"], Today,
            new HrActionChanges { OrgUnitId = w.Visa.Id, OrgUnitPositionId = w.VisaStaff.Id }));

        var cancelled = await service.CancelAsync(applied.Data!.Id, new DecideHrActionRequest { Comment = "Chọn nhầm phòng" });
        cancelled.Success.Should().BeTrue(cancelled.Message);

        var rows = Assignments(w);
        rows.Should().ContainSingle();
        rows[0].EffectiveTo.Should().BeNull();
        rows[0].IsPrimary.Should().BeTrue();
        w.Context.Employees.AsNoTracking().Single(e => e.Id == w.Employee.Id).Department.Should().Be("Phòng Tuyển sinh");
        w.Context.HrActions.AsNoTracking().Single().Status.Should().Be(HrActionStatuses.Reverted);
    }

    [Fact]
    public async Task CancelOlderChange_IsBlocked_WhenNewerChangeExists()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);
        var first = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_GRADE"], Today.AddDays(-3), new HrActionChanges { GradeId = w.G2.Id }));
        (await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_GRADE"], Today, new HrActionChanges { GradeId = w.G3.Id }))).Success.Should().BeTrue();

        var result = await service.CancelAsync(first.Data!.Id, new DecideHrActionRequest());
        result.ErrorCode.Should().Be("CORRECTION_REQUIRED");
    }

    [Fact]
    public async Task Correct_RevertsOriginalAndAppliesCorrection()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);
        var original = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_GRADE"], Today.AddDays(-3), new HrActionChanges { GradeId = w.G2.Id }));

        var noReason = await service.CorrectAsync(original.Data!.Id, new CorrectHrActionRequest
        {
            DecisionTypeId = w.Types["CHANGE_GRADE"].Id, EffectiveDate = Today.AddDays(-3), Changes = new HrActionChanges { GradeId = w.G3.Id }
        });
        noReason.ErrorCode.Should().Be("REASON_REQUIRED");

        var corrected = await service.CorrectAsync(original.Data.Id, new CorrectHrActionRequest
        {
            DecisionTypeId = w.Types["CHANGE_GRADE"].Id, EffectiveDate = Today.AddDays(-3), Changes = new HrActionChanges { GradeId = w.G3.Id },
            Reason = "Quyết định ghi Bậc 3, nhập nhầm Bậc 2"
        });
        corrected.Success.Should().BeTrue(corrected.Message);

        var actions = w.Context.HrActions.AsNoTracking().ToList();
        actions.Single(a => a.Id == original.Data.Id).Status.Should().Be(HrActionStatuses.Corrected);
        actions.Single(a => a.Id == corrected.Data!.Id).CorrectsActionId.Should().Be(original.Data.Id);
        var rows = Assignments(w);
        rows.Should().HaveCount(2);
        rows.Last().GradeId.Should().Be(w.G3.Id);
    }

    [Fact]
    public async Task Correct_WithoutPermission_IsForbidden()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);
        var original = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_GRADE"], Today, new HrActionChanges { GradeId = w.G2.Id }));
        _denied.Add(HrActionService.CorrectPermission);

        var result = await service.CorrectAsync(original.Data!.Id, new CorrectHrActionRequest
        {
            DecisionTypeId = w.Types["CHANGE_GRADE"].Id, EffectiveDate = Today, Changes = new HrActionChanges { GradeId = w.G3.Id }, Reason = "x"
        });
        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    // ================================================================== Kiêm nhiệm & ngữ cảnh

    [Fact]
    public async Task ConcurrentAssign_AddsNonPrimaryAssignment_AndContextListsIt()
    {
        var w = await CreateWorldAsync();
        var service = Service(w.Context);
        var result = await service.CreateAsync(w.Employee.Id, Request(w.Types["CONCURRENT_ASSIGN"], Today.AddDays(-1),
            new HrActionChanges { OrgUnitId = w.Visa.Id, OrgUnitPositionId = w.VisaStaff.Id }));
        result.Success.Should().BeTrue(result.Message);

        var rows = Assignments(w);
        rows.Should().Contain(a => !a.IsPrimary && a.OrgUnitPositionId == w.VisaStaff.Id && a.EffectiveTo == null);
        rows.Should().Contain(a => a.IsPrimary && a.EffectiveTo == null, "kiêm nhiệm không đóng phân công chính");

        var context = await service.GetContextAsync(w.Employee.Id, null);
        context.Data!.ConcurrentAssignments.Should().ContainSingle();
        context.Data.Current.PositionName.Should().Be("Nhân viên Phòng Tuyển sinh");
        context.Data.DecisionTypes.Single(t => t.Code == "PROMOTE").NextDecisionNumber.Should().Be($"001/{Today.Year}/QĐ-SHDHCM");
    }

    [Fact]
    public void DecisionNumberPattern_RendersTokens_AndRejectsMissingSeq()
    {
        DecisionNumberPattern.Render("{SEQ:3}/{YYYY}/QĐ-{LE}", 45, new DateTime(2026, 12, 1), "shdhcm").Should().Be("045/2026/QĐ-SHDHCM");
        DecisionNumberPattern.Render("QĐ{YY}{MM}-{SEQ}", 7, new DateTime(2026, 3, 1), "X").Should().Be("QĐ2603-7");
        var act = () => DecisionNumberPattern.Validate("{YYYY}/QĐ");
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("DECISION_NUMBER_PATTERN_SEQ");
    }

    [Fact]
    public void ConfirmProbationType_MustUseNewContract()
    {
        var act = () => Type("X", HrSystemActions.ConfirmProbation, LegalDocumentModes.Amendment, DecisionNumberModes.Optional, ApprovalModes.ApplyImmediately);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_CONTRACT_REQUIRED");
    }
}
