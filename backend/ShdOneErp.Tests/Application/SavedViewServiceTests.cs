using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.SavedViews;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase A — Sprint A0, CR-SYS-01: góc nhìn đã lưu dùng chung, chia sẻ theo GBAC (BR-CRM-029).</summary>
public class SavedViewServiceTests : IDisposable
{
    private const string Ws = SavedViewWorkspaces.CrmOpportunities;
    private const string ViewPerm = "crm.opportunity.view";
    private const string SharePerm = "crm.view.share";
    private const string GlobalPerm = "crm.view.share.global";

    private readonly ShdOneErpDbContext _context;
    private readonly Mock<IPermissionResolver> _perms = new();
    private readonly Guid _legalEntityId = Guid.NewGuid();
    private readonly BusinessUnit _buKorea;
    private readonly Branch _branchHcm;

    private readonly Guid _leader = Guid.NewGuid();
    private readonly Guid _staffSameBranch = Guid.NewGuid();
    private readonly Guid _staffOtherBu = Guid.NewGuid();

    public SavedViewServiceTests()
    {
        _context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase($"SavedViews_{Guid.NewGuid()}").Options);

        _buKorea = new BusinessUnit(_legalEntityId, "BU_KR", "Du học Hàn");
        _branchHcm = new Branch(_legalEntityId, "HCM", "Chi nhánh HCM", _buKorea.Id);
        _context.BusinessUnits.Add(_buKorea);
        _context.Branches.Add(_branchHcm);
        _context.SaveChanges();

        // Mọi người dùng thử đều có quyền xem ở một phạm vi nào đó
        _perms.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), ViewPerm, It.IsAny<CancellationToken>())).ReturnsAsync(true);

        // Trưởng nhóm: chia sẻ được ở chi nhánh HCM và khối Hàn; không có quyền global
        _perms.Setup(p => p.HasPermissionAsync(_leader, SharePerm, _legalEntityId, _buKorea.Id, It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _perms.Setup(p => p.HasGlobalPermissionAsync(_leader, GlobalPerm, It.IsAny<CancellationToken>())).ReturnsAsync(false);

        // Nhân viên cùng chi nhánh xem được dữ liệu ở chi nhánh HCM; nhân viên khối khác thì không
        _perms.Setup(p => p.HasPermissionAsync(_staffSameBranch, ViewPerm, _legalEntityId, _buKorea.Id, _branchHcm.Id, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _perms.Setup(p => p.HasPermissionAsync(_staffOtherBu, ViewPerm, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(false);
    }

    public void Dispose()
    {
        _context.Database.EnsureDeleted();
        _context.Dispose();
    }

    private SavedViewService As(Guid userId, bool isAdmin = false)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(userId);
        user.Setup(u => u.IsAdmin).Returns(isAdmin);
        return new SavedViewService(_context, user.Object, _perms.Object);
    }

    private static SaveSavedViewRequest Req(string name, string visibility = "Private", Guid? bu = null, Guid? branch = null) => new()
    {
        WorkspaceKey = Ws,
        Name = name,
        ViewType = "Kanban",
        ConfigJson = "{\"filters\":[]}",
        Visibility = visibility,
        VisibilityBusinessUnitId = bu,
        VisibilityBranchId = branch
    };

    [Fact]
    public async Task Create_PrivateView_OnlyOwnerSeesIt()
    {
        var created = await As(_leader).CreateAsync(Req("Của tôi"));

        created.Success.Should().BeTrue(created.Message);
        (await As(_leader).ListAsync(Ws, null)).Data!.Should().ContainSingle(v => v.Name == "Của tôi" && v.IsOwner);
        (await As(_staffSameBranch).ListAsync(Ws, null)).Data!.Should().BeEmpty();
    }

    [Fact]
    public async Task Create_BranchView_FillsScopeFromBranch_AndIsVisibleOnlyInsideScope()
    {
        var created = await As(_leader).CreateAsync(Req("Cả chi nhánh HCM", "Branch", branch: _branchHcm.Id));

        created.Success.Should().BeTrue(created.Message);
        created.Data!.VisibilityLegalEntityId.Should().Be(_legalEntityId);
        created.Data.VisibilityBusinessUnitId.Should().Be(_buKorea.Id);
        created.Data.VisibilityBranchId.Should().Be(_branchHcm.Id);

        var sameBranch = (await As(_staffSameBranch).ListAsync(Ws, null)).Data!;
        sameBranch.Should().ContainSingle(v => v.Name == "Cả chi nhánh HCM" && !v.IsOwner && !v.CanEdit);
        (await As(_staffOtherBu).ListAsync(Ws, null)).Data!.Should().BeEmpty();
    }

    [Fact]
    public async Task Create_GlobalView_WithoutGlobalSharePermission_IsForbidden()
    {
        var result = await As(_leader).CreateAsync(Req("Toàn hệ thống", "Global"));

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await _context.SavedViews.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Create_BusinessUnitView_WithoutSharePermissionInThatBu_IsUnauthorizedScope()
    {
        var otherBu = new BusinessUnit(_legalEntityId, "BU_DE", "Du học Đức");
        _context.BusinessUnits.Add(otherBu);
        await _context.SaveChangesAsync();

        var result = await As(_leader).CreateAsync(Req("Khối Đức", "BusinessUnit", bu: otherBu.Id));

        result.ErrorCode.Should().Be("UNAUTHORIZED_SCOPE");
    }

    [Fact]
    public async Task Update_ByNonOwner_IsForbidden()
    {
        var created = await As(_leader).CreateAsync(Req("Cả chi nhánh HCM", "Branch", branch: _branchHcm.Id));

        var req = Req("Đổi tên", "Branch", branch: _branchHcm.Id);
        req.RowVersion = created.Data!.RowVersion ?? Convert.ToBase64String(Array.Empty<byte>());
        var result = await As(_staffSameBranch).UpdateAsync(created.Data.Id, req);

        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task UnknownWorkspace_IsRejected()
    {
        var req = Req("x");
        req.WorkspaceKey = "ANY_SCREEN";

        var result = await As(_leader).CreateAsync(req);

        result.ErrorCode.Should().Be("INVALID_WORKSPACE");
    }

    [Fact]
    public async Task Create_InvalidConfigJson_IsRejected()
    {
        var req = Req("x");
        req.ConfigJson = "[1,2]";

        var result = await As(_leader).CreateAsync(req);

        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task Create_NewDefault_ClearsPreviousDefaultOfSameOwner()
    {
        var first = Req("A"); first.IsDefault = true;
        var second = Req("B"); second.IsDefault = true;
        await As(_leader).CreateAsync(first);
        await As(_leader).CreateAsync(second);

        var views = (await As(_leader).ListAsync(Ws, null)).Data!;
        views.Where(v => v.IsDefault).Select(v => v.Name).Should().Equal("B");
    }

    [Fact]
    public async Task List_SharedDefault_IsNotDefaultForOtherUsers()
    {
        var req = Req("Cả chi nhánh HCM", "Branch", branch: _branchHcm.Id); req.IsDefault = true;
        await As(_leader).CreateAsync(req);

        var forStaff = (await As(_staffSameBranch).ListAsync(Ws, null)).Data!;
        forStaff.Single().IsDefault.Should().BeFalse();
    }

    [Fact]
    public async Task Delete_ByOwner_SoftDeletes()
    {
        var created = await As(_leader).CreateAsync(Req("Xóa"));

        var deleted = await As(_leader).DeleteAsync(created.Data!.Id);

        deleted.Success.Should().BeTrue();
        (await As(_leader).ListAsync(Ws, null)).Data!.Should().BeEmpty();
        (await _context.SavedViews.IgnoreQueryFilters().SingleAsync()).IsDeleted.Should().BeTrue();
    }

    [Fact]
    public async Task List_WithContextId_ReturnsViewsForThatContextAndContextFreeViews()
    {
        var pipelineA = Guid.NewGuid();
        var pipelineB = Guid.NewGuid();
        var a = Req("Pipeline A"); a.ContextId = pipelineA;
        var b = Req("Pipeline B"); b.ContextId = pipelineB;
        var any = Req("Mọi pipeline");
        await As(_leader).CreateAsync(a);
        await As(_leader).CreateAsync(b);
        await As(_leader).CreateAsync(any);

        var views = (await As(_leader).ListAsync(Ws, pipelineA)).Data!;

        views.Select(v => v.Name).Should().BeEquivalentTo("Pipeline A", "Mọi pipeline");
    }
}
