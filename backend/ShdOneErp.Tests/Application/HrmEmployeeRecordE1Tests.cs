using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Services;
using ShdOneErp.Application.Modules.Hrm.Validators;
using ShdOneErp.Application.Modules.Party360.Duplicates;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Dựng service HRM cho test với InMemory DB, tìm trùng giả lập và quyền giả lập.</summary>
internal static class HrmTestServices
{
    public sealed class FakeFinder : IPartyDuplicateCandidateFinder
    {
        public List<DuplicateCandidateRow> Rows { get; } = new();

        public Task<IReadOnlyList<DuplicateCandidateRow>> FindAsync(DuplicateCheckInput input, Guid? excludePartyId, CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<DuplicateCandidateRow>>(Rows.Where(r => r.PartyId != excludePartyId).ToList());
    }

    public static EmployeeWriteService CreateEmployeeWriteService(
        ShdOneErpDbContext context, FakeFinder? finder = null, ISet<string>? grantedPermissions = null,
        ShdOneErp.Application.Modules.Hrm.Actions.IHrActionService? actions = null)
    {
        var granted = grantedPermissions ?? new HashSet<string>();
        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(Guid.NewGuid());
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => granted.Contains(code));
        permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

        return new EmployeeWriteService(
            context,
            new CreateEmployeeRequestValidator(),
            new UpdateEmployeeRequestValidator(),
            new CreateEmployeeAddressRequestValidator(),
            new CreateWorkAssignmentRequestValidator(),
            new CreateEmploymentContractRequestValidator(),
            new CreateContractAmendmentRequestValidator(),
            new CreateCompensationPackageRequestValidator(),
            new TerminateEmploymentRequestValidator(),
            new PartyDuplicateService(context, finder ?? new FakeFinder(), currentUser.Object, permissions.Object),
            new EmployeeCodeService(context, currentUser.Object, permissions.Object),
            new ShdOneErp.Application.Modules.HrmSetup.Services.AssignmentCatalogResolver(context),
            actions);
    }
}

/// <summary>HRM-EMP-001 bước E1: quy tắc trùng cấu hình được, dùng lại Party, tái tuyển, công thức mã NV, đổi CCCD.</summary>
public class HrmEmployeeRecordE1Tests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private static readonly Guid LegalEntityB = Guid.NewGuid();
    private static readonly DateTime HireDate = new(2026, 12, 1);

    private static ShdOneErpDbContext CreateContext()
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var le = new LegalEntity("SHDHCM", "SHD Hồ Chí Minh", status: EntityStatus.Active);
        typeof(LegalEntity).GetProperty("Id")!.SetValue(le, LegalEntityA);
        context.LegalEntities.Add(le);
        context.SaveChanges();
        return context;
    }

    private static PartyDuplicateRule Rule(string code, string action, string[] criteria, string[]? appliesTo = null, string[]? searchIn = null,
        string? overridePermission = null, bool requireReason = false, int sort = 10) =>
        new(code, code, null, criteria, action, overridePermission, requireReason,
            appliesTo ?? DuplicateContexts.All.ToArray(), searchIn ?? DuplicatePersonGroups.All.ToArray(), sort);

    private static List<PartyDuplicateRule> DefaultRules() => new()
    {
        Rule("ID_NUMBER", DuplicateActions.Block, new[] { DuplicateCriteria.IdNumber }, overridePermission: "party.duplicate.override", sort: 10),
        Rule("NAME_DOB", DuplicateActions.Warn, new[] { DuplicateCriteria.FullName, DuplicateCriteria.DateOfBirth }, sort: 20),
        Rule("PHONE", DuplicateActions.Warn, new[] { DuplicateCriteria.Phone }, sort: 30),
        Rule("NAME_ONLY", DuplicateActions.Off, new[] { DuplicateCriteria.FullName }, sort: 90),
    };

    private static DuplicateCandidateRow Candidate(Guid? partyId = null, bool id = false, bool name = false, bool dob = false, bool phone = false,
        Guid? employeeId = null, bool effective = false, bool student = false) => new()
    {
        PartyId = partyId ?? Guid.NewGuid(),
        FullName = "Nguyễn Văn An",
        DateOfBirth = new DateTime(1998, 5, 12),
        MatchIdNumber = id,
        MatchFullName = name,
        MatchDateOfBirth = dob,
        MatchBirthYear = dob,
        MatchPhone = phone,
        Phone = "0901234567",
        IdNumber = "079203001234",
        EmployeeId = employeeId,
        HasEffectiveEmployment = effective,
        IsStudent = student,
    };

    private static CreateEmployeeRequest NewEmployee(string code = "", string citizenId = "079203001234") => new()
    {
        EmployeeCode = code,
        FirstName = "An",
        LastName = "Nguyễn Văn",
        CitizenId = citizenId,
        PhoneNumber = "0901234567",
        LegalEntityId = LegalEntityA,
        Department = "Phòng Tuyển sinh",
        JobTitle = "Chuyên viên tư vấn",
        JoinedDate = HireDate,
        Status = "Probation",
    };

    // ================================================================ Bộ đánh giá quy tắc

    [Fact]
    public void Evaluate_IdNumberBlocks_NameDobWarns_NameOnlyOffIgnored()
    {
        var rules = DefaultRules();
        var byId = Candidate(id: true);
        var byNameDob = Candidate(name: true, dob: true);
        var byNameOnly = Candidate(name: true);

        var result = DuplicateRuleEvaluator.Evaluate(rules, DuplicateContexts.HrmOnboard, LegalEntityA, new[] { byNameOnly, byNameDob, byId });

        result.Should().HaveCount(2);
        result[0].Candidate.Should().Be(byId);
        result[0].Action.Should().Be(DuplicateActions.Block);
        result[1].Candidate.Should().Be(byNameDob);
        result[1].Action.Should().Be(DuplicateActions.Warn);
    }

    [Fact]
    public void Evaluate_RespectsContextAndSearchGroups()
    {
        var rules = new List<PartyDuplicateRule>
        {
            Rule("PHONE_EDIT_ONLY", DuplicateActions.Warn, new[] { DuplicateCriteria.Phone }, appliesTo: new[] { DuplicateContexts.HrmEdit }),
            Rule("ID_NOT_STUDENTS", DuplicateActions.Block, new[] { DuplicateCriteria.IdNumber },
                searchIn: new[] { DuplicatePersonGroups.EmployeeActive, DuplicatePersonGroups.EmployeeFormer }),
        };

        var result = DuplicateRuleEvaluator.Evaluate(rules, DuplicateContexts.HrmOnboard, null,
            new[] { Candidate(phone: true), Candidate(id: true, student: true) });

        result.Should().BeEmpty("quy tắc SĐT chỉ áp dụng khi sửa hồ sơ, quy tắc CCCD không tìm trong học viên");
    }

    [Fact]
    public void LegalEntityOverride_CanOnlyTighten()
    {
        var phone = Rule("PHONE", DuplicateActions.Warn, new[] { DuplicateCriteria.Phone });
        phone.SetLegalEntityOverride(LegalEntityA, DuplicateActions.Block);

        phone.EffectiveAction(LegalEntityA).Should().Be(DuplicateActions.Block);
        phone.EffectiveAction(LegalEntityB).Should().Be(DuplicateActions.Warn);

        var id = Rule("ID", DuplicateActions.Block, new[] { DuplicateCriteria.IdNumber });
        var loosen = () => id.SetLegalEntityOverride(LegalEntityA, DuplicateActions.Warn);
        loosen.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("DUPLICATE_RULE_OVERRIDE_LOOSER");
    }

    [Fact]
    public void Rule_InvalidCriteria_Throws()
    {
        var act = () => Rule("X", DuplicateActions.Warn, new[] { DuplicateCriteria.DateOfBirth, DuplicateCriteria.BirthYear });
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("DUPLICATE_RULE_INVALID_CRITERIA");
    }

    // ================================================================ Kiểm tra lại khi lưu

    [Fact]
    public async Task Onboard_WarnMatchNotConfirmed_IsRejected_ConfirmedIsLogged()
    {
        await using var context = CreateContext();
        context.PartyDuplicateRules.AddRange(DefaultRules());
        await context.SaveChangesAsync();
        var finder = new HrmTestServices.FakeFinder();
        var other = Candidate(phone: true);
        finder.Rows.Add(other);
        var service = HrmTestServices.CreateEmployeeWriteService(context, finder);

        var rejected = await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV001") }, null);
        rejected.ErrorCode.Should().Be("DUPLICATE_UNCONFIRMED");

        var accepted = await service.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = NewEmployee("NV001"),
            DuplicateResolution = new DuplicateResolution { IgnoredPartyIds = new() { other.PartyId } },
        }, null);

        accepted.Success.Should().BeTrue(accepted.Message);
        var decision = await context.PartyDuplicateDecisions.SingleAsync();
        decision.Decision.Should().Be(DuplicateDecisionTypes.NotSamePerson);
        decision.MatchedPartyId.Should().Be(other.PartyId);
        decision.RuleCodes.Should().Be("PHONE");
    }

    [Fact]
    public async Task Onboard_BlockMatch_RequiresPermissionAndReason()
    {
        await using var context = CreateContext();
        context.PartyDuplicateRules.AddRange(DefaultRules());
        await context.SaveChangesAsync();
        var finder = new HrmTestServices.FakeFinder();
        var sameId = Candidate(id: true);
        finder.Rows.Add(sameId);
        var resolution = new DuplicateResolution { IgnoredPartyIds = new() { sameId.PartyId } };

        var noPermission = await HrmTestServices.CreateEmployeeWriteService(context, finder)
            .OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV001"), DuplicateResolution = resolution }, null);
        noPermission.ErrorCode.Should().Be("DUPLICATE_BLOCKED");

        var withPermission = HrmTestServices.CreateEmployeeWriteService(context, finder, new HashSet<string> { "party.duplicate.override" });
        var noReason = await withPermission.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV001"), DuplicateResolution = resolution }, null);
        noReason.ErrorCode.Should().Be("DUPLICATE_REASON_REQUIRED");

        var ok = await withPermission.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = NewEmployee("NV001"),
            DuplicateResolution = resolution with { Reason = "CCCD ở hồ sơ cũ nhập sai, đã đối chiếu bản gốc" },
        }, null);
        ok.Success.Should().BeTrue(ok.Message);
        (await context.PartyDuplicateDecisions.SingleAsync()).Decision.Should().Be(DuplicateDecisionTypes.OverrideBlock);
    }

    [Fact]
    public async Task Onboard_UseExistingStudentParty_DoesNotCreateNewPerson()
    {
        await using var context = CreateContext();
        var student = new Party(PartyType.Person, "STD-001");
        student.AttachPerson(new Person(student.Id, "An", "Nguyễn Văn", new DateTime(1998, 5, 12)));
        student.AddRole("Student");
        context.Parties.Add(student);
        await context.SaveChangesAsync();

        var result = await HrmTestServices.CreateEmployeeWriteService(context)
            .OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV001"), ExistingPartyId = student.Id }, null);

        result.Success.Should().BeTrue(result.Message);
        (await context.Parties.CountAsync()).Should().Be(1);
        (await context.Employees.SingleAsync()).PartyId.Should().Be(student.Id);
        var reloaded = await context.Parties.Include(p => p.Roles).Include(p => p.Identifications).SingleAsync();
        reloaded.Roles.Select(r => r.RoleType).Should().Contain(new[] { "Student", "Employee" });
        reloaded.Identifications.Should().ContainSingle(i => i.IdentificationNumber == "079203001234" && i.IsActive);
        (await context.PartyDuplicateDecisions.SingleAsync()).Decision.Should().Be(DuplicateDecisionTypes.UseExisting);
    }

    [Fact]
    public async Task Onboard_Rehire_KeepsEmployeeAndCode_OpensNewEmployment()
    {
        await using var context = CreateContext();
        var service = HrmTestServices.CreateEmployeeWriteService(context);
        var first = await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV001") with { JoinedDate = new DateTime(2024, 1, 1) } }, null);
        (await service.TerminateEmploymentAsync(first.Data, new TerminateEmploymentRequest { EndDate = new DateTime(2025, 6, 30), Reason = "Nghỉ" }, null)).Success.Should().BeTrue();

        var rehire = await service.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = NewEmployee("BO_QUA") with { Department = "Phòng Hồ sơ" },
            RehireEmployeeId = first.Data,
        }, null);

        rehire.Success.Should().BeTrue(rehire.Message);
        rehire.Data.Should().Be(first.Data);
        var employee = await context.Employees.SingleAsync();
        employee.EmployeeCode.Should().Be("NV001");
        employee.Status.Should().Be("Probation");
        employee.Department.Should().Be("Phòng Hồ sơ");
        (await context.Employments.CountAsync()).Should().Be(2);
        (await context.EmploymentEvents.AnyAsync(e => e.EventCode == "REHIRED")).Should().BeTrue();
        (await context.Parties.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task Onboard_RehireActiveEmployee_IsRejected_AndExistingPartyOfFormerEmployeeRequiresRehire()
    {
        await using var context = CreateContext();
        var service = HrmTestServices.CreateEmployeeWriteService(context);
        var first = await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV001") }, null);

        (await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee(), RehireEmployeeId = first.Data }, null))
            .ErrorCode.Should().Be("EMPLOYEE_ALREADY_ACTIVE");

        // Service so ngày làm việc cuối với ngày thật (DateTime.UtcNow.Date), nên ngày nghỉ phải tính từ hôm nay,
        // không từ HireDate cố định — nếu không test hỏng khi lịch vượt qua ngày cố định đó.
        var lastWorkingDay = DateTime.UtcNow.Date.AddDays(10);
        (await service.TerminateEmploymentAsync(first.Data, new TerminateEmploymentRequest { EndDate = lastWorkingDay, Reason = "Nghỉ" }, null))
            .Success.Should().BeTrue();
        var partyId = (await context.Employees.SingleAsync()).PartyId;
        // Ngày làm việc cuối còn ở tương lai → vẫn đang làm việc, chưa tái tuyển dụng được
        (await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV002"), ExistingPartyId = partyId }, null))
            .ErrorCode.Should().Be("EMPLOYEE_ALREADY_ACTIVE");

        // Qua ngày làm việc cuối (job nền) → đã nghỉ, phải đi luồng tái tuyển dụng
        await new HrmScheduledStatusService(context).ApplyDueAsync(lastWorkingDay.AddDays(1));
        (await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("NV002"), ExistingPartyId = partyId }, null))
            .ErrorCode.Should().Be("REHIRE_REQUIRED");
    }

    // ================================================================ Công thức mã nhân viên

    [Theory]
    [InlineData("SHD{YY}", "EMPLOYEE_CODE_RULE_PATTERN_SEQ")]
    [InlineData("SHD{SEQ:4}{SEQ:2}", "EMPLOYEE_CODE_RULE_PATTERN_SEQ")]
    [InlineData("SHD{XX}{SEQ:4}", "EMPLOYEE_CODE_RULE_PATTERN_TOKEN")]
    [InlineData("SHĐ{SEQ:4}", "EMPLOYEE_CODE_RULE_PATTERN_CHARS")]
    public void Pattern_Invalid_Throws(string pattern, string code)
    {
        var act = () => EmployeeCodeRule.ValidatePattern(pattern);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be(code);
    }

    [Fact]
    public void Render_ReplacesTokens_AndRequiresBranchWhenUsed()
    {
        var rule = new EmployeeCodeRule(null, "Chung", "{LE}-{BR}-{YYYY}{MM}-{SEQ:3}", EmployeeCodeSequenceScopes.Global, EmployeeCodeSequenceResets.Monthly, 1, false);

        rule.Render(new EmployeeCodeContext("shdhcm", "q1", HireDate), 7).Should().Be("SHDHCM-Q1-202612-007");
        rule.SequenceKey(HireDate).Should().Be("GLOBAL|202612");

        var missingBranch = () => rule.Render(new EmployeeCodeContext("SHDHCM", null, HireDate), 1);
        missingBranch.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("EMPLOYEE_CODE_CONTEXT_MISSING");
    }

    [Fact]
    public async Task Onboard_WithRule_GeneratesSequentialCodes_IgnoringManualCode_AndSkippingTakenOnes()
    {
        await using var context = CreateContext();
        context.EmployeeCodeRules.Add(new EmployeeCodeRule(null, "Chung", "SHD{YY}{SEQ:4}", EmployeeCodeSequenceScopes.Global, EmployeeCodeSequenceResets.Yearly, 1, false));
        await context.SaveChangesAsync();
        var service = HrmTestServices.CreateEmployeeWriteService(context);

        var first = await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("TU_NHAP", citizenId: "079095000001") }, null);
        // Mã SHD260002 đã có người dùng (nhập tay từ trước) — phải bỏ qua
        (await HrmTestServices.CreateEmployeeWriteService(context).OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee(citizenId: "079095000002") }, null)).Success.Should().BeTrue();
        var taken = await context.Employees.SingleAsync(e => e.EmployeeCode == "SHD260002");
        typeof(Employee).GetProperty(nameof(Employee.EmployeeCode))!.SetValue(taken, "SHD260003");
        await context.SaveChangesAsync();

        var third = await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee(citizenId: "079095000003") }, null);

        first.Success.Should().BeTrue(first.Message);
        third.Success.Should().BeTrue(third.Message);
        var codes = await context.Employees.Select(e => e.EmployeeCode).ToListAsync();
        codes.Should().BeEquivalentTo(new[] { "SHD260001", "SHD260003", "SHD260004" });
        (await context.EmployeeCodeSequences.SingleAsync()).LastValue.Should().Be(4);
    }

    [Fact]
    public async Task Onboard_RuleAllowsEdit_UsesManualCode_OtherwiseGenerates()
    {
        await using var context = CreateContext();
        context.EmployeeCodeRules.Add(new EmployeeCodeRule(LegalEntityA, "Riêng HCM", "HCM{SEQ:3}", EmployeeCodeSequenceScopes.PerRule, EmployeeCodeSequenceResets.Never, 100, true));
        context.EmployeeCodeRules.Add(new EmployeeCodeRule(null, "Chung", "SHD{SEQ:4}", EmployeeCodeSequenceScopes.Global, EmployeeCodeSequenceResets.Never, 1, false));
        await context.SaveChangesAsync();
        var service = HrmTestServices.CreateEmployeeWriteService(context);

        (await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee("hcm-dac-biet", citizenId: "079095000001") }, null)).Success.Should().BeTrue();
        (await service.OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee(citizenId: "079095000002") }, null)).Success.Should().BeTrue();

        var codes = await context.Employees.Select(e => e.EmployeeCode).ToListAsync();
        codes.Should().BeEquivalentTo(new[] { "HCM-DAC-BIET", "HCM100" }, "pháp nhân có công thức riêng được ưu tiên, số bắt đầu 100");
    }

    [Fact]
    public async Task Onboard_NoRuleAndNoCode_IsRejected()
    {
        await using var context = CreateContext();
        var result = await HrmTestServices.CreateEmployeeWriteService(context).OnboardAsync(new OnboardEmployeeRequest { Employee = NewEmployee() }, null);

        result.ErrorCode.Should().Be("EMPLOYEE_CODE_REQUIRED");
    }

    // ================================================================ Đổi CCCD / liên hệ (E4)

    [Fact]
    public void ReplaceIdentification_DeactivatesOldNumber()
    {
        var party = new Party(PartyType.Person, "P1");
        party.AddIdentification("CitizenId", "001");

        party.ReplaceIdentification("CitizenId", "002").Should().BeTrue();
        party.ReplaceIdentification("CitizenId", "002").Should().BeFalse();

        party.Identifications.Should().HaveCount(2);
        party.Identifications.Single(i => i.IsActive).IdentificationNumber.Should().Be("002");
    }

    [Fact]
    public void SetPrimaryContact_DoesNotDuplicateSameValue()
    {
        var party = new Party(PartyType.Person, "P1");
        party.SetPrimaryContact(ContactType.Phone, "0901234567");
        party.SetPrimaryContact(ContactType.Phone, "0909999999");
        party.SetPrimaryContact(ContactType.Phone, " 0901234567 ");

        party.ContactMethods.Should().HaveCount(2);
        party.ContactMethods.Single(c => c.IsPrimary).Value.Should().Be("0901234567");
    }

    [Fact]
    public void Masking_HidesMostDigits()
    {
        PartyDuplicateService.MaskPhone("0901234567").Should().Be("090****567");
        PartyDuplicateService.MaskIdNumber("079203001234").Should().Be("********1234");
        PartyDuplicateService.MaskEmail("an.nguyen@shd.edu.vn").Should().Be("a***@shd.edu.vn");
    }
}
