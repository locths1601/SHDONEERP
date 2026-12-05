using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Organization.DTOs;
using ShdOneErp.Application.Modules.Organization.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

public class OrgUnitServiceTests
{
    private readonly Mock<ICurrentUser> _currentUserMock = new();
    private readonly Mock<IPermissionResolver> _permissionResolverMock = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _legalEntityId = Guid.NewGuid();

    public OrgUnitServiceTests()
    {
        _currentUserMock.Setup(u => u.UserId).Returns(_userId);
        _currentUserMock.Setup(u => u.IsAdmin).Returns(true);

        _permissionResolverMock
            .Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        _permissionResolverMock
            .Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private ShdOneErpDbContext CreateInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        var context = new ShdOneErpDbContext(options);

        // Seed LegalEntity
        var le = new LegalEntity(
            "SHD",
            "Công ty Cổ phần Giáo dục & Du học Quốc tế SHD",
            status: ShdOneErp.Domain.Enums.EntityStatus.Active);
        typeof(LegalEntity).GetProperty("Id")!.SetValue(le, _legalEntityId);
        context.LegalEntities.Add(le);
        context.SaveChanges();

        return context;
    }

    [Fact]
    public async Task CreateAsync_WhenValidRoot_ShouldCreateOrgUnitAndHistory()
    {
        // Arrange
        using var context = CreateInMemoryDbContext();
        var service = new OrgUnitWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);

        var request = new CreateOrgUnitRequest
        {
            LegalEntityId = _legalEntityId,
            ParentOrgUnitId = null,
            Code = "DIV-SALES",
            Name = "Khối Tuyển Sinh",
            ShortName = "K.Tuyển Sinh",
            OrgUnitType = "Division",
            SortOrder = 10,
            Status = "Active"
        };

        // Act
        var result = await service.CreateAsync(request);

        // Assert
        result.Success.Should().BeTrue();
        result.Data.Should().NotBeEmpty();

        var unit = await context.OrgUnits.FirstOrDefaultAsync(u => u.Id == result.Data);
        unit.Should().NotBeNull();
        unit!.Code.Should().Be("DIV-SALES");

        var history = await context.OrgUnitHierarchyHistories.FirstOrDefaultAsync(h => h.OrgUnitId == result.Data);
        history.Should().NotBeNull();
        history!.ChangeReason.Should().Contain("Khởi tạo");
    }

    [Fact]
    public async Task MoveAsync_WhenCycleDetected_ShouldRejectWithCycleError()
    {
        // Arrange
        using var context = CreateInMemoryDbContext();
        var service = new OrgUnitWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);

        // Create Division A -> Department B -> Section C
        var divA = new OrgUnit(_legalEntityId, null, "DIV-A", "Khối A", null, "Division");
        var deptB = new OrgUnit(_legalEntityId, divA.Id, "DEPT-B", "Phòng B", null, "Department");
        var secC = new OrgUnit(_legalEntityId, deptB.Id, "SEC-C", "Bộ phận C", null, "Section");

        var rv = new byte[] { 1, 0, 0, 0, 0, 0, 0, 1 };
        divA.RowVersion = rv;

        context.OrgUnits.AddRange(divA, deptB, secC);
        await context.SaveChangesAsync();

        // Attempt to move Div A under Sec C (creating cycle A -> B -> C -> A)
        var moveRequest = new MoveOrgUnitRequest
        {
            NewParentOrgUnitId = secC.Id,
            ChangeReason = "Tái cơ cấu",
            RowVersionBase64 = Convert.ToBase64String(rv)
        };

        // Act
        var result = await service.MoveAsync(divA.Id, moveRequest);

        // Assert
        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("CYCLE_DETECTED");
        result.Message.Should().Contain("vòng lặp");
    }

    [Fact]
    public async Task DeleteAsync_WhenHasActiveEmployees_ShouldReject()
    {
        // Arrange
        using var context = CreateInMemoryDbContext();
        var service = new OrgUnitWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);

        var dept = new OrgUnit(_legalEntityId, null, "DEPT-SALES", "Phòng Tuyển Sinh", null, "Department");
        context.OrgUnits.Add(dept);

        var assignment = new WorkAssignment(
            employmentId: Guid.NewGuid(),
            employeeId: Guid.NewGuid(),
            businessUnitId: null,
            branchId: null,
            departmentName: "Phòng Tuyển Sinh",
            teamName: null,
            positionTitle: "Chuyên viên",
            jobGrade: null,
            reportingManagerEmployeeId: null,
            isPrimary: true,
            effectiveFrom: DateTime.UtcNow.Date.AddMonths(-1),
            effectiveTo: null,
            changeReason: null,
            orgUnitId: dept.Id);
        context.WorkAssignments.Add(assignment);

        await context.SaveChangesAsync();

        // Act
        var result = await service.DeleteAsync(dept.Id);

        // Assert
        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("HAS_ACTIVE_EMPLOYEES");
    }

    [Fact]
    public async Task DeleteAsync_WhenHasChildUnits_ShouldReject()
    {
        // Arrange
        using var context = CreateInMemoryDbContext();
        var service = new OrgUnitWriteService(context, _currentUserMock.Object, _permissionResolverMock.Object);

        var div = new OrgUnit(_legalEntityId, null, "DIV-A", "Khối A", null, "Division");
        var dept = new OrgUnit(_legalEntityId, div.Id, "DEPT-B", "Phòng B", null, "Department");
        context.OrgUnits.AddRange(div, dept);
        await context.SaveChangesAsync();

        // Act
        var result = await service.DeleteAsync(div.Id);

        // Assert
        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("HAS_CHILDREN");
    }
}
