using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// HRM-EMP-001 E3 — pháp lý: khoản lương / phụ cấp (cố định, %), lương đóng BHXH (DEC-EMP-08), gói lương gắn HĐ / phụ lục,
/// số HĐ tự sinh, vòng đời HĐ giản lược, cảnh báo theo loại HĐ, phụ lục trực tiếp, MST / BHXH / ngân hàng, việc cần làm.
/// </summary>
public class HrmEmployeeRecordE3Tests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private static readonly DateTime Today = DateTime.UtcNow.Date;
    private static readonly DateTime HireDate = Today.AddDays(-60);

    private readonly Guid _creator = Guid.NewGuid();
    private Guid _currentUserId;
    private readonly HashSet<string> _denied = new();

    public HrmEmployeeRecordE3Tests()
    {
        _currentUserId = _creator;
    }

    // ================================================================== Phép tính & quy tắc thuần

    [Fact]
    public void CompensationMath_PercentRoundsToDong_InsuranceSumsInsurableOnly_EligibilityByAuthorityLevel()
    {
        CompensationMath.PercentAmount(12_345_678, 5).Should().Be(617_284);
        CompensationMath.InsuranceSalary(new[] { (10_000_000m, true), (1_000_000m, true), (730_000m, false) }).Should().Be(11_000_000);
        CompensationMath.IsEligible(6, 3).Should().BeTrue("Trưởng phòng (3) cao hơn Trưởng nhóm (6)");
        CompensationMath.IsEligible(6, 9).Should().BeFalse("Nhân viên (9) thấp hơn Trưởng nhóm (6)");
        CompensationMath.IsEligible(null, 9).Should().BeTrue();
    }

    [Fact]
    public void ContractLifecycle_ShowsThreeUserStates_AndCountsTerm()
    {
        ContractLifecycle.DisplayStatus(ContractStatuses.Draft, Today, null, Today).Should().Be(ContractLifecycle.Unsigned);
        ContractLifecycle.DisplayStatus(ContractStatuses.Signed, Today.AddDays(-10), Today.AddDays(5), Today).Should().Be(ContractLifecycle.InEffect);
        ContractLifecycle.DisplayStatus(ContractStatuses.Signed, Today.AddDays(3), null, Today).Should().Be(ContractLifecycle.Upcoming);
        ContractLifecycle.DisplayStatus(ContractStatuses.Signed, Today.AddDays(-90), Today.AddDays(-1), Today).Should().Be(ContractLifecycle.Ended,
            "HĐ đã qua ngày hết hạn là hết hiệu lực dù trạng thái hệ thống chưa đổi");
        ContractLifecycle.DisplayStatus(ContractStatuses.Terminated, Today.AddDays(-90), Today.AddDays(30), Today).Should().Be(ContractLifecycle.Ended);
        ContractLifecycle.DaysRemaining(Today.AddDays(45), Today).Should().Be(45);

        var from = new DateTime(2026, 5, 1);
        ContractLifecycle.TermMonths(from, new DateTime(2027, 4, 30)).Should().Be(12);
        ContractLifecycle.ExceedsMonths(from, new DateTime(2027, 4, 30), 12).Should().BeFalse();
        ContractLifecycle.ExceedsMonths(from, new DateTime(2027, 5, 1), 12).Should().BeTrue();
    }

    [Fact]
    public void ContractTypeRules_OnlyWarn_ForTermRenewalsAndProbationDays()
    {
        var fixedTerm = new ContractType(null, "FIXED_TERM", "HĐLĐ xác định thời hạn", null, 10, ContractLegalCategories.LaborContract,
            false, true, 12, 36, 1, null, true, null);
        var probation = new ContractType(null, "PROBATION", "Thử việc", null, 1, ContractLegalCategories.ProbationAgreement,
            true, true, null, null, null, 60, true, null);
        var from = new DateTime(2026, 1, 1);

        ContractTypeRules.Warnings(fixedTerm, from, from.AddMonths(12).AddDays(-1), 0).Should().BeEmpty();
        ContractTypeRules.Warnings(fixedTerm, from, from.AddMonths(40), 0).Should().ContainSingle(w => w.Contains("vượt mức tối đa 36 tháng"));
        ContractTypeRules.Warnings(fixedTerm, from, from.AddMonths(6), 0).Should().ContainSingle(w => w.Contains("tối thiểu 12 tháng"));
        ContractTypeRules.Warnings(fixedTerm, from, from.AddMonths(12).AddDays(-1), 2).Should().ContainSingle(w => w.Contains("lần thứ 3"));
        ContractTypeRules.Warnings(fixedTerm, from, null, 0).Should().ContainSingle(w => w.Contains("chưa có ngày kết thúc"));
        ContractTypeRules.Warnings(probation, from, from.AddDays(69), 0).Should().ContainSingle(w => w.Contains("70 ngày"));
        ContractTypeRules.NormalizeCode("DefinitePeriod").Should().Be("FIXED_TERM");
        ContractTypeRules.NormalizeCode("Probation").Should().Be("PROBATION");
    }

    [Fact]
    public void Employee_LegalIdentifiers_ValidateFormat()
    {
        var e = new Employee("NV1", Guid.NewGuid(), null, LegalEntityA, null, null, "Phòng A", "Nhân viên", "Other", "FullTime",
            null, Today, "Active", false, 0, false, null);
        e.SetLegalIdentifiers("0123456789-001", "0123456789", "Vietcombank", "0011 0022 33", "nguyễn văn an");
        e.TaxCode.Should().Be("0123456789-001");
        e.BankAccountNumber.Should().Be("0011002233");
        e.BankAccountHolder.Should().Be("NGUYỄN VĂN AN");

        FluentActions.Invoking(() => e.SetLegalIdentifiers("12345", null, null, null, null))
            .Should().Throw<BusinessRuleViolationException>().Where(x => x.Code == "INVALID_TAX_CODE");
        FluentActions.Invoking(() => e.SetLegalIdentifiers(null, "12", null, null, null))
            .Should().Throw<BusinessRuleViolationException>().Where(x => x.Code == "INVALID_SOCIAL_INSURANCE_NUMBER");
        FluentActions.Invoking(() => e.SetLegalIdentifiers(null, null, null, "123456", null))
            .Should().Throw<BusinessRuleViolationException>().Where(x => x.Code == "BANK_NAME_REQUIRED");
    }

    [Fact]
    public void PayComponentType_BaseSalaryMustBeFixed_PercentKeepsOnlyPercent()
    {
        FluentActions.Invoking(() => new PayComponentType(null, "BASE", "Lương", null, 1, PayComponentCategories.BaseSalary,
                PayCalculationMethods.PercentOfBase, null, 10, true, true, null, PayFrequencies.Monthly, null))
            .Should().Throw<BusinessRuleViolationException>().Where(x => x.Code == "INVALID_PAY_METHOD");
        var pct = new PayComponentType(null, "PC_TN", "Thâm niên", null, 1, PayComponentCategories.Allowance,
            PayCalculationMethods.PercentOfBase, 500_000, 5, true, false, 100_000, PayFrequencies.Monthly, null);
        pct.DefaultAmount.Should().BeNull();
        pct.DefaultPercent.Should().Be(5);
        pct.TaxExemptAmount.Should().BeNull("khoản không chịu thuế thì không có mức miễn thuế");
    }

    // ================================================================== Thế giới thử nghiệm

    private sealed class World
    {
        public ShdOneErpDbContext Context = null!;
        public OrgUnit Sales = null!;
        public OrgUnitPosition Staff = null!, Head = null!;
        public PositionType TeamLead = null!;
        public PayComponentType Base = null!, Responsibility = null!, Seniority = null!, Lunch = null!;
        public ContractAmendmentType WorkingTime = null!, SalaryAdjust = null!;
        public Employee Employee = null!;
        public Employment Employment = null!;
        public Dictionary<string, DecisionType> Types = new();
    }

    private (Mock<ICurrentUser> User, Mock<IPermissionResolver> Permissions) Auth()
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(() => _currentUserId);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => !_denied.Contains(code));
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => !_denied.Contains(code));
        return (user, permissions);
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
        var (user, permissions) = Auth();
        return new HrActionService(context, user.Object, permissions.Object, new AssignmentCatalogResolver(context), new NoRead());
    }

    private HrmLegalService Legal(ShdOneErpDbContext context, IHrmLegalReadService? read = null, IHrActionService? actions = null)
    {
        var (user, permissions) = Auth();
        return new HrmLegalService(context, user.Object, permissions.Object, read ?? Mock.Of<IHrmLegalReadService>(),
            Mock.Of<IDocumentStorageService>(), actions ?? Actions(context));
    }

    private static DecisionType Type(string code, string action, string legal, string number = DecisionNumberModes.Optional, string category = DecisionCategories.Movement)
        => new(null, code, code, null, 10, category, action, legal, number, null, ApprovalModes.ApplyImmediately, 30, true, null, isSystem: true);

    private async Task<World> CreateWorldAsync(bool requireAmendment = true)
    {
        var w = new World();
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        w.Context = context;
        var le = new LegalEntity("SHDHCM", "SHD HCM", status: EntityStatus.Active);
        typeof(LegalEntity).GetProperty("Id")!.SetValue(le, LegalEntityA);
        context.LegalEntities.Add(le);
        if (!requireAmendment) context.HrmLegalEntitySettings.Add(new HrmLegalEntitySetting(LegalEntityA, false));

        w.Sales = new OrgUnit(LegalEntityA, null, "DEPT-SALES", "Phòng Tuyển sinh", null, "Department");
        context.OrgUnits.Add(w.Sales);
        w.TeamLead = new PositionType("TEAM_LEAD", "Trưởng nhóm", null, 60, 6, true, false);
        var staff = new PositionType("STAFF", "Nhân viên", null, 90, 9, false, false);
        var head = new PositionType("DEPT_HEAD", "Trưởng phòng", null, 30, 3, true, true);
        context.PositionTypes.AddRange(w.TeamLead, staff, head);
        w.Staff = new OrgUnitPosition(LegalEntityA, w.Sales.Id, staff.Id, "STAFF", "Nhân viên Phòng Tuyển sinh", null, 90, false, null);
        w.Head = new OrgUnitPosition(LegalEntityA, w.Sales.Id, head.Id, "HEAD", "Trưởng Phòng Tuyển sinh", null, 10, true, 1);
        context.OrgUnitPositions.AddRange(w.Staff, w.Head);

        w.Base = new PayComponentType(null, "BASE_SALARY", "Lương cơ bản", null, 10, PayComponentCategories.BaseSalary, PayCalculationMethods.Fixed,
            null, null, true, true, null, PayFrequencies.Monthly, null, isSystem: true);
        w.Responsibility = new PayComponentType(null, "PC_TRACH_NHIEM", "Phụ cấp trách nhiệm", null, 30, PayComponentCategories.Allowance,
            PayCalculationMethods.Fixed, null, null, true, true, null, PayFrequencies.Monthly, w.TeamLead.Id);
        w.Seniority = new PayComponentType(null, "PC_THAM_NIEN", "Phụ cấp thâm niên", null, 40, PayComponentCategories.Allowance,
            PayCalculationMethods.PercentOfBase, null, 5, true, true, null, PayFrequencies.Monthly, null);
        w.Lunch = new PayComponentType(null, "PC_AN_TRUA", "Phụ cấp ăn trưa", null, 50, PayComponentCategories.Allowance,
            PayCalculationMethods.Fixed, 730_000, null, false, true, null, PayFrequencies.Monthly, null);
        context.PayComponentTypes.AddRange(w.Base, w.Responsibility, w.Seniority, w.Lunch);

        context.ContractTypes.AddRange(
            new ContractType(null, "FIXED_TERM", "HĐLĐ xác định thời hạn", null, 10, ContractLegalCategories.LaborContract, false, true,
                null, 36, 1, null, true, "{LE}/{YYYY}/HĐLĐ-{SEQ:0000}"),
            new ContractType(null, "PROBATION", "Thỏa thuận thử việc", null, 1, ContractLegalCategories.ProbationAgreement, true, true,
                null, null, null, 60, true, "{LE}/{YYYY}/TTTV-{SEQ:0000}"));
        w.WorkingTime = new ContractAmendmentType(null, "WORKING_TIME", "Thay đổi thời giờ làm việc", null, 50, false, false);
        w.SalaryAdjust = new ContractAmendmentType(null, "SALARY_ADJUST", "Điều chỉnh lương / phụ cấp", null, 10, true, false);
        context.ContractAmendmentTypes.AddRange(w.WorkingTime, w.SalaryAdjust);

        foreach (var t in new[]
                 {
                     Type("CHANGE_COMPENSATION", HrSystemActions.ChangeCompensation, LegalDocumentModes.None, category: DecisionCategories.Compensation),
                     Type("RENEW_CONTRACT", HrSystemActions.RenewContract, LegalDocumentModes.NewContract, DecisionNumberModes.Hidden, DecisionCategories.Contract),
                     Type("PROMOTE", HrSystemActions.Promote, LegalDocumentModes.Amendment),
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
                OrgUnitId = w.Sales.Id, OrgUnitPositionId = w.Staff.Id, JoinedDate = HireDate, Status = "Active"
            },
            Contract = new CreateEmploymentContractRequest
            {
                ContractNumber = "HD-001", ContractType = "FIXED_TERM", SignDate = HireDate, EffectiveFrom = HireDate, EffectiveTo = HireDate.AddMonths(12).AddDays(-1)
            },
            Compensation = new CreateCompensationPackageRequest
            {
                PackageName = "Gói ban đầu", EffectiveFrom = HireDate,
                Components =
                {
                    new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương cơ bản", Amount = 10_000_000 },
                    new CreateCompensationComponentItem { ComponentType = "Allowance", PayComponentTypeId = w.Seniority.Id },
                    new CreateCompensationComponentItem { ComponentType = "Allowance", PayComponentTypeId = w.Lunch.Id, Amount = 730_000 },
                }
            }
        }, _creator);
        onboard.Success.Should().BeTrue(onboard.Message);
        w.Employee = context.Employees.Single(e => e.Id == onboard.Data);
        w.Employment = context.Employments.Single(m => m.EmployeeId == w.Employee.Id);
        context.ChangeTracker.Clear();
        return w;
    }

    private static CreateHrActionRequest Request(DecisionType type, DateTime date, HrActionChanges changes)
        => new() { DecisionTypeId = type.Id, EffectiveDate = date, Changes = changes };

    private static CompensationPackage Package(World w, DateTime from) => w.Context.CompensationPackages.AsNoTracking().Include(p => p.Components)
        .Single(p => p.EmployeeId == w.Employee.Id && p.EffectiveFrom == from && p.Status != "Cancelled");

    // ================================================================== Gói lương theo danh mục

    [Fact]
    public async Task Onboarding_CatalogComponents_ConvertPercent_ComputeInsuranceSalary_LinkContract()
    {
        var w = await CreateWorldAsync();
        var package = Package(w, HireDate);

        package.Components.Should().HaveCount(3);
        var seniority = package.Components.Single(c => c.PayComponentTypeId == w.Seniority.Id);
        seniority.Amount.Should().Be(500_000, "5% của 10.000.000");
        seniority.CalculationMethod.Should().Be(PayCalculationMethods.PercentOfBase);
        seniority.Percent.Should().Be(5);
        package.Components.Single(c => c.ComponentType == "BaseSalary").PayComponentTypeId.Should().Be(w.Base.Id);
        package.InsuranceSalary.Should().Be(10_500_000, "lương cơ bản + thâm niên có cờ BHXH; ăn trưa không tính");
        package.InsuranceSalaryOverridden.Should().BeFalse();
        var contract = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.EmployeeId == w.Employee.Id);
        package.SourceContractId.Should().Be(contract.Id, "gói lương tiếp nhận có văn bản nguồn là HĐ ký cùng lúc");
    }

    [Fact]
    public async Task ChangeCompensation_CreatesSalaryAmendment_AndLinksPackageToIt_OldPackageEndsDayBefore()
    {
        var w = await CreateWorldAsync();
        var result = await Actions(w.Context).CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_COMPENSATION"], Today, new HrActionChanges
        {
            Compensation = new CompensationInput
            {
                BaseSalary = 12_000_000,
                Allowances = { new AllowanceInput { PayComponentTypeId = w.Seniority.Id, Percent = 10 }, new AllowanceInput { PayComponentTypeId = w.Lunch.Id, Amount = 730_000 } }
            }
        }));

        result.Success.Should().BeTrue(result.Message);
        w.Context.ChangeTracker.Clear();
        var amendment = w.Context.ContractAmendments.AsNoTracking().Single(a => a.HrActionId == result.Data!.Id);
        amendment.AmendmentNumber.Should().Be("PL01");
        amendment.AmendmentTypeId.Should().Be(w.SalaryAdjust.Id, "phụ lục tự lập mang loại \"Điều chỉnh lương\"");
        var package = Package(w, Today);
        package.SourceAmendmentId.Should().Be(amendment.Id);
        package.SourceContractId.Should().Be(amendment.ContractId);
        package.InsuranceSalary.Should().Be(13_200_000);
        Package(w, HireDate).EffectiveTo.Should().Be(Today.AddDays(-1));
        result.Data!.Summary.Should().Contain("lương đóng BHXH 13.200.000");
    }

    [Fact]
    public async Task FutureDatedRaise_KeepsCurrentSalaryVisibleUntilItStarts()
    {
        var w = await CreateWorldAsync();
        var service = Actions(w.Context);
        var result = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_COMPENSATION"], Today.AddDays(10), new HrActionChanges
        {
            Compensation = new CompensationInput { BaseSalary = 13_000_000 }
        }));
        result.Success.Should().BeTrue(result.Message);
        w.Context.ChangeTracker.Clear();

        // Gói cũ đã có ngày kết thúc (Inactive) nhưng vẫn là mức lương hôm nay
        var context = await service.GetContextAsync(w.Employee.Id, null);
        context.Data!.Current.BaseSalary.Should().Be(10_000_000, "mức lương mới chỉ áp dụng từ ngày hiệu lực");
        context.Data.Current.InsuranceSalary.Should().Be(10_500_000);
    }

    [Fact]
    public async Task InsuranceSalary_OverrideNeedsReason()
    {
        var w = await CreateWorldAsync();
        var service = Actions(w.Context);
        var noReason = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_COMPENSATION"], Today, new HrActionChanges
        {
            Compensation = new CompensationInput { BaseSalary = 12_000_000, InsuranceSalary = 8_000_000 }
        }));
        noReason.ErrorCode.Should().Be("INSURANCE_SALARY_REASON_REQUIRED");

        var ok = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_COMPENSATION"], Today, new HrActionChanges
        {
            Compensation = new CompensationInput { BaseSalary = 12_000_000, InsuranceSalary = 8_000_000, InsuranceSalaryReason = "Theo thang lương đăng ký" }
        }));
        ok.Success.Should().BeTrue(ok.Message);
        w.Context.ChangeTracker.Clear();
        var package = Package(w, Today);
        package.InsuranceSalary.Should().Be(8_000_000);
        package.InsuranceSalaryOverridden.Should().BeTrue();
        package.InsuranceSalaryReason.Should().Be("Theo thang lương đăng ký");
    }

    [Fact]
    public async Task AllowanceForHigherPosition_OnlyWarns_AndDuplicateOrInactiveIsRejected()
    {
        var w = await CreateWorldAsync();
        var service = Actions(w.Context);
        var dup = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_COMPENSATION"], Today, new HrActionChanges
        {
            Compensation = new CompensationInput
            {
                BaseSalary = 12_000_000,
                Allowances = { new AllowanceInput { PayComponentTypeId = w.Lunch.Id, Amount = 1 }, new AllowanceInput { PayComponentTypeId = w.Lunch.Id, Amount = 2 } }
            }
        }));
        dup.ErrorCode.Should().Be("DUPLICATE_PAY_COMPONENT");

        var warned = await service.CreateAsync(w.Employee.Id, Request(w.Types["CHANGE_COMPENSATION"], Today, new HrActionChanges
        {
            Compensation = new CompensationInput { BaseSalary = 12_000_000, Allowances = { new AllowanceInput { PayComponentTypeId = w.Responsibility.Id, Amount = 1_000_000 } } }
        }));
        warned.Success.Should().BeTrue(warned.Message);
        warned.Data!.Warnings.Should().ContainSingle(x => x.Contains("từ Trưởng nhóm trở lên"));
    }

    [Fact]
    public async Task DirectCompensation_WithSignedContract_NeedsSourceDocument_UnlessLegalEntityDisablesRule()
    {
        var w = await CreateWorldAsync();
        var request = new CreateCompensationPackageRequest
        {
            PackageName = "Tăng lương", EffectiveFrom = Today,
            Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương", Amount = 11_000_000 } }
        };
        var blocked = await HrmTestServices.CreateEmployeeWriteService(w.Context).CreateCompensationPackageAsync(w.Employee.Id, request, _creator);
        blocked.ErrorCode.Should().Be("SOURCE_DOCUMENT_REQUIRED");

        var relaxed = await CreateWorldAsync(requireAmendment: false);
        var ok = await HrmTestServices.CreateEmployeeWriteService(relaxed.Context).CreateCompensationPackageAsync(relaxed.Employee.Id, request, _creator);
        ok.Success.Should().BeTrue(ok.Message);
        relaxed.Context.ChangeTracker.Clear();
        Package(relaxed, HireDate).EffectiveTo.Should().Be(Today.AddDays(-1), "gói cũ kết thúc vào ngày hôm trước");
    }

    // ================================================================== Ký tiếp HĐ: số tự sinh, chưa ký, cảnh báo

    [Fact]
    public async Task RenewContract_AutoNumbersFromTypePattern_CanBeUnsigned_WarnsOnTerm()
    {
        var w = await CreateWorldAsync();
        var from = HireDate.AddMonths(12);
        var result = await Actions(w.Context).CreateAsync(w.Employee.Id, Request(w.Types["RENEW_CONTRACT"], from, new HrActionChanges
        {
            Contract = new NewContractInput { ContractType = "FIXED_TERM", EffectiveTo = from.AddMonths(40), IsSigned = false }
        }));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Warnings.Should().Contain(x => x.Contains("vượt mức tối đa 36 tháng"));
        w.Context.ChangeTracker.Clear();
        var renewed = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.HrActionId == result.Data.Id);
        renewed.ContractNumber.Should().Be($"SHDHCM/{from.Year}/HĐLĐ-0001");
        renewed.Status.Should().Be(ContractStatuses.Draft);
        result.Data.Summary.Should().Contain(renewed.ContractNumber);
        w.Context.DocumentNumberSequences.AsNoTracking().Single().LastValue.Should().Be(1);
    }

    // ================================================================== Ký tiếp HĐ giữ nguyên lương → lương theo HĐ mới

    [Fact]
    public async Task RenewContract_WithoutSalaryChange_CarriesPackageToNewContract_CancelRestores()
    {
        var w = await CreateWorldAsync();
        var oldContract = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.EmployeeId == w.Employee.Id);
        var from = HireDate.AddMonths(12);
        var renew = await Actions(w.Context).CreateAsync(w.Employee.Id, Request(w.Types["RENEW_CONTRACT"], from, new HrActionChanges
        {
            Contract = new NewContractInput { ContractType = "FIXED_TERM", EffectiveTo = from.AddMonths(12).AddDays(-1), IsSigned = true }
        }));
        renew.Success.Should().BeTrue(renew.Message);
        renew.Data!.Summary.Should().Contain("giữ nguyên lương");
        w.Context.ChangeTracker.Clear();

        var renewed = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.HrActionId == renew.Data.Id);
        var before = Package(w, HireDate);
        var carried = Package(w, from);
        before.EffectiveTo.Should().Be(from.AddDays(-1));
        before.SourceContractId.Should().Be(oldContract.Id, "lương trước ngày ký tiếp vẫn theo HĐ cũ");
        carried.SourceContractId.Should().Be(renewed.Id);
        carried.SourceAmendmentId.Should().BeNull();
        carried.HrActionId.Should().Be(renew.Data.Id);
        carried.EffectiveTo.Should().BeNull();
        carried.InsuranceSalary.Should().Be(before.InsuranceSalary);
        carried.Components.Select(c => (c.ComponentType, c.ComponentName, c.Amount, c.PayComponentTypeId, c.CalculationMethod, c.Percent, c.IsInsurable))
            .Should().BeEquivalentTo(before.Components.Select(c => (c.ComponentType, c.ComponentName, c.Amount, c.PayComponentTypeId, c.CalculationMethod, c.Percent, c.IsInsurable)));

        var cancel = await Actions(w.Context).CancelAsync(renew.Data.Id, new DecideHrActionRequest { Comment = "Nhập nhầm" });
        cancel.Success.Should().BeTrue(cancel.Message);
        w.Context.ChangeTracker.Clear();
        Package(w, HireDate).EffectiveTo.Should().BeNull("hủy ký tiếp thì gói cũ mở lại");
        w.Context.CompensationPackages.AsNoTracking().Single(p => p.Id == carried.Id).Status.Should().Be(CompensationPackageStatuses.Cancelled);
    }

    [Fact]
    public async Task RenewContract_OnDaySalaryStarts_RelinksThatPackage_CancelRestoresSource()
    {
        var w = await CreateWorldAsync(requireAmendment: false);
        var raise = await HrmTestServices.CreateEmployeeWriteService(w.Context).CreateCompensationPackageAsync(w.Employee.Id, new CreateCompensationPackageRequest
        {
            PackageName = "Tăng lương", EffectiveFrom = Today,
            Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương", Amount = 12_000_000 } }
        }, _creator);
        raise.Success.Should().BeTrue(raise.Message);
        w.Context.ChangeTracker.Clear();
        Package(w, Today).SourceContractId.Should().BeNull("pháp nhân tắt quy tắc phụ lục nên tăng lương không kèm văn bản");

        // Ký tiếp cùng ngày: không tách gói (sẽ trùng ngày) mà gắn gói đó vào HĐ mới
        var renew = await Actions(w.Context).CreateAsync(w.Employee.Id, Request(w.Types["RENEW_CONTRACT"], Today, new HrActionChanges
        {
            Contract = new NewContractInput { ContractType = "FIXED_TERM", EffectiveTo = Today.AddMonths(12), IsSigned = true }
        }));
        renew.Success.Should().BeTrue(renew.Message);
        w.Context.ChangeTracker.Clear();
        var renewed = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.HrActionId == renew.Data!.Id);
        Package(w, Today).SourceContractId.Should().Be(renewed.Id);
        w.Context.CompensationPackages.AsNoTracking().Count(p => p.EmployeeId == w.Employee.Id && p.Status != "Cancelled").Should().Be(2);

        (await Actions(w.Context).CancelAsync(renew.Data!.Id, new DecideHrActionRequest())).Success.Should().BeTrue();
        w.Context.ChangeTracker.Clear();
        Package(w, Today).SourceContractId.Should().BeNull("hủy ký tiếp thì trả căn cứ như cũ");
    }

    // ================================================================== Gắn căn cứ cho gói lương

    [Fact]
    public async Task LinkPackageSource_AttachesUnlinkedPackage_ChecksOwnershipPeriodAndActionLock()
    {
        var w = await CreateWorldAsync(requireAmendment: false);
        var contract = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.EmployeeId == w.Employee.Id);
        var direct = await HrmTestServices.CreateEmployeeWriteService(w.Context).CreateCompensationPackageAsync(w.Employee.Id, new CreateCompensationPackageRequest
        {
            PackageName = "Tăng lương", EffectiveFrom = Today,
            Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương", Amount = 11_000_000 } }
        }, _creator);
        direct.Success.Should().BeTrue(direct.Message);
        w.Context.EmploymentContracts.Add(new EmploymentContract(Guid.NewGuid(), Guid.NewGuid(), "HD-KHAC", "FIXED_TERM", Today, Today));
        await w.Context.SaveChangesAsync();
        var foreignId = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.ContractNumber == "HD-KHAC").Id;
        w.Context.ChangeTracker.Clear();
        Package(w, Today).SourceContractId.Should().BeNull();
        var legal = Legal(w.Context);

        (await legal.LinkPackageSourceAsync(direct.Data, new LinkPackageSourceRequest { ContractId = Guid.NewGuid() }))
            .ErrorCode.Should().Be("SOURCE_DOCUMENT_NOT_FOUND");
        (await legal.LinkPackageSourceAsync(direct.Data, new LinkPackageSourceRequest { ContractId = foreignId }))
            .ErrorCode.Should().Be("SOURCE_DOCUMENT_NOT_FOUND", "HĐ của quan hệ lao động khác");

        var ok = await legal.LinkPackageSourceAsync(direct.Data, new LinkPackageSourceRequest { ContractId = contract.Id });
        ok.Success.Should().BeTrue(ok.Message);
        w.Context.ChangeTracker.Clear();
        Package(w, Today).SourceContractId.Should().Be(contract.Id);
        w.Context.EmploymentEvents.AsNoTracking().Should().Contain(e => e.EventCode == "COMPENSATION_SOURCE_LINKED" && e.DecisionNumber == contract.ContractNumber);

        // Ký tiếp → gói nối tiếp do quyết định tạo, căn cứ đã tự gắn → không sửa tay
        var from = HireDate.AddMonths(12);
        var renew = await Actions(w.Context).CreateAsync(w.Employee.Id, Request(w.Types["RENEW_CONTRACT"], from, new HrActionChanges
        {
            Contract = new NewContractInput { ContractType = "FIXED_TERM", EffectiveTo = from.AddMonths(12), IsSigned = true }
        }));
        renew.Success.Should().BeTrue(renew.Message);
        w.Context.ChangeTracker.Clear();
        var renewed = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.HrActionId == renew.Data!.Id);
        (await legal.LinkPackageSourceAsync(Package(w, from).Id, new LinkPackageSourceRequest { ContractId = contract.Id }))
            .ErrorCode.Should().Be("SOURCE_SET_BY_ACTION");

        // Gói đã kết thúc trước khi HĐ mới có hiệu lực → không gắn vào HĐ mới được
        (await legal.LinkPackageSourceAsync(Package(w, HireDate).Id, new LinkPackageSourceRequest { ContractId = renewed.Id }))
            .ErrorCode.Should().Be("SOURCE_PERIOD_MISMATCH");

        _denied.Add(HrmLegalService.ContractManagePermission);
        (await Legal(w.Context).LinkPackageSourceAsync(direct.Data, new LinkPackageSourceRequest { ContractId = contract.Id }))
            .ErrorCode.Should().Be("FORBIDDEN");
    }

    // ================================================================== Phụ lục trực tiếp + vòng đời HĐ

    [Fact]
    public async Task DirectAmendment_ForWorkingTime_IsAdded_ButSalaryTypeGoesThroughRecordChange()
    {
        var w = await CreateWorldAsync();
        var contract = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.EmployeeId == w.Employee.Id);
        var legal = Legal(w.Context);

        var added = await legal.AddAmendmentAsync(contract.Id, new AddContractAmendmentRequest
        {
            AmendmentTypeId = w.WorkingTime.Id, SignDate = Today, EffectiveFrom = Today, ContentSummary = "Làm việc 8h00–17h00 từ thứ Hai đến thứ Sáu"
        });
        added.Success.Should().BeTrue(added.Message);
        w.Context.ChangeTracker.Clear();
        var amendment = w.Context.ContractAmendments.AsNoTracking().Single(a => a.Id == added.Data);
        amendment.AmendmentNumber.Should().Be("PL01");
        amendment.AmendmentTypeId.Should().Be(w.WorkingTime.Id);
        w.Context.EmploymentEvents.AsNoTracking().Should().Contain(e => e.EventCode == "CONTRACT_AMENDED" && e.DecisionNumber == "PL01");

        (await legal.AddAmendmentAsync(contract.Id, new AddContractAmendmentRequest
        {
            AmendmentTypeId = w.SalaryAdjust.Id, SignDate = Today, EffectiveFrom = Today, ContentSummary = "Tăng lương"
        })).ErrorCode.Should().Be("USE_RECORD_CHANGE");

        (await legal.AddAmendmentAsync(contract.Id, new AddContractAmendmentRequest
        {
            AmendmentTypeId = w.WorkingTime.Id, SignDate = Today, EffectiveFrom = HireDate.AddDays(-1), ContentSummary = "Sai ngày"
        })).ErrorCode.Should().Be("AMENDMENT_BEFORE_CONTRACT");
    }

    [Fact]
    public async Task UnsignedContract_BlocksAmendment_UntilMarkedSigned_AndActionDraftCannotBeCancelledDirectly()
    {
        var w = await CreateWorldAsync();
        var from = HireDate.AddMonths(12);
        var renew = await Actions(w.Context).CreateAsync(w.Employee.Id, Request(w.Types["RENEW_CONTRACT"], from, new HrActionChanges
        {
            Contract = new NewContractInput { ContractType = "FIXED_TERM", EffectiveTo = from.AddMonths(12).AddDays(-1), IsSigned = false }
        }));
        renew.Success.Should().BeTrue(renew.Message);
        w.Context.ChangeTracker.Clear();
        var draft = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.HrActionId == renew.Data!.Id);
        var legal = Legal(w.Context);

        (await legal.AddAmendmentAsync(draft.Id, new AddContractAmendmentRequest
        {
            AmendmentTypeId = w.WorkingTime.Id, SignDate = from, EffectiveFrom = from, ContentSummary = "x"
        })).ErrorCode.Should().Be("CONTRACT_NOT_SIGNED");
        (await legal.CancelDraftContractAsync(draft.Id, new CancelDraftContractRequest())).ErrorCode.Should().Be("USE_ACTION_CANCEL");
        (await legal.UpdateDraftContractAsync(draft.Id, new UpdateDraftContractRequest
        {
            ContractNumber = "HD-002", ContractType = "FIXED_TERM", SignDate = from, EffectiveFrom = from.AddDays(1), EffectiveTo = from.AddMonths(12)
        })).ErrorCode.Should().Be("EFFECTIVE_FROM_LOCKED");

        var signed = await legal.MarkContractSignedAsync(draft.Id, new MarkContractSignedRequest { SignDate = from.AddDays(-3) });
        signed.Success.Should().BeTrue(signed.Message);
        w.Context.ChangeTracker.Clear();
        var after = w.Context.EmploymentContracts.AsNoTracking().Single(c => c.Id == draft.Id);
        after.Status.Should().Be(ContractStatuses.Signed);
        after.SignDate.Should().Be(from.AddDays(-3));
        (await legal.UpdateDraftContractAsync(draft.Id, new UpdateDraftContractRequest
        {
            ContractNumber = "HD-002", ContractType = "FIXED_TERM", SignDate = from, EffectiveFrom = from
        })).ErrorCode.Should().Be("CONTRACT_SIGNED_READONLY");
    }

    [Fact]
    public async Task UpdateIdentifiers_RequiresPiiEdit()
    {
        var w = await CreateWorldAsync();
        var ok = await Legal(w.Context).UpdateIdentifiersAsync(w.Employee.Id, new UpdateLegalIdentifiersRequest { TaxCode = "8012345678", SocialInsuranceNumber = "7912345678" });
        ok.Success.Should().BeTrue(ok.Message);
        w.Context.ChangeTracker.Clear();
        w.Context.Employees.AsNoTracking().Single(e => e.Id == w.Employee.Id).TaxCode.Should().Be("8012345678");

        _denied.Add(HrmLegalService.PiiEditPermission);
        (await Legal(w.Context).UpdateIdentifiersAsync(w.Employee.Id, new UpdateLegalIdentifiersRequest { TaxCode = "8012345678" }))
            .ErrorCode.Should().Be("FORBIDDEN");
    }

    // ================================================================== Tab Pháp lý (đọc) + việc cần làm

    private sealed class FakeLegalRead : IHrmLegalReadService
    {
        public LegalRaw Raw = new();
        public List<HrmTodoRow> Todo = new();
        public Task<LegalRaw> GetLegalAsync(Guid employeeId, CancellationToken ct = default) => Task.FromResult(Raw);
        public Task<IReadOnlyList<HrmTodoRow>> GetTodoAsync(Guid? legalEntityId, DateTime today, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrmTodoRow>>(Todo);
    }

    private static LegalRaw RawWithContractEndingIn(int days, Guid employmentId)
    {
        var contractId = Guid.NewGuid();
        var packageId = Guid.NewGuid();
        var amendmentId = Guid.NewGuid();
        return new LegalRaw
        {
            Header = new LegalHeaderRow
            {
                EmployeeId = Guid.NewGuid(), EmployeeCode = "NV001", FullName = "Nguyễn Văn An", LegalEntityId = LegalEntityA, LegalEntityName = "SHD HCM",
                TaxCode = "8012345678", ContractExpiryWarningDays = 30, ProbationEndWarningDays = 7, RequireAmendmentOnCompensationChange = true,
                CurrentEmploymentId = employmentId, EmploymentStatus = EmploymentStatuses.Active
            },
            Contracts = new[]
            {
                new LegalContractRow { Id = Guid.NewGuid(), EmploymentId = employmentId, ContractNumber = "HD-OLD", ContractType = "Probation",
                    SignDate = Today.AddMonths(-14), EffectiveFrom = Today.AddMonths(-14), EffectiveTo = Today.AddMonths(-12), Status = ContractStatuses.Terminated },
                new LegalContractRow { Id = contractId, EmploymentId = employmentId, ContractNumber = "HD-001", ContractType = "FIXED_TERM",
                    SignDate = Today.AddMonths(-12), EffectiveFrom = Today.AddMonths(-12), EffectiveTo = Today.AddDays(days), Status = ContractStatuses.Signed }
            },
            Amendments = new[]
            {
                new LegalAmendmentRow { Id = amendmentId, ContractId = contractId, AmendmentNumber = "PL01", SignDate = Today.AddMonths(-2),
                    EffectiveFrom = Today.AddMonths(-2), ContentSummary = "Tăng lương", Status = "Signed", HrActionTitle = "Điều chỉnh lương", DecisionNumber = "001/2026/QĐ-SHDHCM" }
            },
            Packages = new[]
            {
                new LegalPackageRow { Id = packageId, EmploymentId = employmentId, PackageName = "Tăng lương", EffectiveFrom = Today.AddMonths(-2),
                    Status = "Approved", InsuranceSalary = 12_000_000, SourceContractId = contractId, SourceContractNumber = "HD-001",
                    SourceAmendmentId = amendmentId, SourceAmendmentNumber = "PL01" }
            },
            Components = new[]
            {
                new LegalComponentDto { Id = Guid.NewGuid(), PackageId = packageId, ComponentType = "BaseSalary", ComponentName = "Lương cơ bản", Amount = 12_000_000, IsInsurable = true },
                new LegalComponentDto { Id = Guid.NewGuid(), PackageId = packageId, ComponentType = "Allowance", ComponentName = "Ăn trưa", Amount = 730_000 }
            }
        };
    }

    [Fact]
    public async Task GetLegal_SplitsCurrentAndPrevious_AddsExpiryAlert_ShowsSources()
    {
        var w = await CreateWorldAsync();
        var read = new FakeLegalRead { Raw = RawWithContractEndingIn(20, w.Employment.Id) };
        var result = await Legal(w.Context, read).GetLegalAsync(w.Employee.Id);

        result.Success.Should().BeTrue(result.Message);
        var dto = result.Data!;
        dto.CurrentContract!.ContractNumber.Should().Be("HD-001");
        dto.CurrentContract.ContractTypeName.Should().Be("HĐLĐ xác định thời hạn");
        dto.CurrentContract.DisplayStatus.Should().Be(ContractLifecycle.InEffect);
        dto.CurrentContract.IsExpiringSoon.Should().BeTrue();
        dto.CurrentContract.Amendments.Single().SourceLabel.Should().Be("Điều chỉnh lương · QĐ 001/2026/QĐ-SHDHCM");
        dto.NextAmendmentNumber.Should().Be("PL02");
        dto.PreviousContracts.Single().ContractTypeName.Should().Be("Thỏa thuận thử việc", "mã cũ \"Probation\" tra được tên danh mục");
        dto.Alerts.Should().ContainSingle(a => a.Kind == "ContractExpiring" && a.Text == "HĐ còn 20 ngày");
        dto.CurrentPackage!.BaseSalary.Should().Be(12_000_000);
        dto.CurrentPackage.MonthlyAllowance.Should().Be(730_000);
        dto.CurrentPackage.SourceLabel.Should().Be("Phụ lục PL01 · HĐ HD-001");
        dto.Identifiers!.TaxCode.Should().Be("8012345678");

        // Chiều ngược: thẻ HĐ / phụ lục hiện mức lương lấy chúng làm căn cứ
        var pay = dto.CurrentContract.Pay.Should().ContainSingle().Subject;
        pay.BaseSalary.Should().Be(12_000_000);
        pay.MonthlyAllowance.Should().Be(730_000);
        pay.AmendmentNumber.Should().Be("PL01");
        dto.CurrentContract.Amendments.Single().Pay!.InsuranceSalary.Should().Be(12_000_000);
        dto.PreviousContracts.Single().Pay.Should().BeEmpty();
        dto.Alerts.Should().NotContain(a => a.Kind == "PackageNoSource");
    }

    [Fact]
    public async Task GetLegal_FlagsCurrentSalaryWithoutDocument()
    {
        var w = await CreateWorldAsync();
        var raw = RawWithContractEndingIn(200, w.Employment.Id);
        var p = raw.Packages[0];
        p.SourceContractId = null; p.SourceContractNumber = null; p.SourceAmendmentId = null; p.SourceAmendmentNumber = null;
        var dto = (await Legal(w.Context, new FakeLegalRead { Raw = raw }).GetLegalAsync(w.Employee.Id)).Data!;

        dto.CurrentPackage!.SourceLabel.Should().BeNull();
        dto.CurrentPackage.CanLinkSource.Should().BeTrue("gói nhập tay chưa có căn cứ thì gắn được");
        dto.CurrentContract!.Pay.Should().BeEmpty();
        dto.Alerts.Should().ContainSingle(a => a.Kind == "PackageNoSource");
    }

    [Fact]
    public async Task GetLegal_HidesSalaryAndIdentifiers_WithoutPermission()
    {
        var w = await CreateWorldAsync();
        _denied.Add(HrmLegalService.CompensationViewPermission);
        _denied.Add(HrmLegalService.PiiViewPermission);
        var read = new FakeLegalRead { Raw = RawWithContractEndingIn(200, w.Employment.Id) };
        var dto = (await Legal(w.Context, read).GetLegalAsync(w.Employee.Id)).Data!;

        dto.CurrentPackage.Should().BeNull();
        dto.PackageHistory.Should().BeEmpty();
        dto.CurrentContract!.Pay.Should().BeEmpty("không có quyền xem lương thì thẻ HĐ cũng không hiện lương");
        dto.Identifiers.Should().BeNull();
        dto.CanViewCompensation.Should().BeFalse();
        dto.Alerts.Should().BeEmpty("HĐ còn 200 ngày — chưa tới ngưỡng 30 ngày");
    }

    [Fact]
    public async Task Todo_FiltersByLegalEntityPermission_AndKeepsOnlyApprovalsIOwe()
    {
        var w = await CreateWorldAsync();
        var otherLe = Guid.NewGuid();
        var read = new FakeLegalRead
        {
            Todo =
            {
                new HrmTodoRow { Kind = "ContractExpiring", LegalEntityId = LegalEntityA, EmployeeCode = "NV001", DaysLeft = 10 },
                new HrmTodoRow { Kind = "ProbationEnding", LegalEntityId = LegalEntityA, EmployeeCode = "NV002", DaysLeft = 3 },
                new HrmTodoRow { Kind = "NoContract", LegalEntityId = otherLe, EmployeeCode = "NV900" },
            }
        };
        var actions = new Mock<IHrActionService>();
        actions.Setup(a => a.GetPendingAsync(It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(new List<HrPendingActionDto>
        {
            new() { Id = Guid.NewGuid(), CanApprove = true, Title = "Thăng chức" },
            new() { Id = Guid.NewGuid(), CanApprove = false, Title = "Của tôi" }
        });
        var (user, _) = Auth();
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string _, Guid? le, Guid? _, Guid? _, CancellationToken _) => le == LegalEntityA);
        var service = new HrmLegalService(w.Context, user.Object, permissions.Object, read, Mock.Of<IDocumentStorageService>(), actions.Object);

        var todo = await service.GetTodoAsync(null);
        todo.ContractExpiring.Should().ContainSingle();
        todo.ProbationEnding.Should().ContainSingle();
        todo.NoContract.Should().BeEmpty("không có quyền xem nhân sự của pháp nhân khác");
        todo.PendingMyApproval.Should().ContainSingle(p => p.Title == "Thăng chức");
        todo.Total.Should().Be(3);
    }
}
