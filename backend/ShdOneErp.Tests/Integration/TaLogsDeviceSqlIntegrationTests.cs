using System.Data;
using System.Data.Common;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T08 — thiết bị chấm công trên SQL Server thật:
///  1. Khai báo thiết bị qua service thật: cột ApiKeyHash chỉ chứa hash; máy đẩy log bằng khóa đó → log nguồn Device gắn thiết bị
///     (FK_Ta_AttendanceLogs_Device), sự kiện vào outbox, "thấy lần cuối" được ghi; đẩy lại cùng lô không sinh log trùng; khóa
///     cũ sau khi tạo lại khóa và thiết bị ngừng dùng bị từ chối.
///  2. sp_Ta_Device_GetPaged (migration 20261205_0149): không trả hash, phạm vi fail-closed theo ta.log.view.
///  3. UX_Ta_Devices_ApiKeyHash: hai thiết bị không thể có cùng hash.
/// Dữ liệu thử tự tạo trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaLogsDeviceSqlIntegrationTests
{
    public sealed class DeviceFactAttribute : FactAttribute
    {
        public DeviceFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                @"SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Device_GetPaged') IS NULL
                         OR NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'UX_Ta_Devices_ApiKeyHash') THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0149 (UX_Ta_Devices_ApiKeyHash, sp_Ta_Device_GetPaged).");
        }
    }

    private sealed record Seed(string Tag, Guid LeA, Guid LeB, Guid EmpA, Guid Manager, Guid ViewerB);

    private static async Task<Guid> AddUserAsync(DbConnection conn, DbTransaction tx, string tag, Guid legalEntityId, params string[] permissionCodes)
    {
        var user = Guid.NewGuid();
        var group = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc],[FailedLoginCount])
              VALUES (@User, @Tag, @Tag + '@test.local', 'x', N'Người thử ' + @Tag, 1, 0, SYSUTCDATETIME(), 0);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType],[IsSystem],[IsActive],[CreatedAtUtc])
              VALUES (@Group, @Tag, N'Nhóm thử ' + @Tag, 'LegalEntity', 0, 1, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id],[UserId],[UserGroupId],[ScopeLegalEntityId],[AssignedAtUtc])
              VALUES (NEWID(), @User, @Group, @Le, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId],[GrantedAtUtc])
              SELECT @Group, p.[Id], SYSUTCDATETIME() FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN @Codes;",
            new { User = user, Group = group, Tag = tag, Le = legalEntityId, Codes = permissionCodes }, tx);
        return user;
    }

    private static async Task<Seed> SeedAsync(DbConnection conn, DbTransaction tx)
    {
        var tag = $"T8{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var ids = new { Tag = tag, LeA = Guid.NewGuid(), LeB = Guid.NewGuid(), EmpA = Guid.NewGuid(), PartyA = Guid.NewGuid() };
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, @Tag + 'A', N'PN A ' + @Tag), (@LeB, @Tag + 'B', N'PN B ' + @Tag);
              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@PartyA, 'Person', @Tag + 'A');
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@PartyA, N'An', N'Tran');
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status],[IsDeleted]) VALUES
                  (@EmpA, @Tag + 'A', @PartyA, @LeA, N'Thử', N'NV', 'Active', 0);
              INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES (NEWID(), @EmpA, @LeA, '2025-01-01', 1);
              INSERT INTO [dbo].[Ta_EmployeeTimeProfiles] ([EmployeeId],[LegalEntityId],[AttendanceCode]) VALUES (@EmpA, @LeA, N'1001');",
            ids, tx);
        return new Seed(tag, ids.LeA, ids.LeB, ids.EmpA,
            await AddUserAsync(conn, tx, tag + "M", ids.LeA, "ta.log.view", "ta.log.create"),
            await AddUserAsync(conn, tx, tag + "V", ids.LeB, "ta.log.view"));
    }

    private static ShdOneErpDbContext CreateContext(ICurrentUser currentUser)
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseSqlServer(TestDatabase.ConnectionString)
            .AddInterceptors(new AuditSaveChangesInterceptor(currentUser))
            .Options);

    private sealed record Page(IReadOnlyList<TaDeviceRowDto> Rows, int TotalCount);

    private static async Task<Page> DevicesAsync(DbConnection conn, DbTransaction tx, Guid? userId, object? filters = null)
    {
        var p = new DynamicParameters(filters);
        p.Add("CurrentUserId", userId);
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = (await conn.QueryAsync<TaDeviceRowDto>("sp_Ta_Device_GetPaged", p, tx, commandType: CommandType.StoredProcedure)).ToList();
        return new Page(rows, p.Get<int>("TotalCount"));
    }

    [DeviceFact]
    public async Task CreateDevice_PushWithItsKey_WritesDeviceLogs_RePushIsIdempotent_AndTheListNeverShowsTheHash()
    {
        var actor = new Mock<ICurrentUser>();
        await using var context = CreateContext(actor.Object);
        await using var efTx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var tx = efTx.GetDbTransaction();
        var seed = await SeedAsync(conn, tx);
        actor.Setup(u => u.UserId).Returns(seed.Manager);
        actor.Setup(u => u.Username).Returns("hr.thu");
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(seed.Manager, TaLogsDeviceService.ManagePermission, seed.LeA, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        var devices = new TaLogsDeviceService(context, actor.Object, permissions.Object);

        // ---- HR khai báo thiết bị: khóa hiện một lần, DB chỉ giữ hash
        var created = await devices.CreateAsync(new CreateTaDeviceRequest { LegalEntityId = seed.LeA, Serial = "ZK-" + seed.Tag, Name = "Máy cổng" });
        created.Success.Should().BeTrue(created.Message);
        var key = created.Data!.ApiKey;
        var stored = await conn.ExecuteScalarAsync<string>("SELECT [ApiKeyHash] FROM [dbo].[Ta_Devices] WHERE [Id] = @Id", new { Id = created.Data.DeviceId }, tx);
        stored.Should().Be(TaDeviceApiKey.Hash(key)).And.NotContain(key[TaDeviceApiKey.Prefix.Length..]);

        // ---- Máy đẩy log: không có người dùng
        actor.Setup(u => u.UserId).Returns((Guid?)null);
        actor.Setup(u => u.Username).Returns((string?)null);
        var push = new TaLogsDevicePushService(context, TimeProvider.System);
        var device = await push.AuthenticateAsync(key);
        device.Should().NotBeNull();
        var batch = new TaDevicePushRequest
        {
            Logs = new()
            {
                new TaDevicePushLogDto { AttendanceCode = "1001", Time = "2025-06-02T08:03:40" },
                new TaDevicePushLogDto { AttendanceCode = "1001", Time = "2025-06-02T17:31" },
                new TaDevicePushLogDto { AttendanceCode = "7777", Time = "2025-06-02T08:00" },
            }
        };

        var first = await push.PushAsync(device!, batch);
        first.Success.Should().BeTrue(first.Message);
        (first.Data!.AcceptedRows, first.Data.UnknownCodeRows).Should().Be((2, 1));

        var logs = (await conn.QueryAsync<(DateTime LogTime, string Source, Guid? DeviceId, Guid LegalEntityId, Guid? CreatedByUserId)>(
            "SELECT [LogTime],[Source],[DeviceId],[LegalEntityId],[CreatedByUserId] FROM [dbo].[Ta_AttendanceLogs] WHERE [EmployeeId] = @E ORDER BY [LogTime]",
            new { E = seed.EmpA }, tx)).ToList();
        logs.Select(l => l.LogTime).Should().Equal(new DateTime(2025, 6, 2, 8, 3, 0), new DateTime(2025, 6, 2, 17, 31, 0));
        logs.Should().OnlyContain(l => l.Source == "Device" && l.DeviceId == created.Data.DeviceId && l.LegalEntityId == seed.LeA && l.CreatedByUserId == null);
        (await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[System_OutboxMessages] WHERE [EventType] LIKE N'%TaAttendanceLogChangedEvent' AND [PayloadJson] LIKE @Emp",
            new { Emp = $"%{seed.EmpA}%" }, tx)).Should().Be(2, "mỗi log từ máy phát một sự kiện log thay đổi (T18 tính lại công)");
        (await conn.ExecuteScalarAsync<DateTime?>("SELECT [LastSeenAtUtc] FROM [dbo].[Ta_Devices] WHERE [Id] = @Id", new { Id = created.Data.DeviceId }, tx))
            .Should().NotBeNull();

        var again = await push.PushAsync(device!, batch);
        (again.Data!.AcceptedRows, again.Data.DuplicateRows).Should().Be((0, 2));
        (await conn.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_AttendanceLogs] WHERE [EmployeeId] = @E", new { E = seed.EmpA }, tx)).Should().Be(2);

        // ---- Danh sách: không có hash; phạm vi theo ta.log.view
        var page = await DevicesAsync(conn, tx, seed.Manager);
        var row = page.Rows.Should().ContainSingle(r => r.Id == created.Data.DeviceId).Subject;
        (row.Serial, row.Name, row.LegalEntityName, row.HasApiKey, row.IsActive).Should().Be(("ZK-" + seed.Tag, "Máy cổng", "PN A " + seed.Tag, true, true));
        row.LastSeenAtUtc.Should().NotBeNull();
        row.RowVersionBase64.Should().NotBeNullOrEmpty();
        var columns = (await conn.QueryAsync("sp_Ta_Device_GetPaged", new { CurrentUserId = seed.Manager }, tx, commandType: CommandType.StoredProcedure))
            .Cast<IDictionary<string, object>>().First().Keys;
        columns.Should().NotContain(c => c.Contains("Hash", StringComparison.OrdinalIgnoreCase));
        (await DevicesAsync(conn, tx, seed.ViewerB)).Rows.Should().NotContain(r => r.Id == created.Data.DeviceId);
        (await DevicesAsync(conn, tx, null)).TotalCount.Should().Be(0);
        (await DevicesAsync(conn, tx, seed.Manager, new { SearchTerm = "ZK-" + seed.Tag, SortBy = "LastSeenAtUtc", SortOrder = "desc" })).TotalCount.Should().Be(1);
        (await DevicesAsync(conn, tx, seed.Manager, new { SearchTerm = "ZK-" + seed.Tag, IsActive = false })).TotalCount.Should().Be(0);

        // ---- Tạo lại khóa: khóa cũ bị từ chối; ngừng dùng: khóa mới cũng bị từ chối
        actor.Setup(u => u.UserId).Returns(seed.Manager);
        var regenerated = await devices.RegenerateKeyAsync(created.Data.DeviceId, new ChangeTaDeviceKeyRequest());
        regenerated.Success.Should().BeTrue(regenerated.Message);
        (await push.AuthenticateAsync(key)).Should().BeNull();
        (await push.AuthenticateAsync(regenerated.Data!.ApiKey)).Should().NotBeNull();
        (await devices.SetActiveAsync(created.Data.DeviceId, new SetTaDeviceActiveRequest { IsActive = false })).Success.Should().BeTrue();
        (await push.AuthenticateAsync(regenerated.Data.ApiKey)).Should().BeNull();

        await efTx.RollbackAsync();
    }

    [DeviceFact]
    public async Task TwoDevices_CannotShareAKeyHash()
    {
        var actor = new Mock<ICurrentUser>();
        await using var context = CreateContext(actor.Object);
        await using var efTx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var tx = efTx.GetDbTransaction();
        var seed = await SeedAsync(conn, tx);

        var insert = @"INSERT INTO [dbo].[Ta_Devices] ([LegalEntityId],[Serial],[Name],[ApiKeyHash]) VALUES (@Le, @Serial, N'Máy', @Hash);";
        await conn.ExecuteAsync(insert, new { Le = seed.LeA, Serial = "A" + seed.Tag, Hash = "sha256:same" }, tx);
        await conn.ExecuteAsync(insert, new { Le = seed.LeA, Serial = "N1" + seed.Tag, Hash = (string?)null }, tx);
        await conn.ExecuteAsync(insert, new { Le = seed.LeA, Serial = "N2" + seed.Tag, Hash = (string?)null }, tx); // nhiều thiết bị chưa có khóa: được

        var duplicate = () => conn.ExecuteAsync(insert, new { Le = seed.LeB, Serial = "B" + seed.Tag, Hash = "sha256:same" }, tx);

        (await duplicate.Should().ThrowAsync<Microsoft.Data.SqlClient.SqlException>()).Which.Message.Should().Contain("UX_Ta_Devices_ApiKeyHash");
        await efTx.RollbackAsync();
    }
}
