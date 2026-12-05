using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Services;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Lỗi tìm ra ở đợt kiểm thử HRM 17/11/2026 (docs/qa/HRM_TestCases_2026-11-17.xlsx):
/// BUG-01 chuyển chính thức có hiệu lực tương lai đổi trạng thái ngay; BUG-02 nghỉ việc ngày tương lai đổi trạng thái ngay;
/// BUG-03 nghỉ việc để lại quyết định tương lai "đã áp dụng"; BUG-04 tiếp nhận không kiểm tra định dạng CCCD.
/// </summary>
public class HrmQaFixes20261117Tests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private static readonly DateTime Today = DateTime.UtcNow.Date;
    private static readonly DateTime HireDate = Today.AddDays(-30);
    private static readonly DateTime ProbationEnd = Today.AddDays(29);
    private readonly Guid _userId = Guid.NewGuid();

    private sealed class World
    {
        public ShdOneErpDbContext Context = null!;
        public Guid EmployeeId;
        public Guid EmploymentId;
        public Dictionary<string, DecisionType> Types = new();
    }

    private sealed class NoRead : IHrActionReadService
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

    private HrActionService Actions(ShdOneErpDbContext context)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(_userId);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return new HrActionService(context, user.Object, permissions.Object, new AssignmentCatalogResolver(context), new NoRead());
    }

    private static DecisionType Type(string code, string action, string legal, string category)
        => new(null, code, code, null, 10, category, action, legal, DecisionNumberModes.Hidden, null, ApprovalModes.ApplyImmediately, 30, true, null, isSystem: true);

    private async Task<World> CreateProbationWorldAsync()
    {
        var w = new World();
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        w.Context = context;
        var le = new LegalEntity("SHDHCM", "SHD HCM", status: EntityStatus.Active);
        typeof(LegalEntity).GetProperty("Id")!.SetValue(le, LegalEntityA);
        context.LegalEntities.Add(le);
        context.HrmLegalEntitySettings.Add(new HrmLegalEntitySetting(LegalEntityA, false));
        var sales = new OrgUnit(LegalEntityA, null, "DEPT-SALES", "Phòng Tuyển sinh", null, "Department");
        context.OrgUnits.Add(sales);
        var staffType = new PositionType("STAFF", "Nhân viên", null, 90, 9, false, false);
        context.PositionTypes.Add(staffType);
        var staff = new OrgUnitPosition(LegalEntityA, sales.Id, staffType.Id, "STAFF", "Nhân viên Phòng Tuyển sinh", null, 90, false, null);
        context.OrgUnitPositions.Add(staff);
        context.ContractTypes.AddRange(
            new ContractType(null, "FIXED_TERM", "HĐLĐ xác định thời hạn", null, 10, ContractLegalCategories.LaborContract, false, true,
                null, 36, 1, null, true, "{LE}/{YYYY}/HĐLĐ-{SEQ:0000}"),
            new ContractType(null, "PROBATION", "Thỏa thuận thử việc", null, 1, ContractLegalCategories.ProbationAgreement, true, true,
                null, null, null, 60, true, "{LE}/{YYYY}/TTTV-{SEQ:0000}"));
        foreach (var t in new[]
                 {
                     Type("CONFIRM_PROBATION", HrSystemActions.ConfirmProbation, LegalDocumentModes.NewContract, DecisionCategories.Contract),
                     Type("CHANGE_MANAGER", HrSystemActions.ChangeManager, LegalDocumentModes.None, DecisionCategories.Movement),
                 })
        {
            w.Types[t.Code] = t;
            context.DecisionTypes.Add(t);
        }
        await context.SaveChangesAsync();

        var onboard = await HrmTestServices.CreateEmployeeWriteService(context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = "NV001", FirstName = "An", LastName = "Nguyễn Văn", LegalEntityId = LegalEntityA,
                OrgUnitId = sales.Id, OrgUnitPositionId = staff.Id, JoinedDate = HireDate, Status = EmploymentStatuses.Probation
            },
            Contract = new CreateEmploymentContractRequest
            {
                ContractNumber = "TV-001", ContractType = "PROBATION", SignDate = HireDate, EffectiveFrom = HireDate, EffectiveTo = ProbationEnd
            },
            Compensation = new CreateCompensationPackageRequest
            {
                PackageName = "Thử việc", EffectiveFrom = HireDate,
                Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương cơ bản", Amount = 10_000_000 } }
            }
        }, _userId);
        onboard.Success.Should().BeTrue(onboard.Message);
        w.EmployeeId = onboard.Data;
        w.EmploymentId = context.Employments.Single(m => m.EmployeeId == w.EmployeeId).Id;
        context.ChangeTracker.Clear();
        return w;
    }

    private Task<ShdOneErp.Application.Common.Models.Result<HrActionResultDto>> ConfirmAsync(World w, DateTime from) =>
        Actions(w.Context).CreateAsync(w.EmployeeId, new CreateHrActionRequest
        {
            DecisionTypeId = w.Types["CONFIRM_PROBATION"].Id,
            EffectiveDate = from,
            Changes = new HrActionChanges { Contract = new NewContractInput { ContractType = "FIXED_TERM", EffectiveTo = from.AddMonths(12).AddDays(-1) } }
        });

    private (string Employment, string Employee) Statuses(World w)
    {
        w.Context.ChangeTracker.Clear();
        return (w.Context.Employments.AsNoTracking().Single(m => m.Id == w.EmploymentId).Status,
            w.Context.Employees.AsNoTracking().Single(e => e.Id == w.EmployeeId).Status);
    }

    // ================================================================== BUG-01

    [Fact]
    public async Task ConfirmProbation_FutureDate_StaysOnProbationUntilEffectiveDate_ThenJobConfirms()
    {
        var w = await CreateProbationWorldAsync();
        var from = ProbationEnd.AddDays(1);

        var confirm = await ConfirmAsync(w, from);
        confirm.Success.Should().BeTrue(confirm.Message);
        Statuses(w).Should().Be((EmploymentStatuses.Probation, EmploymentStatuses.Probation), "chưa đến ngày chuyển chính thức");

        var again = await ConfirmAsync(w, from.AddDays(5));
        again.ErrorCode.Should().Be("PROBATION_CONFIRM_SCHEDULED", "đã có quyết định chuyển chính thức chờ đến ngày");

        var job = new HrmScheduledStatusService(w.Context);
        (await job.ApplyDueAsync(from.AddDays(-1))).Should().Be(0);
        Statuses(w).Should().Be((EmploymentStatuses.Probation, EmploymentStatuses.Probation));

        (await job.ApplyDueAsync(from)).Should().Be(1);
        Statuses(w).Should().Be((EmploymentStatuses.Active, EmploymentStatuses.Active));
        (await job.ApplyDueAsync(from)).Should().Be(0, "chạy lại không đổi gì");
    }

    [Fact]
    public async Task ConfirmProbation_Cancelled_AfterJobApplied_RestoresProbation()
    {
        var w = await CreateProbationWorldAsync();
        var confirm = await ConfirmAsync(w, ProbationEnd.AddDays(1));
        confirm.Success.Should().BeTrue(confirm.Message);
        await new HrmScheduledStatusService(w.Context).ApplyDueAsync(ProbationEnd.AddDays(1));
        Statuses(w).Employment.Should().Be(EmploymentStatuses.Active);

        var cancel = await Actions(w.Context).CancelAsync(confirm.Data!.Id, new DecideHrActionRequest { Comment = "Nhập nhầm" });
        cancel.Success.Should().BeTrue(cancel.Message);
        Statuses(w).Should().Be((EmploymentStatuses.Probation, EmploymentStatuses.Probation), "bước trả lại luôn được ghi kể cả khi lúc lập chưa đổi trạng thái");
    }

    // ================================================================== BUG-02, BUG-03

    [Fact]
    public async Task Terminate_FutureLastDay_StaysEmployedUntilThen_VoidsLaterActions_BlocksActionsAfterEnd()
    {
        var w = await CreateProbationWorldAsync();
        var confirm = await ConfirmAsync(w, ProbationEnd.AddDays(1));
        confirm.Success.Should().BeTrue(confirm.Message);
        w.Context.ChangeTracker.Clear();
        var newContractId = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.HrActionId == confirm.Data!.Id).Id;

        var lastDay = Today.AddDays(10);
        var service = HrmTestServices.CreateEmployeeWriteService(w.Context, actions: Actions(w.Context));
        var result = await service.TerminateEmploymentAsync(w.EmployeeId, new TerminateEmploymentRequest { EndDate = lastDay, Reason = "Nghỉ theo nguyện vọng" }, _userId);
        result.Success.Should().BeTrue(result.Message);
        result.Message.Should().Contain("1 quyết định");

        w.Context.ChangeTracker.Clear();
        // BUG-02: vẫn đang làm việc đến hết ngày làm việc cuối
        Statuses(w).Should().Be((EmploymentStatuses.Probation, EmploymentStatuses.Probation));
        var employment = w.Context.Employments.AsNoTracking().Single(m => m.Id == w.EmploymentId);
        employment.EndDate.Should().Be(lastDay);
        var assignment = w.Context.WorkAssignments.AsNoTracking().Single(a => a.EmploymentId == w.EmploymentId);
        assignment.EffectiveTo.Should().Be(lastDay);
        assignment.IsPrimary.Should().BeTrue("tra cứu theo ngày vẫn thấy vị trí đến hết ngày làm việc cuối");

        // BUG-03: quyết định có hiệu lực sau ngày nghỉ bị hủy cùng HĐ nó tạo
        w.Context.HrActions.AsNoTracking().Single(a => a.Id == confirm.Data!.Id).Status.Should().Be(HrActionStatuses.Reverted);
        w.Context.EmploymentContracts.AsNoTracking().Single(c => c.Id == newContractId).Status.Should().Be(ContractStatuses.Cancelled);

        var after = await Actions(w.Context).CreateAsync(w.EmployeeId, new CreateHrActionRequest
        {
            DecisionTypeId = w.Types["CHANGE_MANAGER"].Id, EffectiveDate = lastDay.AddDays(5),
            Changes = new HrActionChanges { ReportingManagerEmployeeId = Guid.NewGuid() }
        });
        after.ErrorCode.Should().Be("EFFECTIVE_AFTER_END");

        // Qua ngày làm việc cuối → job nền chấm dứt
        await new HrmScheduledStatusService(w.Context).ApplyDueAsync(lastDay);
        Statuses(w).Employment.Should().Be(EmploymentStatuses.Probation, "ngày làm việc cuối vẫn còn làm");
        await new HrmScheduledStatusService(w.Context).ApplyDueAsync(lastDay.AddDays(1));
        Statuses(w).Should().Be((EmploymentStatuses.Terminated, "Resigned"));
    }

    [Fact]
    public async Task Terminate_PastLastDay_EndsImmediately()
    {
        var w = await CreateProbationWorldAsync();
        var service = HrmTestServices.CreateEmployeeWriteService(w.Context, actions: Actions(w.Context));
        var result = await service.TerminateEmploymentAsync(w.EmployeeId, new TerminateEmploymentRequest { EndDate = Today.AddDays(-1), Reason = "Nghỉ" }, _userId);
        result.Success.Should().BeTrue(result.Message);
        Statuses(w).Should().Be((EmploymentStatuses.Terminated, "Resigned"));
    }

    // ================================================================== BUG-04

    [Theory]
    [InlineData("12345", false)]
    [InlineData("0790950012345", false)]
    [InlineData("07909500123A", false)]
    [InlineData("079095001234", true)]
    [InlineData("123456789", true)]
    public async Task Onboard_ValidatesCitizenIdFormat(string citizenId, bool ok)
    {
        var w = await CreateProbationWorldAsync();
        var result = await HrmTestServices.CreateEmployeeWriteService(w.Context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = "NV002", FirstName = "Bình", LastName = "Trần", LegalEntityId = LegalEntityA, CitizenId = citizenId,
                Department = "Phòng Tuyển sinh", JobTitle = "Chuyên viên",
                JoinedDate = Today, Status = EmploymentStatuses.Probation
            }
        }, _userId);
        if (ok) result.Success.Should().BeTrue(result.Message);
        else result.Message.Should().Contain("12 chữ số");
    }
}
