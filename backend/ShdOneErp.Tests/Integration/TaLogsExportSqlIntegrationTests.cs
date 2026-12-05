using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T09 — sp_Ta_Log_Export (migration 20261205_0163) trên SQL Server thật: phạm vi fail-closed theo pháp nhân có quyền
/// <c>ta.log.export</c> (quyền xem KHÔNG đủ — rule 40), cùng bộ lọc với danh sách log, thứ tự mã nhân viên → giờ log,
/// và giới hạn số dòng: vượt giới hạn thì không trả dòng nào nhưng vẫn báo tổng số log khớp bộ lọc.
/// Dữ liệu thử tự tạo (hai pháp nhân riêng, ngày năm 2099) trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaLogsExportSqlIntegrationTests
{
    private const string Procedure = "sp_Ta_Log_Export";

    public sealed class LogExportFactAttribute : FactAttribute
    {
        public LogExportFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Log_Export') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0163 (sp_Ta_Log_Export).");
        }
    }

    private sealed record Seed(string Tag, Guid LeA, Guid LeB, Guid EmpA1, Guid EmpA2, Guid EmpB1, Guid Device,
        Guid UserExportA, Guid UserViewA, Guid UserExportBoth, Guid UserInactiveA);

    private sealed record Export(IReadOnlyList<TaAttendanceLogRowDto> Rows, int TotalCount);

    private static async Task<Export> ExportAsync(SqlConnection conn, IDbTransaction tx, Guid? userId, object? filters = null, int maxRows = 1000)
    {
        var p = new DynamicParameters(filters);
        p.Add("CurrentUserId", userId);
        p.Add("MaxRows", maxRows);
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = (await conn.QueryAsync<TaAttendanceLogRowDto>(Procedure, p, tx, commandType: CommandType.StoredProcedure)).ToList();
        return new Export(rows, p.Get<int>("TotalCount"));
    }

    private static async Task<Guid> CreateUserAsync(SqlConnection conn, IDbTransaction tx, string name, bool isActive)
    {
        var userId = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc])
              VALUES (@U, @Name, @Name + '@test.local', '', N'Người thử ' + @Name, @Active, 0, SYSUTCDATETIME());",
            new { U = userId, Name = name, Active = isActive }, tx);
        return userId;
    }

    /// <summary>Nhóm phạm vi pháp nhân chỉ có MỘT mã quyền, và thành viên của nhóm tại một pháp nhân.</summary>
    private static async Task GrantAsync(SqlConnection conn, IDbTransaction tx, string groupCode, string permissionCode, Guid legalEntityId, params Guid[] userIds)
    {
        var groupId = Guid.NewGuid();
        var granted = await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType],[IsSystem],[IsActive],[CreatedAtUtc])
              VALUES (@G, @Code, N'Nhóm thử ' + @Code, 'LegalEntity', 0, 1, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId],[GrantedAtUtc])
              SELECT @G, p.[Id], SYSUTCDATETIME() FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = @Permission;",
            new { G = groupId, Code = groupCode, Permission = permissionCode }, tx);
        granted.Should().Be(2, $"mã quyền {permissionCode} phải có sẵn (migration 0099)");
        foreach (var userId in userIds)
        {
            await conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id],[UserId],[UserGroupId],[ScopeLegalEntityId],[AssignedAtUtc])
                  VALUES (NEWID(), @U, @G, @Le, SYSUTCDATETIME());",
                new { U = userId, G = groupId, Le = legalEntityId }, tx);
        }
    }

    private static Task<int> InsertLogAsync(SqlConnection conn, IDbTransaction tx, Guid employeeId, Guid legalEntityId, string logTime, string source,
        bool outOfZone = false, Guid? deviceId = null, string? voidReason = null)
        => conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_AttendanceLogs] ([EmployeeId],[LegalEntityId],[LogTime],[Source],[DeviceId],[IsOutOfZone],[Status],[VoidReason],[VoidedAtUtc])
              VALUES (@Emp, @Le, @LogTime, @Source, @Device, @OutOfZone, CASE WHEN @VoidReason IS NULL THEN N'Active' ELSE N'Voided' END,
                      @VoidReason, CASE WHEN @VoidReason IS NULL THEN NULL ELSE SYSUTCDATETIME() END);",
            new { Emp = employeeId, Le = legalEntityId, LogTime = DateTime.Parse(logTime, System.Globalization.CultureInfo.InvariantCulture), Source = source,
                  Device = deviceId, OutOfZone = outOfZone, VoidReason = voidReason }, tx);

    /// <summary>
    /// Pháp nhân A — nhân viên 01 (Tran An): 10/06 08:00 Device, 10/06 17:30 Manual, 11/06 08:05 Mobile ngoài vùng,
    /// 12/06 08:00 Manual đã hủy; nhân viên 02 (Le Binh): 11/06 07:55 Web. Pháp nhân B — nhân viên B1: 10/06 08:00 Web.
    /// </summary>
    private static async Task<Seed> SeedAsync(SqlConnection conn, IDbTransaction tx)
    {
        var tag = $"T9{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var seed = new Seed(tag, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            await CreateUserAsync(conn, tx, tag + "exp", true),
            await CreateUserAsync(conn, tx, tag + "view", true),
            await CreateUserAsync(conn, tx, tag + "both", true),
            await CreateUserAsync(conn, tx, tag + "off", false));

        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, @Tag + 'A', N'PN A ' + @Tag), (@LeB, @Tag + 'B', N'PN B ' + @Tag);
              INSERT INTO [dbo].[Ta_Devices] ([Id],[LegalEntityId],[Serial],[Name]) VALUES (@Device, @LeA, @Tag + '-SN1', N'Cổng chính');",
            seed, tx);

        Task EmployeeAsync(Guid employeeId, string suffix, string lastName, string firstName, Guid legalEntityId)
            => conn.ExecuteAsync(
                @"DECLARE @Party UNIQUEIDENTIFIER = NEWID();
                  INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Code);
                  INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, @FirstName, @LastName);
                  INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status],[IsDeleted])
                  VALUES (@Emp, @Code, @Party, @Le, N'Phòng thử', N'Nhân viên thử', 'Active', 0);",
                new { Emp = employeeId, Code = tag + suffix, LastName = lastName, FirstName = firstName, Le = legalEntityId }, tx);

        await EmployeeAsync(seed.EmpA1, "01", "Tran", "An", seed.LeA);
        await EmployeeAsync(seed.EmpA2, "02", "Le", "Binh", seed.LeA);
        await EmployeeAsync(seed.EmpB1, "B1", "Ngoai", "Pham Vi", seed.LeB);

        await InsertLogAsync(conn, tx, seed.EmpA1, seed.LeA, "2099-06-10T08:00:00", "Device", deviceId: seed.Device);
        await InsertLogAsync(conn, tx, seed.EmpA1, seed.LeA, "2099-06-10T17:30:00", "Manual");
        await InsertLogAsync(conn, tx, seed.EmpA1, seed.LeA, "2099-06-11T08:05:00", "Mobile", outOfZone: true);
        await InsertLogAsync(conn, tx, seed.EmpA1, seed.LeA, "2099-06-12T08:00:00", "Manual", voidReason: "Nhập nhầm ngày");
        await InsertLogAsync(conn, tx, seed.EmpA2, seed.LeA, "2099-06-11T07:55:00", "Web");
        await InsertLogAsync(conn, tx, seed.EmpB1, seed.LeB, "2099-06-10T08:00:00", "Web");

        await GrantAsync(conn, tx, tag + "E", "ta.log.export", seed.LeA, seed.UserExportA, seed.UserInactiveA, seed.UserExportBoth);
        await GrantAsync(conn, tx, tag + "EB", "ta.log.export", seed.LeB, seed.UserExportBoth);
        await GrantAsync(conn, tx, tag + "V", "ta.log.view", seed.LeA, seed.UserViewA);
        return seed;
    }

    private static string[] Keys(Export export, Seed seed) => export.Rows.Select(r => $"{r.EmployeeCode[seed.Tag.Length..]}@{r.LogTime:dd HH:mm}").ToArray();

    private static async Task<(SqlConnection Conn, SqlTransaction Tx, Seed Seed)> OpenAsync()
    {
        var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        return (conn, tx, await SeedAsync(conn, tx));
    }

    private static readonly object June2099 = new { FromDate = new DateTime(2099, 6, 1), ToDate = new DateTime(2099, 6, 30) };

    [LogExportFact]
    public async Task Export_ReturnsTheLogsOfTheLegalEntitiesTheUserMayExport_ByEmployeeThenTime_VoidedIncluded()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;

        var export = await ExportAsync(conn, tx, seed.UserExportA, June2099);

        export.TotalCount.Should().Be(5);
        Keys(export, seed).Should().Equal("01@10 08:00", "01@10 17:30", "01@11 08:05", "01@12 08:00", "02@11 07:55");
        export.Rows.Should().OnlyContain(r => r.LegalEntityId == seed.LeA && r.LegalEntityName == "PN A " + seed.Tag);
        export.Rows[0].EmployeeName.Should().Be("Tran An");
        export.Rows[0].DeviceName.Should().Be("Cổng chính");
        export.Rows[2].IsOutOfZone.Should().BeTrue();
        export.Rows[3].Status.Should().Be("Voided");
        export.Rows[3].VoidReason.Should().Be("Nhập nhầm ngày");

        // Có quyền xuất ở cả hai pháp nhân → thấy cả hai.
        (await ExportAsync(conn, tx, seed.UserExportBoth, June2099)).TotalCount.Should().Be(6);

        await tx.RollbackAsync();
    }

    [LogExportFact]
    public async Task Export_IsFailClosed_ViewWithoutExportSeesNothing()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;

        var denied = new Dictionary<string, Export>
        {
            ["không có người dùng"] = await ExportAsync(conn, tx, null, June2099),
            ["người dùng không tồn tại"] = await ExportAsync(conn, tx, Guid.NewGuid(), June2099),
            ["chỉ có ta.log.view"] = await ExportAsync(conn, tx, seed.UserViewA, June2099),
            ["người dùng bị khóa"] = await ExportAsync(conn, tx, seed.UserInactiveA, June2099),
            ["xin pháp nhân ngoài phạm vi"] = await ExportAsync(conn, tx, seed.UserExportA, new { LegalEntityId = seed.LeB, FromDate = new DateTime(2099, 6, 1), ToDate = new DateTime(2099, 6, 30) }),
            ["xin nhân viên của pháp nhân ngoài phạm vi"] = await ExportAsync(conn, tx, seed.UserExportA, new { EmployeeId = seed.EmpB1, FromDate = new DateTime(2099, 6, 1), ToDate = new DateTime(2099, 6, 30) }),
        };

        foreach (var (who, export) in denied)
        {
            export.Rows.Should().BeEmpty($"{who} không được xuất log nào");
            export.TotalCount.Should().Be(0, $"{who} cũng không được biết tổng số log");
        }

        await tx.RollbackAsync();
    }

    [LogExportFact]
    public async Task Export_HonoursTheSameFiltersAsTheList()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;

        async Task<string[]> FilteredAsync(object filters)
        {
            var export = await ExportAsync(conn, tx, seed.UserExportA, filters);
            export.TotalCount.Should().Be(export.Rows.Count);
            return Keys(export, seed);
        }

        (await FilteredAsync(new { EmployeeId = seed.EmpA2 })).Should().Equal("02@11 07:55");
        (await FilteredAsync(new { FromDate = new DateTime(2099, 6, 11), ToDate = new DateTime(2099, 6, 11) })).Should().Equal("01@11 08:05", "02@11 07:55");
        (await FilteredAsync(new { Source = "Manual" })).Should().Equal("01@10 17:30", "01@12 08:00");
        (await FilteredAsync(new { Status = "Voided" })).Should().Equal("01@12 08:00");
        (await FilteredAsync(new { IsOutOfZone = true })).Should().Equal("01@11 08:05");
        (await FilteredAsync(new { LegalEntityId = seed.LeA, Status = "Active", Source = "Web" })).Should().Equal("02@11 07:55");

        await tx.RollbackAsync();
    }

    [LogExportFact]
    public async Task Export_OverTheRowCap_ReturnsNoRows_ButReportsTheMatchingCount()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;

        var over = await ExportAsync(conn, tx, seed.UserExportA, June2099, maxRows: 4);
        var exact = await ExportAsync(conn, tx, seed.UserExportA, June2099, maxRows: 5);

        over.TotalCount.Should().Be(5);
        over.Rows.Should().BeEmpty("vượt giới hạn thì không xuất nửa chừng");
        exact.TotalCount.Should().Be(5);
        exact.Rows.Should().HaveCount(5);

        await tx.RollbackAsync();
    }
}
