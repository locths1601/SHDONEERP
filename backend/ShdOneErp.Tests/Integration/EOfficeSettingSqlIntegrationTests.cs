using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// EO-01 — migration 20261210_0196: <c>sp_EOffice_Setting_LegalEntity_GetList</c> chỉ trả pháp nhân mà người gọi có quyền
/// <c>eoffice.setting.manage</c>; pháp nhân chưa cài đặt mang giá trị mặc định; ràng buộc khung giờ đặt phòng ở DB.
/// Mọi dữ liệu seed trong một transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class EOfficeSettingSqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261210_0196 (EOffice foundation).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_EOffice_Setting_LegalEntity_GetList') IS NULL THEN 0 ELSE 1 END";

    public sealed class EOfficeFactAttribute : FactAttribute
    {
        public EOfficeFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class Row
    {
        public Guid LegalEntityId { get; set; }
        public bool HasSetting { get; set; }
        public string? UnitAbbreviation { get; set; }
        public int RoomBookingStartMinutes { get; set; }
        public int RoomBookingEndMinutes { get; set; }
        public byte[]? RowVersion { get; set; }
    }

    private sealed class Fixture : IAsyncDisposable
    {
        public SqlConnection Connection { get; }
        public SqlTransaction Transaction { get; }
        public string Tag { get; } = "EO" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        public Guid Le { get; } = Guid.NewGuid();
        public Guid OtherLe { get; } = Guid.NewGuid();
        public Guid Manager { get; } = Guid.NewGuid();
        public Guid Outsider { get; } = Guid.NewGuid();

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
            // Manager: quyền thiết lập tại Le. Outsider: chỉ có quyền xem Bảng tin tại cả hai pháp nhân.
            await f.ExecAsync(
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN EO ' + @Tag), (@OtherLe, @Tag + '2', N'PN EO khác ' + @Tag);
                  INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                      (@Manager, @Tag + '_mgr', @Tag + '_mgr@eo.test', N'x', N'Quản trị VPS', 1),
                      (@Outsider, @Tag + '_out', @Tag + '_out@eo.test', N'x', N'Nhân viên', 1);
                  DECLARE @SettingGroup UNIQUEIDENTIFIER = NEWID(), @FeedGroup UNIQUEIDENTIFIER = NEWID();
                  INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES
                      (@SettingGroup, @Tag + '_SET', N'Thiết lập VPS', 'LegalEntity'),
                      (@FeedGroup, @Tag + '_FEED', N'Xem Bảng tin', 'LegalEntity');
                  INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
                  SELECT @SettingGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.setting.manage'
                  UNION ALL
                  SELECT @FeedGroup, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'eoffice.newsfeed_post.view';
                  INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES
                      (@Manager, @SettingGroup, @Le), (@Outsider, @FeedGroup, @Le), (@Outsider, @FeedGroup, @OtherLe);",
                new { f.Le, f.OtherLe, f.Tag, f.Manager, f.Outsider });
            return f;
        }

        public Task<int> ExecAsync(string sql, object? args = null) => Connection.ExecuteAsync(sql, args, Transaction);

        public async Task<List<Row>> ListAsync(Guid? userId)
            => (await Connection.QueryAsync<Row>("dbo.sp_EOffice_Setting_LegalEntity_GetList", new { CurrentUserId = userId }, Transaction,
                commandType: System.Data.CommandType.StoredProcedure)).ToList();

        public async ValueTask DisposeAsync()
        {
            try { await Transaction.RollbackAsync(); }
            catch (InvalidOperationException) { /* transaction đã kết thúc */ }
            await Transaction.DisposeAsync();
            await Connection.DisposeAsync();
        }
    }

    [EOfficeFact]
    public async Task List_ReturnsOnlyLegalEntitiesWhereCallerCanManage_WithDefaultsUntilSaved()
    {
        await using var f = await Fixture.CreateAsync();

        var rows = (await f.ListAsync(f.Manager)).Where(r => r.LegalEntityId == f.Le || r.LegalEntityId == f.OtherLe).ToList();

        rows.Should().ContainSingle().Which.Should().BeEquivalentTo(new Row
        {
            LegalEntityId = f.Le, HasSetting = false, UnitAbbreviation = null, RoomBookingStartMinutes = 420, RoomBookingEndMinutes = 1200
        });
    }

    [EOfficeFact]
    public async Task List_AfterSaving_ReturnsStoredValuesAndRowVersion()
    {
        await using var f = await Fixture.CreateAsync();
        await f.ExecAsync(
            "INSERT INTO [dbo].[EOffice_LegalEntitySettings] ([LegalEntityId],[UnitAbbreviation],[RoomBookingStartMinutes],[RoomBookingEndMinutes]) VALUES (@Le, N'SHD', 480, 1080);",
            new { f.Le });

        var row = (await f.ListAsync(f.Manager)).Single(r => r.LegalEntityId == f.Le);

        row.Should().BeEquivalentTo(new { HasSetting = true, UnitAbbreviation = "SHD", RoomBookingStartMinutes = 480, RoomBookingEndMinutes = 1080 });
        row.RowVersion.Should().NotBeNullOrEmpty();
    }

    [EOfficeFact]
    public async Task List_IsEmpty_ForCallerWithoutTheSettingPermission_AndForNoCaller()
    {
        await using var f = await Fixture.CreateAsync();

        (await f.ListAsync(f.Outsider)).Should().BeEmpty();
        (await f.ListAsync(null)).Should().BeEmpty();
    }

    [EOfficeFact]
    public async Task Table_RejectsBookingWindowThatEndsBeforeItStarts_AndASecondRowForTheSameLegalEntity()
    {
        await using var f = await Fixture.CreateAsync();

        var badWindow = () => f.ExecAsync(
            "INSERT INTO [dbo].[EOffice_LegalEntitySettings] ([LegalEntityId],[RoomBookingStartMinutes],[RoomBookingEndMinutes]) VALUES (@Le, 1200, 420);",
            new { f.Le });
        (await badWindow.Should().ThrowAsync<SqlException>()).Which.Message.Should().Contain("CK_EOffice_LegalEntitySettings_BookingWindow");

        await f.ExecAsync("INSERT INTO [dbo].[EOffice_LegalEntitySettings] ([LegalEntityId]) VALUES (@Le);", new { f.Le });
        var duplicate = () => f.ExecAsync("INSERT INTO [dbo].[EOffice_LegalEntitySettings] ([LegalEntityId]) VALUES (@Le);", new { f.Le });
        await duplicate.Should().ThrowAsync<SqlException>();
    }
}
