using FluentValidation.TestHelper;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using Xunit;

namespace ShdOneErp.Tests.Application;

public class HrmLifecycleTests
{
    private readonly CreateWorkAssignmentRequestValidator _assignmentValidator = new();
    private readonly CreateEmploymentContractRequestValidator _contractValidator = new();
    private readonly CreateContractAmendmentRequestValidator _amendmentValidator = new();
    private readonly CreateCompensationPackageRequestValidator _compensationValidator = new();
    private readonly TerminateEmploymentRequestValidator _terminateValidator = new();

    [Fact]
    public void Employment_Constructor_ValidParameters_CreatesActive()
    {
        var employeeId = Guid.NewGuid();
        var legalEntityId = Guid.NewGuid();
        var startDate = new DateTime(2024, 1, 1);

        var employment = new Employment(
            employeeId,
            legalEntityId,
            "EMP-REL-001",
            "FullTime",
            "Active",
            startDate,
            null,
            null,
            true
        );

        Assert.Equal(employeeId, employment.EmployeeId);
        Assert.Equal(legalEntityId, employment.LegalEntityId);
        Assert.Equal("Active", employment.Status);
        Assert.True(employment.IsPrimary);
        Assert.Null(employment.EndDate);
    }

    [Fact]
    public void Employment_Terminate_SetsEndDateAndReason()
    {
        var employment = new Employment(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "EMP-REL-001",
            "FullTime",
            "Active",
            new DateTime(2024, 1, 1)
        );

        var endDate = new DateTime(2026, 6, 30);
        employment.Terminate(endDate, "Chuyển công tác sang đối tác");

        Assert.Equal("Terminated", employment.Status);
        Assert.Equal(endDate, employment.EndDate);
        Assert.Equal("Chuyển công tác sang đối tác", employment.TerminationReason);
        Assert.False(employment.IsPrimary);
    }

    [Fact]
    public void WorkAssignment_ManagerIsSelf_ThrowsBusinessRuleViolationException()
    {
        var employeeId = Guid.NewGuid();

        var ex = Assert.Throws<BusinessRuleViolationException>(() => new WorkAssignment(
            Guid.NewGuid(),
            employeeId,
            null,
            null,
            "Tuyển sinh",
            null,
            "Trưởng phòng",
            null,
            employeeId, // Self as manager!
            true,
            DateTime.UtcNow
        ));

        Assert.Contains("Anti-cycle rule BR-HRM-007", ex.Message);
    }

    [Fact]
    public void WorkAssignment_CloseAssignment_SetsEffectiveToAndRemovesPrimary()
    {
        var assignment = new WorkAssignment(
            Guid.NewGuid(),
            Guid.NewGuid(),
            null,
            null,
            "Phòng Tuyển sinh",
            null,
            "Tư vấn viên",
            null,
            null,
            true,
            new DateTime(2024, 1, 1)
        );

        assignment.CloseAssignment(new DateTime(2025, 1, 1));

        Assert.False(assignment.IsPrimary);
        Assert.Equal(new DateTime(2025, 1, 1), assignment.EffectiveTo);
    }

    [Fact]
    public void EmploymentContract_AddAmendment_WhenSigned_AppendsSuccessfully()
    {
        var contract = new EmploymentContract(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "HDLD-2024-001",
            "DefinitePeriod",
            new DateTime(2024, 1, 1),
            new DateTime(2024, 1, 1),
            new DateTime(2025, 1, 1),
            "Nguyễn Văn Giám Đốc",
            null,
            "Signed"
        );

        contract.AddAmendment(
            "PL-001/HDLD-2024",
            new DateTime(2024, 6, 1),
            new DateTime(2024, 6, 1),
            "Điều chỉnh mức lương cơ bản tăng 10%"
        );

        Assert.Single(contract.Amendments);
        Assert.Equal("PL-001/HDLD-2024", contract.Amendments.First().AmendmentNumber);
    }

    [Fact]
    public void EmploymentContract_AddAmendment_WhenDraft_ThrowsException()
    {
        var contract = new EmploymentContract(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "HDLD-DRAFT-001",
            "DefinitePeriod",
            DateTime.UtcNow,
            DateTime.UtcNow,
            null,
            null,
            null,
            "Draft" // Chưa ký!
        );

        Assert.Throws<BusinessRuleViolationException>(() => contract.AddAmendment(
            "PL-001",
            DateTime.UtcNow,
            DateTime.UtcNow,
            "Sửa điều khoản"
        ));
    }

    [Fact]
    public void CompensationPackage_NegativeAmount_ThrowsException()
    {
        var package = new CompensationPackage(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "Gói lương Chuyên viên",
            "VND",
            DateTime.UtcNow
        );

        Assert.Throws<BusinessRuleViolationException>(() => package.AddComponent(
            "BaseSalary",
            "Lương cơ bản",
            -5000000m // Số âm!
        ));
    }

    [Fact]
    public void CompensationPackage_Deactivate_SetsStatusAndEffectiveTo()
    {
        var effectiveFrom = new DateTime(2024, 1, 1);
        var package = new CompensationPackage(
            Guid.NewGuid(),
            Guid.NewGuid(),
            "Gói lương 2024",
            "VND",
            effectiveFrom
        );

        var effectiveTo = new DateTime(2025, 1, 1);
        package.Deactivate(effectiveTo);

        Assert.Equal("Inactive", package.Status);
        Assert.Equal(effectiveTo, package.EffectiveTo);
    }

    [Fact]
    public void WorkAssignmentValidator_EmptyDepartment_HasError()
    {
        var request = new CreateWorkAssignmentRequest
        {
            DepartmentName = "",
            PositionTitle = "Tư vấn viên",
            EffectiveFrom = DateTime.UtcNow
        };

        var result = _assignmentValidator.TestValidate(request);
        result.ShouldHaveValidationErrorFor(x => x.DepartmentName);
    }

    [Fact]
    public void EmploymentContractValidator_InvalidEffectiveTo_HasError()
    {
        var request = new CreateEmploymentContractRequest
        {
            ContractNumber = "HD-001",
            ContractType = "DefinitePeriod",
            SignDate = new DateTime(2024, 1, 1),
            EffectiveFrom = new DateTime(2024, 1, 1),
            EffectiveTo = new DateTime(2023, 1, 1) // Trước EffectiveFrom!
        };

        var result = _contractValidator.TestValidate(request);
        result.ShouldHaveValidationErrorFor(x => x);
    }

    [Fact]
    public void TerminateEmploymentValidator_EmptyReason_HasError()
    {
        var request = new TerminateEmploymentRequest
        {
            EndDate = DateTime.UtcNow,
            Reason = ""
        };

        var result = _terminateValidator.TestValidate(request);
        result.ShouldHaveValidationErrorFor(x => x.Reason);
    }
}
