using System.Text;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Biến động hàng loạt — chuẩn hóa P0 (docs/hrm/HRM_BULK_ACTION_P0_SPEC.md §1, §2, §4):
/// kịch bản, kiểm tra bổ sung (chặn / cảnh báo pháp chế), giới hạn 500 dòng, đợt chờ tôi duyệt.
/// </summary>
public class HrActionBulkP0Tests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private static readonly Guid LegalEntityB = Guid.NewGuid();
    private static readonly DateTime Today = DateTime.UtcNow.Date;
    private static readonly DateTime HireDate = Today.AddDays(-60);

    private const string View = HrActionService.EmployeeViewPermission;
    private const string Create = HrActionService.CreatePermission;
    private const string Approve = HrActionService.ApprovePermission;
    private const string CompView = HrActionService.CompensationViewPermission;
    private const string CompManage = "hrm.compensation.manage";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly HashSet<(string Code, Guid LegalEntityId)> _grants = new()
    {
        (View, LegalEntityA), (Create, LegalEntityA), (CompView, LegalEntityA), (CompManage, LegalEntityA)
    };
    private readonly RecordingRead _read = new();

    private sealed class RecordingRead : IHrActionReadService
    {
        public List<HrActionBatchListItemDto> Batches { get; } = new();
        public HrActionBatchQuery? LastBatchQuery { get; private set; }

        public Task<IReadOnlyList<HrTimelineItemDto>> GetTimelineAsync(Guid employeeId, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrTimelineItemDto>>(Array.Empty<HrTimelineItemDto>());
        public Task<IReadOnlyList<HrPendingActionDto>> GetPendingAsync(Guid? legalEntityId, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrPendingActionDto>>(Array.Empty<HrPendingActionDto>());
        public Task<PagedResult<WorkHistoryItemDto>> GetWorkHistoryPagedAsync(WorkHistoryQuery query, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new PagedResult<WorkHistoryItemDto>(Array.Empty<WorkHistoryItemDto>(), 1, 25, 0));
        public Task<WorkHistorySummaryDto> GetWorkHistorySummaryAsync(Guid? legalEntityId, Guid? orgUnitId, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new WorkHistorySummaryDto());
        public Task<PagedResult<HrActionBatchListItemDto>> GetBatchesPagedAsync(HrActionBatchQuery query, Guid? currentUserId, CancellationToken ct = default)
        { LastBatchQuery = query; return Task.FromResult(new PagedResult<HrActionBatchListItemDto>(Batches, 1, 20, Batches.Count)); }
        public Task<HrActionBatchDetailDto?> GetBatchDetailAsync(Guid batchId, CancellationToken ct = default)
            => Task.FromResult<HrActionBatchDetailDto?>(null);
    }

    private (HrActionService Service, HrActionBulkService Bulk) Services(ShdOneErpDbContext context)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(() => _userId);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, Guid? le, Guid? _, Guid? _, CancellationToken _) => le.HasValue && _grants.Contains((code, le.Value)));
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => _grants.Any(g => g.Code == code));
        permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(false);
        var service = new HrActionService(context, user.Object, permissions.Object, new AssignmentCatalogResolver(context), _read);
        return (service, new HrActionBulkService(context, user.Object, permissions.Object, service, _read));
    }

    private sealed class World
    {
        public ShdOneErpDbContext Context = null!;
        public OrgUnit Sales = null!, Marketing = null!, ClosedUnit = null!, OtherLeUnit = null!;
        public OrgUnitPosition SalesStaff = null!, SalesHead = null!, MarketingStaff = null!, ClosedStaff = null!, OtherLeStaff = null!;
        public Employee Employee = null!, Employee2 = null!;
        public DecisionType Transfer = null!, Promote = null!, Appoint = null!, ChangeManager = null!, ChangeCompensation = null!, Terminate = null!;
    }

    private static DecisionType Type(string action, string approval = ApprovalModes.ApplyImmediately)
        => new(null, action, action, null, 10, DecisionCategories.Movement, action,
            LegalDocumentModes.None, DecisionNumberModes.Hidden, null, approval, null, true, null, isSystem: true);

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

        var from = DateOnly.FromDateTime(HireDate.AddYears(-1));
        w.Sales = new OrgUnit(LegalEntityA, null, "SALES", "Phòng Tuyển sinh", null, "Department", effectiveFrom: from);
        w.Marketing = new OrgUnit(LegalEntityA, null, "MKT", "Phòng Marketing", null, "Department", effectiveFrom: from);
        w.ClosedUnit = new OrgUnit(LegalEntityA, null, "OLD", "Phòng cũ", null, "Department", status: "Inactive", effectiveFrom: from);
        w.OtherLeUnit = new OrgUnit(LegalEntityB, null, "B-SALES", "Phòng Tuyển sinh B", null, "Department", effectiveFrom: from);
        context.OrgUnits.AddRange(w.Sales, w.Marketing, w.ClosedUnit, w.OtherLeUnit);
        var head = new PositionType("DEPT_HEAD", "Trưởng phòng", null, 30, 3, true, true);
        var staff = new PositionType("STAFF", "Nhân viên", null, 90, 9, false, false);
        context.PositionTypes.AddRange(head, staff);
        w.SalesHead = new OrgUnitPosition(LegalEntityA, w.Sales.Id, head.Id, "HEAD", "Trưởng Phòng Tuyển sinh", null, 10, true, 1);
        w.SalesStaff = new OrgUnitPosition(LegalEntityA, w.Sales.Id, staff.Id, "STAFF", "Nhân viên Tuyển sinh", null, 90, false, null);
        w.MarketingStaff = new OrgUnitPosition(LegalEntityA, w.Marketing.Id, staff.Id, "MKT-STAFF", "Nhân viên Marketing", null, 90, false, null);
        w.ClosedStaff = new OrgUnitPosition(LegalEntityA, w.ClosedUnit.Id, staff.Id, "OLD-STAFF", "Nhân viên phòng cũ", null, 90, false, null);
        w.OtherLeStaff = new OrgUnitPosition(LegalEntityB, w.OtherLeUnit.Id, staff.Id, "B-STAFF", "Nhân viên B", null, 90, false, null);
        context.OrgUnitPositions.AddRange(w.SalesHead, w.SalesStaff, w.MarketingStaff, w.ClosedStaff, w.OtherLeStaff);

        w.Transfer = Type(HrSystemActions.Transfer);
        w.Promote = Type(HrSystemActions.Promote);
        w.Appoint = Type(HrSystemActions.Appoint);
        w.ChangeManager = Type(HrSystemActions.ChangeManager);
        w.ChangeCompensation = Type(HrSystemActions.ChangeCompensation);
        w.Terminate = Type(HrSystemActions.Terminate);
        context.DecisionTypes.AddRange(w.Transfer, w.Promote, w.Appoint, w.ChangeManager, w.ChangeCompensation, w.Terminate);
        await context.SaveChangesAsync();

        w.Employee = await OnboardAsync(context, w, "NV001", "An");
        w.Employee2 = await OnboardAsync(context, w, "NV002", "Bình");
        context.ChangeTracker.Clear();
        return w;
    }

    private static async Task<Employee> OnboardAsync(ShdOneErpDbContext context, World w, string code, string firstName)
    {
        var onboard = await HrmTestServices.CreateEmployeeWriteService(context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = code, FirstName = firstName, LastName = "Nguyễn", LegalEntityId = LegalEntityA,
                OrgUnitId = w.Sales.Id, OrgUnitPositionId = w.SalesStaff.Id, JoinedDate = HireDate, Status = "Active"
            },
            Contract = new CreateEmploymentContractRequest
            {
                ContractNumber = "HD-" + code, ContractType = "DefinitePeriod", SignDate = HireDate, EffectiveFrom = HireDate, EffectiveTo = HireDate.AddMonths(12)
            },
            Compensation = new CreateCompensationPackageRequest
            {
                PackageName = "Gói ban đầu", EffectiveFrom = HireDate,
                Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương cơ bản", Amount = 12_000_000 } }
            }
        }, Guid.NewGuid());
        onboard.Success.Should().BeTrue(onboard.Message);
        return context.Employees.Single(e => e.Id == onboard.Data);
    }

    private static BulkHrActionPreviewRequest Request(DecisionType type, BulkHrActionDefaultChanges defaults, params Guid[] employees) => new()
    {
        DecisionTypeId = type.Id,
        EffectiveDate = Today.AddDays(5),
        Defaults = defaults,
        Rows = employees.Select(e => new BulkHrActionRowInput { EmployeeId = e }).ToList()
    };

    // ================================================================== §1 Kịch bản

    [Fact]
    public void Catalog_ListsBulkScenarios_WithSpecFieldStates()
    {
        var all = BulkScenarioCatalog.GetAll();
        all.Select(s => s.SystemAction).Should().BeEquivalentTo(new[]
        {
            "TRANSFER", "PROMOTE", "DEMOTE", "APPOINT", "DISMISS_POSITION", "CHANGE_GRADE", "CHANGE_MANAGER",
            "RELOCATE", "CHANGE_COMPENSATION", "CONFIRM_PROBATION", "RENEW_CONTRACT"
        });
        var transfer = all.Single(s => s.SystemAction == "TRANSFER");
        transfer.Label.Should().Be("Điều chuyển đơn vị");
        transfer.Fields.Should().HaveCount(9);
        transfer.Fields["orgUnit"].Should().Be("required");
        transfer.Fields["position"].Should().Be("required");
        transfer.Fields["job"].Should().Be("optional");
        transfer.Fields["contract"].Should().Be("hidden");
        transfer.LegalNotes.Should().OnlyContain(n => n.Contains("Chờ pháp chế xác nhận"));
        all.Single(s => s.SystemAction == "RENEW_CONTRACT").Fields["contract"].Should().Be("required");
        // Lệch spec có chủ đích: code bắt buộc HĐ mới khi hết thử việc.
        all.Single(s => s.SystemAction == "CONFIRM_PROBATION").Fields["contract"].Should().Be("required");

        BulkScenarioCatalog.IsSupported(HrSystemActions.Terminate).Should().BeFalse();
        BulkScenarioCatalog.IsSupported(HrSystemActions.ConcurrentAssign).Should().BeFalse();
        BulkScenarioCatalog.UnsupportedReason(HrSystemActions.Terminate, "Nghỉ việc").Should().Contain("màn \"Nghỉ việc\"");
    }

    [Fact]
    public void Catalog_ReturnsCopies()
    {
        BulkScenarioCatalog.GetAll()[0].Fields["orgUnit"] = "hidden";
        BulkScenarioCatalog.Find("TRANSFER")!.Fields["orgUnit"].Should().Be("required");
    }

    [Fact]
    public void Validate_HiddenFieldWithValue_IsFieldNotAllowed()
    {
        var v = BulkScenarioCatalog.Validate(HrSystemActions.ChangeManager,
            new HrActionChanges { ReportingManagerEmployeeId = Guid.NewGuid(), Compensation = new CompensationInput { BaseSalary = 1 } });
        v!.Code.Should().Be("FIELD_NOT_ALLOWED");
        v.Message.Should().Contain("Lương");
    }

    [Fact]
    public void Validate_RequiredFieldMissing_IsRequiredFieldMissing()
    {
        var v = BulkScenarioCatalog.Validate(HrSystemActions.Transfer, new HrActionChanges { OrgUnitId = Guid.NewGuid() });
        v!.Code.Should().Be("REQUIRED_FIELD_MISSING");
        v.Message.Should().Contain("Chức vụ");
        BulkScenarioCatalog.Validate(HrSystemActions.Transfer,
            new HrActionChanges { OrgUnitId = Guid.NewGuid(), OrgUnitPositionId = Guid.NewGuid() }).Should().BeNull();
    }

    [Fact]
    public void Validate_NewContractLegalMode_MakesContractRequired()
    {
        var changes = new HrActionChanges { OrgUnitPositionId = Guid.NewGuid(), GradeId = Guid.NewGuid() };
        BulkScenarioCatalog.Validate(HrSystemActions.Promote, changes).Should().BeNull();
        BulkScenarioCatalog.Validate(HrSystemActions.Promote, changes, LegalDocumentModes.NewContract)!.Code.Should().Be("REQUIRED_FIELD_MISSING");
        changes.Contract = new NewContractInput { ContractType = "FIXED_TERM" };
        BulkScenarioCatalog.Validate(HrSystemActions.Promote, changes, LegalDocumentModes.NewContract).Should().BeNull();
    }

    [Fact]
    public async Task Preview_HiddenFieldInDefaults_IsBlockedFieldNotAllowed()
    {
        var w = await CreateWorldAsync();
        var res = await Services(w.Context).Bulk.PreviewAsync(Request(w.Appoint,
            new BulkHrActionDefaultChanges { OrgUnitPositionId = w.SalesHead.Id, BranchId = Guid.NewGuid() }, w.Employee.Id));
        res.Success.Should().BeTrue(res.Message);
        res.Data!.Items.Single().BlockingCode.Should().Be("FIELD_NOT_ALLOWED");
    }

    [Fact]
    public async Task Preview_RequiredFieldMissingAfterMerge_IsBlocked_ButRowOverrideSatisfiesIt()
    {
        var w = await CreateWorldAsync();
        var req = Request(w.Transfer, new BulkHrActionDefaultChanges { OrgUnitId = w.Marketing.Id }, w.Employee.Id, w.Employee2.Id);
        req.Rows[1].Overrides = new HrActionChanges { OrgUnitPositionId = w.MarketingStaff.Id };
        var res = await Services(w.Context).Bulk.PreviewAsync(req);
        res.Data!.Items[0].BlockingCode.Should().Be("REQUIRED_FIELD_MISSING");
        res.Data.Items[1].Severity.Should().NotBe("Blocked", res.Data.Items[1].BlockingMessage);
    }

    [Fact]
    public async Task PreviewAndCommit_UnsupportedSystemAction_ReturnsClearError()
    {
        var w = await CreateWorldAsync();
        var bulk = Services(w.Context).Bulk;
        var preview = await bulk.PreviewAsync(Request(w.Terminate, new(), w.Employee.Id));
        preview.ErrorCode.Should().Be("ACTION_NOT_SUPPORTED");
        preview.Message.Should().Contain("Nghỉ việc");

        var commit = await bulk.CreateBatchAsync(new BulkHrActionCommitRequest
        {
            DecisionTypeId = w.Terminate.Id, EffectiveDate = Today.AddDays(5),
            Rows = { new BulkHrActionRowInput { EmployeeId = w.Employee.Id } }
        });
        commit.ErrorCode.Should().Be("ACTION_NOT_SUPPORTED");
    }

    // ================================================================== §2 Kiểm tra bổ sung

    [Fact]
    public async Task Preview_OffboardingLastDayOnOrBeforeEffectiveDate_IsBlocked()
    {
        var w = await CreateWorldAsync();
        var employment = w.Context.Employments.Single(e => e.EmployeeId == w.Employee.Id);
        w.Context.OffboardingCases.Add(new OffboardingCase("NV-0001", LegalEntityA, w.Employee.Id, employment.Id, OffboardingChannels.HrDirect,
            Today, Today.AddDays(3), Guid.NewGuid(), null, true, false, null));
        await w.Context.SaveChangesAsync();

        var res = await Services(w.Context).Bulk.PreviewAsync(Request(w.Transfer,
            new BulkHrActionDefaultChanges { OrgUnitId = w.Marketing.Id, OrgUnitPositionId = w.MarketingStaff.Id }, w.Employee.Id));
        res.Data!.Items.Single().BlockingCode.Should().Be("OFFBOARDING_IN_PROGRESS");
    }

    [Fact]
    public async Task Preview_OffboardingLastDayAfterEffectiveDate_IsWarningWithCode()
    {
        var w = await CreateWorldAsync();
        var employment = w.Context.Employments.Single(e => e.EmployeeId == w.Employee.Id);
        w.Context.OffboardingCases.Add(new OffboardingCase("NV-0002", LegalEntityA, w.Employee.Id, employment.Id, OffboardingChannels.HrDirect,
            Today, Today.AddDays(30), Guid.NewGuid(), null, true, false, null));
        await w.Context.SaveChangesAsync();

        var res = await Services(w.Context).Bulk.PreviewAsync(Request(w.Transfer,
            new BulkHrActionDefaultChanges { OrgUnitId = w.Marketing.Id, OrgUnitPositionId = w.MarketingStaff.Id }, w.Employee.Id));
        var item = res.Data!.Items.Single();
        item.Severity.Should().Be("Warning", item.BlockingMessage);
        item.WarningCodes.Should().Contain("OFFBOARDING_PENDING");
        item.WarningCodes.Should().HaveSameCount(item.Warnings);
    }

    [Fact]
    public async Task Preview_TargetOrgUnitInactive_IsBlocked()
    {
        var w = await CreateWorldAsync();
        var res = await Services(w.Context).Bulk.PreviewAsync(Request(w.Transfer,
            new BulkHrActionDefaultChanges { OrgUnitId = w.ClosedUnit.Id, OrgUnitPositionId = w.ClosedStaff.Id }, w.Employee.Id));
        res.Data!.Items.Single().BlockingCode.Should().Be("TARGET_ORG_UNIT_INACTIVE");
    }

    [Fact]
    public async Task Preview_TargetOrgUnitOfOtherLegalEntity_IsBlocked()
    {
        var w = await CreateWorldAsync();
        var res = await Services(w.Context).Bulk.PreviewAsync(Request(w.Transfer,
            new BulkHrActionDefaultChanges { OrgUnitId = w.OtherLeUnit.Id, OrgUnitPositionId = w.OtherLeStaff.Id }, w.Employee.Id));
        res.Data!.Items.Single().BlockingCode.Should().Be("TARGET_ORG_UNIT_OTHER_LEGAL_ENTITY");
    }

    [Fact]
    public async Task Preview_PositionNotInTargetOrgUnit_IsBlocked()
    {
        var w = await CreateWorldAsync();
        var res = await Services(w.Context).Bulk.PreviewAsync(Request(w.Transfer,
            new BulkHrActionDefaultChanges { OrgUnitId = w.Marketing.Id, OrgUnitPositionId = w.SalesHead.Id }, w.Employee.Id));
        res.Data!.Items.Single().BlockingCode.Should().Be("POSITION_NOT_IN_ORG_UNIT");
    }

    [Fact]
    public async Task Preview_AppliedActionAfterEffectiveDate_IsFutureActionConflict()
    {
        var w = await CreateWorldAsync();
        var (service, bulk) = Services(w.Context);
        var created = await service.CreateAsync(w.Employee.Id, new CreateHrActionRequest
        {
            DecisionTypeId = w.Appoint.Id, EffectiveDate = Today.AddDays(10),
            Changes = new HrActionChanges { OrgUnitPositionId = w.SalesHead.Id }
        });
        created.Success.Should().BeTrue(created.Message);
        w.Context.ChangeTracker.Clear();

        var res = await bulk.PreviewAsync(Request(w.ChangeManager,
            new BulkHrActionDefaultChanges { ReportingManagerEmployeeId = w.Employee2.Id }, w.Employee.Id));
        res.Data!.Items.Single().BlockingCode.Should().Be("FUTURE_ACTION_CONFLICT");
    }

    [Fact]
    public async Task Preview_ManagerSwapInsideBatch_IsReportingCycle()
    {
        var w = await CreateWorldAsync();
        var req = Request(w.ChangeManager, new(), w.Employee.Id, w.Employee2.Id);
        req.Rows[0].Overrides = new HrActionChanges { ReportingManagerEmployeeId = w.Employee2.Id };
        req.Rows[1].Overrides = new HrActionChanges { ReportingManagerEmployeeId = w.Employee.Id };

        var res = await Services(w.Context).Bulk.PreviewAsync(req);
        res.Data!.Items.Should().OnlyContain(i => i.BlockingCode == "REPORTING_CYCLE");
        res.Data.BlockedCount.Should().Be(2);
    }

    [Fact]
    public async Task Preview_SingleManagerChange_WithoutCycle_IsNotBlocked()
    {
        var w = await CreateWorldAsync();
        var req = Request(w.ChangeManager, new BulkHrActionDefaultChanges { ReportingManagerEmployeeId = w.Employee2.Id }, w.Employee.Id);
        var res = await Services(w.Context).Bulk.PreviewAsync(req);
        res.Data!.Items.Single().Severity.Should().NotBe("Blocked", res.Data.Items.Single().BlockingMessage);
    }

    [Fact]
    public void ReportingGraph_DetectsChainCycle_AndToleratesExistingLoops()
    {
        var a = Guid.NewGuid(); var b = Guid.NewGuid(); var c = Guid.NewGuid(); var x = Guid.NewGuid(); var y = Guid.NewGuid();
        var graph = new Dictionary<Guid, Guid?> { [b] = c, [c] = a, [x] = y, [y] = x };
        BulkReportingGraph.CreatesCycle(a, b, graph).Should().BeTrue();
        BulkReportingGraph.CreatesCycle(a, x, graph).Should().BeFalse("vòng sẵn có không chứa nhân sự không được treo");
        BulkReportingGraph.CreatesCycle(a, a, graph).Should().BeTrue();
    }

    [Fact]
    public async Task Preview_TitleChangeWithoutAmendment_WarnsContractAmendmentRecommended()
    {
        var w = await CreateWorldAsync();
        var res = await Services(w.Context).Bulk.PreviewAsync(Request(w.Appoint,
            new BulkHrActionDefaultChanges { OrgUnitPositionId = w.SalesHead.Id }, w.Employee.Id));
        var item = res.Data!.Items.Single();
        item.Severity.Should().Be("Warning", item.BlockingMessage);
        var idx = item.WarningCodes.IndexOf("CONTRACT_AMENDMENT_RECOMMENDED");
        idx.Should().BeGreaterOrEqualTo(0);
        item.Warnings[idx].Should().Contain("chờ pháp chế xác nhận");
    }

    [Fact]
    public async Task Preview_SalaryDecrease_WarnsConsent()
    {
        var w = await CreateWorldAsync();
        var req = Request(w.ChangeCompensation, new(), w.Employee.Id);
        req.Rows[0].Overrides = new HrActionChanges { Compensation = new CompensationInput { BaseSalary = 10_000_000 } };
        var res = await Services(w.Context).Bulk.PreviewAsync(req);
        var item = res.Data!.Items.Single();
        item.Severity.Should().Be("Warning", item.BlockingMessage);
        var idx = item.WarningCodes.IndexOf("SALARY_DECREASE_CONSENT");
        idx.Should().BeGreaterOrEqualTo(0);
        item.Warnings[idx].Should().Contain("chờ pháp chế xác nhận");
    }

    // ================================================================== Giới hạn 500 dòng

    [Fact]
    public async Task PreviewAndCommit_MoreThan500ActiveRows_IsBulkTooManyRows()
    {
        var w = await CreateWorldAsync();
        var bulk = Services(w.Context).Bulk;
        var rows = Enumerable.Range(0, 501).Select(_ => new BulkHrActionRowInput { EmployeeId = Guid.NewGuid() }).ToList();

        (await bulk.PreviewAsync(new BulkHrActionPreviewRequest { DecisionTypeId = w.Transfer.Id, Rows = rows })).ErrorCode
            .Should().Be("BULK_TOO_MANY_ROWS");
        (await bulk.CreateBatchAsync(new BulkHrActionCommitRequest { DecisionTypeId = w.Transfer.Id, Rows = rows })).ErrorCode
            .Should().Be("BULK_TOO_MANY_ROWS");

        rows[0].Excluded = true; // 500 dòng không loại trừ → không vượt giới hạn
        (await bulk.PreviewAsync(new BulkHrActionPreviewRequest { DecisionTypeId = w.Transfer.Id, Rows = rows })).ErrorCode
            .Should().NotBe("BULK_TOO_MANY_ROWS");
    }

    [Fact]
    public async Task ExcelImport_MoreThan500Rows_IsBulkTooManyRows()
    {
        var w = await CreateWorldAsync();
        var csv = new StringBuilder("MaNV,GhiChu\n");
        for (var i = 0; i < 501; i++) csv.Append("NV").Append(i).Append(",x\n");
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes(csv.ToString()));
        var res = await Services(w.Context).Bulk.ParseExcelMatrixAsync(stream, "matrix.csv", (string?)null, CancellationToken.None);
        res.ErrorCode.Should().Be("BULK_TOO_MANY_ROWS");
    }

    // ================================================================== §4 Đợt chờ tôi duyệt

    private HrActionBatchListItemDto Batch(Guid? le, Guid? creator, int pending) => new()
    {
        Id = Guid.NewGuid(), BatchCode = "LD-1", LegalEntityId = le, CreatedByUserId = creator, PendingCount = pending, Status = "Submitted", CanApprove = true
    };

    [Fact]
    public async Task GetBatches_AwaitingMyApprovalWithoutStatus_DefaultsToSubmitted()
    {
        var w = await CreateWorldAsync();
        var res = await Services(w.Context).Bulk.GetBatchesPagedAsync(new HrActionBatchQuery { AwaitingMyApproval = true });
        res.Success.Should().BeTrue(res.Message);
        _read.LastBatchQuery!.AwaitingMyApproval.Should().BeTrue();
        _read.LastBatchQuery.Status.Should().Be("Submitted");
    }

    [Fact]
    public async Task GetBatches_CanApprove_RequiresApprovePermissionAtLegalEntity_AndNotCreator()
    {
        var w = await CreateWorldAsync();
        var other = Guid.NewGuid();
        var approvable = Batch(LegalEntityA, other, 2);
        var own = Batch(LegalEntityA, _userId, 2);
        var otherLe = Batch(LegalEntityB, other, 2);
        var nothingPending = Batch(LegalEntityA, other, 0);
        _read.Batches.AddRange(new[] { approvable, own, otherLe, nothingPending });
        _grants.Add((Approve, LegalEntityA));

        var res = await Services(w.Context).Bulk.GetBatchesPagedAsync(new HrActionBatchQuery { Status = "Submitted", AwaitingMyApproval = true });
        res.Success.Should().BeTrue(res.Message);
        approvable.CanApprove.Should().BeTrue();
        own.CanApprove.Should().BeFalse("người lập không tự duyệt");
        otherLe.CanApprove.Should().BeFalse("không có hrm.action.approve tại pháp nhân B");
        nothingPending.CanApprove.Should().BeFalse();
    }
}
