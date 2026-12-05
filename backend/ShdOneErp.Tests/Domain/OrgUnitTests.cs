using FluentAssertions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using Xunit;

namespace ShdOneErp.Tests.Domain;

public class OrgUnitTests
{
    private readonly Guid _testLegalEntityId = Guid.NewGuid();

    [Fact]
    public void Constructor_WhenValidRootUnit_ShouldInitializeCorrectly()
    {
        // Act
        var unit = new OrgUnit(
            _testLegalEntityId,
            parentOrgUnitId: null,
            code: "DIV-SALES",
            name: "Khối Tuyển Sinh",
            shortName: "K.Tuyển Sinh",
            orgUnitType: "Division",
            description: "Mô tả khối kinh doanh",
            sortOrder: 10);

        // Assert
        unit.Id.Should().NotBeEmpty();
        unit.LegalEntityId.Should().Be(_testLegalEntityId);
        unit.ParentOrgUnitId.Should().BeNull();
        unit.Code.Should().Be("DIV-SALES");
        unit.Name.Should().Be("Khối Tuyển Sinh");
        unit.ShortName.Should().Be("K.Tuyển Sinh");
        unit.OrgUnitType.Should().Be("Division");
        unit.Status.Should().Be("Active");
        unit.SortOrder.Should().Be(10);
    }

    [Fact]
    public void Constructor_WhenEmptyLegalEntity_ShouldThrowException()
    {
        // Act
        var act = () => new OrgUnit(
            Guid.Empty,
            null,
            "DEPT-HR",
            "Phòng Nhân sự",
            null,
            "Department");

        // Assert
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Pháp nhân*");
    }

    [Fact]
    public void Constructor_WhenInvalidType_ShouldThrowException()
    {
        // Act
        var act = () => new OrgUnit(
            _testLegalEntityId,
            null,
            "DEPT-HR",
            "Phòng Nhân sự",
            null,
            "InvalidType");

        // Assert
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Loại đơn vị*");
    }

    [Fact]
    public void ChangeParent_WhenSelfParenting_ShouldThrowException()
    {
        // Arrange
        var unit = new OrgUnit(
            _testLegalEntityId,
            null,
            "DIV-SALES",
            "Khối Tuyển Sinh",
            null,
            "Division");

        // Act & Assert
        var act = () => unit.ChangeParent(unit.Id, _testLegalEntityId);
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*không thể tự làm đơn vị cấp trên*");
    }

    [Fact]
    public void ChangeParent_WhenCrossLegalEntity_ShouldThrowException()
    {
        // Arrange
        var unit = new OrgUnit(
            _testLegalEntityId,
            null,
            "DEPT-SALES",
            "Phòng Tuyển Sinh",
            null,
            "Department");

        var differentLegalEntityId = Guid.NewGuid();
        var foreignParentId = Guid.NewGuid();

        // Act & Assert
        var act = () => unit.ChangeParent(foreignParentId, differentLegalEntityId);
        act.Should().Throw<BusinessRuleViolationException>()
            .WithMessage("*Không thể gán đơn vị cha thuộc pháp nhân khác*");
    }

    [Fact]
    public void ChangeParent_WhenValidSameLegalEntity_ShouldUpdateParent()
    {
        // Arrange
        var div = new OrgUnit(
            _testLegalEntityId,
            null,
            "DIV-SALES",
            "Khối Tuyển Sinh",
            null,
            "Division");

        var dept = new OrgUnit(
            _testLegalEntityId,
            null,
            "DEPT-SALES",
            "Phòng Tuyển Sinh",
            null,
            "Department");

        // Act
        dept.ChangeParent(div.Id, _testLegalEntityId, "Cơ cấu lại tổ chức");

        // Assert
        dept.ParentOrgUnitId.Should().Be(div.Id);
    }

    [Fact]
    public void WorkAssignment_ShouldSupportOrgUnitIdIntegration()
    {
        // Arrange
        var orgUnitId = Guid.NewGuid();
        var assignment = new WorkAssignment(
            employmentId: Guid.NewGuid(),
            employeeId: Guid.NewGuid(),
            businessUnitId: null,
            branchId: null,
            departmentName: "Phòng Tuyển Sinh",
            teamName: "Team HN1",
            positionTitle: "Chuyên viên Tuyển sinh",
            jobGrade: "Staff",
            reportingManagerEmployeeId: null,
            isPrimary: true,
            effectiveFrom: DateTime.UtcNow.Date,
            effectiveTo: null,
            changeReason: "Tuyển mới",
            orgUnitId: orgUnitId);

        // Assert
        assignment.OrgUnitId.Should().Be(orgUnitId);
        assignment.DepartmentName.Should().Be("Phòng Tuyển Sinh");

        // Test reassignment
        var newOrgUnitId = Guid.NewGuid();
        assignment.AssignOrgUnit(newOrgUnitId);
        assignment.OrgUnitId.Should().Be(newOrgUnitId);
    }
}
