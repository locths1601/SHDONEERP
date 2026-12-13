using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Stationery;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// sp_EOffice_Overview_GetCounts trên SQL Server thật (migration 0208): người không có quyền nào nhận toàn 0 và cờ false;
/// ô "dưới tồn tối thiểu" của người quản lý kho tăng đúng 1 khi thêm một mặt hàng dưới tồn. Dữ liệu thử được xoá ở cuối.
/// </summary>
[Collection("SqlServer")]
public class EOfficeOverviewSqlIntegrationTests
{
    private static ShdOneErpDbContext NewContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);

    private static SpExecutor Sp() => new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["ConnectionStrings:DefaultConnection"] = TestDatabase.ConnectionString,
    }).Build(), NullLogger<SpExecutor>.Instance);

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task Counts_follow_permissions_and_low_stock_on_real_sql()
    {
        await using var setup = NewContext();
        if (!await setup.Database.SqlQueryRaw<int>("SELECT COUNT(1) AS [Value] FROM sys.procedures WHERE name = 'sp_EOffice_Overview_GetCounts'").AnyAsync(v => v > 0))
            return; // DB chưa chạy migration 0208
        var admin = await setup.Database.SqlQueryRaw<Guid>(
            "SELECT TOP 1 m.[UserId] AS [Value] FROM [dbo].[Identity_UserGroupMembers] m JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId] " +
            "JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId] WHERE g.[Code] = 'ADMINISTRATORS' AND g.[ScopeType] = 'Global' AND u.[IsActive] = 1 ORDER BY m.[UserId]")
            .FirstOrDefaultAsync();
        if (admin == Guid.Empty) return;
        var le = await setup.LegalEntities.OrderBy(l => l.CreatedAtUtc).Select(l => l.Id).FirstAsync();
        var reader = new EOfficeOverviewReader(Sp());
        var from = DateTime.UtcNow.Date;
        var to = from.AddDays(1);

        var stranger = await reader.GetCountsAsync(Guid.NewGuid(), from, to);
        stranger.Should().NotBeNull();
        stranger!.CanMeeting.Should().BeFalse();
        stranger.CanManageStationery.Should().BeFalse();
        (stranger.MeetingsToday + stranger.UnconfirmedPosts + stranger.StationeryToIssue + stranger.StationeryLowStock + stranger.NewsfeedReviewPending).Should().Be(0);

        var before = (await reader.GetCountsAsync(admin, from, to))!;
        before.CanManageStationery.Should().BeTrue();

        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(admin);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(admin, It.IsAny<string>(), le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        var service = new StationeryService(setup, currentUser.Object, permissions.Object, new StationeryReader(Sp()));
        var itemId = Guid.Empty;
        try
        {
            var created = await service.CreateItemAsync(new SaveStationeryItemRequest
            {
                LegalEntityId = le, Code = "OV-" + Guid.NewGuid().ToString("N")[..8].ToUpperInvariant(), Name = "Mặt hàng thử Tổng quan", Unit = "cái", MinStock = 5,
            });
            created.Success.Should().BeTrue(created.Message);
            itemId = created.Data;

            var after = (await reader.GetCountsAsync(admin, from, to))!;
            after.StationeryLowStock.Should().Be(before.StationeryLowStock + 1);
        }
        finally
        {
            if (itemId != Guid.Empty)
            {
                await using var cleanup = NewContext();
                await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_StationeryMovements] WHERE [ItemId] = {itemId}; DELETE FROM [dbo].[EOffice_StationeryItems] WHERE [Id] = {itemId};");
            }
        }
    }
}
