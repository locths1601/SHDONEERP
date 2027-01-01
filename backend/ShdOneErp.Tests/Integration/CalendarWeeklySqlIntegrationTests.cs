using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// EO-11b — migration 20261210_0200: người được ủy quyền thấy đầy đủ lịch (kể cả riêng tư) của người ủy quyền và mất quyền ngay khi thu hồi
/// (fn_EOffice_Calendar_Access); bản nháp lịch tuần che sự kiện riêng tư và chỉ người công bố đọc được; người xem chỉ thấy bản đang công bố.
/// Mọi dữ liệu seed trong một transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class CalendarWeeklySqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261210_0200 (lịch tuần, ủy quyền).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_EOffice_Calendar_WeeklyDraft_GetList') IS NULL THEN 0 ELSE 1 END";

    // Thứ Hai 04/01/2027 09:00 giờ Việt Nam.
    private static readonly DateTime Start = new(2027, 1, 4, 2, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime Monday = new(2027, 1, 4);

    public sealed class WeeklyFactAttribute : FactAttribute
    {
        public WeeklyFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class AccessRow
    {
        public string AccessLevel { get; set; } = string.Empty;
        public Guid? DelegatorUserId { get; set; }
    }

    public sealed class DraftRow
    {
        public Guid MemberUserId { get; set; }
        public Guid EventId { get; set; }
        public string Title { get; set; } = string.Empty;
        public string? LocationText { get; set; }
        public string? HostName { get; set; }
        public bool IsMasked { get; set; }
    }

    private sealed class Fixture : IAsyncDisposable
    {
        public SqlConnection Connection { get; }
        public SqlTransaction Transaction { get; }
        public string Tag { get; } = "WK" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        public Guid Le { get; } = Guid.NewGuid();
        public Guid Room { get; } = Guid.NewGuid();
        /// <summary>Giám đốc: xem + thêm lịch tại Le; nằm trong danh sách lịch tuần.</summary>
        public Guid Director { get; } = Guid.NewGuid();
        /// <summary>Trợ lý: không có quyền Lịch công tác, chỉ được ủy quyền.</summary>
        public Guid Assistant { get; } = Guid.NewGuid();
        /// <summary>Thư ký: xem + công bố lịch tuần tại Le.</summary>
        public Guid Secretary { get; } = Guid.NewGuid();
        /// <summary>Nhân viên: chỉ xem tại Le.</summary>
        public Guid Staff { get; } = Guid.NewGuid();
        public Guid MeetingType { get; private set; }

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
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN WK ' + @Tag);
                  INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                      (@Director, @Tag + '_di', @Tag + '_di@wk.test', N'x', N'Giám đốc', 1),
                      (@Assistant, @Tag + '_as', @Tag + '_as@wk.test', N'x', N'Trợ lý', 1),
                      (@Secretary, @Tag + '_se', @Tag + '_se@wk.test', N'x', N'Thư ký', 1),
                      (@Staff, @Tag + '_st', @Tag + '_st@wk.test', N'x', N'Nhân viên', 1);
                  DECLARE @ViewGroup UNIQUEIDENTIFIER = NEWID(), @CreateGroup UNIQUEIDENTIFIER = NEWID(), @PublishGroup UNIQUEIDENTIFIER = NEWID();
                  INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES
                      (@ViewGroup, @Tag + '_V', N'Xem', 'LegalEntity'),
                      (@CreateGroup, @Tag + '_C', N'Thêm', 'LegalEntity'),
                      (@PublishGroup, @Tag + '_P', N'Công bố', 'LegalEntity');
                  INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
                  SELECT @ViewGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.meeting.view'
                  UNION ALL SELECT @CreateGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.meeting.create'
                  UNION ALL SELECT @PublishGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.meeting.publish';
                  INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES
                      (@Director, @ViewGroup, @Le), (@Director, @CreateGroup, @Le),
                      (@Secretary, @ViewGroup, @Le), (@Secretary, @PublishGroup, @Le),
                      (@Staff, @ViewGroup, @Le);
                  INSERT INTO [dbo].[EOffice_MeetingRooms] ([Id],[LegalEntityId],[Name],[Kind],[Capacity]) VALUES (@Room, @Le, N'Phòng ' + @Tag, N'MeetingRoom', 8);
                  INSERT INTO [dbo].[EOffice_CalendarWeeklyMembers] ([LegalEntityId],[UserId],[DisplayTitle],[SortOrder]) VALUES (@Le, @Director, N'Giám đốc', 10);",
                new { f.Le, f.Tag, f.Director, f.Assistant, f.Secretary, f.Staff, f.Room });
            f.MeetingType = await connection.ExecuteScalarAsync<Guid>(
                "SELECT [Id] FROM [dbo].[EOffice_CalendarEventTypes] WHERE [Code] = N'MEETING'", transaction: f.Transaction);
            return f;
        }

        /// <summary>Sự kiện của Giám đốc (chủ trì), ở phòng của Le.</summary>
        public async Task<Guid> EventAsync(bool isPrivate, int dayOffset = 0, string title = "Họp HĐQT")
        {
            var id = Guid.NewGuid();
            var from = Start.AddDays(dayOffset);
            await ExecAsync(
                @"INSERT INTO [dbo].[EOffice_CalendarEvents] ([Id],[LegalEntityId],[EventTypeId],[Title],[StartUtc],[EndUtc],[LocationKind],[RoomId],
                      [HostUserId],[CreatedByUserId],[IsPrivate],[ShowAs])
                  VALUES (@Id, @Le, @Type, @Title, @From, DATEADD(MINUTE, 60, @From), N'Room', @Room, @Director, @Director, @IsPrivate, N'Busy');
                  INSERT INTO [dbo].[EOffice_CalendarParticipants] ([EventId],[UserId],[Response]) VALUES (@Id, @Director, N'Accepted');",
                new { Id = id, Le, Type = MeetingType, Title = Tag + " " + title, From = from, Room, Director, IsPrivate = isPrivate });
            return id;
        }

        public Task<int> ExecAsync(string sql, object? args = null) => Connection.ExecuteAsync(sql, args, Transaction);

        public async Task<AccessRow?> AccessAsync(Guid eventId, Guid user)
            => (await Connection.QueryAsync<AccessRow>("dbo.sp_EOffice_Calendar_Event_GetAccess", new { Id = eventId, CurrentUserId = user },
                Transaction, commandType: CommandType.StoredProcedure)).SingleOrDefault();

        public async Task<List<DraftRow>> DraftAsync(Guid user)
            => (await Connection.QueryAsync<DraftRow>("dbo.sp_EOffice_Calendar_WeeklyDraft_GetList", new
            {
                CurrentUserId = user, LegalEntityId = Le, FromUtc = Monday.AddHours(-7), ToUtc = Monday.AddDays(7).AddHours(-7),
            }, Transaction, commandType: CommandType.StoredProcedure)).ToList();

        public async Task<(bool HasHeader, int Items)> WeeklyAsync(Guid user)
        {
            using var grid = await Connection.QueryMultipleAsync("dbo.sp_EOffice_Calendar_Weekly_Get", new
            {
                CurrentUserId = user, LegalEntityId = Le, WeekStartDate = Monday,
            }, Transaction, commandType: CommandType.StoredProcedure);
            var header = (await grid.ReadAsync<dynamic>()).Count();
            var items = (await grid.ReadAsync<dynamic>()).Count();
            return (header > 0, items);
        }

        public async ValueTask DisposeAsync()
        {
            await Transaction.RollbackAsync();
            await Transaction.DisposeAsync();
            await Connection.DisposeAsync();
        }
    }

    [WeeklyFact]
    public async Task Delegate_sees_the_principals_private_events_in_full_until_the_delegation_is_revoked()
    {
        await using var f = await Fixture.CreateAsync();
        var secret = await f.EventAsync(isPrivate: true);

        (await f.AccessAsync(secret, f.Assistant)).Should().BeNull("trợ lý không có quyền Lịch công tác và chưa được ủy quyền");

        var delegation = Guid.NewGuid();
        await f.ExecAsync("INSERT INTO [dbo].[EOffice_CalendarDelegations] ([Id],[PrincipalUserId],[DelegateUserId]) VALUES (@Id, @Director, @Assistant);",
            new { Id = delegation, f.Director, f.Assistant });
        var access = await f.AccessAsync(secret, f.Assistant);
        access!.AccessLevel.Should().Be("Full");
        access.DelegatorUserId.Should().Be(f.Director);
        (await f.AccessAsync(secret, f.Staff))!.AccessLevel.Should().Be("Busy", "đồng nghiệp vẫn chỉ thấy Bận");

        await f.ExecAsync("UPDATE [dbo].[EOffice_CalendarDelegations] SET [RevokedAtUtc] = SYSUTCDATETIME(), [RevokedByUserId] = @Director WHERE [Id] = @Id;",
            new { Id = delegation, f.Director });
        (await f.AccessAsync(secret, f.Assistant)).Should().BeNull("thu hồi có hiệu lực ngay");
    }

    [WeeklyFact]
    public async Task Event_detail_returns_the_action_log_with_on_whose_behalf()
    {
        await using var f = await Fixture.CreateAsync();
        var ev = await f.EventAsync(isPrivate: false);
        await f.ExecAsync(
            @"UPDATE [dbo].[EOffice_CalendarEvents] SET [CreatedByUserId] = @Assistant, [OnBehalfOfUserId] = @Director WHERE [Id] = @Id;
              INSERT INTO [dbo].[EOffice_CalendarEventLogs] ([EventId],[Action],[ActorUserId],[OnBehalfOfUserId]) VALUES (@Id, N'Created', @Assistant, @Director);",
            new { Id = ev, f.Assistant, f.Director });

        using var grid = await f.Connection.QueryMultipleAsync("dbo.sp_EOffice_Calendar_Event_GetById", new { Id = ev, CurrentUserId = f.Director },
            f.Transaction, commandType: CommandType.StoredProcedure);
        var head = (await grid.ReadAsync<dynamic>()).Single();
        ((string)head.OnBehalfOfName).Should().Be("Giám đốc");
        ((bool)head.IsCreator).Should().BeTrue("người được tạo thay được tính là người tạo");
        await grid.ReadAsync<dynamic>();
        await grid.ReadAsync<dynamic>();
        var log = (await grid.ReadAsync<dynamic>()).Single();
        ((string)log.ActorName).Should().Be("Trợ lý");
        ((string)log.OnBehalfOfName).Should().Be("Giám đốc");
    }

    [WeeklyFact]
    public async Task Event_detail_returns_the_attendance_window_and_who_checked_in_only_to_full_viewers()
    {
        await using var f = await Fixture.CreateAsync();
        var ev = await f.EventAsync(isPrivate: true);
        await f.ExecAsync(
            @"INSERT INTO [dbo].[EOffice_LegalEntitySettings] ([Id],[LegalEntityId],[CalendarAttendanceOpenMinutes],[CalendarReminderMinutes]) VALUES (NEWID(), @Le, 45, 10);
              INSERT INTO [dbo].[EOffice_CalendarAttendances] ([EventId],[UserId],[CheckedInAtUtc],[MarkedByUserId]) VALUES (@Id, @Director, SYSUTCDATETIME(), @Director);",
            new { Id = ev, f.Le, f.Director });

        async Task<(dynamic? Head, List<dynamic> Attendance)> DetailAsync(Guid user)
        {
            using var grid = await f.Connection.QueryMultipleAsync("dbo.sp_EOffice_Calendar_Event_GetById", new { Id = ev, CurrentUserId = user },
                f.Transaction, commandType: CommandType.StoredProcedure);
            var head = (await grid.ReadAsync<dynamic>()).SingleOrDefault();
            await grid.ReadAsync<dynamic>();
            await grid.ReadAsync<dynamic>();
            await grid.ReadAsync<dynamic>();
            return (head, (await grid.ReadAsync<dynamic>()).ToList());
        }

        var (head, attendance) = await DetailAsync(f.Director);
        ((int)head!.AttendanceOpenMinutes).Should().Be(45);
        attendance.Should().HaveCount(1);
        ((Guid)attendance[0].UserId).Should().Be(f.Director);
        ((string)attendance[0].MarkedByName).Should().Be("Giám đốc");

        var (busyHead, busyAttendance) = await DetailAsync(f.Staff);
        if (busyHead != null) ((string)busyHead.AccessLevel).Should().Be("Busy");
        busyAttendance.Should().BeEmpty("người chỉ thấy Bận không thấy danh sách có mặt của sự kiện riêng tư");

    }

    [WeeklyFact]
    public async Task Event_detail_returns_the_series_rule_and_how_many_scheduled_occurrences_follow()
    {
        await using var f = await Fixture.CreateAsync();
        var first = await f.EventAsync(isPrivate: false, title: "Giao ban");
        var second = await f.EventAsync(isPrivate: false, dayOffset: 7, title: "Giao ban");
        var third = await f.EventAsync(isPrivate: false, dayOffset: 14, title: "Giao ban");
        var series = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[EOffice_CalendarSeries] ([Id],[LegalEntityId],[Frequency],[Interval],[WeekDays],[OccurrenceCount],[RuleText],[CreatedByUserId])
                  VALUES (@Series, @Le, N'Weekly', 1, N'1', 3, N'Hằng tuần vào T2 · 3 lần từ 04/01/2027', @Director);
              UPDATE [dbo].[EOffice_CalendarEvents] SET [SeriesId] = @Series WHERE [Id] IN (@First, @Second, @Third);
              UPDATE [dbo].[EOffice_CalendarEvents] SET [Status] = N'Cancelled', [CancelReason] = N'x', [CancelledAtUtc] = SYSUTCDATETIME() WHERE [Id] = @Third;",
            new { Series = series, f.Le, f.Director, First = first, Second = second, Third = third });

        using var grid = await f.Connection.QueryMultipleAsync("dbo.sp_EOffice_Calendar_Event_GetById", new { Id = first, CurrentUserId = f.Director },
            f.Transaction, commandType: CommandType.StoredProcedure);
        var head = (await grid.ReadAsync<dynamic>()).Single();

        ((Guid)head.SeriesId).Should().Be(series);
        ((string)head.SeriesRuleText).Should().StartWith("Hằng tuần vào T2");
        ((int)head.SeriesFollowingCount).Should().Be(1, "lần thứ ba đã hủy nên chỉ còn một lần sau");
    }

    [WeeklyFact]
    public async Task Weekly_draft_masks_private_events_and_only_publishers_can_read_it()
    {
        await using var f = await Fixture.CreateAsync();
        var open = await f.EventAsync(isPrivate: false, title: "Tiếp đoàn Sở GD");
        var secret = await f.EventAsync(isPrivate: true, dayOffset: 1, title: "Khám sức khoẻ");
        await f.EventAsync(isPrivate: false, dayOffset: 8, title: "Tuần sau");

        (await f.DraftAsync(f.Staff)).Should().BeEmpty("nhân viên không có quyền công bố");

        var draft = await f.DraftAsync(f.Secretary);
        draft.Select(d => d.EventId).Should().BeEquivalentTo(new[] { open, secret });
        draft.Single(d => d.EventId == open).Should().Match<DraftRow>(d => d.Title.Contains("Tiếp đoàn") && d.LocationText != null && !d.IsMasked);
        draft.Single(d => d.EventId == secret).Should().Match<DraftRow>(d => d.Title == "Bận" && d.LocationText == null && d.HostName == null && d.IsMasked);
    }

    [WeeklyFact]
    public async Task Viewers_only_see_the_published_snapshot_while_it_is_published()
    {
        await using var f = await Fixture.CreateAsync();
        var schedule = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[EOffice_CalendarWeeklySchedules] ([Id],[LegalEntityId],[WeekStartDate],[Status],[PublishCount]) VALUES (@Id, @Le, @Monday, N'Published', 1);
              INSERT INTO [dbo].[EOffice_CalendarWeeklyItems] ([ScheduleId],[MemberUserId],[MemberName],[MemberSortOrder],[ItemDate],[Session],[StartUtc],[EndUtc],
                  [IsAllDay],[Title],[EventTypeColor],[IsMasked])
              VALUES (@Id, @Director, N'Giám đốc', 10, @Monday, N'Morning', @Start, DATEADD(HOUR, 1, @Start), 0, N'Giao ban', N'info', 0);",
            new { Id = schedule, f.Le, Monday, Start, f.Director });

        (await f.WeeklyAsync(f.Staff)).Should().Be((true, 1));

        await f.ExecAsync("UPDATE [dbo].[EOffice_CalendarWeeklySchedules] SET [Status] = N'Draft' WHERE [Id] = @Id;", new { Id = schedule });
        (await f.WeeklyAsync(f.Staff)).Should().Be((true, 0), "đã thu hồi: người xem không thấy bản chụp");
        (await f.WeeklyAsync(f.Secretary)).Should().Be((true, 1), "người công bố vẫn xem lại bản đã thu hồi");
        (await f.WeeklyAsync(f.Assistant)).Should().Be((false, 0), "không có quyền xem tại pháp nhân");
    }

    [WeeklyFact]
    public async Task Legal_entity_options_on_behalf_follow_the_principals_create_permission_only_with_an_active_delegation()
    {
        await using var f = await Fixture.CreateAsync();
        async Task<List<Guid>> OptionsAsync(Guid user, Guid? onBehalf)
            => (await f.Connection.QueryAsync<Guid>("dbo.sp_EOffice_Calendar_LegalEntityOption_GetList",
                new { CurrentUserId = user, ForRoomManage = false, OnBehalfOfUserId = onBehalf }, f.Transaction, commandType: CommandType.StoredProcedure)).ToList();

        (await OptionsAsync(f.Assistant, null)).Should().BeEmpty("trợ lý không có quyền thêm lịch");
        (await OptionsAsync(f.Assistant, f.Director)).Should().BeEmpty("chưa được ủy quyền");

        await f.ExecAsync("INSERT INTO [dbo].[EOffice_CalendarDelegations] ([PrincipalUserId],[DelegateUserId]) VALUES (@Director, @Assistant);",
            new { f.Director, f.Assistant });
        (await OptionsAsync(f.Assistant, f.Director)).Should().Equal(f.Le);
        (await OptionsAsync(f.Staff, f.Director)).Should().BeEmpty("ủy quyền là cho trợ lý, không cho nhân viên khác");
    }

    [WeeklyFact]
    public async Task Week_must_start_on_monday_and_a_pair_has_one_active_delegation()
    {
        await using var f = await Fixture.CreateAsync();
        var tuesday = () => f.ExecAsync(
            "INSERT INTO [dbo].[EOffice_CalendarWeeklySchedules] ([LegalEntityId],[WeekStartDate],[Status]) VALUES (@Le, @Day, N'Draft');",
            new { f.Le, Day = Monday.AddDays(1) });
        (await tuesday.Should().ThrowAsync<SqlException>()).Which.Message.Should().Contain("CK_EOffice_CalendarWeeklySchedules_Monday");

        await f.ExecAsync("INSERT INTO [dbo].[EOffice_CalendarDelegations] ([PrincipalUserId],[DelegateUserId]) VALUES (@Director, @Assistant);",
            new { f.Director, f.Assistant });
        var again = () => f.ExecAsync("INSERT INTO [dbo].[EOffice_CalendarDelegations] ([PrincipalUserId],[DelegateUserId]) VALUES (@Director, @Assistant);",
            new { f.Director, f.Assistant });
        (await again.Should().ThrowAsync<SqlException>()).Which.Message.Should().Contain("UX_EOffice_CalendarDelegations_Active");
    }
}
