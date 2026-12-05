using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// P0 bảo mật 30/11/2026 — api/v1/hrm/employees: user có quyền ở pháp nhân A không đọc / ghi được hồ sơ pháp nhân B,
/// PII (CCCD / MST / BHXH) bị che khi thiếu hrm.employee.pii.view tại pháp nhân của hồ sơ, xóa có kiểm RowVersion.
/// </summary>
public class HrmEmployeeLegalEntityScopeTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid LeA = Guid.NewGuid();
    private static readonly Guid LeB = Guid.NewGuid();

    /// <summary>Resolver giả: grant (mã quyền, pháp nhân) cụ thể hoặc Global — cùng ngữ nghĩa PermissionResolver thật.</summary>
    private sealed class FakeResolver : IPermissionResolver
    {
        public List<EffectivePermissionDto> Grants { get; } = new();

        public FakeResolver At(Guid le, params string[] codes)
        {
            foreach (var c in codes) Grants.Add(new EffectivePermissionDto { PermissionCode = c, ScopeType = "LegalEntity", ScopeLegalEntityId = le });
            return this;
        }

        public FakeResolver Global(params string[] codes)
        {
            foreach (var c in codes) Grants.Add(new EffectivePermissionDto { PermissionCode = c, ScopeType = "Global" });
            return this;
        }

        public Task<IReadOnlyList<EffectivePermissionDto>> GetUserPermissionsAsync(Guid userId, CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<EffectivePermissionDto>>(userId == UserId ? Grants : new List<EffectivePermissionDto>());

        public Task<bool> HasGlobalPermissionAsync(Guid userId, string permissionCode, CancellationToken cancellationToken = default)
            => Task.FromResult(userId == UserId && Grants.Any(g => g.PermissionCode == permissionCode && g.ScopeType == "Global"));

        public Task<bool> HasAnyScopePermissionAsync(Guid userId, string permissionCode, CancellationToken cancellationToken = default)
            => Task.FromResult(userId == UserId && Grants.Any(g => g.PermissionCode == permissionCode));

        public Task<bool> HasPermissionAsync(Guid userId, string permissionCode, Guid? legalEntityId = null, Guid? businessUnitId = null,
            Guid? branchId = null, CancellationToken cancellationToken = default)
            => Task.FromResult(userId == UserId && Grants.Any(g => g.PermissionCode == permissionCode
                && (g.ScopeType == "Global" || (g.ScopeType == "LegalEntity" && legalEntityId.HasValue && g.ScopeLegalEntityId == legalEntityId))));
    }

    private sealed class World
    {
        public ShdOneErpDbContext Context { get; } = new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        public Mock<IEmployeeReadService> Read { get; } = new();
        public Mock<IEmployeeWriteService> Write { get; } = new();
        public FakeResolver Permissions { get; } = new();
        public Guid? CurrentUserId { get; set; } = UserId;
        public Employee EmployeeA { get; }
        public Employee EmployeeB { get; }

        public World()
        {
            EmployeeA = NewEmployee("NV-A", LeA);
            EmployeeB = NewEmployee("NV-B", LeB);
            Context.Employees.AddRange(EmployeeA, EmployeeB);
            Context.SaveChanges();
        }

        public EmployeeAccessService Service()
        {
            var user = new Mock<ICurrentUser>();
            user.Setup(u => u.UserId).Returns(() => CurrentUserId);
            return new EmployeeAccessService(Context, Read.Object, Write.Object, Permissions, user.Object);
        }
    }

    private static Employee NewEmployee(string code, Guid le) => new(code, Guid.NewGuid(), null, le, null, null,
        "Phòng Tuyển sinh", "Chuyên viên", "Salesman", "FullTime", null, new DateTime(2026, 1, 5), "Active", false, 50, true, null);

    private static EmployeeItemDto Item(Guid id, Guid le) => new()
    {
        Id = id, LegalEntityId = le, CitizenId = "079203001234", TaxCode = "8012345678", SocialInsuranceNumber = "7912345678",
    };

    // ---------------------------------------------------------------- đọc một hồ sơ

    [Fact]
    public async Task GetById_EmployeeOfOtherLegalEntity_IsForbidden()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeView, EmployeeAccessService.PiiView);
        w.Read.Setup(r => r.GetByIdAsync(w.EmployeeB.Id, It.IsAny<CancellationToken>())).ReturnsAsync(Item(w.EmployeeB.Id, LeB));

        var result = await w.Service().GetByIdAsync(w.EmployeeB.Id);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task GetById_WithoutPiiViewAtEmployeeLegalEntity_MasksCitizenTaxAndInsurance()
    {
        var w = new World();
        // pii.view chỉ ở B — không được dùng để xem PII hồ sơ A
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeView).At(LeB, EmployeeAccessService.PiiView);
        w.Read.Setup(r => r.GetByIdAsync(w.EmployeeA.Id, It.IsAny<CancellationToken>())).ReturnsAsync(Item(w.EmployeeA.Id, LeA));

        var result = await w.Service().GetByIdAsync(w.EmployeeA.Id);

        result.Success.Should().BeTrue();
        result.Data!.CitizenId.Should().Be("•••••••••234");
        result.Data.TaxCode.Should().Be("•••••••678");
        result.Data.SocialInsuranceNumber.Should().Be("•••••••678");
    }

    [Fact]
    public async Task GetById_WithPiiViewAtEmployeeLegalEntity_ReturnsFullIdentifiers()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeView, EmployeeAccessService.PiiView);
        w.Read.Setup(r => r.GetByIdAsync(w.EmployeeA.Id, It.IsAny<CancellationToken>())).ReturnsAsync(Item(w.EmployeeA.Id, LeA));

        var result = await w.Service().GetByIdAsync(w.EmployeeA.Id);

        result.Data!.CitizenId.Should().Be("079203001234");
    }

    [Fact]
    public async Task GetCompensation_SalaryOfOtherLegalEntity_IsForbiddenAndNotRead()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.CompensationView);

        var result = await w.Service().GetCompensationAsync(w.EmployeeB.Id);

        result.ErrorCode.Should().Be("FORBIDDEN");
        w.Read.Verify(r => r.GetCompensationAsync(It.IsAny<Guid>(), It.IsAny<bool>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task GetDetail360_OtherLegalEntity_IsForbidden_AndPiiFlagsUseEmployeeLegalEntity()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeView).At(LeB, EmployeeAccessService.PiiView, EmployeeAccessService.CompensationView);
        w.Read.Setup(r => r.GetDetail360Async(w.EmployeeA.Id, It.IsAny<bool>(), It.IsAny<bool>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new EmployeeDetail360Response());

        (await w.Service().GetDetail360Async(w.EmployeeB.Id)).ErrorCode.Should().Be("FORBIDDEN");
        (await w.Service().GetDetail360Async(w.EmployeeA.Id)).Success.Should().BeTrue();
        // PII / lương được cấp ở B không mở khóa hồ sơ A
        w.Read.Verify(r => r.GetDetail360Async(w.EmployeeA.Id, false, false, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task GetAssignments_OtherLegalEntity_IsForbidden()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmploymentView);

        (await w.Service().GetAssignmentsAsync(w.EmployeeB.Id)).ErrorCode.Should().Be("FORBIDDEN");
    }

    // ---------------------------------------------------------------- danh sách

    [Fact]
    public async Task GetPaged_FilterByOtherLegalEntity_IsForbidden()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeView);

        var result = await w.Service().GetPagedAsync(new EmployeeFilterQuery { LegalEntityId = LeB });

        result.ErrorCode.Should().Be("FORBIDDEN");
        w.Read.Verify(r => r.GetPagedAsync(It.IsAny<EmployeeFilterQuery>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task GetPaged_MasksPiiPerRowLegalEntity()
    {
        var w = new World();
        w.Permissions.Global(EmployeeAccessService.EmployeeView).At(LeA, EmployeeAccessService.PiiView);
        w.Read.Setup(r => r.GetPagedAsync(It.IsAny<EmployeeFilterQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<EmployeeItemDto>(new[] { Item(w.EmployeeA.Id, LeA), Item(w.EmployeeB.Id, LeB) }, 1, 20, 2));

        var page = (await w.Service().GetPagedAsync(new EmployeeFilterQuery())).Data!;

        page.Items.Single(i => i.LegalEntityId == LeA).CitizenId.Should().Be("079203001234");
        page.Items.Single(i => i.LegalEntityId == LeB).CitizenId.Should().Be("•••••••••234");
        page.TotalItems.Should().Be(2);
    }

    [Fact]
    public async Task CompensationSummary_WithoutLegalEntity_OnlyQueriesGrantedLegalEntities()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.CompensationView);
        w.Read.Setup(r => r.GetCompensationSummaryAsync(It.IsAny<Guid?>(), It.IsAny<bool>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<EnterpriseCompensationDto>());

        var result = await w.Service().GetCompensationSummaryAsync(null);

        result.Success.Should().BeTrue();
        w.Read.Verify(r => r.GetCompensationSummaryAsync(LeA, true, It.IsAny<CancellationToken>()), Times.Once);
        w.Read.Verify(r => r.GetCompensationSummaryAsync(null, It.IsAny<bool>(), It.IsAny<CancellationToken>()), Times.Never);
        w.Read.Verify(r => r.GetCompensationSummaryAsync(LeB, It.IsAny<bool>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Contracts_NoUser_FailsClosed()
    {
        var w = new World { CurrentUserId = null };
        w.Permissions.Global(EmployeeAccessService.ContractView);

        var result = await w.Service().GetContractsAsync(null, null);

        result.Data.Should().BeEmpty();
        w.Read.Verify(r => r.GetContractsAsync(It.IsAny<Guid?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Lookup_FilterByOtherLegalEntity_IsForbidden()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeView);

        (await w.Service().GetLookupAsync(null, null, null, LeB, true)).ErrorCode.Should().Be("FORBIDDEN");
    }

    // ---------------------------------------------------------------- ghi

    [Fact]
    public async Task Delete_EmployeeOfOtherLegalEntity_IsForbiddenAndNotDeleted()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeDelete);

        var result = await w.Service().DeleteAsync(w.EmployeeB.Id, null);

        result.ErrorCode.Should().Be("FORBIDDEN");
        w.Write.Verify(x => x.DeleteAsync(It.IsAny<Guid>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task AddAddress_EmployeeOfOtherLegalEntity_IsForbidden()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeEdit);

        (await w.Service().AddAddressAsync(w.EmployeeB.Id, new CreateEmployeeAddressRequest())).ErrorCode.Should().Be("FORBIDDEN");
        w.Write.Verify(x => x.AddAddressAsync(It.IsAny<Guid>(), It.IsAny<CreateEmployeeAddressRequest>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Onboard_IntoLegalEntityWithoutCreateGrant_IsForbidden()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeCreate);

        var result = await w.Service().OnboardAsync(new OnboardEmployeeRequest { Employee = new CreateEmployeeRequest { LegalEntityId = LeB } });

        result.ErrorCode.Should().Be("FORBIDDEN");
        w.Write.Verify(x => x.OnboardAsync(It.IsAny<OnboardEmployeeRequest>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Onboard_ContractManageOnlyAtOtherLegalEntity_IsForbidden()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeCreate).At(LeB, EmployeeAccessService.ContractManage);

        var result = await w.Service().OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest { LegalEntityId = LeA },
            Contract = new CreateEmploymentContractRequest(),
        });

        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task Onboard_WithGrantsAtTargetLegalEntity_DelegatesWithActor()
    {
        var w = new World();
        w.Permissions.At(LeA, EmployeeAccessService.EmployeeCreate);
        w.Write.Setup(x => x.OnboardAsync(It.IsAny<OnboardEmployeeRequest>(), UserId, It.IsAny<CancellationToken>())).ReturnsAsync(Result<Guid>.Ok(Guid.NewGuid()));

        (await w.Service().OnboardAsync(new OnboardEmployeeRequest { Employee = new CreateEmployeeRequest { LegalEntityId = LeA } })).Success.Should().BeTrue();
    }

    [Fact]
    public async Task WriteService_Delete_StaleRowVersion_ReturnsConcurrencyConflict()
    {
        var w = new World();
        w.EmployeeA.RowVersion = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };
        w.Context.SaveChanges();
        var writer = HrmTestServices.CreateEmployeeWriteService(w.Context);

        var stale = await writer.DeleteAsync(w.EmployeeA.Id, Convert.ToBase64String(new byte[] { 9, 9, 9, 9, 9, 9, 9, 9 }));

        stale.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        (await w.Context.Employees.AsNoTracking().SingleAsync(e => e.Id == w.EmployeeA.Id)).IsDeleted.Should().BeFalse();
    }

    [Fact]
    public async Task WriteService_Delete_MatchingRowVersion_SoftDeletes()
    {
        var w = new World();
        w.EmployeeA.RowVersion = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };
        w.Context.SaveChanges();
        var writer = HrmTestServices.CreateEmployeeWriteService(w.Context);

        var ok = await writer.DeleteAsync(w.EmployeeA.Id, Convert.ToBase64String(w.EmployeeA.RowVersion));

        ok.Success.Should().BeTrue();
    }

    [Fact]
    public async Task WriteService_Update_StaleRowVersion_ReturnsConcurrencyConflict()
    {
        var w = new World();
        w.EmployeeA.RowVersion = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };
        w.Context.SaveChanges();
        var writer = HrmTestServices.CreateEmployeeWriteService(w.Context);

        var result = await writer.UpdateAsync(w.EmployeeA.Id, new UpdateEmployeeRequest
        {
            RowVersionBase64 = Convert.ToBase64String(new byte[] { 9, 9, 9, 9, 9, 9, 9, 9 }),
            FirstName = "An", LastName = "Nguyễn", LegalEntityId = LeA, Department = "Phòng Tuyển sinh", JobTitle = "Chuyên viên",
        });

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public void MaskTail_KeepsLastThreeCharacters()
    {
        EmployeePiiMasking.MaskTail("079203001234").Should().Be("•••••••••234");
        EmployeePiiMasking.MaskTail("12").Should().Be("••");
        EmployeePiiMasking.MaskTail(null).Should().BeNull();
    }
}
