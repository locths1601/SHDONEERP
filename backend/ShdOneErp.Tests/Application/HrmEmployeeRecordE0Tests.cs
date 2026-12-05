using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Services;
using ShdOneErp.Application.Modules.Hrm.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// HRM-EMP-001 bước E0: tiếp nhận một transaction (E1/E2), trạng thái hợp đồng (E3),
/// thôi việc theo đúng quan hệ lao động và đóng HĐ / gói lương (E6).
/// </summary>
public class HrmEmployeeRecordE0Tests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private static readonly Guid LegalEntityB = Guid.NewGuid();
    private static readonly DateTime HireDate = new(2026, 3, 1);

    private static ShdOneErpDbContext CreateContext() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static EmployeeWriteService CreateService(ShdOneErpDbContext context) => HrmTestServices.CreateEmployeeWriteService(context);

    private static CreateEmployeeRequest NewEmployee(string code = "NV001", string status = "Probation") => new()
    {
        EmployeeCode = code,
        FirstName = "An",
        LastName = "Nguyễn Văn",
        LegalEntityId = LegalEntityA,
        Department = "Phòng Tuyển sinh",
        JobTitle = "Chuyên viên tư vấn",
        EmploymentType = "FullTime",
        JoinedDate = HireDate,
        Status = status,
    };

    private static CreateEmploymentContractRequest NewContract(string number = "HD-001", DateTime? from = null, string status = "Signed") => new()
    {
        ContractNumber = number,
        ContractType = "ProbationAgreement",
        SignDate = from ?? HireDate,
        EffectiveFrom = from ?? HireDate,
        EffectiveTo = (from ?? HireDate).AddMonths(2).AddDays(-1),
        Status = status,
    };

    private static CreateCompensationPackageRequest NewPackage(DateTime? from = null) => new()
    {
        PackageName = "Lương thử việc",
        EffectiveFrom = from ?? HireDate,
        Components = new() { new() { ComponentType = "BaseSalary", ComponentName = "Lương cơ bản", Amount = 12_000_000 } },
    };

    // ------------------------------------------------------------ Tiếp nhận (E1, E2)

    [Fact]
    public async Task Onboard_ProbationWithContractAndPackage_SavesEverythingTogether()
    {
        await using var context = CreateContext();
        var result = await CreateService(context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = NewEmployee(),
            Addresses = new() { new() { AddressType = "PermanentResidence", AddressLine = "12 Lê Lợi, Q.1" } },
            Contract = NewContract(),
            Compensation = NewPackage(),
        }, actorUserId: Guid.NewGuid());

        result.Success.Should().BeTrue(result.Message);
        (await context.Employments.SingleAsync()).Status.Should().Be(EmploymentStatuses.Probation);
        (await context.EmploymentContracts.SingleAsync()).Status.Should().Be(ContractStatuses.Signed);
        (await context.CompensationPackages.CountAsync()).Should().Be(1);
        (await context.EmployeeAddresses.CountAsync()).Should().Be(1);
        (await context.EmploymentEvents.Select(e => e.EventCode).ToListAsync())
            .Should().BeEquivalentTo(new[] { "HIRED", "CONTRACT_SIGNED", "COMPENSATION_CHANGED" });
    }

    [Fact]
    public async Task Onboard_DuplicateContractNumber_SavesNothing()
    {
        await using var context = CreateContext();
        var service = CreateService(context);
        (await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV001"), Contract = NewContract("HD-001") }, null)).Success.Should().BeTrue();

        var result = await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV002"), Contract = NewContract("HD-001") }, null);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("DUPLICATE_CONTRACT");
        context.ChangeTracker.Clear();
        (await context.Employees.CountAsync()).Should().Be(1, "hồ sơ thứ hai không được lưu dở dang");
        (await context.Employments.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task Onboard_ContractBeforeHireDate_IsRejected()
    {
        await using var context = CreateContext();
        var result = await CreateService(context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = NewEmployee(),
            Contract = NewContract(from: HireDate.AddDays(-1)),
        }, null);

        result.ErrorCode.Should().Be("CONTRACT_BEFORE_HIRE_DATE");
        context.ChangeTracker.Clear();
        (await context.Employees.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Onboard_InvalidStatus_IsRejected()
    {
        await using var context = CreateContext();
        var result = await CreateService(context).OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee(status: "Terminated") }, null);

        result.ErrorCode.Should().Be("INVALID_EMPLOYMENT_STATUS");
    }

    [Fact]
    public async Task CreateContract_ForProbationEmployee_Succeeds()
    {
        await using var context = CreateContext();
        var service = CreateService(context);
        var employeeId = (await service.CreateAsync(NewEmployee())).Data;

        var result = await service.CreateContractAsync(employeeId, NewContract(), null);

        result.Success.Should().BeTrue(result.Message);
    }

    // ------------------------------------------------------------ Hợp đồng (E3)

    [Fact]
    public void ContractValidator_LegacyActiveStatus_HasError()
    {
        new CreateEmploymentContractRequestValidator().Validate(NewContract(status: "Active")).IsValid.Should().BeFalse();
    }

    [Fact]
    public void Contract_UnknownStatus_Throws()
    {
        var act = () => new EmploymentContract(Guid.NewGuid(), Guid.NewGuid(), "HD-9", "DefinitePeriod", HireDate, HireDate, status: "Active");

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVALID_CONTRACT_STATUS");
    }

    [Fact]
    public async Task AddAmendment_ToContractCreatedFromOnboarding_Succeeds()
    {
        await using var context = CreateContext();
        var service = CreateService(context);
        await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee(), Contract = NewContract() }, null);
        var contractId = (await context.EmploymentContracts.SingleAsync()).Id;

        var result = await service.AddContractAmendmentAsync(contractId, new CreateContractAmendmentRequest
        {
            AmendmentNumber = "PL01",
            SignDate = HireDate.AddDays(10),
            EffectiveFrom = HireDate.AddDays(10),
            ContentSummary = "Điều chỉnh địa điểm làm việc",
        }, null);

        result.Success.Should().BeTrue(result.Message);
    }

    // ------------------------------------------------------------ Thôi việc (E6)

    [Fact]
    public async Task Terminate_ClosesContractAndPackage_CancelsFutureOnes()
    {
        await using var context = CreateContext();
        var service = CreateService(context);
        var employeeId = (await service.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = NewEmployee(status: "Active"),
            Contract = new CreateEmploymentContractRequest
            {
                ContractNumber = "HD-001", ContractType = "DefinitePeriod",
                SignDate = HireDate, EffectiveFrom = HireDate, EffectiveTo = HireDate.AddYears(1).AddDays(-1),
            },
            Compensation = NewPackage(),
        }, null)).Data;
        var employmentId = (await context.Employments.SingleAsync()).Id;
        var endDate = new DateTime(2026, 9, 30);

        // HĐ và gói lương đã ký trước, bắt đầu sau ngày nghỉ việc
        (await service.CreateContractAsync(employeeId, new CreateEmploymentContractRequest
        {
            ContractNumber = "HD-002", ContractType = "DefinitePeriod",
            SignDate = endDate.AddDays(-5), EffectiveFrom = HireDate.AddYears(1),
        }, null)).Success.Should().BeTrue();

        var result = await service.TerminateEmploymentAsync(employeeId, new TerminateEmploymentRequest
        {
            EmploymentId = employmentId, EndDate = endDate, Reason = "Nghỉ theo nguyện vọng",
        }, null);

        result.Success.Should().BeTrue(result.Message);
        var contracts = await context.EmploymentContracts.ToDictionaryAsync(c => c.ContractNumber);
        contracts["HD-001"].Status.Should().Be(ContractStatuses.Terminated);
        contracts["HD-001"].EffectiveTo.Should().Be(endDate);
        contracts["HD-002"].Status.Should().Be(ContractStatuses.Cancelled);
        var package = await context.CompensationPackages.SingleAsync();
        package.Status.Should().Be("Inactive");
        package.EffectiveTo.Should().Be(endDate);
        (await context.Employments.SingleAsync()).Status.Should().Be(EmploymentStatuses.Terminated);
        (await context.Employees.SingleAsync()).Status.Should().Be("Resigned");
        (await context.WorkAssignments.SingleAsync()).EffectiveTo.Should().Be(endDate);
    }

    [Fact]
    public async Task Terminate_WithTwoEffectiveEmployments_RequiresSelection_AndOnlyEndsSelectedOne()
    {
        await using var context = CreateContext();
        var service = CreateService(context);
        var employeeId = (await service.CreateAsync(NewEmployee(status: "Active"))).Data;
        var second = new Employment(employeeId, LegalEntityB, "REL-2", "PartTime", EmploymentStatuses.Active, HireDate, isPrimary: false);
        context.Employments.Add(second);
        await context.SaveChangesAsync();

        var withoutSelection = await service.TerminateEmploymentAsync(employeeId, new TerminateEmploymentRequest
        {
            EndDate = new DateTime(2026, 9, 30), Reason = "Thôi kiêm nhiệm pháp nhân B",
        }, null);
        withoutSelection.ErrorCode.Should().Be("EMPLOYMENT_REQUIRED");

        var result = await service.TerminateEmploymentAsync(employeeId, new TerminateEmploymentRequest
        {
            EmploymentId = second.Id, EndDate = new DateTime(2026, 9, 30), Reason = "Thôi kiêm nhiệm pháp nhân B",
        }, null);

        result.Success.Should().BeTrue(result.Message);
        var employments = await context.Employments.ToListAsync();
        employments.Single(e => e.Id == second.Id).Status.Should().Be(EmploymentStatuses.Terminated);
        employments.Single(e => e.Id != second.Id).Status.Should().Be(EmploymentStatuses.Active);
        (await context.Employees.SingleAsync()).Status.Should().Be("Active", "nhân sự vẫn còn quan hệ lao động ở pháp nhân A");
    }

    [Fact]
    public async Task Terminate_ProbationEmployee_IsAllowed()
    {
        await using var context = CreateContext();
        var service = CreateService(context);
        var employeeId = (await service.CreateAsync(NewEmployee(status: "Probation"))).Data;

        var result = await service.TerminateEmploymentAsync(employeeId, new TerminateEmploymentRequest
        {
            EndDate = HireDate.AddDays(30), Reason = "Không đạt thử việc",
        }, null);

        result.Success.Should().BeTrue(result.Message);
    }

    [Fact]
    public async Task Terminate_WithAssignmentStartingAfterEndDate_IsRejected()
    {
        await using var context = CreateContext();
        var service = CreateService(context);
        var employeeId = (await service.CreateAsync(NewEmployee(status: "Active"))).Data;
        (await service.CreateAssignmentAsync(employeeId, new CreateWorkAssignmentRequest
        {
            DepartmentName = "Phòng Hồ sơ", PositionTitle = "Chuyên viên", IsPrimary = true, EffectiveFrom = new DateTime(2026, 11, 1),
        }, null)).Success.Should().BeTrue();

        var result = await service.TerminateEmploymentAsync(employeeId, new TerminateEmploymentRequest
        {
            EndDate = new DateTime(2026, 9, 30), Reason = "Nghỉ theo nguyện vọng",
        }, null);

        result.ErrorCode.Should().Be("FUTURE_ASSIGNMENT_EXISTS");
    }

    [Fact]
    public async Task Onboard_FullProfileAndSetupCatalogs_PersistsAllAndEnforcesCatalogRules()
    {
        await using var context = CreateContext();
        context.EmployeeStatuses.AddRange(
            new ShdOneErp.Domain.Entities.Hrm.Setup.EmployeeStatus("ACTIVE", "Chính thức", null, 20, "success", allowedOnOnboarding: true, countsAsWorking: true, isSystem: true),
            new ShdOneErp.Domain.Entities.Hrm.Setup.EmployeeStatus("ON_LEAVE", "Tạm nghỉ", null, 30, "info", allowedOnOnboarding: false, countsAsWorking: true, isSystem: true));
        context.EmploymentTypes.Add(
            new ShdOneErp.Domain.Entities.Hrm.Setup.EmploymentType(null, "PERMANENT", "Chính thức toàn thời gian", null, 10, true, true, true));
        await context.SaveChangesAsync();

        var service = CreateService(context);

        var blockedStatus = await service.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = NewEmployee("NV901", "ON_LEAVE") with { EmploymentType = "PERMANENT" },
        }, null);
        blockedStatus.Success.Should().BeFalse();
        blockedStatus.ErrorCode.Should().Be("INVALID_EMPLOYMENT_STATUS");

        var blockedType = await service.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = NewEmployee("NV902", "ACTIVE") with { EmploymentType = "UNKNOWN_TYPE" },
        }, null);
        blockedType.Success.Should().BeFalse();
        blockedType.ErrorCode.Should().Be("INVALID_EMPLOYMENT_TYPE");

        var ok = await service.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = NewEmployee("NV903", "ACTIVE") with { EmploymentType = "PERMANENT" },
            WorkEmail = "an.nv@shdcorp.vn",
            WorkPhone = "0909123456",
            LegalIdentifiers = new OnboardLegalIdentifiersRequest
            {
                TaxCode = "8123456789",
                SocialInsuranceNumber = "7912345678",
                BankName = "Vietcombank",
                BankAccountNumber = "0071001234567",
                BankAccountHolder = "NGUYEN VAN AN",
            },
            Dependents = new()
            {
                new() { FullName = "Nguyễn Bé B", Relationship = "CHILD", IsTaxDependent = true, TaxDependentFrom = new DateTime(2026, 1, 1) },
            },
            Educations = new()
            {
                new() { Level = "BACHELOR", Title = "Cử nhân QTKD", School = "ĐH Kinh tế", GraduationYear = 2020, IsHighest = true },
            },
        }, null);

        ok.Success.Should().BeTrue(ok.Message);
        var emp = await context.Employees.SingleAsync();
        emp.Status.Should().Be("Active");
        emp.EmploymentType.Should().Be("PERMANENT");
        emp.WorkEmail.Should().Be("an.nv@shdcorp.vn");
        emp.WorkPhone.Should().Be("0909123456");
        emp.TaxCode.Should().Be("8123456789");
        emp.SocialInsuranceNumber.Should().Be("7912345678");
        emp.BankAccountNumber.Should().Be("0071001234567");
        (await context.EmployeeDependents.CountAsync()).Should().Be(1);
        (await context.EmployeeEducations.CountAsync()).Should().Be(1);
    }
}
