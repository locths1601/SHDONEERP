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
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// EO-04 — migration 20261213_0212 trên SQL Server thật: người tham gia xử lý thấy văn bản, người ngoài không (VT-S01);
/// bộ lọc "Cần tôi xử lý"; cờ thao tác; tìm người nhận việc; và service lưu hai bước đúng với chỉ mục "một lượt đang xử lý".
/// </summary>
[Collection("SqlServer")]
public class IncomingAssignmentSqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261213_0212 (EOffice incoming assignments).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_EOffice_IncomingDocument_Assignee_Search') IS NULL THEN 0 ELSE 1 END";

    public sealed class AssignmentFactAttribute : FactAttribute
    {
        public AssignmentFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    /// <summary>Lọc theo người xử lý / cơ quan (VT-L01, migration 20261218_0221).</summary>
    public sealed class HandlerFilterFactAttribute : FactAttribute
    {
        public HandlerFilterFactAttribute() => Skip = TestDatabase.SkipReason(
            "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_EOffice_IncomingDocument_Handler_GetList') IS NULL THEN 0 ELSE 1 END",
            "DB chưa chạy migration 20261218_0221 (EOffice incoming handler filter).");
    }

    public sealed class Detail
    {
        public Guid Id { get; set; }
        public bool CanAssign { get; set; }
        public bool CanManage { get; set; }
        public bool IsLead { get; set; }
        public bool IsCoordinator { get; set; }
    }

    private sealed class Fixture : IAsyncDisposable
    {
        public SqlConnection Connection { get; }
        public SqlTransaction Transaction { get; }
        public string Tag { get; } = "PC" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        public Guid Le { get; } = Guid.NewGuid();
        public Guid Book { get; } = Guid.NewGuid();
        public Guid Doc { get; } = Guid.NewGuid();
        public Guid Clerk { get; } = Guid.NewGuid();
        /// <summary>Lãnh đạo: incoming_doc.approve tại pháp nhân.</summary>
        public Guid Director { get; } = Guid.NewGuid();
        public Guid Head { get; } = Guid.NewGuid();
        public Guid Staff { get; } = Guid.NewGuid();
        public Guid Peer { get; } = Guid.NewGuid();
        /// <summary>Có incoming_doc.view nhưng không tham gia văn bản.</summary>
        public Guid Bystander { get; } = Guid.NewGuid();
        public Guid Level1 { get; } = Guid.NewGuid();
        public Guid Level2 { get; } = Guid.NewGuid();

        private Fixture(SqlConnection connection, SqlTransaction transaction)
        {
            Connection = connection;
            Transaction = transaction;
        }

        /// <summary>Giám đốc giao Trưởng phòng (cấp 1, đã giao tiếp), Trưởng phòng giao Chuyên viên (cấp 2, đang xử lý) + Phối hợp.</summary>
        public static async Task<Fixture> CreateAsync()
        {
            var connection = new SqlConnection(TestDatabase.ConnectionString);
            await connection.OpenAsync();
            var f = new Fixture(connection, (SqlTransaction)await connection.BeginTransactionAsync());
            await connection.ExecuteAsync(
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN PC ' + @Tag);
                  INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                      (@Clerk, @Tag + '_vt', @Tag + '_vt@pc.test', N'x', N'Văn thư ' + @Tag, 1),
                      (@Director, @Tag + '_gd', @Tag + '_gd@pc.test', N'x', N'Giám đốc ' + @Tag, 1),
                      (@Head, @Tag + '_tp', @Tag + '_tp@pc.test', N'x', N'Trưởng phòng ' + @Tag, 1),
                      (@Staff, @Tag + '_cv', @Tag + '_cv@pc.test', N'x', N'Chuyên viên ' + @Tag, 1),
                      (@Peer, @Tag + '_ph', @Tag + '_ph@pc.test', N'x', N'Phối hợp ' + @Tag, 1),
                      (@Bystander, @Tag + '_kh', @Tag + '_kh@pc.test', N'x', N'Khác ' + @Tag, 1);
                  DECLARE @ClerkGroup UNIQUEIDENTIFIER = NEWID(), @LeadGroup UNIQUEIDENTIFIER = NEWID(), @ViewGroup UNIQUEIDENTIFIER = NEWID();
                  INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES
                      (@ClerkGroup, @Tag + '_C', N'Văn thư', 'LegalEntity'),
                      (@LeadGroup, @Tag + '_L', N'Lãnh đạo', 'LegalEntity'),
                      (@ViewGroup, @Tag + '_V', N'Xem', 'LegalEntity');
                  INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
                  SELECT @ClerkGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN (N'eoffice.incoming_doc.create', N'eoffice.incoming_doc.edit')
                  UNION ALL SELECT @LeadGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.incoming_doc.approve'
                  UNION ALL SELECT @ViewGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.incoming_doc.view';
                  INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES
                      (@Clerk, @ClerkGroup, @Le), (@Director, @LeadGroup, @Le), (@Director, @ViewGroup, @Le),
                      (@Head, @ViewGroup, @Le), (@Staff, @ViewGroup, @Le), (@Peer, @ViewGroup, @Le), (@Bystander, @ViewGroup, @Le);
                  INSERT INTO [dbo].[EOffice_DocumentBooks] ([Id],[LegalEntityId],[Kind],[Code],[Name],[IsDefault]) VALUES (@Book, @Le, N'Incoming', N'VBDEN', N'Sổ đến', 1);
                  DECLARE @Type UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[EOffice_DocumentTypes] WHERE [Code] = N'QD');
                  DECLARE @Today DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
                  INSERT INTO [dbo].[EOffice_IncomingDocuments] ([Id],[LegalEntityId],[BookId],[Year],[IncomingNumber],[ReceivedDate],[DocumentTypeId],
                      [Symbol],[SymbolKey],[Summary],[IssuingAuthority],[AuthorityKey],[SignedDate],[Confidentiality],[Status],[CreatedByUserId])
                  VALUES (@Doc, @Le, @Book, YEAR(@Today), 1, @Today, @Type, N'7/TB', N'7/TB', N'Trích yếu', N'Sở', N'SỞ', @Today, N'Normal', N'InProgress', @Clerk);
                  INSERT INTO [dbo].[EOffice_IncomingDocumentAssignments] ([Id],[DocumentId],[ParentAssignmentId],[Level],[AssignerUserId],[LeadUserId],[Status]) VALUES
                      (@Level1, @Doc, NULL, 1, @Director, @Head, N'Delegated'),
                      (@Level2, @Doc, @Level1, 2, @Head, @Staff, N'Active');
                  INSERT INTO [dbo].[EOffice_IncomingDocumentCoordinators] ([AssignmentId],[UserId]) VALUES (@Level2, @Peer);",
                new { f.Le, f.Tag, f.Book, f.Doc, f.Clerk, f.Director, f.Head, f.Staff, f.Peer, f.Bystander, f.Level1, f.Level2 }, f.Transaction);
            return f;
        }

        public async Task<bool> SeesAsync(Guid user, bool mine = false)
        {
            var p = new DynamicParameters(new { CurrentUserId = user, Mine = mine, PageNumber = 1, PageSize = 200 });
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var ids = await Connection.QueryAsync<Guid>("dbo.sp_EOffice_IncomingDocument_GetPaged", p, Transaction, commandType: CommandType.StoredProcedure);
            return ids.Contains(Doc);
        }

        public async Task<bool> FindsAsync(Guid user, Guid? handler = null, string? authority = null)
        {
            var p = new DynamicParameters(new { CurrentUserId = user, HandlerUserId = handler, IssuingAuthority = authority, PageNumber = 1, PageSize = 200 });
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var ids = await Connection.QueryAsync<Guid>("dbo.sp_EOffice_IncomingDocument_GetPaged", p, Transaction, commandType: CommandType.StoredProcedure);
            var counts = await Connection.QueryAsync<(string Status, int Count)>("dbo.sp_EOffice_IncomingDocument_StatusCounts",
                new { CurrentUserId = user, HandlerUserId = handler, IssuingAuthority = authority }, Transaction, commandType: CommandType.StoredProcedure);
            counts.Where(c => c.Status != "Overdue").Sum(c => c.Count).Should().Be(p.Get<int>("TotalCount"), "ô đếm dùng cùng bộ lọc với danh sách");
            return ids.Contains(Doc);
        }

        public Task<IEnumerable<Guid>> HandlersAsync(Guid user)
            => Connection.QueryAsync<Guid>("dbo.sp_EOffice_IncomingDocument_Handler_GetList", new { CurrentUserId = user }, Transaction,
                commandType: CommandType.StoredProcedure);

        public async Task<Detail?> DetailAsync(Guid user)
        {
            using var grid = await Connection.QueryMultipleAsync("dbo.sp_EOffice_IncomingDocument_GetById", new { Id = Doc, CurrentUserId = user }, Transaction,
                commandType: CommandType.StoredProcedure);
            var head = (await grid.ReadAsync<Detail>()).SingleOrDefault();
            await grid.ReadAsync();
            await grid.ReadAsync();
            await grid.ReadAsync();
            return head;
        }

        public Task<IEnumerable<Guid>> AssigneesAsync(Guid user)
            => Connection.QueryAsync<Guid>("dbo.sp_EOffice_IncomingDocument_Assignee_Search", new { DocumentId = Doc, CurrentUserId = user, SearchTerm = Tag },
                Transaction, commandType: CommandType.StoredProcedure);

        public async ValueTask DisposeAsync()
        {
            await Transaction.RollbackAsync();
            await Transaction.DisposeAsync();
            await Connection.DisposeAsync();
        }
    }

    [AssignmentFact]
    public async Task Participants_and_leaders_see_the_document_and_a_bystander_does_not()
    {
        await using var f = await Fixture.CreateAsync();
        foreach (var who in new[] { f.Clerk, f.Director, f.Head, f.Staff, f.Peer })
            (await f.SeesAsync(who)).Should().BeTrue();
        (await f.SeesAsync(f.Bystander)).Should().BeFalse("có quyền xem văn bản đến nhưng không liên quan văn bản này");
        (await f.DetailAsync(f.Bystander)).Should().BeNull();
        (await f.AssigneesAsync(f.Bystander)).Should().BeEmpty("không thấy văn bản thì không tìm được người nhận việc");
    }

    [AssignmentFact]
    public async Task Mine_lists_only_the_current_lead_and_coordinators_and_flags_follow_the_roles()
    {
        await using var f = await Fixture.CreateAsync();
        (await f.SeesAsync(f.Staff, mine: true)).Should().BeTrue();
        (await f.SeesAsync(f.Peer, mine: true)).Should().BeTrue();
        (await f.SeesAsync(f.Head, mine: true)).Should().BeFalse("Trưởng phòng đã giao tiếp cho chuyên viên");
        (await f.SeesAsync(f.Director, mine: true)).Should().BeFalse();

        var staff = (await f.DetailAsync(f.Staff))!;
        (staff.IsLead, staff.IsCoordinator, staff.CanManage, staff.CanAssign).Should().Be((true, false, false, false));
        var head = (await f.DetailAsync(f.Head))!;
        (head.IsLead, head.CanManage).Should().Be((false, true), "người giao lượt đang xử lý được đổi phân công / gia hạn");
        var director = (await f.DetailAsync(f.Director))!;
        (director.CanManage, director.CanAssign).Should().Be((true, false));
        (await f.DetailAsync(f.Peer))!.IsCoordinator.Should().BeTrue();
    }

    [HandlerFilterFact]
    public async Task Handler_filter_matches_the_current_lead_and_coordinators_only()
    {
        await using var f = await Fixture.CreateAsync();
        (await f.FindsAsync(f.Director, handler: f.Staff)).Should().BeTrue("chuyên viên đang chủ trì");
        (await f.FindsAsync(f.Director, handler: f.Peer)).Should().BeTrue("người phối hợp của lượt đang xử lý");
        (await f.FindsAsync(f.Director, handler: f.Head)).Should().BeFalse("trưởng phòng đã giao tiếp, không còn xử lý");
        (await f.FindsAsync(f.Bystander, handler: f.Staff)).Should().BeFalse("bộ lọc không mở rộng phạm vi xem (VT-S01)");
    }

    [HandlerFilterFact]
    public async Task Handler_filter_keeps_finding_completed_documents_by_the_person_who_finished_them()
    {
        await using var f = await Fixture.CreateAsync();
        await f.Connection.ExecuteAsync(
            @"UPDATE [dbo].[EOffice_IncomingDocumentAssignments] SET [Status] = N'Completed' WHERE [Id] = @Level2;
              UPDATE [dbo].[EOffice_IncomingDocuments] SET [Status] = N'Completed' WHERE [Id] = @Doc;", new { f.Level2, f.Doc }, f.Transaction);
        (await f.FindsAsync(f.Director, handler: f.Staff)).Should().BeTrue();
        (await f.FindsAsync(f.Director, handler: f.Head)).Should().BeFalse();
    }

    [HandlerFilterFact]
    public async Task Authority_filter_matches_part_of_the_name_and_treats_wildcards_as_text()
    {
        await using var f = await Fixture.CreateAsync();
        await f.Connection.ExecuteAsync("UPDATE [dbo].[EOffice_IncomingDocuments] SET [IssuingAuthority] = N'Sở Nội vụ TP Hà Nội' WHERE [Id] = @Doc", new { f.Doc }, f.Transaction);
        (await f.FindsAsync(f.Director, authority: "nội vụ")).Should().BeTrue();
        (await f.FindsAsync(f.Director, authority: "Sở Y tế")).Should().BeFalse();
        (await f.FindsAsync(f.Director, authority: "%")).Should().BeFalse("ký tự đại diện là chữ thường, không khớp mọi văn bản");
    }

    [HandlerFilterFact]
    public async Task Handler_list_holds_only_people_handling_documents_the_viewer_can_see()
    {
        await using var f = await Fixture.CreateAsync();
        (await f.HandlersAsync(f.Director)).Should().Contain(new[] { f.Staff, f.Peer }).And.NotContain(new[] { f.Head, f.Bystander, f.Clerk });
        (await f.HandlersAsync(f.Bystander)).Should().BeEmpty("người ngoài không biết ai đang xử lý văn bản nào");
    }

    [AssignmentFact]
    public async Task Assignee_search_returns_only_active_people_with_the_view_code_at_the_legal_entity()
    {
        await using var f = await Fixture.CreateAsync();
        var found = (await f.AssigneesAsync(f.Director)).ToList();
        found.Should().Contain(new[] { f.Director, f.Head, f.Staff, f.Peer, f.Bystander });
        found.Should().NotContain(f.Clerk, "văn thư chỉ có quyền vào sổ, không có quyền xem văn bản đến được giao");
    }

    [AssignmentFact]
    public async Task Only_one_active_assignment_per_document()
    {
        await using var f = await Fixture.CreateAsync();
        var act = () => f.Connection.ExecuteAsync(
            "INSERT INTO [dbo].[EOffice_IncomingDocumentAssignments] ([DocumentId],[Level],[AssignerUserId],[LeadUserId],[Status]) VALUES (@Doc, 1, @Director, @Peer, N'Active')",
            new { f.Doc, f.Director, f.Peer }, f.Transaction);
        await act.Should().ThrowAsync<SqlException>();
    }

    /// <summary>
    /// Service trên SQL thật: phân công → giao tiếp → chuyển lại → đổi phân công → hoàn thành. Mỗi bước có lúc hai lượt đổi trạng thái
    /// (đóng lượt cũ, mở lượt mới) — chỉ mục lọc "một lượt Active" phải không bị vi phạm giữa chừng.
    /// </summary>
    [AssignmentFact]
    public async Task Service_runs_the_whole_flow_against_the_one_active_index()
    {
        await using var setup = NewContext();
        var le = await setup.LegalEntities.OrderBy(l => l.CreatedAtUtc).Select(l => l.Id).FirstAsync();
        var type = await setup.EOfficeDocumentTypes.Where(t => t.Code == "QD").Select(t => t.Id).FirstAsync();
        var tag = Guid.NewGuid().ToString("N")[..8];
        var director = new User("it-gd-" + tag, $"gd-{tag}@pc.test", "x", "GĐ thử");
        var head = new User("it-tp-" + tag, $"tp-{tag}@pc.test", "x", "TP thử");
        var staff = new User("it-cv-" + tag, $"cv-{tag}@pc.test", "x", "CV thử");
        var other = new User("it-kh-" + tag, $"kh-{tag}@pc.test", "x", "Khác thử");
        var book = new EOfficeDocumentBook(le, DocumentBookKinds.Incoming, "IT-" + tag, new DocumentBookValues("Sổ thử phân công", 99, true), null);
        setup.Users.AddRange(director, head, staff, other);
        setup.EOfficeDocumentBooks.Add(book);
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var doc = new EOfficeIncomingDocument(le, book.Id, 1, new IncomingDocumentValues(today, type, "1/IT-" + tag, "Phân công thử", "Cơ quan thử", null, today,
            null, DocumentUrgencies.Normal, DocumentConfidentialities.Normal), director.Id);
        setup.EOfficeIncomingDocuments.Add(doc);
        await setup.SaveChangesAsync();
        try
        {
            Guid current = Guid.Empty;
            var user = new Mock<ICurrentUser>();
            user.Setup(u => u.UserId).Returns(() => current);
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            var reader = new Mock<IIncomingDocumentReader>();
            reader.Setup(r => r.GetAccessAsync(doc.Id, It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(new IncomingDocumentAccessRow { DocumentId = doc.Id, CanViewContent = true });
            var linker = new Mock<IEOfficeAttachmentLinker>();
            linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Ok());

            async Task<Result> Step(User who, Func<IncomingDocumentWorkflowService, string, Task<Result>> act)
            {
                current = who.Id;
                await using var ctx = NewContext();
                var rv = Convert.ToBase64String((await ctx.EOfficeIncomingDocuments.AsNoTracking().SingleAsync(d => d.Id == doc.Id)).RowVersion);
                return await act(new IncomingDocumentWorkflowService(ctx, user.Object, permissions.Object, reader.Object, linker.Object), rv);
            }

            (await Step(director, (s, rv) => s.AssignAsync(doc.Id, new() { LeadUserId = head.Id, RowVersionBase64 = rv }))).Success.Should().BeTrue();
            (await Step(head, (s, rv) => s.DelegateAsync(doc.Id, new() { LeadUserId = staff.Id, CoordinatorUserIds = new() { other.Id }, RowVersionBase64 = rv })))
                .Success.Should().BeTrue();
            (await Step(staff, (s, rv) => s.ReturnAsync(doc.Id, new() { Reason = "Không đúng việc", RowVersionBase64 = rv }))).Success.Should().BeTrue();
            var reassign = await Step(director, (s, rv) => s.ReassignAsync(doc.Id, new() { LeadUserId = other.Id, Reason = "Đổi người", RowVersionBase64 = rv }));
            reassign.Success.Should().BeTrue(reassign.Message);
            // Phiên bản cũ: thao tác thứ hai cùng lúc bị từ chối, không ghi gì.
            current = other.Id;
            await using (var ctx = NewContext())
            {
                var stale = await new IncomingDocumentWorkflowService(ctx, user.Object, permissions.Object, reader.Object, linker.Object)
                    .AddProgressAsync(doc.Id, new() { Note = "x", RowVersionBase64 = Convert.ToBase64String(new byte[8]) });
                stale.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
            }
            (await Step(other, (s, rv) => s.CompleteAsync(doc.Id, new() { ResultNote = "Xong", RowVersionBase64 = rv }))).Success.Should().BeTrue();

            await using var check = NewContext();
            var rows = await check.EOfficeIncomingDocumentAssignments.AsNoTracking().Where(a => a.DocumentId == doc.Id).OrderBy(a => a.CreatedAtUtc).ToListAsync();
            rows.Select(a => (a.Level, a.Status)).Should().Equal(
                (1, IncomingAssignmentStatuses.Replaced), (2, IncomingAssignmentStatuses.Returned), (1, IncomingAssignmentStatuses.Completed));
            (await check.EOfficeIncomingDocuments.AsNoTracking().SingleAsync(d => d.Id == doc.Id)).Status.Should().Be(IncomingDocumentStatuses.Completed);
        }
        finally
        {
            await using var cleanup = NewContext();
            var id = doc.Id.ToString();
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[System_OutboxMessages] WHERE [PayloadJson] LIKE {"%" + id + "%"}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync(
                $"DELETE c FROM [dbo].[EOffice_IncomingDocumentCoordinators] c JOIN [dbo].[EOffice_IncomingDocumentAssignments] a ON a.[Id] = c.[AssignmentId] WHERE a.[DocumentId] = {doc.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE [dbo].[EOffice_IncomingDocumentAssignments] SET [ParentAssignmentId] = NULL WHERE [DocumentId] = {doc.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_IncomingDocumentAssignments] WHERE [DocumentId] = {doc.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_IncomingDocumentLogs] WHERE [DocumentId] = {doc.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_IncomingDocuments] WHERE [Id] = {doc.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_DocumentBooks] WHERE [Id] = {book.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync(
                $"DELETE FROM [dbo].[Identity_Users] WHERE [Id] IN ({director.Id}, {head.Id}, {staff.Id}, {other.Id})");
        }
    }

    private static ShdOneErpDbContext NewContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseSqlServer(TestDatabase.ConnectionString, o => o.EnableRetryOnFailure(3, TimeSpan.FromSeconds(5), null)).Options);
}
