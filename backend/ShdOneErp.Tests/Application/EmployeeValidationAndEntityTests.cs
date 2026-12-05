using FluentValidation.TestHelper;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using Xunit;

namespace ShdOneErp.Tests.Application;

public class EmployeeValidationAndEntityTests
{
    private readonly CreateEmployeeRequestValidator _createValidator = new();
    private readonly UpdateEmployeeRequestValidator _updateValidator = new();

    [Fact]
    public void Employee_Constructor_ValidParameters_CreatesSuccessfully()
    {
        var partyId = Guid.NewGuid();
        var legalEntityId = Guid.NewGuid();
        var employee = new Employee(
            "SHD-SALES-001",
            partyId,
            null,
            legalEntityId,
            null,
            null,
            "Tuyển sinh & Bán hàng",
            "Chuyên viên Tư vấn",
            "Salesman",
            "FullTime",
            null,
            new DateTime(2024, 3, 1),
            "Active",
            true,
            50,
            true,
            "Tư vấn du học Hàn Quốc"
        );

        Assert.Equal("SHD-SALES-001", employee.EmployeeCode);
        Assert.Equal(partyId, employee.PartyId);
        Assert.True(employee.IsSalesman);
        Assert.Equal(50, employee.MaxActiveLeads);
        Assert.True(employee.IsAutoLeadAssigned);
        Assert.Equal("Active", employee.Status);
        Assert.False(employee.IsDeleted);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Employee_Constructor_EmptyCode_ThrowsBusinessRuleViolationException(string invalidCode)
    {
        Assert.Throws<BusinessRuleViolationException>(() => new Employee(
            invalidCode,
            Guid.NewGuid(),
            null,
            Guid.NewGuid(),
            null,
            null,
            "Tuyển sinh",
            "Tư vấn viên",
            "Salesman",
            "FullTime",
            null,
            null,
            "Active",
            true,
            50,
            true,
            null
        ));
    }

    [Fact]
    public void Employee_Update_ModifiesFieldsAndMarksUpdated()
    {
        var employee = new Employee(
            "SHD-SALES-001",
            Guid.NewGuid(),
            null,
            Guid.NewGuid(),
            null,
            null,
            "Tuyển sinh",
            "Tư vấn viên",
            "Salesman",
            "FullTime",
            null,
            null,
            "Active",
            true,
            50,
            true,
            null
        );

        employee.Update(
            null,
            employee.LegalEntityId,
            null,
            null,
            "Phòng Xử lý hồ sơ",
            "Cán bộ xử lý",
            "ProcessingOfficer",
            "FullTime",
            null,
            null,
            "Active",
            false,
            0,
            false,
            "Chuyển phòng ban"
        );

        Assert.Equal("Phòng Xử lý hồ sơ", employee.Department);
        Assert.Equal("Cán bộ xử lý", employee.JobTitle);
        Assert.Equal("ProcessingOfficer", employee.EmployeeRoleType);
        Assert.False(employee.IsSalesman);
        Assert.Equal(0, employee.MaxActiveLeads);
        Assert.NotNull(employee.UpdatedAtUtc);
    }

    [Fact]
    public void Employee_SoftDelete_SetsIsDeletedAndTimestamp()
    {
        var employee = new Employee(
            "SHD-EMP-001",
            Guid.NewGuid(),
            null,
            Guid.NewGuid(),
            null,
            null,
            "Ban Giám Đốc",
            "Quản trị",
            "Manager",
            "FullTime",
            null,
            null,
            "Active",
            false,
            0,
            false,
            null
        );

        employee.SoftDelete();

        Assert.True(employee.IsDeleted);
        Assert.NotNull(employee.DeletedAtUtc);
    }

    [Fact]
    public void CreateEmployeeValidator_ValidRequest_PassesValidation()
    {
        var request = new CreateEmployeeRequest
        {
            EmployeeCode = "SHD-SALES-002",
            FirstName = "Văn A",
            LastName = "Nguyễn",
            Email = "vana.nguyen@shd.edu.vn",
            PhoneNumber = "0901234567",
            CitizenId = "001095012345",
            LegalEntityId = Guid.NewGuid(),
            Department = "Phòng Tuyển sinh",
            JobTitle = "Tư vấn viên",
            EmployeeRoleType = "Salesman",
            IsSalesman = true,
            MaxActiveLeads = 50,
            IsAutoLeadAssigned = true,
        };

        var result = _createValidator.TestValidate(request);
        result.ShouldNotHaveAnyValidationErrors();
    }

    // Mã trống là hợp lệ ở validator: khi đã cấu hình công thức, hệ thống tự sinh mã (DEC-EMP-01);
    // khi chưa có công thức, service trả EMPLOYEE_CODE_REQUIRED (xem HrmEmployeeRecordE1Tests).
    [Theory]
    [InlineData("SHD EMP 001")] // Contains spaces
    [InlineData("NV@001")]
    public void CreateEmployeeValidator_InvalidCode_HasValidationError(string code)
    {
        var request = new CreateEmployeeRequest
        {
            EmployeeCode = code,
            FirstName = "An",
            LastName = "Nguyễn",
            LegalEntityId = Guid.NewGuid(),
            Department = "Tuyển sinh",
            JobTitle = "Tư vấn viên",
        };

        var result = _createValidator.TestValidate(request);
        result.ShouldHaveValidationErrorFor(x => x.EmployeeCode);
    }

    [Theory]
    [InlineData("not-an-email")]
    [InlineData("abc@")]
    public void CreateEmployeeValidator_InvalidEmail_HasValidationError(string email)
    {
        var request = new CreateEmployeeRequest
        {
            EmployeeCode = "SHD-001",
            FirstName = "An",
            LastName = "Nguyễn",
            Email = email,
            LegalEntityId = Guid.NewGuid(),
            Department = "Tuyển sinh",
            JobTitle = "Tư vấn viên",
        };

        var result = _createValidator.TestValidate(request);
        result.ShouldHaveValidationErrorFor(x => x.Email);
    }

    [Fact]
    public void CreateEmployeeValidator_NegativeMaxLeads_HasValidationError()
    {
        var request = new CreateEmployeeRequest
        {
            EmployeeCode = "SHD-001",
            FirstName = "An",
            LastName = "Nguyễn",
            LegalEntityId = Guid.NewGuid(),
            Department = "Tuyển sinh",
            JobTitle = "Tư vấn viên",
            MaxActiveLeads = -5,
        };

        var result = _createValidator.TestValidate(request);
        result.ShouldHaveValidationErrorFor(x => x.MaxActiveLeads);
    }

    [Fact]
    public void Employee_Constructor_WithPositionAndGrade_SetsCorrectly()
    {
        var posId = Guid.NewGuid();
        var gradeId = Guid.NewGuid();
        var emp = new Employee(
            "EMP-TEST-01",
            Guid.NewGuid(),
            null,
            Guid.NewGuid(),
            null,
            null,
            "Phòng Tuyển sinh",
            "Chuyên viên Tuyển sinh",
            "Salesman",
            "FullTime",
            null,
            DateTime.UtcNow.Date,
            "Active",
            true,
            50,
            true,
            null,
            posId,
            gradeId
        );

        Assert.Equal(posId, emp.PositionId);
        Assert.Equal(gradeId, emp.JobGradeId);
        Assert.Equal("Chuyên viên Tuyển sinh", emp.JobTitle);
    }

    [Fact]
    public void WorkAssignment_Constructor_WithPositionAndGrade_SetsCorrectly()
    {
        var posId = Guid.NewGuid();
        var gradeId = Guid.NewGuid();
        var wa = new WorkAssignment(
            Guid.NewGuid(),
            Guid.NewGuid(),
            null,
            null,
            "Phòng Đào tạo",
            "Team Nhật",
            "Giảng viên Tiếng Nhật",
            "Level 3 - Junior",
            null,
            true,
            DateTime.UtcNow.Date,
            null,
            "Thành lập phân công",
            null,
            posId,
            gradeId
        );

        Assert.Equal(posId, wa.PositionId);
        Assert.Equal(gradeId, wa.JobGradeId);
        Assert.Equal("Giảng viên Tiếng Nhật", wa.PositionTitle);
        Assert.Equal("Level 3 - Junior", wa.JobGrade);
    }

    [Fact]
    public void CreateEmployeeValidator_WithPositionId_AllowsEmptyJobTitle()
    {
        var request = new CreateEmployeeRequest
        {
            EmployeeCode = "SHD-002",
            FirstName = "Hải",
            LastName = "Trần",
            LegalEntityId = Guid.NewGuid(),
            Department = "Tuyển sinh",
            PositionId = Guid.NewGuid(),
            JobTitle = "", // Trống nhưng đã chọn PositionId
        };

        var result = _createValidator.TestValidate(request);
        result.ShouldNotHaveValidationErrorFor(x => x.JobTitle);
    }
}
