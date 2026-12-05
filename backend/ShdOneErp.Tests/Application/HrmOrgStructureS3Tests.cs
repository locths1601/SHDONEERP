using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Application.Modules.Organization.DTOs;
using ShdOneErp.Application.Modules.Organization.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>HRM-SETUP-001 / S3 — chức danh, chức vụ theo bộ phận, bộ mẫu, thang cấp bậc, kiểm tra phân công.</summary>
public class HrmOrgStructureS3Tests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private static readonly Guid LegalEntityB = Guid.NewGuid();
    private static readonly DateTime Today = new(2026, 12, 1);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly HashSet<string> _anyScope = new();

    public HrmOrgStructureS3Tests()
    {
        _currentUser.Setup(u => u.UserId).Returns(Guid.NewGuid());
        _permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => _anyScope.Contains(code));
    }

    // ------------------------------------------------------------------ Dữ liệu mẫu

    private sealed class Org
    {
        public OrgUnit Division = null!;
        public OrgUnit Department = null!;
        public OrgUnit Team = null!;
        public PositionType DivHead = null!, DeptHead = null!, Deputy = null!, TeamLead = null!, Staff = null!;
        public OrgUnitPosition DivisionHead = null!, DepartmentHead = null!, DepartmentDeputy = null!, DepartmentStaff = null!, TeamHead = null!, TeamStaff = null!;
        public Job SalesJob = null!;
        public GradeScale GroupScale = null!;
        public Grade G1 = null!, G2 = null!, G3 = null!;
    }

    private static ShdOneErpDbContext CreateContext(out Org org)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        foreach (var (id, code) in new[] { (LegalEntityA, "SHDHCM"), (LegalEntityB, "SHDHN") })
        {
            var le = new LegalEntity(code, $"Pháp nhân {code}", status: EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }

        org = new Org();
        org.Division = new OrgUnit(LegalEntityA, null, "DIV-SALES", "Khối Kinh doanh", null, "Division");
        org.Department = new OrgUnit(LegalEntityA, org.Division.Id, "DEPT-SALES", "Phòng Tuyển sinh", null, "Department");
        org.Team = new OrgUnit(LegalEntityA, org.Department.Id, "TEAM-KOR", "Nhóm Hàn Quốc", null, "Team");
        context.OrgUnits.AddRange(org.Division, org.Department, org.Team);

        org.DivHead = new PositionType("DIV_HEAD", "Giám đốc Khối", null, 20, 2, true, true);
        org.DeptHead = new PositionType("DEPT_HEAD", "Trưởng phòng", null, 30, 3, true, true);
        org.Deputy = new PositionType("DEPT_DEPUTY", "Phó phòng", null, 40, 4, true, false);
        org.TeamLead = new PositionType("TEAM_LEAD", "Trưởng nhóm", null, 60, 6, true, true);
        org.Staff = new PositionType("STAFF", "Nhân viên", null, 90, 9, false, false, isSystem: true);
        context.PositionTypes.AddRange(org.DivHead, org.DeptHead, org.Deputy, org.TeamLead, org.Staff);

        org.DivisionHead = new OrgUnitPosition(LegalEntityA, org.Division.Id, org.DivHead.Id, "HEAD", "Giám đốc Khối Kinh doanh", null, 10, true, 1);
        org.DepartmentHead = new OrgUnitPosition(LegalEntityA, org.Department.Id, org.DeptHead.Id, "HEAD", "Trưởng Phòng Tuyển sinh", null, 10, true, 1);
        org.DepartmentDeputy = new OrgUnitPosition(LegalEntityA, org.Department.Id, org.Deputy.Id, "DEPUTY", "Phó Phòng Tuyển sinh", null, 20, false, 1);
        org.DepartmentStaff = new OrgUnitPosition(LegalEntityA, org.Department.Id, org.Staff.Id, "STAFF", "Nhân viên Phòng Tuyển sinh", null, 90, false, null);
        org.TeamHead = new OrgUnitPosition(LegalEntityA, org.Team.Id, org.TeamLead.Id, "HEAD", "Trưởng Nhóm Hàn Quốc", null, 10, true, 1);
        org.TeamStaff = new OrgUnitPosition(LegalEntityA, org.Team.Id, org.Staff.Id, "STAFF", "Nhân viên Nhóm Hàn Quốc", null, 90, false, null);
        context.OrgUnitPositions.AddRange(org.DivisionHead, org.DepartmentHead, org.DepartmentDeputy, org.DepartmentStaff, org.TeamHead, org.TeamStaff);

        var family = new JobFamily(null, "SALES", "Kinh doanh", null, 10);
        org.SalesJob = new Job(null, "SALES_SPECIALIST", "Chuyên viên Tư vấn Tuyển sinh", null, 10, family.Id, EmployeeRoleTypes.Salesman);
        context.JobFamilies.Add(family);
        context.Jobs.Add(org.SalesJob);

        org.GroupScale = new GradeScale("SHD_COMMON", "Thang chung SHD", null, 10, GradeScaleScopes.Group, null, null);
        org.G1 = new Grade(org.GroupScale.Id, "B1", "Bậc 1", null, 1);
        org.G2 = new Grade(org.GroupScale.Id, "B2", "Bậc 2", null, 2);
        org.G3 = new Grade(org.GroupScale.Id, "B3", "Bậc 3", null, 3);
        context.GradeScales.Add(org.GroupScale);
        context.Grades.AddRange(org.G1, org.G2, org.G3);

        context.SaveChanges();
        return context;
    }

    private HrmOrgStructureWriteService WriteService(ShdOneErpDbContext context) => new(context, _currentUser.Object, _permissions.Object);

    private static AssignmentCatalogInput Input(OrgUnit unit, OrgUnitPosition position, Guid? gradeId = null, bool primary = true, string? reason = null, Guid? employeeId = null) => new()
    {
        LegalEntityId = LegalEntityA,
        OrgUnitId = unit.Id,
        OrgUnitPositionId = position.Id,
        GradeId = gradeId,
        IsPrimary = primary,
        EffectiveDate = Today,
        OverQuotaReason = reason,
        EmployeeId = employeeId
    };

    private static (Employee Employee, WorkAssignment Assignment) Holder(ShdOneErpDbContext context, OrgUnitPosition position, OrgUnit unit, string code)
    {
        var employee = new Employee(code, Guid.NewGuid(), null, LegalEntityA, null, null, unit.Name, position.Name, "Manager", "FullTime",
            null, Today.AddYears(-1), "Active", false, 0, false, null);
        var employment = new Employment(employee.Id, LegalEntityA, $"REL-{code}", "FullTime", "Active", Today.AddYears(-1));
        var assignment = new WorkAssignment(employment.Id, employee.Id, null, null, unit.Name, null, position.Name, null, null, true,
            Today.AddYears(-1), orgUnitId: unit.Id, orgUnitPositionId: position.Id);
        context.Employees.Add(employee);
        context.Employments.Add(employment);
        context.WorkAssignments.Add(assignment);
        context.SaveChanges();
        return (employee, assignment);
    }

    // ================================================================== Domain

    [Fact]
    public void PositionType_HeadOfUnit_MustBeManagerial()
    {
        var act = () => new PositionType("X", "X", null, 1, 5, isManagerial: false, isHeadOfUnit: true);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_HEAD_MUST_BE_MANAGERIAL");
    }

    [Fact]
    public void PositionTemplate_RendersUnitName()
    {
        var template = new PositionTemplate("Department", Guid.NewGuid(), "head", "Trưởng {UNIT}", true, 1, 10);
        template.PositionCode.Should().Be("HEAD");
        template.RenderName("Phòng Tuyển sinh").Should().Be("Trưởng Phòng Tuyển sinh");
    }

    [Fact]
    public void GradeScale_OrgUnitScope_RequiresUnit()
    {
        var act = () => new GradeScale("T", "Thang", null, 1, GradeScaleScopes.OrgUnit, LegalEntityA, null);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_SCALE_SCOPE_REQUIRED");
    }

    [Fact]
    public void Grade_SalaryBand_MustBeOrdered()
    {
        var grade = new Grade(Guid.NewGuid(), "B1", "Bậc 1", null, 1);
        var act = () => grade.SetSalaryBand(10_000_000, 8_000_000, 12_000_000);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_INVALID_SALARY_BAND");
    }

    [Fact]
    public void Job_RejectsUnknownRoleType()
    {
        var act = () => new Job(null, "J", "Job", null, 1, null, "Pilot");
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_INVALID_ROLE_TYPE");
    }

    // ================================================================== Chức vụ theo bộ phận

    [Fact]
    public async Task CreatePosition_SecondHeadInUnit_IsRejected()
    {
        using var context = CreateContext(out var org);
        var result = await WriteService(context).CreatePositionAsync(new CreateOrgUnitPositionRequest
        {
            OrgUnitId = org.Department.Id, Code = "HEAD2", PositionTypeId = org.DeptHead.Id, Name = "Trưởng phòng 2", IsHead = true
        });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("HEAD_ALREADY_EXISTS");
    }

    [Fact]
    public async Task CreatePosition_DuplicateCodeInUnit_IsRejected_ButSameCodeInOtherUnitIsFine()
    {
        using var context = CreateContext(out var org);
        var service = WriteService(context);

        var duplicate = await service.CreatePositionAsync(new CreateOrgUnitPositionRequest
        {
            OrgUnitId = org.Department.Id, Code = "staff", PositionTypeId = org.Staff.Id, Name = "Nhân viên khác"
        });
        duplicate.ErrorCode.Should().Be("DUPLICATE_CODE");

        var otherUnit = await service.CreatePositionAsync(new CreateOrgUnitPositionRequest
        {
            OrgUnitId = org.Division.Id, Code = "STAFF", PositionTypeId = org.Staff.Id, Name = "Nhân viên Khối Kinh doanh", HeadcountQuota = 3
        });
        otherUnit.Success.Should().BeTrue();
    }

    [Fact]
    public async Task UpdatePosition_ReportsToCycle_IsRejected()
    {
        using var context = CreateContext(out var org);
        var service = WriteService(context);

        // Phó phòng báo cáo Trưởng nhóm, rồi cho Trưởng nhóm báo cáo Phó phòng → vòng lặp
        org.DepartmentDeputy.SetAttributes(false, org.TeamHead.Id, 1, null, null, null, true);
        context.SaveChanges();

        var result = await service.UpdatePositionAsync(org.TeamHead.Id, new UpdateOrgUnitPositionRequest
        {
            PositionTypeId = org.TeamLead.Id, Name = org.TeamHead.Name, IsHead = true, HeadcountQuota = 1,
            ReportsToOrgUnitPositionId = org.DepartmentDeputy.Id, RowVersionBase64 = Convert.ToBase64String(org.TeamHead.RowVersion)
        });

        result.ErrorCode.Should().Be("REPORTS_TO_CYCLE");
    }

    [Fact]
    public async Task DeactivatePosition_WithHolders_IsRejected()
    {
        using var context = CreateContext(out var org);
        Holder(context, org.DepartmentHead, org.Department, "NV001");

        var result = await WriteService(context).ChangePositionStatusAsync(org.DepartmentHead.Id, false,
            new ChangeOrgStructureStatusRequest { RowVersionBase64 = Convert.ToBase64String(org.DepartmentHead.RowVersion) });

        result.ErrorCode.Should().Be("HAS_DEPENDENT_RECORDS");
    }

    [Fact]
    public async Task CreatePosition_GradeRangeOutsideApplicableScale_IsRejected()
    {
        using var context = CreateContext(out var org);
        var service = WriteService(context);
        var otherScale = new GradeScale("SALES", "Thang Sales", null, 1, GradeScaleScopes.LegalEntity, LegalEntityB, null);
        var foreignGrade = new Grade(otherScale.Id, "S1", "Sales 1", null, 1);
        context.GradeScales.Add(otherScale);
        context.Grades.Add(foreignGrade);
        context.SaveChanges();

        var result = await service.CreatePositionAsync(new CreateOrgUnitPositionRequest
        {
            OrgUnitId = org.Department.Id, Code = "SENIOR", PositionTypeId = org.Staff.Id, Name = "Chuyên viên cao cấp", MinGradeId = foreignGrade.Id
        });

        result.ErrorCode.Should().Be("GRADE_NOT_IN_SCALE");
    }

    // ================================================================== Bộ mẫu (DEC-ORG-03)

    [Fact]
    public async Task CreateOrgUnit_GeneratesPositionsFromTemplate_InSameSave()
    {
        using var context = CreateContext(out var org);
        context.PositionTemplates.AddRange(
            new PositionTemplate("Team", org.TeamLead.Id, "HEAD", "Trưởng {UNIT}", true, 1, 10),
            new PositionTemplate("Team", org.Staff.Id, "STAFF", "Nhân viên {UNIT}", false, null, 90));
        context.SaveChanges();

        var orgService = new OrgUnitWriteService(context, _currentUser.Object, _permissions.Object, WriteService(context));
        var created = await orgService.CreateAsync(new CreateOrgUnitRequest
        {
            LegalEntityId = LegalEntityA, ParentOrgUnitId = org.Department.Id, Code = "TEAM-JPN", Name = "Nhóm Nhật Bản", OrgUnitType = "Team"
        });

        created.Success.Should().BeTrue();
        var names = context.OrgUnitPositions.Where(p => p.OrgUnitId == created.Data).Select(p => p.Name).ToList();
        names.Should().BeEquivalentTo("Trưởng Nhóm Nhật Bản", "Nhân viên Nhóm Nhật Bản");
    }

    [Fact]
    public async Task GenerateFromTemplate_OnlyAddsMissingCodes_AndNeverASecondHead()
    {
        using var context = CreateContext(out var org);
        context.PositionTemplates.AddRange(
            new PositionTemplate("Department", org.DeptHead.Id, "LEAD", "Trưởng {UNIT}", true, 1, 10),
            new PositionTemplate("Department", org.Staff.Id, "STAFF", "Nhân viên {UNIT}", false, null, 90),
            new PositionTemplate("Department", org.Staff.Id, "INTERN", "Thực tập sinh {UNIT}", false, null, 95));
        context.SaveChanges();

        var result = await WriteService(context).GeneratePositionsFromTemplateAsync(org.Department.Id);

        result.Success.Should().BeTrue();
        result.Data!.CreatedNames.Should().BeEquivalentTo("Thực tập sinh Phòng Tuyển sinh");
    }

    // ================================================================== Thang cấp bậc

    [Fact]
    public async Task CreateGradeScale_SecondActiveScaleInSameScope_IsRejected()
    {
        using var context = CreateContext(out _);
        var result = await WriteService(context).CreateGradeScaleAsync(new CreateGradeScaleRequest { Code = "SHD2", Name = "Thang 2", ScopeType = GradeScaleScopes.Group });
        result.ErrorCode.Should().Be("SCALE_SCOPE_TAKEN");
    }

    [Fact]
    public async Task CreateGrade_SalaryBandIgnoredWithoutCompensationPermission()
    {
        using var context = CreateContext(out var org);
        var service = WriteService(context);

        var hidden = await service.CreateGradeAsync(org.GroupScale.Id, new CreateGradeRequest { Code = "B4", Name = "Bậc 4", Rank = 4, SalaryMin = 10_000_000 });
        context.Grades.Single(g => g.Id == hidden.Data).SalaryMin.Should().BeNull();

        _anyScope.Add("hrm.compensation.view");
        var visible = await service.CreateGradeAsync(org.GroupScale.Id, new CreateGradeRequest { Code = "B5", Name = "Bậc 5", Rank = 5, SalaryMin = 12_000_000 });
        context.Grades.Single(g => g.Id == visible.Data).SalaryMin.Should().Be(12_000_000);

        var duplicateRank = await service.CreateGradeAsync(org.GroupScale.Id, new CreateGradeRequest { Code = "B5B", Name = "Bậc 5B", Rank = 5 });
        duplicateRank.ErrorCode.Should().Be("DUPLICATE_RANK");
    }

    // ================================================================== Kiểm tra phân công

    [Fact]
    public async Task Resolve_PositionFromAnotherUnit_IsRejected()
    {
        using var context = CreateContext(out var org);
        var result = await new AssignmentCatalogResolver(context).ResolveAsync(Input(org.Department, org.TeamStaff));
        result.ErrorCode.Should().Be("POSITION_NOT_IN_UNIT");
    }

    [Fact]
    public async Task Resolve_UnitScaleOverridesGroupScale_ForUnitAndChildren()
    {
        using var context = CreateContext(out var org);
        var deptScale = new GradeScale("SALES_SCALE", "Thang Sales", null, 1, GradeScaleScopes.OrgUnit, LegalEntityA, org.Department.Id);
        var sales1 = new Grade(deptScale.Id, "S1", "Sales 1", null, 1);
        context.GradeScales.Add(deptScale);
        context.Grades.Add(sales1);
        context.SaveChanges();
        var resolver = new AssignmentCatalogResolver(context);

        // Đơn vị con (Nhóm Hàn Quốc) dùng thang của phòng cha → bậc thang chung không hợp lệ (DEC-ORG-05)
        var wrong = await resolver.ResolveAsync(Input(org.Team, org.TeamStaff, org.G1.Id));
        wrong.ErrorCode.Should().Be("GRADE_NOT_IN_SCALE");

        var right = await resolver.ResolveAsync(Input(org.Team, org.TeamStaff, sales1.Id));
        right.Success.Should().BeTrue();
        right.Data!.GradeScaleId.Should().Be(deptScale.Id);

        // Khối (không có thang riêng) vẫn dùng thang chung
        var division = await resolver.ResolveAsync(Input(org.Division, org.DivisionHead, org.G1.Id));
        division.Success.Should().BeTrue();
    }

    [Fact]
    public async Task Resolve_GradeOutsidePositionRange_IsRejected()
    {
        using var context = CreateContext(out var org);
        org.DepartmentStaff.SetAttributes(false, null, null, null, org.G2.Id, org.G3.Id, true);
        context.SaveChanges();

        var result = await new AssignmentCatalogResolver(context).ResolveAsync(Input(org.Department, org.DepartmentStaff, org.G1.Id));
        result.ErrorCode.Should().Be("GRADE_OUT_OF_RANGE");
    }

    [Fact]
    public async Task Resolve_OverQuota_RequiresReason()
    {
        using var context = CreateContext(out var org);
        Holder(context, org.DepartmentDeputy, org.Department, "NV001"); // định biên 1, đã có 1 người
        var resolver = new AssignmentCatalogResolver(context);

        var noReason = await resolver.ResolveAsync(Input(org.Department, org.DepartmentDeputy));
        noReason.ErrorCode.Should().Be("HEADCOUNT_REASON_REQUIRED");

        var withReason = await resolver.ResolveAsync(Input(org.Department, org.DepartmentDeputy, reason: "Tăng cường mùa tuyển sinh"));
        withReason.Success.Should().BeTrue();
        withReason.Data!.QuotaExceeded.Should().BeTrue();
    }

    [Fact]
    public async Task Resolve_ConcurrentOnNonConcurrentPosition_IsRejected()
    {
        using var context = CreateContext(out var org);
        org.DepartmentHead.SetAttributes(true, null, 1, null, null, null, allowConcurrent: false);
        context.SaveChanges();

        var result = await new AssignmentCatalogResolver(context).ResolveAsync(Input(org.Department, org.DepartmentHead, primary: false));
        result.ErrorCode.Should().Be("CONCURRENT_NOT_ALLOWED");
    }

    [Fact]
    public async Task SuggestManager_StaffReportsToUnitHead_HeadReportsToParentHead()
    {
        using var context = CreateContext(out var org);
        var (deptHead, _) = Holder(context, org.DepartmentHead, org.Department, "TP001");
        var (divHead, _) = Holder(context, org.DivisionHead, org.Division, "GD001");
        var resolver = new AssignmentCatalogResolver(context);

        (await resolver.SuggestManagerAsync(org.DepartmentStaff.Id, Today, null)).EmployeeId.Should().Be(deptHead.Id);
        (await resolver.SuggestManagerAsync(org.DepartmentHead.Id, Today, null)).EmployeeId.Should().Be(divHead.Id);
        // Nhóm chưa có người làm trưởng nhóm → chức vụ cấp trên vẫn trả về, chưa có người
        var team = await resolver.SuggestManagerAsync(org.TeamStaff.Id, Today, null);
        team.ReportsToPositionId.Should().Be(org.TeamHead.Id);
        team.EmployeeId.Should().BeNull();
    }

    // ================================================================== Tiếp nhận theo danh mục

    [Fact]
    public async Task Onboard_WithCatalogSelection_FillsNamesManagerRoleAndAssignmentLinks()
    {
        using var context = CreateContext(out var org);
        var (deptHead, _) = Holder(context, org.DepartmentHead, org.Department, "TP001");
        org.DepartmentStaff.SetAttributes(false, null, null, org.SalesJob.Id, null, null, true);
        context.SaveChanges();
        var service = HrmTestServices.CreateEmployeeWriteService(context);

        var result = await service.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = "NV100",
                FirstName = "An",
                LastName = "Nguyễn Văn",
                LegalEntityId = LegalEntityA,
                OrgUnitId = org.Department.Id,
                OrgUnitPositionId = org.DepartmentStaff.Id,
                GradeId = org.G2.Id,
                EmployeeRoleType = "Other",
                JoinedDate = Today,
                Status = "Probation"
            }
        }, null);

        result.Success.Should().BeTrue(result.Message);
        var employee = context.Employees.Single(e => e.Id == result.Data);
        employee.Department.Should().Be("Phòng Tuyển sinh");
        employee.JobTitle.Should().Be("Chuyên viên Tư vấn Tuyển sinh");
        employee.EmployeeRoleType.Should().Be(EmployeeRoleTypes.Salesman);
        employee.DirectManagerEmployeeId.Should().Be(deptHead.Id);

        var assignment = context.WorkAssignments.Single(w => w.EmployeeId == employee.Id);
        assignment.OrgUnitPositionId.Should().Be(org.DepartmentStaff.Id);
        assignment.JobId.Should().Be(org.SalesJob.Id);
        assignment.GradeId.Should().Be(org.G2.Id);
        assignment.PositionTitle.Should().Be("Nhân viên Phòng Tuyển sinh");
        assignment.JobGrade.Should().Be("Bậc 2");
    }

    [Fact]
    public async Task Onboard_PositionWithoutUnit_IsRejectedByValidator()
    {
        using var context = CreateContext(out var org);
        var result = await HrmTestServices.CreateEmployeeWriteService(context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = "NV101", FirstName = "Bình", LastName = "Trần", LegalEntityId = LegalEntityA,
                OrgUnitPositionId = org.DepartmentStaff.Id, JoinedDate = Today
            }
        }, null);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }
}
