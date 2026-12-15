using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.MyWork;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Trang chủ — khối số liệu chỉ được đọc khi người dùng có quyền xem phân hệ (deny by default).</summary>
public class HomeOverviewServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();

    private static (HomeOverviewService Service, Mock<IHomeOverviewReadService> Read) Build(bool isAdmin, params string[] granted)
    {
        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.UserId).Returns(UserId);
        user.SetupGet(u => u.IsAdmin).Returns(isAdmin);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasAnyScopePermissionAsync(UserId, It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => granted.Contains(code));
        var read = new Mock<IHomeOverviewReadService>();
        read.Setup(r => r.GetHrHeadcountAsync(UserId, It.IsAny<CancellationToken>())).ReturnsAsync(new HrHeadcountOverviewDto());
        read.Setup(r => r.GetCrmOverviewAsync(UserId, It.IsAny<CancellationToken>())).ReturnsAsync(new CrmOverviewDto());
        return (new HomeOverviewService(user.Object, permissions.Object, read.Object), read);
    }

    [Fact]
    public async Task NoPermission_ReturnsEmptyBlocks_AndNeverQueries()
    {
        var (service, read) = Build(false);
        var result = await service.GetAsync();
        result.Success.Should().BeTrue();
        result.Data!.Hr.Should().BeNull();
        result.Data.Crm.Should().BeNull();
        read.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task HrPermissionOnly_ReturnsHrBlockOnly()
    {
        var (service, read) = Build(false, HomeOverviewService.HrPermission);
        var result = await service.GetAsync();
        result.Data!.Hr.Should().NotBeNull();
        result.Data.Crm.Should().BeNull();
        read.Verify(r => r.GetCrmOverviewAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(CrmPermissions.LeadView)]
    [InlineData(CrmPermissions.LeadOwn)]
    [InlineData(CrmOpportunityPermissions.View)]
    public async Task AnyCrmViewPermission_ReturnsCrmBlock(string code)
    {
        var (service, _) = Build(false, code);
        var result = await service.GetAsync();
        result.Data!.Crm.Should().NotBeNull();
        result.Data.Hr.Should().BeNull();
    }

    [Fact]
    public async Task Admin_ReturnsAllBlocks()
    {
        var (service, _) = Build(true);
        var result = await service.GetAsync();
        result.Data!.Hr.Should().NotBeNull();
        result.Data.Crm.Should().NotBeNull();
    }

    [Fact]
    public async Task NoUser_FailsUnauthorized()
    {
        var user = new Mock<ICurrentUser>();
        var service = new HomeOverviewService(user.Object, new Mock<IPermissionResolver>().Object, new Mock<IHomeOverviewReadService>().Object);
        var result = await service.GetAsync();
        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("UNAUTHORIZED");
    }
}
