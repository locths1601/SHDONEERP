using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>HRM-SETUP-001 / S1 — danh mục nền: quy tắc domain + service (phạm vi, trùng mã, chồng lấn, trạng thái).</summary>
public class HrmSetupCatalogTests
{
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _legalEntityId = Guid.NewGuid();
    private readonly Guid _otherLegalEntityId = Guid.NewGuid();

    public HrmSetupCatalogTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
    }

    private ShdOneErpDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        var context = new ShdOneErpDbContext(options);

        foreach (var (id, code) in new[] { (_legalEntityId, "SHD"), (_otherLegalEntityId, "SHD2") })
        {
            var le = new LegalEntity(code, $"Pháp nhân {code}", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }
        context.SaveChanges();
        return context;
    }

    private HrmSetupWriteService CreateService(ShdOneErpDbContext context) => new(context, _currentUser.Object, _permissions.Object);

    // ------------------------------------------------------------------ Domain

    [Fact]
    public void ContractType_Probation_MustHaveFixedTerm()
    {
        var act = () => new ContractType(null, "PROB2", "Thử việc", null, 1, ContractLegalCategories.ProbationAgreement,
            isProbation: true, hasFixedTerm: false, null, null, null, 60, false, null);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_PROBATION_REQUIRES_TERM");
    }

    [Fact]
    public void ContractType_ProbationDays_OnlyForProbationTypes()
    {
        var act = () => new ContractType(null, "FT", "HĐ có thời hạn", null, 1, ContractLegalCategories.LaborContract,
            isProbation: false, hasFixedTerm: true, 12, 36, 1, 60, true, null);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_PROBATION_DAYS_NOT_APPLICABLE");
    }

    [Fact]
    public void ContractType_IndefiniteTerm_CannotDeclareMonths()
    {
        var act = () => new ContractType(null, "IND", "Không thời hạn", null, 1, ContractLegalCategories.LaborContract,
            isProbation: false, hasFixedTerm: false, null, 36, null, null, true, null);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_TERM_NOT_APPLICABLE");
    }

    [Fact]
    public void ContractType_InvalidLegalCategory_Throws()
    {
        var act = () => new ContractType(null, "X", "X", null, 1, "Seasonal", false, true, null, null, null, null, true, null);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_INVALID_LEGAL_CATEGORY");
    }

    [Theory]
    [InlineData("gen z")]
    [InlineData("GEN.Z")]
    [InlineData("THẾ_HỆ")]
    public void Code_WithInvalidCharacters_Throws(string code)
    {
        var act = () => new Generation(code, "Gen Z", null, 1, 1997, 2012);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_INVALID_CODE");
    }

    [Fact]
    public void Code_IsNormalizedToUpperCase()
    {
        new Generation(" gen_z ", "Gen Z", null, 1, 1997, 2012).Code.Should().Be("GEN_Z");
    }

    [Fact]
    public void SystemItem_CannotBeDeactivated()
    {
        var item = new EmploymentType(null, "PERMANENT", "Chính thức", null, 10, true, true, true, isSystem: true);
        var act = () => item.Deactivate();
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_SYSTEM_ITEM");
    }

    [Theory]
    [InlineData("1997-01-01", true)]
    [InlineData("2012-12-31", true)]
    [InlineData("1996-12-31", false)]
    public void Generation_IsDeterminedByBirthYear(string dob, bool expected)
    {
        var genZ = new Generation("GEN_Z", "Gen Z", null, 1, 1997, 2012);
        genZ.Includes(DateTime.Parse(dob)).Should().Be(expected);
    }

    [Fact]
    public void AgeBand_UsesAgeAtReportDate()
    {
        var band = new AgeBand("AGE_25_34", "25 – 34", null, 1, 25, 34);
        var dob = new DateTime(2001, 6, 15);

        band.Includes(dob, new DateTime(2026, 6, 14)).Should().BeFalse(); // 24 tuổi
        band.Includes(dob, new DateTime(2026, 6, 15)).Should().BeTrue();  // tròn 25
    }

    // ------------------------------------------------------------------ Service: phạm vi & trùng mã (DEC-ORG-01)

    [Fact]
    public async Task CreateGlobalItem_RequiresGlobalPermission()
    {
        _permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(false);
        using var context = CreateContext();

        var result = await CreateService(context).CreateEmploymentTypeAsync(new CreateEmploymentTypeRequest { Code = "SEASONAL", Name = "Thời vụ" });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
        context.EmploymentTypes.Should().BeEmpty();
    }

    [Fact]
    public async Task CreateLegalEntityItem_ChecksPermissionAtThatLegalEntity()
    {
        _permissions.Setup(p => p.HasPermissionAsync(_userId, HrmSetupWriteService.ManagePermission, _legalEntityId, null, null, It.IsAny<CancellationToken>())).ReturnsAsync(false);
        using var context = CreateContext();

        var result = await CreateService(context).CreateEmploymentTypeAsync(new CreateEmploymentTypeRequest
        {
            Code = "LOCAL", Name = "Riêng pháp nhân", LegalEntityId = _legalEntityId
        });

        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task LegalEntityItem_CannotReuseGlobalCode()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        (await service.CreateEmploymentTypeAsync(new CreateEmploymentTypeRequest { Code = "SEASONAL", Name = "Thời vụ" })).Success.Should().BeTrue();

        var result = await service.CreateEmploymentTypeAsync(new CreateEmploymentTypeRequest
        {
            Code = "seasonal", Name = "Thời vụ riêng", LegalEntityId = _legalEntityId
        });

        result.ErrorCode.Should().Be("DUPLICATE_CODE");
    }

    [Fact]
    public async Task GlobalItem_CannotReuseCodeOfLegalEntityItem()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        (await service.CreateContractAmendmentTypeAsync(new CreateContractAmendmentTypeRequest
        {
            Code = "BONUS", Name = "Phụ lục thưởng", LegalEntityId = _legalEntityId
        })).Success.Should().BeTrue();

        var result = await service.CreateContractAmendmentTypeAsync(new CreateContractAmendmentTypeRequest { Code = "BONUS", Name = "Chung" });

        result.ErrorCode.Should().Be("DUPLICATE_CODE");
    }

    [Fact]
    public async Task TwoLegalEntities_MayUseSameOwnCode()
    {
        using var context = CreateContext();
        var service = CreateService(context);

        (await service.CreateEmploymentTypeAsync(new CreateEmploymentTypeRequest { Code = "LOCAL", Name = "A", LegalEntityId = _legalEntityId })).Success.Should().BeTrue();
        (await service.CreateEmploymentTypeAsync(new CreateEmploymentTypeRequest { Code = "LOCAL", Name = "B", LegalEntityId = _otherLegalEntityId })).Success.Should().BeTrue();
    }

    [Fact]
    public async Task CreateContractType_WithProbationFlag_Persists()
    {
        using var context = CreateContext();

        var result = await CreateService(context).CreateContractTypeAsync(new CreateContractTypeRequest
        {
            Code = "PROBATION", Name = "Thỏa thuận thử việc", LegalCategory = ContractLegalCategories.ProbationAgreement,
            IsProbation = true, HasFixedTerm = true, MaxProbationDays = 60, SocialInsuranceApplicable = false
        });

        result.Success.Should().BeTrue();
        var saved = await context.ContractTypes.SingleAsync();
        saved.IsProbation.Should().BeTrue();
        saved.MaxProbationDays.Should().Be(60);
    }

    // ------------------------------------------------------------------ Service: lý do nghỉ việc

    [Fact]
    public async Task GlobalReason_CannotBelongToLegalEntityGroup()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var group = await service.CreateTerminationReasonGroupAsync(new CreateTerminationReasonGroupRequest
        {
            Code = "LOCAL_GROUP", Name = "Nhóm riêng", Nature = TerminationNatures.Voluntary, LegalEntityId = _legalEntityId
        });

        var result = await service.CreateTerminationReasonAsync(new CreateTerminationReasonRequest
        {
            Code = "R1", Name = "Lý do chung", GroupId = group.Data
        });

        result.ErrorCode.Should().Be("GROUP_SCOPE_MISMATCH");
    }

    [Fact]
    public async Task DeactivateGroup_WithActiveReasons_IsBlocked()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var group = await service.CreateTerminationReasonGroupAsync(new CreateTerminationReasonGroupRequest
        {
            Code = "VOLUNTARY", Name = "Tự nguyện", Nature = TerminationNatures.Voluntary
        });
        await service.CreateTerminationReasonAsync(new CreateTerminationReasonRequest { Code = "VOL_PAY", Name = "Thu nhập", GroupId = group.Data });

        var result = await service.ChangeStatusAsync(HrmSetupCatalogKeys.TerminationReasonGroups, group.Data, activate: false,
            new ChangeHrmSetupItemStatusRequest { RowVersionBase64 = string.Empty });

        result.ErrorCode.Should().Be("HAS_DEPENDENT_RECORDS");
    }

    [Fact]
    public async Task InvalidNature_IsRejectedByDomain()
    {
        using var context = CreateContext();
        var act = () => CreateService(context).CreateTerminationReasonGroupAsync(new CreateTerminationReasonGroupRequest
        {
            Code = "X", Name = "X", Nature = "Mutual"
        });

        (await act.Should().ThrowAsync<BusinessRuleViolationException>()).Which.Code.Should().Be("HRM_SETUP_INVALID_NATURE");
    }

    // ------------------------------------------------------------------ Service: thế hệ & nhóm tuổi (DEC-ORG-08)

    [Fact]
    public async Task Generation_OverlappingBirthYears_IsRejected()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        (await service.CreateGenerationAsync(new CreateGenerationRequest { Code = "GEN_Y", Name = "Gen Y", BirthYearFrom = 1981, BirthYearTo = 1996 })).Success.Should().BeTrue();

        var result = await service.CreateGenerationAsync(new CreateGenerationRequest { Code = "GEN_Z", Name = "Gen Z", BirthYearFrom = 1995, BirthYearTo = 2012 });

        result.ErrorCode.Should().Be("RANGE_OVERLAP");
    }

    [Fact]
    public async Task AgeBand_OpenEndedOverlap_IsRejected()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        (await service.CreateAgeBandAsync(new CreateAgeBandRequest { Code = "AGE_55_PLUS", Name = "Từ 55", AgeFrom = 55 })).Success.Should().BeTrue();

        var result = await service.CreateAgeBandAsync(new CreateAgeBandRequest { Code = "AGE_60_PLUS", Name = "Từ 60", AgeFrom = 60 });

        result.ErrorCode.Should().Be("RANGE_OVERLAP");
    }

    [Fact]
    public async Task AgeBand_UpdateOwnRange_DoesNotConflictWithItself()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var created = await service.CreateAgeBandAsync(new CreateAgeBandRequest { Code = "AGE_25_34", Name = "25 – 34", AgeFrom = 25, AgeTo = 34 });

        var result = await service.UpdateAgeBandAsync(created.Data, new UpdateAgeBandRequest
        {
            Name = "25 – 35", AgeFrom = 25, AgeTo = 35, RowVersionBase64 = string.Empty
        });

        result.Success.Should().BeTrue();
        (await context.AgeBands.SingleAsync()).AgeTo.Should().Be(35);
    }

    [Fact]
    public async Task ReactivatingOverlappingGeneration_IsBlocked()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var old = await service.CreateGenerationAsync(new CreateGenerationRequest { Code = "GEN_Z_OLD", Name = "Gen Z cũ", BirthYearFrom = 1995, BirthYearTo = 2010 });
        await service.ChangeStatusAsync(HrmSetupCatalogKeys.Generations, old.Data, false, new ChangeHrmSetupItemStatusRequest());
        (await service.CreateGenerationAsync(new CreateGenerationRequest { Code = "GEN_Z", Name = "Gen Z", BirthYearFrom = 1997, BirthYearTo = 2012 })).Success.Should().BeTrue();

        var result = await service.ChangeStatusAsync(HrmSetupCatalogKeys.Generations, old.Data, true, new ChangeHrmSetupItemStatusRequest());

        result.ErrorCode.Should().Be("RANGE_OVERLAP");
    }

    // ------------------------------------------------------------------ Service: concurrency & catalog key

    [Fact]
    public async Task Update_WithStaleRowVersion_ReturnsConflict()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var created = await service.CreateEmploymentTypeAsync(new CreateEmploymentTypeRequest { Code = "PART_TIME", Name = "Bán thời gian" });

        var result = await service.UpdateEmploymentTypeAsync(created.Data, new UpdateEmploymentTypeRequest
        {
            Name = "Bán thời gian (sửa)", RowVersionBase64 = Convert.ToBase64String(new byte[] { 1, 2, 3, 4 })
        });

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task ChangeStatus_UnknownCatalog_ReturnsInvalidCatalog()
    {
        using var context = CreateContext();
        var result = await CreateService(context).ChangeStatusAsync("job-titles", Guid.NewGuid(), false, new ChangeHrmSetupItemStatusRequest());
        result.ErrorCode.Should().Be("INVALID_CATALOG");
    }

    [Fact]
    public void EmployeeStatus_InvalidBadgeTone_Throws()
    {
        var act = () => new EmployeeStatus("PROBATION", "Thử việc", null, 10, "purple", true, true);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("HRM_SETUP_INVALID_BADGE_TONE");
    }

    [Fact]
    public async Task EmployeeStatus_SystemItem_CannotBeDeactivated()
    {
        using var context = CreateContext();
        var sysStatus = new EmployeeStatus("ACTIVE", "Chính thức", null, 20, EmployeeStatusBadges.Success, true, true, isSystem: true);
        context.EmployeeStatuses.Add(sysStatus);
        await context.SaveChangesAsync();

        var result = await CreateService(context).ChangeStatusAsync(
            HrmSetupCatalogKeys.EmployeeStatuses, sysStatus.Id, false, new ChangeHrmSetupItemStatusRequest { RowVersionBase64 = string.Empty });

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("SYSTEM_ITEM_LOCKED");
    }
}
