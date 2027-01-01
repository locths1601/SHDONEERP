using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Application.Modules.EOffice.Stationery;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Văn phòng phẩm (EO-13, EO-14) trên SQL Server thật (migration 0206):
/// lưu đề nghị + dòng và cấp phát (phiếu kho + trừ tồn) trong một lượt đúng thứ tự khoá ngoại; SP lọc theo quyền và người lập;
/// hai người cấp cùng một mặt hàng — người sau nhận xung đột, tồn không âm. Dữ liệu thử được xoá ở cuối.
/// </summary>
[Collection("SqlServer")]
public class StationerySqlIntegrationTests
{
    private static ShdOneErpDbContext NewContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);

    private static SpExecutor Sp() => new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["ConnectionStrings:DefaultConnection"] = TestDatabase.ConnectionString,
    }).Build(), NullLogger<SpExecutor>.Instance);

    private static StationeryReader Reader() => new(new SpExecutor(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["ConnectionStrings:DefaultConnection"] = TestDatabase.ConnectionString,
    }).Build(), NullLogger<SpExecutor>.Instance));

    private static StationeryService Service(ShdOneErpDbContext context, Guid user, Guid legalEntityId)
    {
        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(user);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(user, It.IsAny<string>(), legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        return new StationeryService(context, currentUser.Object, permissions.Object, Reader());
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task Request_issue_and_concurrent_issue_on_real_sql()
    {
        await using var setup = NewContext();
        if (!await setup.Database.SqlQueryRaw<int>("SELECT COUNT(1) AS [Value] FROM sys.tables WHERE name = 'EOffice_StationeryItems'").AnyAsync(v => v > 0))
            return; // DB chưa chạy migration 0206
        // Tài khoản trong nhóm ADMINISTRATORS phạm vi toàn hệ thống: SP tính quyền thật qua fn_Hrm_AllowedLegalEntities.
        var admin = await setup.Database.SqlQueryRaw<Guid>(
            "SELECT TOP 1 m.[UserId] AS [Value] FROM [dbo].[Identity_UserGroupMembers] m JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId] " +
            "JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId] WHERE g.[Code] = 'ADMINISTRATORS' AND g.[ScopeType] = 'Global' AND u.[IsActive] = 1 ORDER BY m.[UserId]")
            .FirstOrDefaultAsync();
        if (admin == Guid.Empty) return;
        var le = await setup.LegalEntities.OrderBy(l => l.CreatedAtUtc).Select(l => l.Id).FirstAsync();
        var code = "IT-" + Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();

        Guid itemId = Guid.Empty;
        try
        {
            var created = await Service(setup, admin, le).CreateItemAsync(new SaveStationeryItemRequest
            {
                LegalEntityId = le, Code = code, Name = "Mặt hàng thử SQL", Unit = "cái", UnitPrice = 1000, MinStock = 10,
            });
            created.Success.Should().BeTrue(created.Message);
            itemId = created.Data;
            setup.ChangeTracker.Clear();
            var rv = Convert.ToBase64String(await setup.EOfficeStationeryItems.Where(i => i.Id == itemId).Select(i => i.RowVersion).SingleAsync());
            (await Service(setup, admin, le).ReceiveAsync(itemId, new StationeryReceiptRequest { Quantity = 5, RowVersionBase64 = rv })).Success.Should().BeTrue();

            // Hai đề nghị, mỗi đề nghị xin 4 — tồn 5 chỉ đủ cho một.
            var ids = new List<Guid>();
            for (var i = 0; i < 2; i++)
            {
                setup.ChangeTracker.Clear();
                var request = await Service(setup, admin, le).CreateRequestAsync(new CreateStationeryRequestRequest
                {
                    LegalEntityId = le, Lines = new() { new() { ItemId = itemId, Quantity = 4 } },
                });
                request.Success.Should().BeTrue(request.Message);
                ids.Add(request.Data!.Id);
            }

            var page = await Reader().GetItemsAsync(admin, new StationeryItemQuery { LegalEntityId = le, SearchTerm = code, LowStockOnly = true });
            page.Items.Should().ContainSingle(i => i.Id == itemId).Which.PendingQuantity.Should().Be(8);
            (await Reader().GetRequestAsync(admin, ids[0])).Should().NotBeNull();
            (await Reader().GetRequestAsync(Guid.NewGuid(), ids[0])).Should().BeNull("người không lập và không có quyền duyệt thì không thấy đề nghị");
            var mine = await Reader().GetRequestsAsync(admin, new StationeryRequestQuery { View = StationeryRequestViews.All, SearchTerm = code });
            mine.Items.Where(r => ids.Contains(r.Id)).Should().HaveCount(2).And.OnlyContain(r => !r.HasShortage && r.LineCount == 1);

            // Hai người cấp cùng lúc: cả hai đọc tồn 5 trước khi người kia lưu.
            await using var first = NewContext();
            await using var second = NewContext();
            var issue = async (ShdOneErpDbContext ctx, Guid requestId) =>
            {
                var detail = await Reader().GetRequestAsync(admin, requestId);
                return await Service(ctx, admin, le).IssueRequestAsync(requestId, new IssueStationeryRequestRequest
                {
                    RowVersionBase64 = Convert.ToBase64String(detail!.RowVersion),
                    Lines = detail.Lines.Select(l => new StationeryIssueLineDto { LineId = l.Id, IssuedQuantity = 4 }).ToList(),
                });
            };
            await first.EOfficeStationeryItems.SingleAsync(i => i.Id == itemId);
            await second.EOfficeStationeryItems.SingleAsync(i => i.Id == itemId); // nạp sẵn: giữ rowversion cũ như người thứ hai

            (await issue(first, ids[0])).Success.Should().BeTrue();
            var late = await issue(second, ids[1]);
            late.Success.Should().BeFalse();
            late.ErrorCode.Should().BeOneOf(EOfficeConcurrency.ConflictCode, "STATIONERY_INSUFFICIENT_STOCK");

            await using var check = NewContext();
            (await check.EOfficeStationeryItems.Where(i => i.Id == itemId).Select(i => i.OnHand).SingleAsync()).Should().Be(1);
            (await check.EOfficeStationeryRequests.Where(r => r.Id == ids[1]).Select(r => r.Status).SingleAsync())
                .Should().Be(StationeryRequestStatuses.Submitted);
            var history = await Reader().GetMovementsAsync(admin, itemId, 1, 50);
            history.Items.Select(m => (m.Kind, m.Quantity, m.BalanceAfter)).Should().BeEquivalentTo(new[]
            {
                (StationeryMovementKinds.Issue, -4, 1), (StationeryMovementKinds.Receipt, 5, 5),
            }, o => o.WithStrictOrdering());

            // HC-V06: báo cáo cấp phát (migration 0209) — số thực cấp × đơn giá hiện tại, theo tháng cấp; người ngoài không thấy gì.
            var month = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, ShdOneErp.Application.Modules.EOffice.Calendar.CalendarService.BusinessTimeZone));
            month = new DateOnly(month.Year, month.Month, 1);
            var reports = new StationeryReportReader(Sp());
            var report = await reports.GetIssueReportAsync(admin, le, month, month);
            var line = report.Should().ContainSingle(r => r.ItemId == itemId).Subject;
            line.Quantity.Should().Be(4);
            line.Amount.Should().Be(4000);
            line.RequestCount.Should().Be(1);
            // Đổi đơn giá sau khi cấp: báo cáo vẫn theo giá lúc cấp (migration 0219).
            await using (var raise = NewContext())
                await raise.Database.ExecuteSqlRawAsync("UPDATE [dbo].[EOffice_StationeryItems] SET [UnitPrice] = 2500 WHERE [Id] = {0}", itemId);
            (await reports.GetIssueReportAsync(admin, le, month, month)).Single(r => r.ItemId == itemId).Amount.Should().Be(4000);
            line.Month.Should().Be(month.ToString("yyyy-MM"));
            (await reports.GetIssueReportAsync(Guid.NewGuid(), le, month, month)).Should().BeEmpty();
            (await reports.GetIssueReportAsync(admin, le, month.AddMonths(-12), month)).Should().BeEmpty("quá 12 tháng thì SP không trả");
        }
        finally
        {
            if (itemId != Guid.Empty)
            {
                await using var cleanup = NewContext();
                await cleanup.Database.ExecuteSqlInterpolatedAsync($@"
DELETE o FROM [dbo].[System_OutboxMessages] o WHERE o.[EventType] LIKE '%Stationery%' AND EXISTS (
    SELECT 1 FROM [dbo].[EOffice_StationeryRequestLines] l WHERE l.[ItemId] = {itemId} AND o.[PayloadJson] LIKE '%' + CONVERT(NVARCHAR(36), l.[RequestId]) + '%');
DELETE m FROM [dbo].[EOffice_StationeryMovements] m WHERE m.[ItemId] = {itemId};
DELETE r FROM [dbo].[EOffice_StationeryRequests] r WHERE EXISTS (SELECT 1 FROM [dbo].[EOffice_StationeryRequestLines] l WHERE l.[RequestId] = r.[Id] AND l.[ItemId] = {itemId});
DELETE FROM [dbo].[EOffice_StationeryItems] WHERE [Id] = {itemId};");
            }
        }
    }
}
