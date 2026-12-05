using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Regression test — migration 20261130_0084_AdmissionListScopeAndPartyPagedScope.sql.
///  - sp_Admission_Application_GetPagedList chỉ lọc theo LegalEntity (gom ScopeLegalEntityId của MỌI membership,
///    không kiểm tra ScopeType / Identity_Users.IsActive) -> user scope BU/Branch thấy nhầm hoặc không thấy,
///    user inactive vẫn lấy được danh sách; lệch với GetDetailById (0083).
///  - sp_Party_GetPaged chỉ hỗ trợ scope Global/LegalEntity -> user scope BU/Branch không thấy học viên nào.
/// Dữ liệu thử tạo trong một giao dịch và rollback cuối test. Không kết nối được SQL Server -> SKIPPED.
/// </summary>
[Collection("SqlServer")]
public class AdmissionListAndPartyPagedScopeSpIntegrationTests
{
    private sealed record Seed(
        Guid LeA, Guid BuA1, Guid BrA1, Guid BrA2,
        Guid PartyBr1, Guid PartyBr2, Guid AppBr1, Guid AppBr2,
        Guid UserLeA, Guid UserBuA1, Guid UserBrA1, Guid UserBrA2Wrong, Guid UserInactiveLeA, Guid UserLeScopeTypeBuButLeOnly);

    private static readonly string[] ViewPermissions = { "admission.application.view", "party.profile.view", "student.directory.view" };

    private static Guid CreateGroup(SqlConnection c, IDbTransaction tx, string tag, string scopeType)
    {
        var groupId = Guid.NewGuid();
        c.Execute(
            @"INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType],[IsSystem],[IsActive],[CreatedAtUtc])
              VALUES (@G, UPPER(@Tag), N'Nhóm thử ' + @Tag, @Scope, 0, 1, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId],[GrantedAtUtc])
              SELECT @G, p.[Id], SYSUTCDATETIME() FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN @Codes;",
            new { G = groupId, Tag = tag, Scope = scopeType, Codes = ViewPermissions }, tx);
        return groupId;
    }

    private static Guid CreateUser(SqlConnection c, IDbTransaction tx, string tag, bool isActive = true)
    {
        var userId = Guid.NewGuid();
        c.Execute(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc])
              VALUES (@U, @Tag, @Tag + '@test.local', '', N'Người thử ' + @Tag, @Active, 0, SYSUTCDATETIME());",
            new { U = userId, Tag = tag, Active = isActive }, tx);
        return userId;
    }

    private static void AddMember(SqlConnection c, IDbTransaction tx, Guid userId, Guid groupId, Guid? le, Guid? bu, Guid? br) =>
        c.Execute(
            @"INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id],[UserId],[UserGroupId],[ScopeLegalEntityId],[ScopeBusinessUnitId],[ScopeBranchId],[AssignedAtUtc])
              VALUES (NEWID(), @U, @G, @Le, @Bu, @Br, SYSUTCDATETIME());",
            new { U = userId, G = groupId, Le = le, Bu = bu, Br = br }, tx);

    private static Guid CreateStudent(SqlConnection c, IDbTransaction tx, string code, Guid le, Guid? bu, Guid? br)
    {
        var partyId = Guid.NewGuid();
        c.Execute(
            @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code],[Status],[IsDeleted],[CreatedAtUtc]) VALUES (@P, 'Person', @Code, 'Active', 0, SYSUTCDATETIME());
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@P, N'Scope', N'Học viên');
              INSERT INTO [dbo].[Party_PartyRoles] ([PartyId],[RoleType],[LegalEntityId],[IsActive]) VALUES (@P, 'Student', @Le, 1);
              INSERT INTO [dbo].[Std_StudentProfiles] ([Id],[PartyId],[LegalEntityId],[BusinessUnitId],[BranchId],[IsDeleted],[CreatedAtUtc])
              VALUES (NEWID(), @P, @Le, @Bu, @Br, 0, SYSUTCDATETIME());",
            new { P = partyId, Code = code, Le = le, Bu = bu, Br = br }, tx);
        return partyId;
    }

    private static Guid CreateApplication(SqlConnection c, IDbTransaction tx, string code, Guid partyId, Guid le, Guid? bu, Guid? br)
    {
        var appId = Guid.NewGuid();
        c.Execute(
            @"INSERT INTO [dbo].[Adm_StudentApplications] ([Id],[ApplicationCode],[StudentPartyId],[LegalEntityId],[BusinessUnitId],[BranchId],[TargetMarket],[IntakeTerm],[ProgramName])
              VALUES (@App, @Code, @P, @Le, @Bu, @Br, N'JP', N'2027-04', N'Tiếng Nhật');",
            new { App = appId, Code = code, P = partyId, Le = le, Bu = bu, Br = br }, tx);
        return appId;
    }

    private static Seed CreateSeed(SqlConnection c, IDbTransaction tx)
    {
        var tag = $"als{Guid.NewGuid():N}"[..12];
        var leA = Guid.NewGuid();
        var buA1 = Guid.NewGuid();
        var buA2 = Guid.NewGuid();
        var brA1 = Guid.NewGuid();
        var brA2 = Guid.NewGuid();

        c.Execute(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, UPPER(@Tag) + 'A', N'Pháp nhân A ' + @Tag);
              INSERT INTO [dbo].[Org_BusinessUnits] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Bu1, @LeA, UPPER(@Tag) + 'B1', N'BU1'), (@Bu2, @LeA, UPPER(@Tag) + 'B2', N'BU2');
              INSERT INTO [dbo].[Org_Branches] ([Id],[LegalEntityId],[BusinessUnitId],[Code],[Name]) VALUES (@Br1, @LeA, @Bu1, UPPER(@Tag) + 'R1', N'CN1'), (@Br2, @LeA, @Bu2, UPPER(@Tag) + 'R2', N'CN2');",
            new { LeA = leA, Bu1 = buA1, Bu2 = buA2, Br1 = brA1, Br2 = brA2, Tag = tag }, tx);

        // Hồ sơ ở CN1 chỉ gắn BranchId (BusinessUnitId NULL) -> BU scope phải suy ra qua Org_Branches
        var partyBr1 = CreateStudent(c, tx, UpperTag(tag) + "S1", leA, null, brA1);
        var partyBr2 = CreateStudent(c, tx, UpperTag(tag) + "S2", leA, buA2, brA2);
        var appBr1 = CreateApplication(c, tx, UpperTag(tag) + "A1", partyBr1, leA, null, brA1);
        var appBr2 = CreateApplication(c, tx, UpperTag(tag) + "A2", partyBr2, leA, buA2, brA2);

        var gLe = CreateGroup(c, tx, tag + "le", "LegalEntity");
        var gBu = CreateGroup(c, tx, tag + "bu", "BusinessUnit");
        var gBr = CreateGroup(c, tx, tag + "br", "Branch");

        var userLe = CreateUser(c, tx, tag + "ul");
        AddMember(c, tx, userLe, gLe, leA, null, null);

        var userBu = CreateUser(c, tx, tag + "ub");
        AddMember(c, tx, userBu, gBu, leA, buA1, null);

        var userBr1 = CreateUser(c, tx, tag + "r1");
        AddMember(c, tx, userBr1, gBr, leA, buA1, brA1);

        // Branch scope CN2 nhưng ScopeLegalEntityId = A: logic cũ (gom LE) để lộ cả CN1
        var userBr2 = CreateUser(c, tx, tag + "r2");
        AddMember(c, tx, userBr2, gBr, leA, buA2, brA2);

        var inactive = CreateUser(c, tx, tag + "ia", isActive: false);
        AddMember(c, tx, inactive, gLe, leA, null, null);

        // Nhóm BusinessUnit gán BU2 (kèm ScopeLegalEntityId) -> chỉ được thấy dữ liệu BU2
        var userBu2 = CreateUser(c, tx, tag + "u2");
        AddMember(c, tx, userBu2, gBu, leA, buA2, null);

        return new Seed(leA, buA1, brA1, brA2, partyBr1, partyBr2, appBr1, appBr2, userLe, userBu, userBr1, userBr2, inactive, userBu2);
    }

    private static string UpperTag(string tag) => tag.ToUpperInvariant();

    private static (SqlConnection Connection, SqlTransaction Transaction) Open()
    {
        var connection = new SqlConnection(TestDatabase.ConnectionString);
        connection.Open();
        return (connection, connection.BeginTransaction());
    }

    private static (HashSet<Guid> Ids, int Total) AppList(SqlConnection c, IDbTransaction tx, Guid le, Guid? userId)
    {
        var p = new DynamicParameters(new { LegalEntityId = le, PageNumber = 1, PageSize = 100, CurrentUserId = userId });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = c.Query("sp_Admission_Application_GetPagedList", p, tx, commandType: CommandType.StoredProcedure).ToList();
        var ids = rows.Where(r => r.Id != null).Select(r => (Guid)r.Id).ToHashSet();
        return (ids, p.Get<int?>("TotalCount") ?? 0);
    }

    private static int DetailCount(SqlConnection c, IDbTransaction tx, Guid appId, Guid userId)
    {
        using var multi = c.QueryMultiple("sp_Admission_Application_GetDetailById",
            new { Id = appId, CurrentUserId = userId }, tx, commandType: CommandType.StoredProcedure);
        return multi.Read().Count();
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public void AdmissionApplicationList_ScopesByMembershipLeBuBranch_AndMatchesDetail()
    {
        var (c, tx) = Open();
        using var _c = c;
        using var _t = tx;
        var s = CreateSeed(c, tx);

        var le = AppList(c, tx, s.LeA, s.UserLeA);
        le.Ids.Should().BeEquivalentTo(new[] { s.AppBr1, s.AppBr2 });
        le.Total.Should().Be(2);

        var bu = AppList(c, tx, s.LeA, s.UserBuA1);
        bu.Ids.Should().BeEquivalentTo(new[] { s.AppBr1 }, "BU1 phủ CN1 qua Org_Branches dù hồ sơ không ghi BusinessUnitId");
        bu.Total.Should().Be(1);

        var br1 = AppList(c, tx, s.LeA, s.UserBrA1);
        br1.Ids.Should().BeEquivalentTo(new[] { s.AppBr1 });
        br1.Total.Should().Be(1);

        var br2 = AppList(c, tx, s.LeA, s.UserBrA2Wrong);
        br2.Ids.Should().BeEquivalentTo(new[] { s.AppBr2 }, "membership Branch CN2 không được thấy hồ sơ CN1");
        br2.Total.Should().Be(1, "TotalCount phải áp cùng bộ lọc scope");

        var bu2 = AppList(c, tx, s.LeA, s.UserLeScopeTypeBuButLeOnly);
        bu2.Ids.Should().BeEquivalentTo(new[] { s.AppBr2 });
        bu2.Total.Should().Be(1);

        var inactive = AppList(c, tx, s.LeA, s.UserInactiveLeA);
        inactive.Ids.Should().BeEmpty("tài khoản inactive phải fail-closed");
        inactive.Total.Should().Be(0);

        var anon = AppList(c, tx, s.LeA, null);
        anon.Ids.Should().BeEmpty();
        anon.Total.Should().Be(0);

        // Nhất quán list <-> detail: mọi dòng list trả về đều mở được detail
        foreach (var user in new[] { s.UserLeA, s.UserBuA1, s.UserBrA1, s.UserBrA2Wrong, s.UserLeScopeTypeBuButLeOnly })
        {
            foreach (var appId in AppList(c, tx, s.LeA, user).Ids)
            {
                DetailCount(c, tx, appId, user).Should().Be(1);
            }
        }

        tx.Rollback();
    }

    private static (HashSet<Guid> Ids, int Total) PartyList(SqlConnection c, IDbTransaction tx, string codePrefix, Guid? userId)
    {
        var p = new DynamicParameters(new { SearchTerm = codePrefix, PageNumber = 1, PageSize = 100, CurrentUserId = userId });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = c.Query("sp_Party_GetPaged", p, tx, commandType: CommandType.StoredProcedure).ToList();
        return (rows.Select(r => (Guid)r.Id).ToHashSet(), p.Get<int?>("TotalCount") ?? 0);
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public void PartyGetPaged_SupportsBusinessUnitAndBranchScope()
    {
        var (c, tx) = Open();
        using var _c = c;
        using var _t = tx;
        var s = CreateSeed(c, tx);
        var prefix = c.QuerySingle<string>("SELECT LEFT([Code], LEN([Code]) - 2) FROM [dbo].[Party_Parties] WHERE [Id] = @Id", new { Id = s.PartyBr1 }, tx);

        var le = PartyList(c, tx, prefix, s.UserLeA);
        le.Ids.Should().BeEquivalentTo(new[] { s.PartyBr1, s.PartyBr2 });
        le.Total.Should().Be(2);

        var bu = PartyList(c, tx, prefix, s.UserBuA1);
        bu.Ids.Should().BeEquivalentTo(new[] { s.PartyBr1 });
        bu.Total.Should().Be(1);

        var br1 = PartyList(c, tx, prefix, s.UserBrA1);
        br1.Ids.Should().BeEquivalentTo(new[] { s.PartyBr1 });
        br1.Total.Should().Be(1);

        var br2 = PartyList(c, tx, prefix, s.UserBrA2Wrong);
        br2.Ids.Should().BeEquivalentTo(new[] { s.PartyBr2 });
        br2.Total.Should().Be(1);

        PartyList(c, tx, prefix, s.UserInactiveLeA).Total.Should().Be(0);
        PartyList(c, tx, prefix, null).Total.Should().Be(0);

        tx.Rollback();
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public void StudentDirectoryGetPagedList_PartyIdsCsv_FiltersToSelectionWithinScope()
    {
        var (c, tx) = Open();
        using var _c = c;
        using var _t = tx;
        var s = CreateSeed(c, tx);

        (List<Guid> Ids, int Total, int Rows) Run(Guid userId, string csv)
        {
            var p = new DynamicParameters(new { PageNumber = 1, PageSize = 1000, SortBy = "CompletenessScore", SortOrder = "ASC", CurrentUserId = userId, PartyIdsCsv = csv });
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var rows = c.Query("sp_Student_Directory_GetPagedList", p, tx, commandType: CommandType.StoredProcedure).ToList();
            return (rows.Select(r => (Guid)r.PartyId).ToList(), p.Get<int?>("TotalCount") ?? 0, rows.Count);
        }

        var only2 = Run(s.UserLeA, s.PartyBr2.ToString());
        only2.Ids.Should().Equal(s.PartyBr2);
        only2.Total.Should().Be(1);

        var both = Run(s.UserLeA, $"{s.PartyBr1},{s.PartyBr2},not-a-guid");
        both.Ids.Should().BeEquivalentTo(new[] { s.PartyBr1, s.PartyBr2 });

        tx.Rollback();
    }
}
