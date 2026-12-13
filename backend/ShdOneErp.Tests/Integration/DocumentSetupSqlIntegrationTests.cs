using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Thiết lập Văn thư (EO-02) trên SQL Server thật (migration 0210): seed loại văn bản NĐ 30 và sổ mặc định;
/// đổi sổ mặc định không vi phạm chỉ mục "một sổ mặc định mỗi nhóm"; SP sổ lọc theo quyền tại pháp nhân. Dữ liệu thử được xoá ở cuối.
/// </summary>
[Collection("SqlServer")]
public class DocumentSetupSqlIntegrationTests
{
    // Bật thử lại như ứng dụng thật (Infrastructure/DependencyInjection): transaction tự mở phải chạy qua execution strategy.
    private static ShdOneErpDbContext NewContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseSqlServer(TestDatabase.ConnectionString, o => o.EnableRetryOnFailure(3, TimeSpan.FromSeconds(5), null)).Options);

    private static DocumentSetupReader Reader() => new(new SpExecutor(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["ConnectionStrings:DefaultConnection"] = TestDatabase.ConnectionString,
    }).Build(), NullLogger<SpExecutor>.Instance));

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task Seeds_and_switching_the_default_book_on_real_sql()
    {
        await using var setup = NewContext();
        if (!await setup.Database.SqlQueryRaw<int>("SELECT COUNT(1) AS [Value] FROM sys.tables WHERE name = 'EOffice_DocumentBooks'").AnyAsync(v => v > 0))
            return; // DB chưa chạy migration 0210
        var admin = await setup.Database.SqlQueryRaw<Guid>(
            "SELECT TOP 1 m.[UserId] AS [Value] FROM [dbo].[Identity_UserGroupMembers] m JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId] " +
            "JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId] WHERE g.[Code] = 'ADMINISTRATORS' AND g.[ScopeType] = 'Global' AND u.[IsActive] = 1 ORDER BY m.[UserId]")
            .FirstOrDefaultAsync();
        if (admin == Guid.Empty) return;
        var le = await setup.LegalEntities.OrderBy(l => l.CreatedAtUtc).Select(l => l.Id).FirstAsync();

        var types = await Reader().GetTypesAsync(false);
        types.Should().Contain(t => t.Code == "QD" && t.Abbreviation == "QĐ");
        types.Should().Contain(t => t.Code == "CV" && t.Abbreviation == null);
        var books = await Reader().GetBooksAsync(admin, true, true, le);
        books.Where(b => b.IsDefault).Select(b => b.Kind).Should().BeEquivalentTo(DocumentBookKinds.All);
        (await Reader().GetBooksAsync(Guid.NewGuid(), true, true, le)).Should().BeEmpty("người không có quyền thiết lập không thấy sổ");

        var oldDefault = books.Single(b => b.Kind == DocumentBookKinds.Incoming && b.IsDefault);
        var code = "IT-" + Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
        Guid? createdId = null;
        try
        {
            var currentUser = new Mock<ICurrentUser>();
            currentUser.Setup(u => u.UserId).Returns(admin);
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(admin, It.IsAny<string>(), le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            await using (var ctx = NewContext())
            {
                var created = await new DocumentSetupService(ctx, currentUser.Object, permissions.Object, Reader()).CreateBookAsync(new SaveDocumentBookRequest
                {
                    LegalEntityId = le, Kind = DocumentBookKinds.Incoming, Code = code, Name = "Sổ thử", IsDefault = true, SortOrder = 99,
                });
                created.Success.Should().BeTrue(created.Message);
                createdId = created.Data;
            }

            var after = await Reader().GetBooksAsync(admin, true, true, le);
            after.Single(b => b.Kind == DocumentBookKinds.Incoming && b.IsDefault).Id.Should().Be(createdId!.Value);

            // Trả mặc định về sổ cũ.
            await using (var ctx = NewContext())
            {
                var restored = await new DocumentSetupService(ctx, currentUser.Object, permissions.Object, Reader()).UpdateBookAsync(oldDefault.Id,
                    new SaveDocumentBookRequest
                    {
                        LegalEntityId = le, Kind = oldDefault.Kind, Code = oldDefault.Code, Name = oldDefault.Name, IsDefault = true,
                        SortOrder = oldDefault.SortOrder, IsActive = true, RowVersionBase64 = (await Reader().GetBooksAsync(admin, true, true, le))
                            .Single(b => b.Id == oldDefault.Id).RowVersionBase64,
                    });
                restored.Success.Should().BeTrue(restored.Message);
            }
            (await Reader().GetBooksAsync(admin, true, true, le)).Single(b => b.Kind == DocumentBookKinds.Incoming && b.IsDefault).Id
                .Should().Be(oldDefault.Id);
        }
        finally
        {
            await using var cleanup = NewContext();
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_DocumentBooks] WHERE [Code] = {code}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE [dbo].[EOffice_DocumentBooks] SET [IsDefault] = 1 WHERE [Id] = {oldDefault.Id} AND NOT EXISTS (SELECT 1 FROM [dbo].[EOffice_DocumentBooks] x WHERE x.[LegalEntityId] = {le} AND x.[Kind] = N'Incoming' AND x.[IsDefault] = 1)");
        }
    }
}
