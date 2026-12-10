using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// EO-19..25 — migration 20261210_0198: ai thấy bài nào trên Bảng tin. Một nguồn quyền duy nhất
/// (<c>fn_EOffice_Newsfeed_Access</c> / <c>fn_EOffice_Newsfeed_InAudience</c>) được kiểm qua các SP đọc: feed, chi tiết,
/// hàng chờ duyệt, bình luận. Mọi dữ liệu seed trong một transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class NewsfeedSqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261210_0198 (EOffice newsfeed).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_EOffice_Newsfeed_Post_GetFeed') IS NULL THEN 0 ELSE 1 END";

    public sealed class NewsfeedFactAttribute : FactAttribute
    {
        public NewsfeedFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class IdRow
    {
        public Guid Id { get; set; }
    }

    public sealed class AccessRow
    {
        public bool IsAuthor { get; set; }
        public bool CanApprove { get; set; }
        public bool CanManage { get; set; }
        public bool IsLive { get; set; }
        public bool InAudience { get; set; }
    }

    public sealed class CommentRow
    {
        public Guid Id { get; set; }
        public string Content { get; set; } = string.Empty;
        public bool IsHidden { get; set; }
    }

    private sealed class Fixture : IAsyncDisposable
    {
        public SqlConnection Connection { get; }
        public SqlTransaction Transaction { get; }
        public string Tag { get; } = "NF" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        public Guid Le { get; } = Guid.NewGuid();
        public Guid OtherLe { get; } = Guid.NewGuid();
        public Guid ParentUnit { get; } = Guid.NewGuid();
        public Guid ChildUnit { get; } = Guid.NewGuid();
        public Guid OtherUnit { get; } = Guid.NewGuid();

        /// <summary>Tác giả: quyền đăng bài + xem tại Le.</summary>
        public Guid Author { get; } = Guid.NewGuid();
        /// <summary>Người duyệt tại Le.</summary>
        public Guid Approver { get; } = Guid.NewGuid();
        /// <summary>Nhân viên Le, thuộc phòng con của ParentUnit.</summary>
        public Guid Viewer { get; } = Guid.NewGuid();
        /// <summary>Nhân viên OtherLe, phòng khác; có quyền xem.</summary>
        public Guid Outsider { get; } = Guid.NewGuid();
        /// <summary>Nhân viên Le nhưng không có quyền xem Bảng tin.</summary>
        public Guid NoPermission { get; } = Guid.NewGuid();

        public Guid CategoryId { get; private set; }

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
            await f.ExecAsync(
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN NF ' + @Tag), (@OtherLe, @Tag + '2', N'PN NF khác ' + @Tag);
                  INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name]) VALUES
                      (@ParentUnit, @Le, NULL, @Tag + 'P', N'Khối'),
                      (@ChildUnit, @Le, @ParentUnit, @Tag + 'C', N'Phòng con'),
                      (@OtherUnit, @OtherLe, NULL, @Tag + 'O', N'Phòng khác');
                  INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                      (@Author, @Tag + '_au', @Tag + '_au@nf.test', N'x', N'Tác giả', 1),
                      (@Approver, @Tag + '_ap', @Tag + '_ap@nf.test', N'x', N'Người duyệt', 1),
                      (@Viewer, @Tag + '_vi', @Tag + '_vi@nf.test', N'x', N'Người xem', 1),
                      (@Outsider, @Tag + '_ou', @Tag + '_ou@nf.test', N'x', N'Người ngoài', 1),
                      (@NoPermission, @Tag + '_np', @Tag + '_np@nf.test', N'x', N'Không quyền', 1);
                  DECLARE @ViewGroup UNIQUEIDENTIFIER = NEWID(), @CreateGroup UNIQUEIDENTIFIER = NEWID(), @ApproveGroup UNIQUEIDENTIFIER = NEWID();
                  INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES
                      (@ViewGroup, @Tag + '_V', N'Xem', 'LegalEntity'),
                      (@CreateGroup, @Tag + '_C', N'Đăng', 'LegalEntity'),
                      (@ApproveGroup, @Tag + '_A', N'Duyệt', 'LegalEntity');
                  INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
                  SELECT @ViewGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.newsfeed_post.view'
                  UNION ALL SELECT @CreateGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.newsfeed_post.create'
                  UNION ALL SELECT @ApproveGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.newsfeed_post.approve';
                  INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES
                      (@Author, @ViewGroup, @Le), (@Author, @CreateGroup, @Le),
                      (@Approver, @ViewGroup, @Le), (@Approver, @ApproveGroup, @Le),
                      (@Viewer, @ViewGroup, @Le),
                      (@Outsider, @ViewGroup, @OtherLe);",
                new { f.Le, f.OtherLe, f.Tag, f.ParentUnit, f.ChildUnit, f.OtherUnit, f.Author, f.Approver, f.Viewer, f.Outsider, f.NoPermission });

            await f.EmployAsync(f.Author, f.Le, f.ParentUnit, "1");
            await f.EmployAsync(f.Approver, f.Le, f.ParentUnit, "2");
            await f.EmployAsync(f.Viewer, f.Le, f.ChildUnit, "3");
            await f.EmployAsync(f.Outsider, f.OtherLe, f.OtherUnit, "4");
            await f.EmployAsync(f.NoPermission, f.Le, f.ChildUnit, "5");

            f.CategoryId = await connection.ExecuteScalarAsync<Guid>(
                "SELECT TOP 1 [Id] FROM [dbo].[EOffice_NewsfeedCategories] ORDER BY [SortOrder]", transaction: f.Transaction);
            return f;
        }

        private Task<int> EmployAsync(Guid userId, Guid le, Guid unit, string seq)
            => ExecAsync(
                @"DECLARE @Party UNIQUEIDENTIFIER = NEWID(), @Emp UNIQUEIDENTIFIER = NEWID(), @Employment UNIQUEIDENTIFIER = NEWID();
                  DECLARE @Code NVARCHAR(50) = @Tag + 'E' + @Seq;
                  INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Code);
                  INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, N'NF', @Code);
                  INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status],[UserId])
                  VALUES (@Emp, @Code, @Party, @Le, N'Thử', N'NV', 'Active', @UserId);
                  INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES (@Employment, @Emp, @Le, '2020-01-01', 1);
                  INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[OrgUnitId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom])
                  VALUES (@Employment, @Emp, @Unit, N'Phòng', N'NV', 1, '2020-01-01');",
                new { Tag, Seq = seq, UserId = userId, Le = le, Unit = unit });

        public async Task<Guid> PostAsync(string status, string audience = "All", Guid[]? targets = null, DateTime? publishAt = null,
            bool allowComments = true)
        {
            var id = Guid.NewGuid();
            await ExecAsync(
                @"INSERT INTO [dbo].[EOffice_NewsfeedPosts] ([Id],[LegalEntityId],[CategoryId],[Title],[ContentHtml],[ContentText],[Status],[AudienceType],
                      [AuthorUserId],[SubmittedAtUtc],[PublishAtUtc],[PublishedAtUtc],[AllowComments])
                  VALUES (@Id, @Le, @CategoryId, @Title, N'<p>x</p>', N'x', @Status, @Audience, @Author,
                      CASE WHEN @Status = N'Draft' THEN NULL ELSE SYSUTCDATETIME() END, @PublishAt,
                      CASE WHEN @Status = N'Published' THEN SYSUTCDATETIME() END, @AllowComments);",
                new { Id = id, Le, CategoryId, Title = Tag + " " + status, Status = status, Audience = audience, Author, PublishAt = publishAt, AllowComments = allowComments });
            foreach (var target in targets ?? [])
                await ExecAsync("INSERT INTO [dbo].[EOffice_NewsfeedPostAudiences] ([PostId],[TargetId]) VALUES (@Id, @Target);", new { Id = id, Target = target });
            return id;
        }

        public Task<int> ExecAsync(string sql, object? args = null) => Connection.ExecuteAsync(sql, args, Transaction);

        public async Task<(List<Guid> Ids, int Total)> PagedAsync(string sp, object args)
        {
            var p = new DynamicParameters(args);
            p.Add("PageSize", 100);
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var rows = await Connection.QueryAsync<IdRow>(sp, p, Transaction, commandType: CommandType.StoredProcedure);
            return (rows.Select(r => r.Id).ToList(), p.Get<int>("TotalCount"));
        }

        public async Task<List<Guid>> FeedAsync(Guid? userId) => (await PagedAsync("dbo.sp_EOffice_Newsfeed_Post_GetFeed", new { CurrentUserId = userId })).Ids;

        public async Task<List<Guid>> QueueAsync(Guid? userId)
            => (await PagedAsync("dbo.sp_EOffice_Newsfeed_Post_GetReviewQueue", new { CurrentUserId = userId, Status = "Pending" })).Ids;

        public async Task<AccessRow?> AccessAsync(Guid postId, Guid? userId)
            => (await Connection.QueryAsync<AccessRow>("dbo.sp_EOffice_Newsfeed_Post_GetAccess", new { PostId = postId, CurrentUserId = userId },
                Transaction, commandType: CommandType.StoredProcedure)).SingleOrDefault();

        public async Task<bool> CanOpenAsync(Guid postId, Guid? userId)
            => (await Connection.QueryAsync<IdRow>("dbo.sp_EOffice_Newsfeed_Post_GetById", new { Id = postId, CurrentUserId = userId },
                Transaction, commandType: CommandType.StoredProcedure)).Any();

        public async ValueTask DisposeAsync()
        {
            try { await Transaction.RollbackAsync(); }
            catch (InvalidOperationException) { /* transaction đã kết thúc */ }
            await Transaction.DisposeAsync();
            await Connection.DisposeAsync();
        }
    }

    [NewsfeedFact]
    public async Task Feed_ShowsLivePostsByAudience_LegalEntityAndOrgUnitIncludingParentUnits()
    {
        await using var f = await Fixture.CreateAsync();
        var all = await f.PostAsync("Published");
        var parentUnit = await f.PostAsync("Published", "OrgUnit", [f.ParentUnit]);
        var otherLe = await f.PostAsync("Published", "LegalEntity", [f.OtherLe]);
        var draft = await f.PostAsync("Draft");
        var pending = await f.PostAsync("Pending");
        var future = await f.PostAsync("Scheduled", publishAt: DateTime.UtcNow.AddDays(1));
        var due = await f.PostAsync("Scheduled", publishAt: DateTime.UtcNow.AddMinutes(-1));
        var mine = new[] { all, parentUnit, otherLe, draft, pending, future, due };

        (await f.FeedAsync(f.Viewer)).Intersect(mine).Should().BeEquivalentTo([all, parentUnit, due],
            "phòng con thuộc khối được nhắm tới; bài hẹn giờ đã đến giờ là bài đang hiển thị");
        (await f.FeedAsync(f.Outsider)).Intersect(mine).Should().BeEquivalentTo([all, otherLe, due]);
        (await f.FeedAsync(f.NoPermission)).Intersect(mine).Should().BeEmpty("không có quyền xem Bảng tin");
        (await f.FeedAsync(null)).Should().BeEmpty();
    }

    [NewsfeedFact]
    public async Task Detail_AuthorSeesOwnDraft_ApproverSeesPendingButNotDraft_ViewerSeesNeither()
    {
        await using var f = await Fixture.CreateAsync();
        var draft = await f.PostAsync("Draft");
        var pending = await f.PostAsync("Pending");
        var outsideAudience = await f.PostAsync("Published", "OrgUnit", [f.OtherUnit]);

        (await f.CanOpenAsync(draft, f.Author)).Should().BeTrue();
        (await f.CanOpenAsync(draft, f.Approver)).Should().BeFalse("bản nháp chỉ tác giả thấy");
        (await f.CanOpenAsync(pending, f.Approver)).Should().BeTrue();
        (await f.CanOpenAsync(pending, f.Viewer)).Should().BeFalse();
        (await f.CanOpenAsync(outsideAudience, f.Viewer)).Should().BeFalse("không thuộc đối tượng nhận");
        (await f.CanOpenAsync(outsideAudience, null)).Should().BeFalse();

        var access = await f.AccessAsync(pending, f.Approver);
        access.Should().BeEquivalentTo(new AccessRow { IsAuthor = false, CanApprove = true, CanManage = false, IsLive = false, InAudience = true });
        (await f.AccessAsync(pending, f.Author))!.IsAuthor.Should().BeTrue();
        (await f.AccessAsync(draft, f.Viewer)).Should().BeNull();
    }

    [NewsfeedFact]
    public async Task ReviewQueue_ListsPendingPostsOnlyForApproversOfThatLegalEntity()
    {
        await using var f = await Fixture.CreateAsync();
        var pending = await f.PostAsync("Pending");
        await f.PostAsync("Draft");

        (await f.QueueAsync(f.Approver)).Should().Contain(pending).And.OnlyContain(id => id != Guid.Empty);
        (await f.QueueAsync(f.Approver)).Intersect([pending]).Should().ContainSingle();
        (await f.QueueAsync(f.Author)).Should().NotContain(pending, "tác giả không có quyền duyệt");
        (await f.QueueAsync(f.Outsider)).Should().NotContain(pending);
    }

    [NewsfeedFact]
    public async Task Comments_AlwaysReturnTwoResultSets_AndHideHiddenCommentsFromOthers()
    {
        await using var f = await Fixture.CreateAsync();
        var post = await f.PostAsync("Published");
        var visible = Guid.NewGuid();
        var hidden = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[EOffice_NewsfeedComments] ([Id],[PostId],[AuthorUserId],[Content],[CreatedAtUtc]) VALUES (@Visible, @Post, @Viewer, N'Hay', '2026-01-01');
              INSERT INTO [dbo].[EOffice_NewsfeedComments] ([Id],[PostId],[AuthorUserId],[Content],[IsHidden],[HiddenReason],[CreatedAtUtc])
              VALUES (@Hidden, @Post, @Approver, N'Spam', 1, N'Spam', '2026-01-02');",
            new { Visible = visible, Hidden = hidden, Post = post, f.Viewer, f.Approver });

        async Task<List<CommentRow>> Read(Guid? user)
        {
            using var grid = await f.Connection.QueryMultipleAsync("dbo.sp_EOffice_Newsfeed_Comment_GetByPost",
                new { PostId = post, CurrentUserId = user }, f.Transaction, commandType: CommandType.StoredProcedure);
            var comments = (await grid.ReadAsync<CommentRow>()).ToList();
            await grid.ReadAsync(); // tập thứ hai (tệp ảnh) phải luôn có, kể cả khi không xem được bài
            return comments;
        }

        (await Read(f.Viewer)).Select(c => c.Id).Should().Equal(visible);
        (await Read(f.Approver)).Select(c => c.Id).Should().Equal([visible, hidden], "tác giả vẫn thấy bình luận của mình bị ẩn");
        (await Read(f.NoPermission)).Should().BeEmpty("không xem được bài thì không có bình luận, nhưng vẫn đủ hai tập kết quả");
    }

    [NewsfeedFact]
    public async Task AudienceUserIds_AreTheEmployeesInTheTargetedUnits_WithViewPermission()
    {
        await using var f = await Fixture.CreateAsync();
        var post = await f.PostAsync("Published", "OrgUnit", [f.ChildUnit]);

        var ids = (await f.Connection.QueryAsync<Guid>("SELECT u.[Id] FROM [dbo].[Identity_Users] u WHERE u.[Username] LIKE @Tag + '%' AND EXISTS (SELECT 1 FROM [dbo].[fn_EOffice_Newsfeed_InAudience](@Post, u.[Id]))",
            new { f.Tag, Post = post }, f.Transaction)).ToList();
        ids.Should().BeEquivalentTo([f.Viewer], "NoPermission cùng phòng nhưng không có quyền xem; Author ở khối cha, không phải phòng con");
    }

    public sealed class OptionRow
    {
        public string Kind { get; set; } = string.Empty;
        public Guid Id { get; set; }
        public bool CanPost { get; set; }
    }

    [NewsfeedFact]
    public async Task AudienceOptions_MarkOnlyTheLegalEntitiesWhereTheCallerMayPost()
    {
        await using var f = await Fixture.CreateAsync();

        async Task<List<Guid>> Postable(Guid user) => (await f.Connection.QueryAsync<OptionRow>("dbo.sp_EOffice_Newsfeed_AudienceOption_GetList",
                new { CurrentUserId = user }, f.Transaction, commandType: CommandType.StoredProcedure))
            .Where(o => o.CanPost && (o.Id == f.Le || o.Id == f.OtherLe)).Select(o => o.Id).ToList();

        (await Postable(f.Author)).Should().Equal(f.Le);
        (await Postable(f.Viewer)).Should().BeEmpty("chỉ có quyền xem");
    }
}
