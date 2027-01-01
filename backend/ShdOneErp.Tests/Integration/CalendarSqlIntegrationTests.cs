using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// EO-09..11 — migration 20261210_0199: ai thấy gì trên Lịch công tác. Một nguồn quyền (<c>fn_EOffice_Calendar_Access</c>) được kiểm
/// qua các SP đọc: lưới lịch (Mine / Room / User), chi tiết, bận/rảnh; và khoá ô phòng (unique) chặn hai lịch trùng phòng.
/// Mọi dữ liệu seed trong một transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class CalendarSqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261210_0199 (EOffice calendar).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_EOffice_Calendar_Event_GetRange') IS NULL THEN 0 ELSE 1 END";

    // Thứ Hai 04/01/2027 09:00 giờ Việt Nam.
    private static readonly DateTime Start = new(2027, 1, 4, 2, 0, 0, DateTimeKind.Utc);

    public sealed class CalendarFactAttribute : FactAttribute
    {
        public CalendarFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class RangeRow
    {
        public Guid Id { get; set; }
        public string AccessLevel { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        public string? EventTypeName { get; set; }
        public string? RoomName { get; set; }
        public string? HostName { get; set; }
        public string? MyResponse { get; set; }
    }

    public sealed class BusyRow
    {
        public Guid UserId { get; set; }
        public Guid EventId { get; set; }
        public string ShowAs { get; set; } = string.Empty;
    }

    private sealed class Fixture : IAsyncDisposable
    {
        public SqlConnection Connection { get; }
        public SqlTransaction Transaction { get; }
        public string Tag { get; } = "CL" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        public Guid Le { get; } = Guid.NewGuid();
        public Guid OtherLe { get; } = Guid.NewGuid();
        public Guid Room { get; } = Guid.NewGuid();

        /// <summary>Chủ trì: quyền xem + thêm lịch tại Le.</summary>
        public Guid Host { get; } = Guid.NewGuid();
        /// <summary>Người được mời, có quyền xem tại Le.</summary>
        public Guid Invitee { get; } = Guid.NewGuid();
        /// <summary>Đồng nghiệp tại Le, không được mời.</summary>
        public Guid Colleague { get; } = Guid.NewGuid();
        /// <summary>Người của pháp nhân khác, có quyền xem tại OtherLe.</summary>
        public Guid Outsider { get; } = Guid.NewGuid();
        /// <summary>Quản lý lịch tại Le.</summary>
        public Guid Manager { get; } = Guid.NewGuid();
        /// <summary>Không có quyền Lịch công tác.</summary>
        public Guid NoPermission { get; } = Guid.NewGuid();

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
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN CL ' + @Tag), (@OtherLe, @Tag + '2', N'PN CL khác ' + @Tag);
                  INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                      (@Host, @Tag + '_ho', @Tag + '_ho@cl.test', N'x', N'Chủ trì', 1),
                      (@Invitee, @Tag + '_in', @Tag + '_in@cl.test', N'x', N'Người mời', 1),
                      (@Colleague, @Tag + '_co', @Tag + '_co@cl.test', N'x', N'Đồng nghiệp', 1),
                      (@Outsider, @Tag + '_ou', @Tag + '_ou@cl.test', N'x', N'Người ngoài', 1),
                      (@Manager, @Tag + '_ma', @Tag + '_ma@cl.test', N'x', N'Quản lý', 1),
                      (@NoPermission, @Tag + '_np', @Tag + '_np@cl.test', N'x', N'Không quyền', 1);
                  DECLARE @ViewGroup UNIQUEIDENTIFIER = NEWID(), @CreateGroup UNIQUEIDENTIFIER = NEWID(), @ManageGroup UNIQUEIDENTIFIER = NEWID();
                  INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES
                      (@ViewGroup, @Tag + '_V', N'Xem', 'LegalEntity'),
                      (@CreateGroup, @Tag + '_C', N'Thêm', 'LegalEntity'),
                      (@ManageGroup, @Tag + '_M', N'Quản lý', 'LegalEntity');
                  INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
                  SELECT @ViewGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.meeting.view'
                  UNION ALL SELECT @CreateGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.meeting.create'
                  UNION ALL SELECT @ManageGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.meeting.manage';
                  INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES
                      (@Host, @ViewGroup, @Le), (@Host, @CreateGroup, @Le),
                      (@Invitee, @ViewGroup, @Le),
                      (@Colleague, @ViewGroup, @Le),
                      (@Outsider, @ViewGroup, @OtherLe),
                      (@Manager, @ViewGroup, @Le), (@Manager, @ManageGroup, @Le);
                  INSERT INTO [dbo].[EOffice_MeetingRooms] ([Id],[LegalEntityId],[Name],[Kind],[Capacity]) VALUES (@Room, @Le, N'Phòng ' + @Tag, N'MeetingRoom', 8);",
                new { f.Le, f.OtherLe, f.Tag, f.Host, f.Invitee, f.Colleague, f.Outsider, f.Manager, f.NoPermission, f.Room });

            f.MeetingType = await connection.ExecuteScalarAsync<Guid>(
                "SELECT [Id] FROM [dbo].[EOffice_CalendarEventTypes] WHERE [Code] = N'MEETING'", transaction: f.Transaction);
            return f;
        }

        /// <summary>Sự kiện ở phòng của Le, chủ trì Host, mời Invitee (đã trả lời <paramref name="inviteeResponse"/>).</summary>
        public async Task<Guid> EventAsync(bool isPrivate = false, string inviteeResponse = "Pending", DateTime? start = null, string showAs = "Busy",
            bool withRoom = true)
        {
            var id = Guid.NewGuid();
            var from = start ?? Start;
            await ExecAsync(
                @"INSERT INTO [dbo].[EOffice_CalendarEvents] ([Id],[LegalEntityId],[EventTypeId],[Title],[StartUtc],[EndUtc],[LocationKind],[RoomId],
                      [HostUserId],[CreatedByUserId],[IsPrivate],[ShowAs],[Agenda])
                  VALUES (@Id, @Le, @Type, @Title, @From, DATEADD(MINUTE, 60, @From), CASE WHEN @WithRoom = 1 THEN N'Room' ELSE N'None' END,
                      CASE WHEN @WithRoom = 1 THEN @Room END, @Host, @Host, @IsPrivate, @ShowAs, N'Nội dung mật');
                  INSERT INTO [dbo].[EOffice_CalendarParticipants] ([EventId],[UserId],[Response]) VALUES (@Id, @Host, N'Accepted'), (@Id, @Invitee, @Response);",
                new { Id = id, Le, Type = MeetingType, Title = Tag + " Họp chiến lược", From = from, Room, Host, Invitee, IsPrivate = isPrivate, ShowAs = showAs,
                    Response = inviteeResponse, WithRoom = withRoom });
            return id;
        }

        public Task<int> ExecAsync(string sql, object? args = null) => Connection.ExecuteAsync(sql, args, Transaction);

        public async Task<List<RangeRow>> RangeAsync(Guid? user, string view = "Mine", Guid? roomId = null, Guid? userId = null)
            => (await Connection.QueryAsync<RangeRow>("dbo.sp_EOffice_Calendar_Event_GetRange", new
            {
                CurrentUserId = user, FromUtc = Start.AddDays(-1), ToUtc = Start.AddDays(6), View = view, RoomId = roomId, UserId = userId,
            }, Transaction, commandType: CommandType.StoredProcedure)).ToList();

        public async Task<string?> AccessAsync(Guid eventId, Guid? user)
            => (await Connection.QueryAsync<RangeRow>("dbo.sp_EOffice_Calendar_Event_GetAccess", new { Id = eventId, CurrentUserId = user },
                Transaction, commandType: CommandType.StoredProcedure)).SingleOrDefault()?.AccessLevel;

        public async Task<(RangeRow? Event, int Participants, string? Agenda)> DetailAsync(Guid eventId, Guid user)
        {
            using var grid = await Connection.QueryMultipleAsync("dbo.sp_EOffice_Calendar_Event_GetById", new { Id = eventId, CurrentUserId = user },
                Transaction, commandType: CommandType.StoredProcedure);
            var rows = (await grid.ReadAsync<dynamic>()).ToList();
            var participants = (await grid.ReadAsync<dynamic>()).Count();
            var row = rows.SingleOrDefault();
            if (row == null) return (null, participants, null);
            return (new RangeRow { Id = row.Id, AccessLevel = row.AccessLevel, Title = row.Title }, participants, (string?)row.Agenda);
        }

        public async Task<List<BusyRow>> BusyAsync(Guid user, params Guid[] users)
            => (await Connection.QueryAsync<BusyRow>("dbo.sp_EOffice_Calendar_Busy_GetList", new
            {
                CurrentUserId = user, UserIds = string.Join(',', users), FromUtc = Start.AddHours(-1), ToUtc = Start.AddHours(3),
            }, Transaction, commandType: CommandType.StoredProcedure)).ToList();

        public async ValueTask DisposeAsync()
        {
            await Transaction.RollbackAsync();
            await Transaction.DisposeAsync();
            await Connection.DisposeAsync();
        }
    }

    [CalendarFact]
    public async Task Access_levels_follow_participation_permission_and_privacy()
    {
        await using var f = await Fixture.CreateAsync();
        var open = await f.EventAsync();
        var secret = await f.EventAsync(isPrivate: true);

        (await f.AccessAsync(open, f.Host)).Should().Be("Full");
        (await f.AccessAsync(open, f.Invitee)).Should().Be("Full");
        (await f.AccessAsync(open, f.Manager)).Should().Be("Full", "quản lý lịch tại pháp nhân của sự kiện");
        (await f.AccessAsync(open, f.Colleague)).Should().Be("Limited");
        (await f.AccessAsync(open, f.Outsider)).Should().Be("Busy", "chỉ có quyền xem ở pháp nhân khác");
        (await f.AccessAsync(open, f.NoPermission)).Should().BeNull();
        (await f.AccessAsync(open, null)).Should().BeNull();

        (await f.AccessAsync(secret, f.Colleague)).Should().Be("Busy", "việc riêng tư: đồng nghiệp chỉ thấy Bận");
        (await f.AccessAsync(secret, f.Invitee)).Should().Be("Full");
    }

    [CalendarFact]
    public async Task Detail_masks_agenda_and_participants_below_full_access()
    {
        await using var f = await Fixture.CreateAsync();
        var open = await f.EventAsync();

        var full = await f.DetailAsync(open, f.Invitee);
        full.Event!.AccessLevel.Should().Be("Full");
        full.Agenda.Should().Be("Nội dung mật");
        full.Participants.Should().Be(2);

        var limited = await f.DetailAsync(open, f.Colleague);
        limited.Event!.Title.Should().Contain("Họp chiến lược");
        limited.Agenda.Should().BeNull();
        limited.Participants.Should().Be(0);

        var busy = await f.DetailAsync(open, f.Outsider);
        busy.Event!.Title.Should().Be("Bận");

        (await f.DetailAsync(open, f.NoPermission)).Event.Should().BeNull();
    }

    [CalendarFact]
    public async Task Range_views_show_my_events_room_bookings_and_someone_elses_busy_time()
    {
        await using var f = await Fixture.CreateAsync();
        var open = await f.EventAsync();
        var away = await f.EventAsync(start: Start.AddDays(1), showAs: "Away", withRoom: false);

        var mine = await f.RangeAsync(f.Invitee);
        mine.Select(r => r.Id).Should().BeEquivalentTo(new[] { open, away });
        mine.Single(r => r.Id == open).MyResponse.Should().Be("Pending");

        (await f.RangeAsync(f.Colleague)).Should().BeEmpty("không được mời");

        var room = await f.RangeAsync(f.Colleague, "Room", roomId: f.Room);
        room.Should().ContainSingle().Which.Should().Match<RangeRow>(r => r.Id == open && r.AccessLevel == "Limited" && r.RoomName != null);

        var hostCalendar = await f.RangeAsync(f.Colleague, "User", userId: f.Host);
        hostCalendar.Should().HaveCount(2);
        hostCalendar.Should().OnlyContain(r => r.AccessLevel == "Busy" && r.EventTypeName == null && r.HostName == null,
            "xem lịch người khác chỉ thấy bận / vắng mặt");
        hostCalendar.Single(r => r.Id == away).Title.Should().Be("Vắng mặt");

        (await f.RangeAsync(f.NoPermission, "User", userId: f.Host)).Should().BeEmpty();
    }

    [CalendarFact]
    public async Task Busy_list_ignores_declined_invitations_and_never_returns_titles()
    {
        await using var f = await Fixture.CreateAsync();
        var declined = await f.EventAsync(inviteeResponse: "Declined");

        var busy = await f.BusyAsync(f.Colleague, f.Host, f.Invitee, f.Colleague);
        busy.Should().ContainSingle().Which.Should().Match<BusyRow>(b => b.UserId == f.Host && b.EventId == declined);

        await f.ExecAsync("UPDATE [dbo].[EOffice_CalendarEvents] SET [Status] = N'Cancelled', [CancelReason] = N'x' WHERE [Id] = @Id", new { Id = declined });
        (await f.BusyAsync(f.Colleague, f.Host)).Should().BeEmpty("lịch đã hủy không còn bận");
    }

    [CalendarFact]
    public async Task Two_events_cannot_hold_the_same_room_slot()
    {
        await using var f = await Fixture.CreateAsync();
        var first = await f.EventAsync();
        var second = await f.EventAsync(start: Start.AddMinutes(30));
        await f.ExecAsync("INSERT INTO [dbo].[EOffice_CalendarRoomSlots] ([EventId],[RoomId],[SlotStartUtc]) VALUES (@Id, @Room, @Slot);",
            new { Id = first, f.Room, Slot = Start.AddMinutes(30) });

        var clash = () => f.ExecAsync("INSERT INTO [dbo].[EOffice_CalendarRoomSlots] ([EventId],[RoomId],[SlotStartUtc]) VALUES (@Id, @Room, @Slot);",
            new { Id = second, f.Room, Slot = Start.AddMinutes(30) });
        (await clash.Should().ThrowAsync<SqlException>()).Which.Message.Should().Contain("UX_EOffice_CalendarRoomSlots_Room_Slot");
    }
}
