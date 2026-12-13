using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// EO-03 — migration 20261213_0211 trên SQL Server thật: ai thấy văn bản đến nào (VT-S01), độ mật chặn nội dung (VT-S02),
/// tìm trùng (VT-I02); và hai người vào sổ cùng lúc không bị trùng số đến (VT-I01).
/// </summary>
[Collection("SqlServer")]
public class IncomingDocumentSqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261213_0211 (EOffice incoming documents).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_EOffice_IncomingDocument_GetPaged') IS NULL THEN 0 ELSE 1 END";

    public sealed class IncomingFactAttribute : FactAttribute
    {
        public IncomingFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class Row
    {
        public Guid Id { get; set; }
        public int IncomingNumber { get; set; }
        public bool CanViewContent { get; set; }
        public bool IsOverdue { get; set; }
        public bool CanEdit { get; set; }
    }

    private sealed class Fixture : IAsyncDisposable
    {
        public SqlConnection Connection { get; }
        public SqlTransaction Transaction { get; }
        public string Tag { get; } = "VD" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        public Guid Le { get; } = Guid.NewGuid();
        public Guid OtherLe { get; } = Guid.NewGuid();
        public Guid Book { get; } = Guid.NewGuid();
        /// <summary>Văn thư tại Le (vào sổ).</summary>
        public Guid Clerk { get; } = Guid.NewGuid();
        /// <summary>Văn thư tại Le có thêm quyền xem văn bản mật.</summary>
        public Guid SecretClerk { get; } = Guid.NewGuid();
        /// <summary>Văn thư của pháp nhân khác.</summary>
        public Guid OtherClerk { get; } = Guid.NewGuid();
        /// <summary>Chỉ có quyền xem văn bản đến tại Le, không liên quan văn bản nào.</summary>
        public Guid Viewer { get; } = Guid.NewGuid();
        public Guid NormalDoc { get; } = Guid.NewGuid();
        public Guid SecretDoc { get; } = Guid.NewGuid();

        private Fixture(SqlConnection connection, SqlTransaction transaction)
        {
            Connection = connection;
            Transaction = transaction;
        }

        public static async Task<Fixture> CreateAsync()
        {
            var connection = new SqlConnection(TestDatabase.ConnectionString);
            await connection.OpenAsync();
            var f = new Fixture(connection, (SqlTransaction)await connection.BeginTransactionAsync());
            await connection.ExecuteAsync(
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN VB ' + @Tag), (@OtherLe, @Tag + '2', N'PN VB khác ' + @Tag);
                  INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                      (@Clerk, @Tag + '_vt', @Tag + '_vt@vd.test', N'x', N'Văn thư', 1),
                      (@SecretClerk, @Tag + '_vm', @Tag + '_vm@vd.test', N'x', N'Văn thư mật', 1),
                      (@OtherClerk, @Tag + '_vk', @Tag + '_vk@vd.test', N'x', N'Văn thư khác', 1),
                      (@Viewer, @Tag + '_xe', @Tag + '_xe@vd.test', N'x', N'Người xem', 1);
                  DECLARE @ClerkGroup UNIQUEIDENTIFIER = NEWID(), @SecretGroup UNIQUEIDENTIFIER = NEWID(), @ViewGroup UNIQUEIDENTIFIER = NEWID();
                  INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES
                      (@ClerkGroup, @Tag + '_C', N'Văn thư', 'LegalEntity'),
                      (@SecretGroup, @Tag + '_S', N'Xem mật', 'LegalEntity'),
                      (@ViewGroup, @Tag + '_V', N'Xem', 'LegalEntity');
                  INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
                  SELECT @ClerkGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN (N'eoffice.incoming_doc.create', N'eoffice.incoming_doc.edit')
                  UNION ALL SELECT @SecretGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.confidential_doc.view'
                  UNION ALL SELECT @ViewGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.incoming_doc.view';
                  INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES
                      (@Clerk, @ClerkGroup, @Le),
                      (@SecretClerk, @ClerkGroup, @Le), (@SecretClerk, @SecretGroup, @Le),
                      (@OtherClerk, @ClerkGroup, @OtherLe), (@OtherClerk, @SecretGroup, @OtherLe),
                      (@Viewer, @ViewGroup, @Le);
                  INSERT INTO [dbo].[EOffice_DocumentBooks] ([Id],[LegalEntityId],[Kind],[Code],[Name],[IsDefault]) VALUES (@Book, @Le, N'Incoming', N'VBDEN', N'Sổ đến', 1);
                  DECLARE @Type UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[EOffice_DocumentTypes] WHERE [Code] = N'QD');
                  DECLARE @Today DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
                  INSERT INTO [dbo].[EOffice_IncomingDocuments] ([Id],[LegalEntityId],[BookId],[Year],[IncomingNumber],[ReceivedDate],[DocumentTypeId],
                      [Symbol],[SymbolKey],[Summary],[IssuingAuthority],[AuthorityKey],[SignedDate],[DueDate],[Confidentiality],[CreatedByUserId])
                  VALUES
                      (@NormalDoc, @Le, @Book, YEAR(DATEADD(DAY, -3, @Today)), 1, DATEADD(DAY, -3, @Today), @Type, N'12/QĐ-UBND', N'12/QĐ-UBND',
                       N'Trích yếu thường', N'UBND TP Hà Nội', N'UBNDTPHÀNỘI', DATEADD(DAY, -3, @Today), DATEADD(DAY, -1, @Today), N'Normal', @Clerk),
                      (@SecretDoc, @Le, @Book, YEAR(DATEADD(DAY, -3, @Today)), 2, DATEADD(DAY, -3, @Today), @Type, N'5/QĐ-BQP', N'5/QĐ-BQP',
                       N'Trích yếu mật', N'Bộ Quốc phòng', N'BỘQUỐCPHÒNG', DATEADD(DAY, -3, @Today), NULL, N'Secret', @Clerk);",
                new { f.Le, f.OtherLe, f.Tag, f.Clerk, f.SecretClerk, f.OtherClerk, f.Viewer, f.Book, f.NormalDoc, f.SecretDoc }, f.Transaction);
            return f;
        }

        public async Task<(List<Row> Rows, int Total)> PagedAsync(Guid user, string? status = null)
        {
            var p = new DynamicParameters(new { CurrentUserId = user, LegalEntityId = (Guid?)null, Status = status, PageNumber = 1, PageSize = 50 });
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var rows = (await Connection.QueryAsync<Row>("dbo.sp_EOffice_IncomingDocument_GetPaged", p, Transaction,
                commandType: CommandType.StoredProcedure)).Where(r => r.Id == NormalDoc || r.Id == SecretDoc).ToList();
            return (rows, p.Get<int>("TotalCount"));
        }

        public async Task<Row?> DetailAsync(Guid user, Guid id)
        {
            using var grid = await Connection.QueryMultipleAsync("dbo.sp_EOffice_IncomingDocument_GetById", new { Id = id, CurrentUserId = user }, Transaction,
                commandType: CommandType.StoredProcedure);
            var head = (await grid.ReadAsync<Row>()).SingleOrDefault();
            await grid.ReadAsync();
            return head;
        }

        public Task<IEnumerable<Guid>> DuplicatesAsync(Guid user, string symbolKey, string authorityKey)
            => Connection.QueryAsync<Guid>("dbo.sp_EOffice_IncomingDocument_FindDuplicates",
                new { CurrentUserId = user, LegalEntityId = Le, Year = DateTime.UtcNow.AddHours(7).AddDays(-3).Year, SymbolKey = symbolKey, AuthorityKey = authorityKey },
                Transaction, commandType: CommandType.StoredProcedure);

        public async ValueTask DisposeAsync()
        {
            await Transaction.RollbackAsync();
            await Transaction.DisposeAsync();
            await Connection.DisposeAsync();
        }
    }

    [IncomingFact]
    public async Task Only_clerks_of_the_legal_entity_see_documents_and_secret_content_needs_the_confidential_code()
    {
        await using var f = await Fixture.CreateAsync();

        var clerk = await f.PagedAsync(f.Clerk);
        clerk.Rows.Should().HaveCount(2);
        clerk.Rows.Single(r => r.Id == f.NormalDoc).CanViewContent.Should().BeTrue();
        clerk.Rows.Single(r => r.Id == f.SecretDoc).CanViewContent.Should().BeFalse("văn thư không có quyền xem mật chỉ thấy thông tin sổ");
        (await f.DetailAsync(f.Clerk, f.SecretDoc))!.CanViewContent.Should().BeFalse();
        (await f.DetailAsync(f.Clerk, f.NormalDoc))!.CanEdit.Should().BeTrue();

        (await f.PagedAsync(f.SecretClerk)).Rows.Single(r => r.Id == f.SecretDoc).CanViewContent.Should().BeTrue();

        foreach (var outsider in new[] { f.OtherClerk, f.Viewer, Guid.NewGuid() })
        {
            var seen = await f.PagedAsync(outsider);
            seen.Rows.Should().BeEmpty("không phải văn thư của pháp nhân, không liên quan văn bản");
            (await f.DetailAsync(outsider, f.NormalDoc)).Should().BeNull();
            (await f.Connection.QueryAsync("dbo.sp_EOffice_IncomingDocument_GetAccess", new { Id = f.SecretDoc, CurrentUserId = outsider }, f.Transaction,
                commandType: CommandType.StoredProcedure)).Should().BeEmpty();
        }
    }

    [IncomingFact]
    public async Task Overdue_filter_and_duplicate_lookup()
    {
        await using var f = await Fixture.CreateAsync();

        var overdue = await f.PagedAsync(f.Clerk, "Overdue");
        overdue.Rows.Select(r => r.Id).Should().Equal(f.NormalDoc);
        overdue.Rows.Single().IsOverdue.Should().BeTrue();
        (await f.PagedAsync(f.Clerk, "AwaitingAssignment")).Rows.Should().HaveCount(2);

        var key = EOfficeIncomingDocument.MatchKey("12 / qđ-ubnd");
        var authority = EOfficeIncomingDocument.MatchKey("ubnd tp hà nội");
        (await f.DuplicatesAsync(f.Clerk, key, authority)).Should().Equal(f.NormalDoc);
        (await f.DuplicatesAsync(f.OtherClerk, key, authority)).Should().BeEmpty("văn thư pháp nhân khác không tra trùng được sổ của Le");
    }

    /// <summary>EO-07: ô đếm (Quá hạn đếm chồng) và sổ xuất Excel chỉ gồm văn bản người dùng được thấy; pháp nhân khác không thấy gì.</summary>
    [IncomingFact]
    public async Task Status_counts_and_register_only_include_visible_documents()
    {
        await using var f = await Fixture.CreateAsync();
        var today = DateTime.UtcNow.AddHours(7).Date;

        async Task<Dictionary<string, int>> Counts(Guid user)
            => (await f.Connection.QueryAsync<(string Status, int Count)>("dbo.sp_EOffice_IncomingDocument_StatusCounts",
                    new { CurrentUserId = user, BookId = f.Book }, f.Transaction, commandType: CommandType.StoredProcedure))
                .ToDictionary(x => x.Status, x => x.Count);
        async Task<List<Guid>> Register(Guid user)
            => (await f.Connection.QueryAsync<Guid>("dbo.sp_EOffice_IncomingDocument_Register",
                    new { CurrentUserId = user, BookId = f.Book, FromDate = today.AddDays(-10), ToDate = today }, f.Transaction,
                    commandType: CommandType.StoredProcedure)).ToList();

        (await Counts(f.Clerk)).Should().Equal(new Dictionary<string, int> { ["AwaitingAssignment"] = 2, ["Overdue"] = 1 });
        (await Counts(f.OtherClerk)).Should().BeEmpty();
        (await Counts(f.Viewer)).Should().BeEmpty();

        (await Register(f.Clerk)).Should().Equal(f.NormalDoc, f.SecretDoc);
        (await Register(f.OtherClerk)).Should().BeEmpty();
        (await f.Connection.QueryAsync<Guid>("dbo.sp_EOffice_IncomingDocument_Register",
                new { CurrentUserId = f.Clerk, BookId = f.Book, FromDate = today.AddDays(-2), ToDate = today }, f.Transaction,
                commandType: CommandType.StoredProcedure)).Should().BeEmpty("ngoài khoảng ngày đến");
    }

    /// <summary>Ba văn thư vào sổ cùng lúc vào một sổ mới: nhận ba số đến khác nhau 1, 2, 3 (bộ đếm có RowVersion + thử lại).</summary>
    /// <summary>EO-15: ô Văn thư ở Tổng quan khớp danh sách "Cần tôi xử lý" (kể cả quá hạn); văn thư không phải lãnh đạo không có ô "chờ phân công".</summary>
    [IncomingFact]
    public async Task Overview_counts_documents_i_handle_and_overdue_ones()
    {
        await using var f = await Fixture.CreateAsync();
        await f.Connection.ExecuteAsync(
            @"UPDATE [dbo].[EOffice_IncomingDocuments] SET [Status] = N'InProgress' WHERE [Id] = @NormalDoc;
              INSERT INTO [dbo].[EOffice_IncomingDocumentAssignments] ([DocumentId],[Level],[AssignerUserId],[LeadUserId],[DueDate],[Status])
              SELECT @NormalDoc, 1, @Clerk, @Viewer, [DueDate], N'Active' FROM [dbo].[EOffice_IncomingDocuments] WHERE [Id] = @NormalDoc;",
            new { f.NormalDoc, f.Clerk, f.Viewer }, f.Transaction);

        async Task<(bool CanIncoming, bool CanAssignIncoming, int IncomingMine, int IncomingMineOverdue, int IncomingToAssign)> Overview(Guid user)
        {
            var today = DateTime.UtcNow.AddHours(7).Date;
            var row = await f.Connection.QuerySingleAsync("dbo.sp_EOffice_Overview_GetCounts",
                new { CurrentUserId = user, TodayFromUtc = today.AddHours(-7), TodayToUtc = today.AddHours(17) }, f.Transaction,
                commandType: CommandType.StoredProcedure);
            return ((bool)row.CanIncoming, (bool)row.CanAssignIncoming, (int)row.IncomingMine, (int)row.IncomingMineOverdue, (int)row.IncomingToAssign);
        }

        (await Overview(f.Viewer)).Should().Be((true, false, 1, 1, 0), "người chủ trì: 1 văn bản cần xử lý, đã quá hạn");
        (await Overview(f.Clerk)).Should().Be((true, false, 0, 0, 0), "văn thư phân công hộ không phải người xử lý; không có quyền phân công");
        (await Overview(f.OtherClerk)).IncomingMine.Should().Be(0);
    }

    [IncomingFact]
    public async Task Concurrent_registrations_get_distinct_consecutive_numbers()
    {
        await using var setup = NewContext();
        var le = await setup.LegalEntities.OrderBy(l => l.CreatedAtUtc).Select(l => l.Id).FirstAsync();
        var type = await setup.EOfficeDocumentTypes.Where(t => t.Code == "QD").Select(t => t.Id).FirstAsync();
        var me = Guid.NewGuid();
        var book = new EOfficeDocumentBook(le, DocumentBookKinds.Incoming, "IT-" + Guid.NewGuid().ToString("N")[..8], new DocumentBookValues("Sổ thử song song", 99, true), null);
        setup.EOfficeDocumentBooks.Add(book);
        await setup.SaveChangesAsync();
        try
        {
            var user = new Mock<ICurrentUser>();
            user.Setup(u => u.UserId).Returns(me);
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(me, It.IsAny<string>(), le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            var linker = new Mock<IEOfficeAttachmentLinker>();
            linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Ok());

            var received = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
            var results = await Task.WhenAll(Enumerable.Range(1, 3).Select(async i =>
            {
                await using var ctx = NewContext();
                var service = new IncomingDocumentService(ctx, user.Object, permissions.Object, Mock.Of<IIncomingDocumentReader>(), linker.Object,
                    Mock.Of<IEOfficeFileReader>());
                return await service.RegisterAsync(new SaveIncomingDocumentRequest
                {
                    BookId = book.Id, ReceivedDate = received, DocumentTypeId = type, Symbol = $"{i}/TEST-{book.Code}", Summary = "Song song",
                    IssuingAuthority = "Cơ quan thử", SignedDate = received, AttachmentIds = new List<Guid> { Guid.NewGuid() },
                });
            }));

            results.Should().OnlyContain(r => r.Success, string.Join("; ", results.Select(r => r.Message)));
            results.Select(r => r.Data!.IncomingNumber).Should().BeEquivalentTo(new[] { 1, 2, 3 });
            await using var check = NewContext();
            (await check.EOfficeDocumentBookCounters.SingleAsync(c => c.BookId == book.Id)).LastNumber.Should().Be(3);
        }
        finally
        {
            await using var cleanup = NewContext();
            await cleanup.Database.ExecuteSqlInterpolatedAsync(
                $"DELETE l FROM [dbo].[EOffice_IncomingDocumentLogs] l JOIN [dbo].[EOffice_IncomingDocuments] d ON d.[Id] = l.[DocumentId] WHERE d.[BookId] = {book.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_IncomingDocuments] WHERE [BookId] = {book.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_DocumentBookCounters] WHERE [BookId] = {book.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_DocumentBooks] WHERE [Id] = {book.Id}");
        }
    }

    private static ShdOneErpDbContext NewContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseSqlServer(TestDatabase.ConnectionString, o => o.EnableRetryOnFailure(3, TimeSpan.FromSeconds(5), null)).Options);
}
