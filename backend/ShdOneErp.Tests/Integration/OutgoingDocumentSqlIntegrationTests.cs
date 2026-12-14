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
/// EO-05 — migration 20261213_0213 trên SQL Server thật: ai thấy dự thảo (VT-S01) theo từng trạng thái, độ mật (VT-S02),
/// "Việc chờ tôi", cờ thao tác, tìm người theo vai trò; và service duyệt tuần tự đúng với chỉ mục "một người đến lượt".
/// </summary>
[Collection("SqlServer")]
public class OutgoingDocumentSqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261213_0213 (EOffice outgoing documents).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_EOffice_OutgoingDocument_People_Search') IS NULL THEN 0 ELSE 1 END";

    public sealed class OutgoingFactAttribute : FactAttribute
    {
        public OutgoingFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class Detail
    {
        public Guid Id { get; set; }
        public string? Content { get; set; }
        public bool CanViewContent { get; set; }
        public bool CanEdit { get; set; }
        public bool CanRecall { get; set; }
        public bool CanApprove { get; set; }
    }

    private sealed class Fixture : IAsyncDisposable
    {
        public SqlConnection Connection { get; }
        public SqlTransaction Transaction { get; }
        public string Tag { get; } = "DI" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        public Guid Le { get; } = Guid.NewGuid();
        public Guid Book { get; } = Guid.NewGuid();
        public Guid Doc { get; } = Guid.NewGuid();
        public Guid Drafter { get; } = Guid.NewGuid();
        /// <summary>Người duyệt 1 (đã duyệt), 2 (đến lượt), 3 (chưa tới lượt).</summary>
        public Guid First { get; } = Guid.NewGuid();
        public Guid Second { get; } = Guid.NewGuid();
        public Guid Third { get; } = Guid.NewGuid();
        /// <summary>Văn thư: outgoing_doc.manage, không có quyền xem mật.</summary>
        public Guid Clerk { get; } = Guid.NewGuid();
        public Guid Recipient { get; } = Guid.NewGuid();
        public Guid Bystander { get; } = Guid.NewGuid();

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
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN DI ' + @Tag);
                  INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                      (@Drafter, @Tag + '_cv', @Tag + '_cv@di.test', N'x', N'Soạn ' + @Tag, 1),
                      (@First, @Tag + '_d1', @Tag + '_d1@di.test', N'x', N'Duyệt 1 ' + @Tag, 1),
                      (@Second, @Tag + '_d2', @Tag + '_d2@di.test', N'x', N'Duyệt 2 ' + @Tag, 1),
                      (@Third, @Tag + '_d3', @Tag + '_d3@di.test', N'x', N'Duyệt 3 ' + @Tag, 1),
                      (@Clerk, @Tag + '_vt', @Tag + '_vt@di.test', N'x', N'Văn thư ' + @Tag, 1),
                      (@Recipient, @Tag + '_nn', @Tag + '_nn@di.test', N'x', N'Nơi nhận ' + @Tag, 1),
                      (@Bystander, @Tag + '_kh', @Tag + '_kh@di.test', N'x', N'Khác ' + @Tag, 1);
                  DECLARE @DraftGroup UNIQUEIDENTIFIER = NEWID(), @ApproveGroup UNIQUEIDENTIFIER = NEWID(), @ClerkGroup UNIQUEIDENTIFIER = NEWID(),
                          @ViewGroup UNIQUEIDENTIFIER = NEWID();
                  INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES
                      (@DraftGroup, @Tag + '_S', N'Soạn', 'LegalEntity'), (@ApproveGroup, @Tag + '_A', N'Duyệt', 'LegalEntity'),
                      (@ClerkGroup, @Tag + '_C', N'Văn thư', 'LegalEntity'), (@ViewGroup, @Tag + '_V', N'Xem', 'LegalEntity');
                  INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
                  SELECT @DraftGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN (N'eoffice.outgoing_doc.create', N'eoffice.outgoing_doc.view')
                  UNION ALL SELECT @ApproveGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.outgoing_doc.approve'
                  UNION ALL SELECT @ClerkGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.outgoing_doc.manage'
                  UNION ALL SELECT @ViewGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.outgoing_doc.view';
                  INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES
                      (@Drafter, @DraftGroup, @Le), (@First, @ApproveGroup, @Le), (@Second, @ApproveGroup, @Le), (@Third, @ApproveGroup, @Le),
                      (@Clerk, @ClerkGroup, @Le), (@Recipient, @ViewGroup, @Le), (@Bystander, @ViewGroup, @Le);
                  INSERT INTO [dbo].[EOffice_DocumentBooks] ([Id],[LegalEntityId],[Kind],[Code],[Name],[IsDefault]) VALUES (@Book, @Le, N'Internal', N'VBNB', N'Sổ nội bộ', 1);
                  DECLARE @Type UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[EOffice_DocumentTypes] WHERE [Code] = N'QD');
                  INSERT INTO [dbo].[EOffice_OutgoingDocuments] ([Id],[LegalEntityId],[BookId],[DocumentTypeId],[Summary],[Content],[SignerUserId],[Status],[Round],[CreatedByUserId])
                  VALUES (@Doc, @Le, @Book, @Type, N'Thông báo nghỉ Tết ' + @Tag, N'Nội dung bí mật', @First, N'PendingApproval', 1, @Drafter);
                  INSERT INTO [dbo].[EOffice_OutgoingDocumentApprovers] ([DocumentId],[Round],[StepOrder],[UserId],[Status]) VALUES
                      (@Doc, 1, 1, @First, N'Approved'), (@Doc, 1, 2, @Second, N'Pending'), (@Doc, 1, 3, @Third, N'Waiting');
                  INSERT INTO [dbo].[EOffice_OutgoingDocumentRecipients] ([DocumentId],[UserId]) VALUES (@Doc, @Recipient);",
                new { f.Le, f.Tag, f.Book, f.Doc, f.Drafter, f.First, f.Second, f.Third, f.Clerk, f.Recipient, f.Bystander }, f.Transaction);
            return f;
        }

        public Task SetAsync(string column, string value)
            => Connection.ExecuteAsync(column switch
            {
                "Status" => "UPDATE [dbo].[EOffice_OutgoingDocuments] SET [Status] = @Value WHERE [Id] = @Doc",
                "Confidentiality" => "UPDATE [dbo].[EOffice_OutgoingDocuments] SET [Confidentiality] = @Value WHERE [Id] = @Doc",
                _ => throw new ArgumentOutOfRangeException(nameof(column)),
            }, new { Value = value, Doc }, Transaction);

        public async Task<bool> SeesAsync(Guid user, bool mine = false)
        {
            var p = new DynamicParameters(new { CurrentUserId = user, Mine = mine, PageNumber = 1, PageSize = 200 });
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var ids = await Connection.QueryAsync<Guid>("dbo.sp_EOffice_OutgoingDocument_GetPaged", p, Transaction, commandType: CommandType.StoredProcedure);
            return ids.Contains(Doc);
        }

        public async Task<Detail?> DetailAsync(Guid user)
        {
            using var grid = await Connection.QueryMultipleAsync("dbo.sp_EOffice_OutgoingDocument_GetById", new { Id = Doc, CurrentUserId = user }, Transaction,
                commandType: CommandType.StoredProcedure);
            var head = (await grid.ReadAsync<Detail>()).SingleOrDefault();
            for (var i = 0; i < 4; i++) await grid.ReadAsync();
            return head;
        }

        public Task<IEnumerable<Guid>> PeopleAsync(Guid caller, string role)
            => Connection.QueryAsync<Guid>("dbo.sp_EOffice_OutgoingDocument_People_Search", new { LegalEntityId = Le, CurrentUserId = caller, Role = role, SearchTerm = Tag },
                Transaction, commandType: CommandType.StoredProcedure);

        public async ValueTask DisposeAsync()
        {
            await Transaction.RollbackAsync();
            await Transaction.DisposeAsync();
            await Connection.DisposeAsync();
        }
    }

    [OutgoingFact]
    public async Task Pending_draft_is_seen_by_drafter_and_approvers_who_reached_their_turn_only()
    {
        await using var f = await Fixture.CreateAsync();
        (await f.SeesAsync(f.Drafter)).Should().BeTrue();
        (await f.SeesAsync(f.First)).Should().BeTrue("người duyệt đã xử lý vẫn xem lại được");
        (await f.SeesAsync(f.Second)).Should().BeTrue();
        (await f.SeesAsync(f.Third)).Should().BeFalse("chưa tới lượt");
        (await f.SeesAsync(f.Clerk)).Should().BeFalse("văn thư chỉ thấy khi đã duyệt xong");
        (await f.SeesAsync(f.Recipient)).Should().BeFalse("nơi nhận chỉ thấy khi đã phát hành");
        (await f.SeesAsync(f.Bystander)).Should().BeFalse();

        (await f.SeesAsync(f.Second, mine: true)).Should().BeTrue();
        (await f.SeesAsync(f.First, mine: true)).Should().BeFalse();

        var second = await f.DetailAsync(f.Second);
        (second!.CanApprove, second.CanEdit, second.CanRecall).Should().Be((true, false, false));
        var drafter = await f.DetailAsync(f.Drafter);
        (drafter!.CanApprove, drafter.CanEdit, drafter.CanRecall).Should().Be((false, false, false), "đã có người duyệt xử lý: không thu hồi");
        (await f.DetailAsync(f.Third)).Should().BeNull();
    }

    [OutgoingFact]
    public async Task Clerk_sees_once_approved_recipients_once_issued_and_confidential_content_needs_the_permission()
    {
        await using var f = await Fixture.CreateAsync();
        await f.SetAsync("Status", OutgoingDocumentStatuses.AwaitingIssue);
        (await f.SeesAsync(f.Clerk)).Should().BeTrue();
        (await f.SeesAsync(f.Clerk, mine: true)).Should().BeTrue("EO-06: chờ phát hành là việc của văn thư");
        (await f.SeesAsync(f.Drafter, mine: true)).Should().BeFalse();
        (await f.SeesAsync(f.Recipient)).Should().BeFalse();

        await f.SetAsync("Status", OutgoingDocumentStatuses.Issued);
        (await f.SeesAsync(f.Recipient)).Should().BeTrue();
        (await f.SeesAsync(f.Bystander)).Should().BeFalse();

        await f.SetAsync("Confidentiality", DocumentConfidentialities.Secret);
        var clerk = await f.DetailAsync(f.Clerk);
        (clerk!.CanViewContent, clerk.Content).Should().Be((false, (string?)null));
        var drafter = await f.DetailAsync(f.Drafter);
        (drafter!.CanViewContent, drafter.Content).Should().Be((true, "Nội dung bí mật"));
    }

    [OutgoingFact]
    public async Task Detail_maps_onto_the_api_dto_with_a_row_version()
    {
        // Hồi quy: SP trả cột RowVersion (binary); DTO thiếu RowVersion nên RowVersionBase64 luôn null → mọi thao tác báo 409.
        await using var f = await Fixture.CreateAsync();
        var stored = await f.Connection.ExecuteScalarAsync<byte[]>("SELECT [RowVersion] FROM [dbo].[EOffice_OutgoingDocuments] WHERE [Id] = @Doc", new { f.Doc }, f.Transaction);
        using var grid = await f.Connection.QueryMultipleAsync("dbo.sp_EOffice_OutgoingDocument_GetById", new { Id = f.Doc, CurrentUserId = f.Drafter }, f.Transaction,
            commandType: CommandType.StoredProcedure);
        var dto = (await grid.ReadAsync<OutgoingDocumentDto>()).Single();
        dto.RowVersionBase64.Should().Be(Convert.ToBase64String(stored!));
    }

    [OutgoingFact]
    public async Task People_search_filters_by_role_and_requires_a_drafter()
    {
        await using var f = await Fixture.CreateAsync();
        (await f.PeopleAsync(f.Drafter, OutgoingPeopleRoles.Approver)).Should().BeEquivalentTo(new[] { f.First, f.Second, f.Third });
        (await f.PeopleAsync(f.Drafter, OutgoingPeopleRoles.Recipient)).Should().BeEquivalentTo(new[] { f.Drafter, f.Recipient, f.Bystander });
        (await f.PeopleAsync(f.Bystander, OutgoingPeopleRoles.Approver)).Should().BeEmpty("chỉ người soạn văn bản đi của pháp nhân được tìm");
    }

    [OutgoingFact]
    public async Task Service_runs_sequential_approval_against_the_one_pending_index()
    {
        await using var setup = NewContext();
        var le = await setup.LegalEntities.OrderBy(l => l.CreatedAtUtc).Select(l => l.Id).FirstAsync();
        var type = await setup.EOfficeDocumentTypes.Where(t => t.Code == "QD").Select(t => t.Id).FirstAsync();
        var tag = Guid.NewGuid().ToString("N")[..8];
        var drafter = new User("it-cv-" + tag, $"cv-{tag}@di.test", "x", "Soạn thử");
        var head = new User("it-tp-" + tag, $"tp-{tag}@di.test", "x", "TP thử");
        var director = new User("it-gd-" + tag, $"gd-{tag}@di.test", "x", "GĐ thử");
        var book = new EOfficeDocumentBook(le, DocumentBookKinds.Outgoing, "IT-" + tag, new DocumentBookValues("Sổ thử văn bản đi", 99, true), null);
        setup.Users.AddRange(drafter, head, director);
        setup.EOfficeDocumentBooks.Add(book);
        await setup.SaveChangesAsync();
        Guid? docId = null;
        try
        {
            Guid current = Guid.Empty;
            var user = new Mock<ICurrentUser>();
            user.Setup(u => u.UserId).Returns(() => current);
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            var reader = new Mock<IOutgoingDocumentReader>();
            reader.Setup(r => r.GetAccessAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync((Guid id, Guid _, CancellationToken _) => new OutgoingDocumentAccessRow { DocumentId = id, CanViewContent = true });
            var linker = new Mock<IEOfficeAttachmentLinker>();
            linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Ok());
            var files = new Mock<IEOfficeFileReader>();
            files.Setup(x => x.GetAttachmentsByOwnerAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Array.Empty<EOfficeAttachmentDto>());
            OutgoingDocumentService Service(ShdOneErpDbContext ctx) => new(ctx, user.Object, permissions.Object, reader.Object, linker.Object, files.Object);

            current = drafter.Id;
            await using (var ctx = NewContext())
            {
                var created = await Service(ctx).CreateAsync(new SaveOutgoingDocumentRequest
                {
                    BookId = book.Id, DocumentTypeId = type, Summary = "Công văn thử " + tag, Content = "Nội dung", ExternalRecipients = "Sở thử",
                    SignerUserId = director.Id,
                });
                created.Success.Should().BeTrue(created.Message);
                docId = created.Data!.Id;
            }
            var id = docId.Value;

            async Task<Result> Step(User who, Func<OutgoingDocumentService, string, Task<Result>> act)
            {
                current = who.Id;
                await using var ctx = NewContext();
                var rv = Convert.ToBase64String((await ctx.EOfficeOutgoingDocuments.AsNoTracking().SingleAsync(d => d.Id == id)).RowVersion);
                return await act(Service(ctx), rv);
            }

            (await Step(drafter, (s, rv) => s.SubmitAsync(id, new() { ApproverUserIds = new() { head.Id, director.Id }, RowVersionBase64 = rv }))).Success.Should().BeTrue();
            var first = await Step(head, (s, rv) => s.ApproveAsync(id, new() { Comment = "Đồng ý", RowVersionBase64 = rv }));
            first.Success.Should().BeTrue(first.Message);
            (await Step(director, (s, rv) => s.ReturnAsync(id, new() { Comment = "Sửa câu chữ", RowVersionBase64 = rv }))).Success.Should().BeTrue();
            (await Step(drafter, (s, rv) => s.SubmitAsync(id, new() { ApproverUserIds = new() { head.Id, director.Id }, RowVersionBase64 = rv }))).Success.Should().BeTrue();
            (await Step(head, (s, rv) => s.ApproveAsync(id, new() { RowVersionBase64 = rv }))).Success.Should().BeTrue();
            (await Step(director, (s, rv) => s.ApproveAsync(id, new() { RowVersionBase64 = rv }))).Success.Should().BeTrue();

            await using var check = NewContext();
            (await check.EOfficeOutgoingDocuments.AsNoTracking().SingleAsync(d => d.Id == id)).Status.Should().Be(OutgoingDocumentStatuses.AwaitingIssue);
            var steps = await check.EOfficeOutgoingDocumentApprovers.AsNoTracking().Where(p => p.DocumentId == id)
                .OrderBy(p => p.Round).ThenBy(p => p.StepOrder).Select(p => new { p.Round, p.Status }).ToListAsync();
            steps.Select(p => (p.Round, p.Status)).Should().Equal(
                (1, OutgoingApproverStatuses.Approved), (1, OutgoingApproverStatuses.Returned),
                (2, OutgoingApproverStatuses.Approved), (2, OutgoingApproverStatuses.Approved));
            (await check.EOfficeOutgoingDocumentVersions.CountAsync(v => v.DocumentId == id)).Should().Be(2);
        }
        finally
        {
            await using var cleanup = NewContext();
            if (docId is { } id)
            {
                await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[System_OutboxMessages] WHERE [PayloadJson] LIKE {"%" + id + "%"}");
                await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_OutgoingDocumentApprovers] WHERE [DocumentId] = {id}");
                await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_OutgoingDocumentRecipients] WHERE [DocumentId] = {id}");
                await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_OutgoingDocumentVersions] WHERE [DocumentId] = {id}");
                await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_OutgoingDocumentLogs] WHERE [DocumentId] = {id}");
                await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_OutgoingDocuments] WHERE [Id] = {id}");
            }
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_DocumentBooks] WHERE [Id] = {book.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[Identity_Users] WHERE [Id] IN ({drafter.Id}, {head.Id}, {director.Id})");
        }
    }

    /// <summary>EO-07: ô đếm và sổ xuất Excel chỉ gồm văn bản người dùng được thấy (VT-S01: 0 rò rỉ qua ô đếm, qua tệp xuất).</summary>
    [OutgoingFact]
    public async Task Status_counts_and_register_only_include_visible_documents()
    {
        await using var f = await Fixture.CreateAsync();
        var today = DateTime.UtcNow.AddHours(7).Date;
        await f.Connection.ExecuteAsync(
            @"UPDATE [dbo].[EOffice_OutgoingDocuments] SET [Status] = N'Issued', [Year] = YEAR(@Today), [OutgoingNumber] = 7, [Symbol] = N'07/QĐ-' + @Tag,
                  [IssuedDate] = @Today, [IssuedAtUtc] = SYSUTCDATETIME(), [IssuedByUserId] = @Clerk WHERE [Id] = @Doc",
            new { Today = today, f.Tag, f.Clerk, f.Doc }, f.Transaction);

        async Task<Dictionary<string, int>> Counts(Guid user, string? urgency = null)
            => (await f.Connection.QueryAsync<(string Status, int Count)>("dbo.sp_EOffice_OutgoingDocument_StatusCounts",
                    new { CurrentUserId = user, LegalEntityId = f.Le, Urgency = urgency }, f.Transaction, commandType: CommandType.StoredProcedure))
                .ToDictionary(x => x.Status, x => x.Count);
        async Task<List<Guid>> Register(Guid user)
            => (await f.Connection.QueryAsync<Guid>("dbo.sp_EOffice_OutgoingDocument_Register",
                    new { CurrentUserId = user, BookId = f.Book, FromDate = today.AddDays(-1), ToDate = today }, f.Transaction,
                    commandType: CommandType.StoredProcedure)).ToList();

        (await Counts(f.Recipient)).Should().Equal(new Dictionary<string, int> { ["Issued"] = 1 });
        (await Counts(f.Bystander)).Should().BeEmpty("người ngoài không được biết có văn bản qua ô đếm");
        (await Counts(f.Recipient, urgency: "Flash")).Should().BeEmpty("ô đếm theo cùng bộ lọc danh sách");

        (await Register(f.Clerk)).Should().Equal(f.Doc);
        (await Register(f.Recipient)).Should().Equal(f.Doc);
        (await Register(f.Bystander)).Should().BeEmpty();

        // Lọc danh sách mới (0215): năm cấp số, khoảng ngày.
        var p = new DynamicParameters(new { CurrentUserId = f.Recipient, Year = today.Year - 1, PageNumber = 1, PageSize = 200 });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        (await f.Connection.QueryAsync<Guid>("dbo.sp_EOffice_OutgoingDocument_GetPaged", p, f.Transaction, commandType: CommandType.StoredProcedure))
            .Should().NotContain(f.Doc);
        p = new DynamicParameters(new { CurrentUserId = f.Recipient, FromDate = today, ToDate = today, PageNumber = 1, PageSize = 200 });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        (await f.Connection.QueryAsync<Guid>("dbo.sp_EOffice_OutgoingDocument_GetPaged", p, f.Transaction, commandType: CommandType.StoredProcedure))
            .Should().Contain(f.Doc);
    }

    /// <summary>EO-06: ba văn thư phát hành cùng lúc ba văn bản của một sổ: số 1, 2, 3 khác nhau, số ký hiệu đúng, chỉ mục (sổ, năm, số) giữ.</summary>
    /// <summary>Phòng ban nơi nhận: người thuộc phòng ban hoặc phòng con, đang hoạt động, có quyền xem văn bản đi của pháp nhân.</summary>
    [OutgoingFact]
    public async Task Recipient_unit_members_include_child_units_and_need_the_view_permission()
    {
        await using var f = await Fixture.CreateAsync();
        Guid parent = Guid.NewGuid(), child = Guid.NewGuid(), inParent = Guid.NewGuid(), inChild = Guid.NewGuid(), noPermission = Guid.NewGuid();
        await f.Connection.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name]) VALUES
                  (@Parent, @Le, NULL, @Tag + 'P', N'Phòng cha'), (@Child, @Le, @Parent, @Tag + 'C', N'Tổ con');
              INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                  (@InParent, @Tag + '_p1', @Tag + '_p1@vd.test', N'x', N'Người phòng cha', 1),
                  (@InChild, @Tag + '_p2', @Tag + '_p2@vd.test', N'x', N'Người tổ con', 1),
                  (@NoPermission, @Tag + '_p3', @Tag + '_p3@vd.test', N'x', N'Không có quyền', 1);
              DECLARE @ViewGroup UNIQUEIDENTIFIER = NEWID();
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@ViewGroup, @Tag + '_RV', N'Xem VB đi', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @ViewGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.outgoing_doc.view';
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES
                  (@InParent, @ViewGroup, @Le), (@InChild, @ViewGroup, @Le);",
            new { f.Le, f.Tag, Parent = parent, Child = child, InParent = inParent, InChild = inChild, NoPermission = noPermission }, f.Transaction);
        var seq = 0;
        foreach (var (user, unit) in new[] { (inParent, parent), (inChild, child), (noPermission, parent) })
            await f.Connection.ExecuteAsync(
                @"DECLARE @Party UNIQUEIDENTIFIER = NEWID(), @Emp UNIQUEIDENTIFIER = NEWID(), @Employment UNIQUEIDENTIFIER = NEWID();
                  DECLARE @Code NVARCHAR(50) = @Tag + 'E' + @Seq;
                  INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Code);
                  INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, N'VB', @Code);
                  INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status],[UserId])
                  VALUES (@Emp, @Code, @Party, @Le, N'Thử', N'NV', 'Active', @UserId);
                  INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES (@Employment, @Emp, @Le, '2020-01-01', 1);
                  INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[OrgUnitId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom])
                  VALUES (@Employment, @Emp, @Unit, N'Phòng', N'NV', 1, '2020-01-01');",
                new { f.Tag, Seq = (++seq).ToString(), UserId = user, f.Le, Unit = unit }, f.Transaction);

        var members = (await f.Connection.QueryAsync<(Guid UserId, Guid OrgUnitId)>("dbo.sp_EOffice_OutgoingDocument_RecipientUnitMembers",
            new { LegalEntityId = f.Le, OrgUnitIds = $"[\"{parent}\"]", AsOfDate = DateTime.UtcNow.Date }, f.Transaction,
            commandType: CommandType.StoredProcedure)).ToList();
        members.Should().BeEquivalentTo(new[] { (inParent, parent), (inChild, parent) }, "tổ con thuộc phòng cha; người không có quyền xem không nhận");

        (await f.Connection.QueryAsync<Guid>("dbo.sp_EOffice_OutgoingDocument_RecipientUnitMembers",
            new { LegalEntityId = Guid.NewGuid(), OrgUnitIds = $"[\"{parent}\"]", AsOfDate = DateTime.UtcNow.Date }, f.Transaction,
            commandType: CommandType.StoredProcedure)).Should().BeEmpty("phòng ban không thuộc pháp nhân của văn bản");
    }

    [OutgoingFact]
    public async Task Concurrent_issues_get_distinct_consecutive_numbers()
    {
        var le = Guid.NewGuid();
        var tag = "IS" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        await using var setup = NewContext();
        await setup.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES ({le}, {tag}, {"PN phát hành " + tag})");
        var type = await setup.EOfficeDocumentTypes.Where(t => t.Code == "QD").Select(t => new { t.Id, t.Abbreviation }).FirstAsync();
        var clerk = new User("it-vt-" + tag, $"vt-{tag}@di.test", "x", "Văn thư thử");
        var book = new EOfficeDocumentBook(le, DocumentBookKinds.Outgoing, "IT-" + tag, new DocumentBookValues("Sổ thử phát hành", 99, true), null);
        setup.Users.Add(clerk);
        setup.EOfficeDocumentBooks.Add(book);
        setup.EOfficeLegalEntitySettings.Add(new EOfficeLegalEntitySetting(le, new EOfficeLegalEntitySettingValues("SHD", 480, 1080), null));
        var docs = Enumerable.Range(1, 3).Select(i =>
        {
            var d = new EOfficeOutgoingDocument(le, book.Id, new OutgoingDocumentValues(type.Id, $"Văn bản {i} " + tag, "Nội dung", "Sở thử", clerk.Id,
                DocumentUrgencies.Normal, DocumentConfidentialities.Normal), clerk.Id);
            d.Submit(hasApprovers: false);
            return d;
        }).ToList();
        setup.EOfficeOutgoingDocuments.AddRange(docs);
        await setup.SaveChangesAsync();
        try
        {
            var user = new Mock<ICurrentUser>();
            user.Setup(u => u.UserId).Returns(clerk.Id);
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(clerk.Id, It.IsAny<string>(), le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            var reader = new Mock<IOutgoingDocumentReader>();
            reader.Setup(r => r.GetAccessAsync(It.IsAny<Guid>(), clerk.Id, It.IsAny<CancellationToken>()))
                .ReturnsAsync((Guid id, Guid _, CancellationToken _) => new OutgoingDocumentAccessRow { DocumentId = id, IsClerk = true, CanViewContent = true });
            var linker = new Mock<IEOfficeAttachmentLinker>();
            linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(Result.Ok());
            var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

            var results = await Task.WhenAll(docs.Select(async d =>
            {
                await using var ctx = NewContext();
                var rv = Convert.ToBase64String((await ctx.EOfficeOutgoingDocuments.AsNoTracking().SingleAsync(x => x.Id == d.Id)).RowVersion);
                return await new OutgoingDocumentIssueService(ctx, user.Object, permissions.Object, reader.Object, linker.Object)
                    .IssueAsync(d.Id, new OutgoingIssueRequest { IssuedDate = today, SignedAttachmentIds = new() { Guid.NewGuid() }, RowVersionBase64 = rv });
            }));

            results.Should().OnlyContain(r => r.Success, string.Join("; ", results.Select(r => r.Message)));
            results.Select(r => r.Data!.OutgoingNumber).Should().BeEquivalentTo(new[] { 1, 2, 3 });
            results.Select(r => r.Data!.Symbol).Should().Contain(OutgoingDocumentSymbol.Format(1, type.Abbreviation, "SHD"));
            await using var check = NewContext();
            (await check.EOfficeOutgoingDocuments.CountAsync(d => d.BookId == book.Id && d.Status == OutgoingDocumentStatuses.Issued)).Should().Be(3);
        }
        finally
        {
            await using var cleanup = NewContext();
            foreach (var d in docs)
                await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[System_OutboxMessages] WHERE [PayloadJson] LIKE {"%" + d.Id + "%"}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync(
                $"DELETE l FROM [dbo].[EOffice_OutgoingDocumentLogs] l JOIN [dbo].[EOffice_OutgoingDocuments] d ON d.[Id] = l.[DocumentId] WHERE d.[BookId] = {book.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_OutgoingDocuments] WHERE [BookId] = {book.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_DocumentBookCounters] WHERE [BookId] = {book.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_DocumentBooks] WHERE [Id] = {book.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[EOffice_LegalEntitySettings] WHERE [LegalEntityId] = {le}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[Identity_Users] WHERE [Id] = {clerk.Id}");
            await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [dbo].[Org_LegalEntities] WHERE [Id] = {le}");
        }
    }

    private static ShdOneErpDbContext NewContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseSqlServer(TestDatabase.ConnectionString, o => o.EnableRetryOnFailure(3, TimeSpan.FromSeconds(5), null)).Options);
}
