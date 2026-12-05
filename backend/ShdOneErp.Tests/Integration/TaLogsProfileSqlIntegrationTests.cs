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
/// T04 — sp_Ta_Log_Profile_GetPaged (migration 20261205_0105) trên SQL Server thật: mỗi dòng một nhân viên kèm hồ sơ
/// chấm công (nếu có), phạm vi fail-closed theo pháp nhân có quyền ta.log.view, phân trang, sắp xếp theo whitelist,
/// lọc theo pháp nhân / đơn vị (gồm đơn vị con) / từ khóa.
/// Dữ liệu thử tự tạo (hai pháp nhân riêng) trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaLogsProfileSqlIntegrationTests
{
    private const string Procedure = "sp_Ta_Log_Profile_GetPaged";

    public sealed class ProfileListFactAttribute : FactAttribute
    {
        public ProfileListFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Log_Profile_GetPaged') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0105 (sp_Ta_Log_Profile_GetPaged).");
        }
    }

    private sealed record Seed(
        string Tag, Guid LeA, Guid LeB, Guid UnitParent, Guid UnitChild, Guid UnitOther,
        Guid UserViewA, Guid UserCreateOnlyA, Guid UserNoGrant, Guid UserInactiveA);

    private sealed record Page(IReadOnlyList<TaEmployeeTimeProfileRowDto> Rows, int TotalCount);

    private static async Task<Page> ListAsync(SqlConnection conn, IDbTransaction tx, Guid? userId, object? filters = null)
    {
        var p = new DynamicParameters(filters);
        p.Add("CurrentUserId", userId);
        p.Add("AsOfDate", new DateTime(2099, 6, 15));
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = (await conn.QueryAsync<TaEmployeeTimeProfileRowDto>(Procedure, p, tx, commandType: CommandType.StoredProcedure)).ToList();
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

    /// <summary>
    /// Pháp nhân A: 4 nhân viên còn hồ sơ (01 ở phòng con, 02 ở khối cha, 03 ở xưởng khác, 04 đã nghỉ và không có phân công)
    /// + 1 nhân viên đã xóa. Pháp nhân B: 1 nhân viên dùng lại mã máy của 01 (hợp lệ vì khác pháp nhân).
    /// </summary>
    private static async Task<Seed> SeedAsync(SqlConnection conn, IDbTransaction tx)
    {
        var tag = $"T4{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var seed = new Seed(tag, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            await CreateUserAsync(conn, tx, tag + "view", true),
            await CreateUserAsync(conn, tx, tag + "create", true),
            await CreateUserAsync(conn, tx, tag + "none", true),
            await CreateUserAsync(conn, tx, tag + "off", false));

        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, @Tag + 'A', N'PN A ' + @Tag), (@LeB, @Tag + 'B', N'PN B ' + @Tag);
              INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@UnitParent, @LeA, @Tag + 'P', @Tag + N'-1 Khoi');
              INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name]) VALUES (@UnitChild, @LeA, @UnitParent, @Tag + 'C', @Tag + N'-2 Phong con');
              INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@UnitOther, @LeA, @Tag + 'X', @Tag + N'-3 Xuong');",
            seed, tx);

        async Task<Guid> EmployeeAsync(string suffix, string lastName, string firstName, Guid legalEntityId, Guid? orgUnitId, string status = "Active", bool deleted = false)
        {
            var ids = new
            {
                Emp = Guid.NewGuid(), Party = Guid.NewGuid(), Employment = Guid.NewGuid(),
                Code = tag + suffix, LastName = lastName, FirstName = firstName, Le = legalEntityId, Unit = orgUnitId,
                Status = status, Deleted = deleted, Department = tag + "-4 Khong phan cong"
            };
            await conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Code);
                  INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, @FirstName, @LastName);
                  INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status],[IsDeleted])
                  VALUES (@Emp, @Code, @Party, @Le, @Department, N'Nhân viên thử', @Status, @Deleted);",
                ids, tx);
            if (orgUnitId.HasValue)
            {
                await conn.ExecuteAsync(
                    @"INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES (@Employment, @Emp, @Le, '2098-01-01', 1);
                      INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom],[OrgUnitId])
                      VALUES (@Employment, @Emp, N'Tên phòng cũ', N'Chuyên viên thử', 1, '2098-01-01', @Unit);",
                    ids, tx);
            }
            return ids.Emp;
        }

        Task ProfileAsync(Guid employeeId, Guid legalEntityId, string code, bool web = false, bool mobile = false, bool exempt = false)
            => conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Ta_EmployeeTimeProfiles] ([EmployeeId],[LegalEntityId],[AttendanceCode],[WebCheckInAllowed],[MobileCheckInAllowed],[IsAttendanceExempt])
                  VALUES (@Emp, @Le, @Code, @Web, @Mobile, @Exempt);",
                new { Emp = employeeId, Le = legalEntityId, Code = code, Web = web, Mobile = mobile, Exempt = exempt }, tx);

        var e1 = await EmployeeAsync("01", "Tran", "An", seed.LeA, seed.UnitChild);
        await EmployeeAsync("02", "Le", "Binh", seed.LeA, seed.UnitParent);
        var e3 = await EmployeeAsync("03", "Pham", "Chi", seed.LeA, seed.UnitOther);
        var e4 = await EmployeeAsync("04", "Vo", "Dung", seed.LeA, null, status: "Resigned");
        await EmployeeAsync("05", "Da", "Xoa", seed.LeA, seed.UnitOther, deleted: true);
        var b1 = await EmployeeAsync("B1", "Ngoai", "Pham Vi", seed.LeB, null);

        await ProfileAsync(e1, seed.LeA, tag + "-M1", web: true);
        await ProfileAsync(e3, seed.LeA, tag + "-M3", mobile: true, exempt: true);
        await ProfileAsync(e4, seed.LeA, tag + "-M4");
        await ProfileAsync(b1, seed.LeB, tag + "-M1");

        await GrantAsync(conn, tx, tag + "V", "ta.log.view", seed.LeA, seed.UserViewA, seed.UserInactiveA);
        await GrantAsync(conn, tx, tag + "C", "ta.log.create", seed.LeA, seed.UserCreateOnlyA);
        return seed;
    }

    private static string[] Codes(Page page, Seed seed) => page.Rows.Select(r => r.EmployeeCode[seed.Tag.Length..]).ToArray();

    [ProfileListFact]
    public async Task List_ReturnsOneRowPerEmployeeOfTheLegalEntitiesTheUserMayView_WithTheProfileWhenThereIsOne()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        var seed = await SeedAsync(conn, tx);

        var page = await ListAsync(conn, tx, seed.UserViewA);

        // Mặc định: theo tên đơn vị rồi mã nhân viên. Không có nhân viên đã xóa (05) và không có pháp nhân B (B1).
        page.TotalCount.Should().Be(4);
        Codes(page, seed).Should().Equal("02", "01", "03", "04");
        page.Rows.Should().OnlyContain(r => r.LegalEntityId == seed.LeA && r.LegalEntityName == "PN A " + seed.Tag);

        var withProfile = page.Rows[1];
        withProfile.EmployeeName.Should().Be("Tran An");
        withProfile.EmployeeStatus.Should().Be("Active");
        withProfile.OrgUnitId.Should().Be(seed.UnitChild);
        withProfile.OrgUnitName.Should().Be(seed.Tag + "-2 Phong con");
        withProfile.JobTitle.Should().Be("Chuyên viên thử");
        withProfile.ProfileId.Should().NotBeNull();
        withProfile.AttendanceCode.Should().Be(seed.Tag + "-M1");
        withProfile.WebCheckInAllowed.Should().BeTrue();
        withProfile.MobileCheckInAllowed.Should().BeFalse();
        withProfile.IsAttendanceExempt.Should().BeFalse();
        withProfile.RowVersionBase64.Should().NotBeNullOrEmpty();

        var withoutProfile = page.Rows[0];
        withoutProfile.ProfileId.Should().BeNull();
        withoutProfile.AttendanceCode.Should().BeNull();
        withoutProfile.WebCheckInAllowed.Should().BeFalse();
        withoutProfile.MobileCheckInAllowed.Should().BeFalse();
        withoutProfile.IsAttendanceExempt.Should().BeFalse();
        withoutProfile.RowVersionBase64.Should().BeNull();

        var exempt = page.Rows[2];
        exempt.MobileCheckInAllowed.Should().BeTrue();
        exempt.IsAttendanceExempt.Should().BeTrue();

        // Nhân viên đã nghỉ vẫn được liệt kê (mã máy của họ còn chiếm chỗ cho tới khi HR gỡ); không có phân công → lấy phòng ban trên hồ sơ.
        var resigned = page.Rows[3];
        resigned.EmployeeStatus.Should().Be("Resigned");
        resigned.OrgUnitId.Should().BeNull();
        resigned.OrgUnitName.Should().Be(seed.Tag + "-4 Khong phan cong");
        resigned.JobTitle.Should().Be("Nhân viên thử");

        await tx.RollbackAsync();
    }

    [ProfileListFact]
    public async Task List_IsFailClosed_NoRowsWithoutTheLogViewPermissionOnTheLegalEntity()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        var seed = await SeedAsync(conn, tx);

        var denied = new Dictionary<string, Page>
        {
            ["không có người dùng"] = await ListAsync(conn, tx, null),
            ["người dùng không tồn tại"] = await ListAsync(conn, tx, Guid.NewGuid()),
            ["không được cấp quyền nào"] = await ListAsync(conn, tx, seed.UserNoGrant),
            ["chỉ có ta.log.create, không có ta.log.view"] = await ListAsync(conn, tx, seed.UserCreateOnlyA),
            ["tài khoản đã khóa"] = await ListAsync(conn, tx, seed.UserInactiveA),
            ["lọc sang pháp nhân ngoài phạm vi"] = await ListAsync(conn, tx, seed.UserViewA, new { LegalEntityId = seed.LeB }),
            ["tìm mã nhân viên của pháp nhân ngoài phạm vi"] = await ListAsync(conn, tx, seed.UserViewA, new { SearchTerm = seed.Tag + "B1" }),
        };

        denied.Where(d => d.Value.Rows.Count != 0 || d.Value.TotalCount != 0).Select(d => d.Key).Should().BeEmpty();

        // Mã máy trùng với nhân viên ở pháp nhân B chỉ trả về nhân viên của pháp nhân A.
        var sameCode = await ListAsync(conn, tx, seed.UserViewA, new { SearchTerm = seed.Tag + "-M1" });
        Codes(sameCode, seed).Should().Equal("01");

        await tx.RollbackAsync();
    }

    [ProfileListFact]
    public async Task List_PagesAreStable_AndTheTotalCountsEveryMatch()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        var seed = await SeedAsync(conn, tx);

        var first = await ListAsync(conn, tx, seed.UserViewA, new { PageNumber = 1, PageSize = 3 });
        var second = await ListAsync(conn, tx, seed.UserViewA, new { PageNumber = 2, PageSize = 3 });
        var beyond = await ListAsync(conn, tx, seed.UserViewA, new { PageNumber = 3, PageSize = 3 });

        Codes(first, seed).Should().Equal("02", "01", "03");
        Codes(second, seed).Should().Equal("04");
        beyond.Rows.Should().BeEmpty();
        new[] { first, second, beyond }.Should().OnlyContain(p => p.TotalCount == 4);

        // Tham số trang không hợp lệ được đưa về giá trị an toàn thay vì lỗi.
        var clamped = await ListAsync(conn, tx, seed.UserViewA, new { PageNumber = 0, PageSize = 0 });
        Codes(clamped, seed).Should().Equal("02", "01", "03", "04");

        await tx.RollbackAsync();
    }

    [ProfileListFact]
    public async Task List_SortsByWhitelistedColumnsOnly()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        var seed = await SeedAsync(conn, tx);

        async Task<string[]> SortedAsync(string? sortBy, string? sortOrder)
            => Codes(await ListAsync(conn, tx, seed.UserViewA, new { SortBy = sortBy, SortOrder = sortOrder }), seed);

        (await SortedAsync("EmployeeCode", "ASC")).Should().Equal("01", "02", "03", "04");
        (await SortedAsync("EmployeeCode", "DESC")).Should().Equal("04", "03", "02", "01");
        (await SortedAsync("EmployeeName", "ASC")).Should().Equal("02", "03", "01", "04"); // Le Binh, Pham Chi, Tran An, Vo Dung
        (await SortedAsync("EmployeeName", "desc")).Should().Equal("04", "01", "03", "02");
        (await SortedAsync("OrgUnitName", "DESC")).Should().Equal("04", "03", "01", "02");
        (await SortedAsync("LegalEntityName", "ASC")).Should().Equal("02", "01", "03", "04"); // cùng pháp nhân → thứ tự mặc định
        // Chưa có mã (02) đứng đầu khi tăng dần — HR bấm sắp xếp là thấy ngay ai còn thiếu mã.
        (await SortedAsync("AttendanceCode", "ASC")).Should().Equal("02", "01", "03", "04");
        (await SortedAsync("AttendanceCode", "DESC")).Should().Equal("04", "03", "01", "02");
        // Cờ: "có" đứng trước khi giảm dần; bằng nhau thì theo thứ tự mặc định.
        (await SortedAsync("WebCheckInAllowed", "DESC")).Should().Equal("01", "02", "03", "04");
        (await SortedAsync("MobileCheckInAllowed", "DESC")).Should().Equal("03", "02", "01", "04");
        (await SortedAsync("IsAttendanceExempt", "DESC")).Should().Equal("03", "02", "01", "04");
        (await SortedAsync("IsAttendanceExempt", "ASC")).Should().Equal("02", "01", "04", "03");

        // Ngoài whitelist (kể cả chuỗi cố chèn SQL) → thứ tự mặc định, không lỗi.
        (await SortedAsync("RowVersion", "DESC")).Should().Equal("02", "01", "03", "04");
        (await SortedAsync("EmployeeCode; DROP TABLE [dbo].[Ta_EmployeeTimeProfiles]--", "ASC")).Should().Equal("02", "01", "03", "04");
        (await SortedAsync("EmployeeCode", "sideways")).Should().Equal("01", "02", "03", "04");

        await tx.RollbackAsync();
    }

    [ProfileListFact]
    public async Task List_FiltersByOrgUnitWithItsDescendants_BySearchTerm_AndByLegalEntity()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        var seed = await SeedAsync(conn, tx);

        async Task<string[]> FilteredAsync(object filters)
        {
            var page = await ListAsync(conn, tx, seed.UserViewA, filters);
            page.TotalCount.Should().Be(page.Rows.Count);
            return Codes(page, seed);
        }

        (await FilteredAsync(new { OrgUnitId = seed.UnitParent })).Should().Equal("02", "01"); // khối cha + phòng con
        (await FilteredAsync(new { OrgUnitId = seed.UnitChild })).Should().Equal("01");
        (await FilteredAsync(new { OrgUnitId = Guid.NewGuid() })).Should().BeEmpty();

        (await FilteredAsync(new { SearchTerm = seed.Tag + "03" })).Should().Equal("03");       // mã nhân viên
        (await FilteredAsync(new { SearchTerm = "  Tran An " })).Should().Equal("01");           // họ tên, bỏ khoảng trắng thừa
        (await FilteredAsync(new { SearchTerm = seed.Tag + "-M4" })).Should().Equal("04");      // mã chấm công
        (await FilteredAsync(new { SearchTerm = seed.Tag + "-M" })).Should().Equal("01", "03", "04");
        (await FilteredAsync(new { SearchTerm = "   " })).Should().HaveCount(4);                 // từ khóa rỗng = không lọc

        (await FilteredAsync(new { LegalEntityId = seed.LeA })).Should().HaveCount(4);
        (await FilteredAsync(new { LegalEntityId = seed.LeA, OrgUnitId = seed.UnitOther, SearchTerm = "Pham" })).Should().Equal("03");

        await tx.RollbackAsync();
    }

    /// <summary>
    /// Read service thật qua ISpExecutor (kết nối riêng, không thấy dữ liệu trong transaction của test): tên tham số
    /// phải khớp chữ ký của procedure, và người dùng không tồn tại không nhận dòng nào.
    /// </summary>
    [ProfileListFact]
    public async Task ReadService_CallsTheProcedure_AndAnUnknownUserGetsAnEmptyPage()
    {
        var executor = new SpExecutor(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DefaultConnection"] = TestDatabase.ConnectionString,
        }).Build(), NullLogger<SpExecutor>.Instance);
        var unknownUser = new Mock<ICurrentUser>();
        unknownUser.Setup(u => u.UserId).Returns(Guid.NewGuid());
        var service = new TaLogsReadService(executor, unknownUser.Object);

        var page = await service.GetProfilesAsync(new TaEmployeeTimeProfileQuery
        {
            LegalEntityId = Guid.NewGuid(), OrgUnitId = Guid.NewGuid(), SearchTerm = " x ", SortBy = "EmployeeName", SortOrder = "DESC", PageNumber = 2, PageSize = 10
        });

        page.Items.Should().BeEmpty();
        page.TotalItems.Should().Be(0);
        page.Page.Should().Be(2);
        page.PageSize.Should().Be(10);
    }
}
