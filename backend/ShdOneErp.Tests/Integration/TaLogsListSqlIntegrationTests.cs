using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T05 — sp_Ta_Log_GetPaged (migration 20261205_0118) và nguồn log "Manual" (migration 20261205_0117) trên SQL Server thật:
/// danh sách log phân trang, phạm vi fail-closed theo pháp nhân có quyền ta.log.view, lọc theo pháp nhân / nhân viên /
/// khoảng ngày / nguồn / trạng thái / ngoài vùng, sắp xếp theo whitelist, luôn kèm tổng số dòng.
/// Dữ liệu thử tự tạo (hai pháp nhân riêng, ngày năm 2099) trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaLogsListSqlIntegrationTests
{
    private const string Procedure = "sp_Ta_Log_GetPaged";

    public sealed class LogListFactAttribute : FactAttribute
    {
        public LogListFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Log_GetPaged') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0118 (sp_Ta_Log_GetPaged).");
        }
    }

    private sealed record Seed(
        string Tag, Guid LeA, Guid LeB, Guid EmpA1, Guid EmpA2, Guid EmpB1, Guid Device,
        Guid UserViewA, Guid UserCreateOnlyA, Guid UserNoGrant, Guid UserInactiveA);

    private sealed record Page(IReadOnlyList<TaAttendanceLogRowDto> Rows, int TotalCount);

    private static async Task<Page> ListAsync(SqlConnection conn, IDbTransaction tx, Guid? userId, object? filters = null)
    {
        var p = new DynamicParameters(filters);
        p.Add("CurrentUserId", userId);
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = (await conn.QueryAsync<TaAttendanceLogRowDto>(Procedure, p, tx, commandType: CommandType.StoredProcedure)).ToList();
        return new Page(rows, p.Get<int>("TotalCount"));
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
        bool outOfZone = false, Guid? deviceId = null, Guid? createdBy = null, string? voidReason = null, Guid? voidedBy = null)
        => conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_AttendanceLogs] ([EmployeeId],[LegalEntityId],[LogTime],[Source],[DeviceId],[IsOutOfZone],[Status],[VoidReason],[VoidedAtUtc],[VoidedByUserId],[CreatedByUserId])
              VALUES (@Emp, @Le, @LogTime, @Source, @Device, @OutOfZone, CASE WHEN @VoidReason IS NULL THEN N'Active' ELSE N'Voided' END,
                      @VoidReason, CASE WHEN @VoidReason IS NULL THEN NULL ELSE SYSUTCDATETIME() END, @VoidedBy, @CreatedBy);",
            new { Emp = employeeId, Le = legalEntityId, LogTime = DateTime.Parse(logTime, System.Globalization.CultureInfo.InvariantCulture), Source = source,
                  Device = deviceId, OutOfZone = outOfZone, VoidReason = voidReason, VoidedBy = voidedBy, CreatedBy = createdBy }, tx);

    /// <summary>
    /// Pháp nhân A — nhân viên 01 (Tran An): 10/06 08:00 Device (máy "Cổng chính"), 10/06 17:30 Manual (HR nhập), 11/06 08:05 Mobile ngoài vùng,
    /// 12/06 08:00 Manual đã hủy; nhân viên 02 (Le Binh): 11/06 07:55 Web. Pháp nhân B — nhân viên B1: 10/06 08:00 Web.
    /// </summary>
    private static async Task<Seed> SeedAsync(SqlConnection conn, IDbTransaction tx)
    {
        var tag = $"T5{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var seed = new Seed(tag, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            await CreateUserAsync(conn, tx, tag + "view", true),
            await CreateUserAsync(conn, tx, tag + "create", true),
            await CreateUserAsync(conn, tx, tag + "none", true),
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
        await InsertLogAsync(conn, tx, seed.EmpA1, seed.LeA, "2099-06-10T17:30:00", "Manual", createdBy: seed.UserCreateOnlyA);
        await InsertLogAsync(conn, tx, seed.EmpA1, seed.LeA, "2099-06-11T08:05:00", "Mobile", outOfZone: true);
        await InsertLogAsync(conn, tx, seed.EmpA1, seed.LeA, "2099-06-12T08:00:00", "Manual", createdBy: seed.UserCreateOnlyA, voidReason: "Nhập nhầm ngày", voidedBy: seed.UserViewA);
        await InsertLogAsync(conn, tx, seed.EmpA2, seed.LeA, "2099-06-11T07:55:00", "Web");
        await InsertLogAsync(conn, tx, seed.EmpB1, seed.LeB, "2099-06-10T08:00:00", "Web");

        await GrantAsync(conn, tx, tag + "V", "ta.log.view", seed.LeA, seed.UserViewA, seed.UserInactiveA);
        await GrantAsync(conn, tx, tag + "C", "ta.log.create", seed.LeA, seed.UserCreateOnlyA);
        return seed;
    }

    /// <summary>Dòng rút gọn "mã nhân viên@ngày giờ" để so thứ tự.</summary>
    private static string[] Keys(Page page, Seed seed) => page.Rows.Select(r => $"{r.EmployeeCode[seed.Tag.Length..]}@{r.LogTime:dd HH:mm}").ToArray();

    private static async Task<(SqlConnection Conn, SqlTransaction Tx, Seed Seed)> OpenAsync()
    {
        var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        return (conn, tx, await SeedAsync(conn, tx));
    }

    [LogListFact]
    public async Task List_ReturnsTheLogsOfTheLegalEntitiesTheUserMayView_NewestFirst_VoidedRowsIncluded()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;

        var page = await ListAsync(conn, tx, seed.UserViewA);

        // Không có log của pháp nhân B. Log đã hủy vẫn hiện, kèm trạng thái.
        page.TotalCount.Should().Be(5);
        Keys(page, seed).Should().Equal("01@12 08:00", "01@11 08:05", "02@11 07:55", "01@10 17:30", "01@10 08:00");
        page.Rows.Should().OnlyContain(r => r.LegalEntityId == seed.LeA && r.LegalEntityName == "PN A " + seed.Tag);

        var voided = page.Rows[0];
        voided.EmployeeId.Should().Be(seed.EmpA1);
        voided.EmployeeName.Should().Be("Tran An");
        voided.LogTime.Should().Be(new DateTime(2099, 6, 12, 8, 0, 0));
        voided.Source.Should().Be("Manual");
        voided.Status.Should().Be("Voided");
        voided.VoidReason.Should().Be("Nhập nhầm ngày");
        voided.VoidedAtUtc.Should().NotBeNull();
        voided.VoidedByUserId.Should().Be(seed.UserViewA);
        voided.VoidedByName.Should().Be("Người thử " + seed.Tag + "view");
        voided.CreatedByUserId.Should().Be(seed.UserCreateOnlyA);
        voided.CreatedByName.Should().Be("Người thử " + seed.Tag + "create");

        var outOfZone = page.Rows[1];
        outOfZone.Source.Should().Be("Mobile");
        outOfZone.IsOutOfZone.Should().BeTrue();
        outOfZone.Status.Should().Be("Active");
        outOfZone.VoidReason.Should().BeNull();
        outOfZone.CreatedByName.Should().BeNull();

        var fromDevice = page.Rows[4];
        fromDevice.Source.Should().Be("Device");
        fromDevice.DeviceId.Should().Be(seed.Device);
        fromDevice.DeviceName.Should().Be("Cổng chính");
        fromDevice.IsOutOfZone.Should().BeFalse();

        await tx.RollbackAsync();
    }

    [LogListFact]
    public async Task List_IsFailClosed_NoRowsWithoutTheLogViewPermissionOnTheLegalEntity()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;

        var denied = new Dictionary<string, Page>
        {
            ["không có người dùng"] = await ListAsync(conn, tx, null),
            ["người dùng không tồn tại"] = await ListAsync(conn, tx, Guid.NewGuid()),
            ["người dùng không được cấp quyền"] = await ListAsync(conn, tx, seed.UserNoGrant),
            ["chỉ có ta.log.create"] = await ListAsync(conn, tx, seed.UserCreateOnlyA),
            ["người dùng bị khóa"] = await ListAsync(conn, tx, seed.UserInactiveA),
            ["xin pháp nhân ngoài phạm vi"] = await ListAsync(conn, tx, seed.UserViewA, new { LegalEntityId = seed.LeB }),
            ["xin nhân viên của pháp nhân ngoài phạm vi"] = await ListAsync(conn, tx, seed.UserViewA, new { EmployeeId = seed.EmpB1 }),
        };

        foreach (var (who, page) in denied)
        {
            page.Rows.Should().BeEmpty($"{who} không được thấy log nào");
            page.TotalCount.Should().Be(0, $"{who} cũng không được biết tổng số log");
        }

        await tx.RollbackAsync();
    }

    [LogListFact]
    public async Task List_Filters_ByEmployee_DateRange_Source_Status_AndOutOfZone()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;

        async Task<string[]> FilteredAsync(object filters)
        {
            var page = await ListAsync(conn, tx, seed.UserViewA, filters);
            page.TotalCount.Should().Be(page.Rows.Count);
            return Keys(page, seed);
        }

        (await FilteredAsync(new { LegalEntityId = seed.LeA })).Should().HaveCount(5);
        (await FilteredAsync(new { EmployeeId = seed.EmpA2 })).Should().Equal("02@11 07:55");

        // Khoảng ngày tính cả hai đầu, trọn ngày "đến".
        (await FilteredAsync(new { FromDate = new DateTime(2099, 6, 11) })).Should().Equal("01@12 08:00", "01@11 08:05", "02@11 07:55");
        (await FilteredAsync(new { ToDate = new DateTime(2099, 6, 10) })).Should().Equal("01@10 17:30", "01@10 08:00");
        (await FilteredAsync(new { FromDate = new DateTime(2099, 6, 11), ToDate = new DateTime(2099, 6, 11) })).Should().Equal("01@11 08:05", "02@11 07:55");
        (await FilteredAsync(new { FromDate = new DateTime(2099, 7, 1) })).Should().BeEmpty();

        (await FilteredAsync(new { Source = "Manual" })).Should().Equal("01@12 08:00", "01@10 17:30");
        (await FilteredAsync(new { Source = "Device" })).Should().Equal("01@10 08:00");
        (await FilteredAsync(new { Source = "Import" })).Should().BeEmpty();

        (await FilteredAsync(new { Status = "Voided" })).Should().Equal("01@12 08:00");
        (await FilteredAsync(new { Status = "Active" })).Should().HaveCount(4);

        (await FilteredAsync(new { IsOutOfZone = true })).Should().Equal("01@11 08:05");
        (await FilteredAsync(new { IsOutOfZone = false })).Should().HaveCount(4);

        (await FilteredAsync(new { EmployeeId = seed.EmpA1, Source = "Manual", Status = "Active", ToDate = new DateTime(2099, 6, 30) })).Should().Equal("01@10 17:30");

        await tx.RollbackAsync();
    }

    [LogListFact]
    public async Task List_Pages_WithTheTotalCount_AndSortsOnlyByWhitelistedColumns()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;

        var first = await ListAsync(conn, tx, seed.UserViewA, new { PageNumber = 1, PageSize = 2 });
        var second = await ListAsync(conn, tx, seed.UserViewA, new { PageNumber = 2, PageSize = 2 });
        var third = await ListAsync(conn, tx, seed.UserViewA, new { PageNumber = 3, PageSize = 2 });
        var beyond = await ListAsync(conn, tx, seed.UserViewA, new { PageNumber = 9, PageSize = 2 });

        new[] { first, second, third, beyond }.Should().OnlyContain(p => p.TotalCount == 5);
        Keys(first, seed).Should().Equal("01@12 08:00", "01@11 08:05");
        Keys(second, seed).Should().Equal("02@11 07:55", "01@10 17:30");
        Keys(third, seed).Should().Equal("01@10 08:00");
        beyond.Rows.Should().BeEmpty();

        async Task<string[]> SortedAsync(string? sortBy, string? sortOrder)
            => Keys(await ListAsync(conn, tx, seed.UserViewA, new { SortBy = sortBy, SortOrder = sortOrder }), seed);

        (await SortedAsync("LogTime", "ASC")).Should().Equal("01@10 08:00", "01@10 17:30", "02@11 07:55", "01@11 08:05", "01@12 08:00");
        (await SortedAsync("LogTime", "DESC")).Should().Equal("01@12 08:00", "01@11 08:05", "02@11 07:55", "01@10 17:30", "01@10 08:00");
        // Cùng giá trị sắp xếp → log mới trước.
        (await SortedAsync("EmployeeCode", "DESC")).Should().Equal("02@11 07:55", "01@12 08:00", "01@11 08:05", "01@10 17:30", "01@10 08:00");
        (await SortedAsync("EmployeeName", "ASC")).Should().StartWith("02@11 07:55"); // "Le Binh" trước "Tran An"
        (await SortedAsync("Source", "ASC")).Should().Equal("01@10 08:00", "01@12 08:00", "01@10 17:30", "01@11 08:05", "02@11 07:55");
        (await SortedAsync("Status", "DESC")).Should().StartWith("01@12 08:00");
        (await SortedAsync("Status", "ASC")).Should().EndWith("01@12 08:00");

        // Cột lạ (kể cả mẩu SQL) không được dùng để sắp xếp: về thứ tự mặc định.
        var defaultOrder = await SortedAsync(null, null);
        (await SortedAsync("VoidReason", "ASC")).Should().Equal(defaultOrder);
        (await SortedAsync("LogTime; DROP TABLE Ta_AttendanceLogs--", "ASC")).Should().Equal(defaultOrder);

        await tx.RollbackAsync();
    }

    [LogListFact]
    public async Task LogSource_AcceptsManual_AndStillRejectsUnknownValues()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;

        // "Manual" đã được chèn ở phần seed (migration 0117 mở rộng CHECK). Giá trị ngoài danh sách vẫn bị chặn.
        var unknownSource = async () => await InsertLogAsync(conn, tx, seed.EmpA1, seed.LeA, "2099-06-13T08:00:00", "Typed");

        (await unknownSource.Should().ThrowAsync<SqlException>()).Which.Message.Should().Contain("CK_Ta_AttendanceLogs_Source");
    }

    /// <summary>
    /// Read service thật qua ISpExecutor (kết nối riêng, không thấy dữ liệu trong transaction của test): tên tham số
    /// phải khớp chữ ký của procedure, và người dùng không tồn tại không nhận dòng nào.
    /// </summary>
    [LogListFact]
    public async Task ReadService_CallsTheProcedure_AndAnUnknownUserGetsAnEmptyPage()
    {
        var executor = new SpExecutor(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DefaultConnection"] = TestDatabase.ConnectionString,
        }).Build(), NullLogger<SpExecutor>.Instance);
        var unknownUser = new Mock<ICurrentUser>();
        unknownUser.Setup(u => u.UserId).Returns(Guid.NewGuid());
        var service = new TaLogsReadService(executor, unknownUser.Object);

        var page = await service.GetLogsAsync(new TaAttendanceLogQuery
        {
            LegalEntityId = Guid.NewGuid(), EmployeeId = Guid.NewGuid(), FromDate = new DateOnly(2099, 6, 1), ToDate = new DateOnly(2099, 6, 30),
            Source = " Manual ", Status = "Active", IsOutOfZone = false, SortBy = "EmployeeName", SortOrder = "DESC", PageNumber = 2, PageSize = 10
        });

        page.Items.Should().BeEmpty();
        page.TotalItems.Should().Be(0);
        page.Page.Should().Be(2);
        page.PageSize.Should().Be(10);
    }
}
