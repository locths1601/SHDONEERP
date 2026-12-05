using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Regression test bảo mật P0 (audit BE-SEC-1/2/3) — migration 20261130_0083_AdmissionScopeAndStudentPiiHardening.sql.
///  - BE-SEC-1: SP đọc hồ sơ du học / checklist chỉ kiểm tra @CurrentUserId IS NULL -> IDOR chéo pháp nhân.
///  - BE-SEC-2: sp_Party_Student_GetDetailById trả CCCD / SĐT / thân nhân không kiểm tra scope, không mask.
///  - BE-SEC-3: @HasPiiAccess = 1 nếu có party.pii.view ở BẤT KỲ nhóm nào (không gắn scope của dòng).
/// Dữ liệu thử tạo trong một giao dịch và rollback cuối test. Không kết nối được SQL Server -> SKIPPED.
/// </summary>
[Collection("SqlServer")]
public class AdmissionScopeSpIntegrationTests
{
    private const string RawPhone = "0912345678";
    private const string RawEmail = "student.scope@test.local";
    private const string RawPassport = "B12345678";
    private const string RawRelativeNationalId = "079123456789";

    private sealed record Seed(
        Guid LeA, Guid LeB, Guid PartyId, Guid ApplicationId, Guid ChecklistItemId,
        Guid UserFullA, Guid UserNoPiiA, Guid UserCrossB, Guid UserInactiveA);

    private static readonly string[] ViewPermissions =
    {
        "admission.application.view", "admission.dossier.view", "party.profile.view", "student.directory.view"
    };

    private static Guid CreateGroup(SqlConnection c, IDbTransaction tx, string tag, IEnumerable<string> permissionCodes)
    {
        var groupId = Guid.NewGuid();
        c.Execute(
            @"INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType],[IsSystem],[IsActive],[CreatedAtUtc])
              VALUES (@G, UPPER(@Tag), N'Nhóm thử ' + @Tag, 'LegalEntity', 0, 1, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId],[GrantedAtUtc])
              SELECT @G, p.[Id], SYSUTCDATETIME() FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN @Codes;",
            new { G = groupId, Tag = tag, Codes = permissionCodes.ToArray() }, tx);
        return groupId;
    }

    private static Guid CreateUser(SqlConnection c, IDbTransaction tx, string tag, bool isActive)
    {
        var userId = Guid.NewGuid();
        c.Execute(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc])
              VALUES (@U, @Tag, @Tag + '@test.local', '', N'Người thử ' + @Tag, @Active, 0, SYSUTCDATETIME());",
            new { U = userId, Tag = tag, Active = isActive }, tx);
        return userId;
    }

    private static void AddMember(SqlConnection c, IDbTransaction tx, Guid userId, Guid groupId, Guid legalEntityId) =>
        c.Execute(
            @"INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id],[UserId],[UserGroupId],[ScopeLegalEntityId],[AssignedAtUtc])
              VALUES (NEWID(), @U, @G, @Le, SYSUTCDATETIME());",
            new { U = userId, G = groupId, Le = legalEntityId }, tx);

    private static Seed CreateSeed(SqlConnection c, IDbTransaction tx)
    {
        var tag = $"asc{Guid.NewGuid():N}"[..12];
        var leA = Guid.NewGuid();
        var leB = Guid.NewGuid();
        var partyId = Guid.NewGuid();
        var applicationId = Guid.NewGuid();
        var checklistItemId = Guid.NewGuid();

        c.Execute(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, UPPER(@Tag) + 'A', N'Pháp nhân A ' + @Tag), (@LeB, UPPER(@Tag) + 'B', N'Pháp nhân B ' + @Tag);
              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code],[Status],[IsDeleted],[CreatedAtUtc]) VALUES (@P, 'Person', UPPER(@Tag), 'Active', 0, SYSUTCDATETIME());
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@P, N'Scope', N'Học viên');
              INSERT INTO [dbo].[Party_PartyRoles] ([PartyId],[RoleType],[LegalEntityId],[IsActive]) VALUES (@P, 'Student', @LeA, 1);
              INSERT INTO [dbo].[Std_StudentProfiles] ([Id],[PartyId],[LegalEntityId],[IsDeleted],[CreatedAtUtc]) VALUES (NEWID(), @P, @LeA, 0, SYSUTCDATETIME());
              INSERT INTO [dbo].[Party_PartyContactMethods] ([PartyId],[ContactType],[Value],[IsPrimary]) VALUES (@P, 'Phone', @Phone, 1), (@P, 'Email', @Email, 1);
              INSERT INTO [dbo].[Party_PartyIdentifications] ([PartyId],[IdentificationType],[IdentificationNumber]) VALUES (@P, 'PASSPORT', @Passport);
              INSERT INTO [dbo].[Party_PartyRelationships] ([FromPartyId],[RelationshipType],[RelatedPersonName],[PhoneNumber],[NationalId],[IsActive])
              VALUES (@P, 'Father', N'Cha thử', @Phone, @RelId, 1);
              INSERT INTO [dbo].[Adm_StudentApplications] ([Id],[ApplicationCode],[StudentPartyId],[LegalEntityId],[TargetMarket],[IntakeTerm],[ProgramName])
              VALUES (@App, UPPER(@Tag), @P, @LeA, N'JP', N'2027-04', N'Tiếng Nhật');
              INSERT INTO [dbo].[Adm_ChecklistItems] ([Id],[StudentApplicationId],[ItemCode],[ItemName]) VALUES (@Item, @App, 'PASSPORT', N'Hộ chiếu');",
            new
            {
                LeA = leA, LeB = leB, Tag = tag, P = partyId, App = applicationId, Item = checklistItemId,
                Phone = RawPhone, Email = RawEmail, Passport = RawPassport, RelId = RawRelativeNationalId
            }, tx);

        var groupViewPii = CreateGroup(c, tx, tag + "vp", ViewPermissions.Append("party.pii.view"));
        var groupView = CreateGroup(c, tx, tag + "v", ViewPermissions);
        var groupPiiOnly = CreateGroup(c, tx, tag + "p", new[] { "party.pii.view" });

        // Đủ quyền + PII tại pháp nhân A
        var fullA = CreateUser(c, tx, tag + "fa", true);
        AddMember(c, tx, fullA, groupViewPii, leA);

        // Xem tại A nhưng party.pii.view chỉ ở pháp nhân B (BE-SEC-3: không được bỏ mask dòng của A)
        var noPiiA = CreateUser(c, tx, tag + "na", true);
        AddMember(c, tx, noPiiA, groupView, leA);
        AddMember(c, tx, noPiiA, groupPiiOnly, leB);

        // Đủ quyền + PII nhưng chỉ ở pháp nhân B (BE-SEC-1/2: không được đọc dữ liệu của A)
        var crossB = CreateUser(c, tx, tag + "cb", true);
        AddMember(c, tx, crossB, groupViewPii, leB);

        // Membership đúng scope nhưng tài khoản bị vô hiệu hoá
        var inactiveA = CreateUser(c, tx, tag + "ia", false);
        AddMember(c, tx, inactiveA, groupViewPii, leA);

        return new Seed(leA, leB, partyId, applicationId, checklistItemId, fullA, noPiiA, crossB, inactiveA);
    }

    private static (SqlConnection Connection, SqlTransaction Transaction) Open()
    {
        var connection = new SqlConnection(TestDatabase.ConnectionString);
        connection.Open();
        return (connection, connection.BeginTransaction());
    }

    private static int CountApplicationDetail(SqlConnection c, IDbTransaction tx, Guid applicationId, Guid? userId)
    {
        using var multi = c.QueryMultiple("sp_Admission_Application_GetDetailById",
            new { Id = applicationId, CurrentUserId = userId }, tx, commandType: CommandType.StoredProcedure);
        var header = multi.Read().Count();
        var items = multi.Read().Count();
        var links = multi.Read().Count();
        if (header == 0)
        {
            items.Should().Be(0, "không có quyền thì checklist cũng phải rỗng");
            links.Should().Be(0);
        }
        return header;
    }

    private static int CountChecklistByApplication(SqlConnection c, IDbTransaction tx, Guid applicationId, Guid? userId)
    {
        using var multi = c.QueryMultiple("sp_Admission_Checklist_GetByApplicationId",
            new { ApplicationId = applicationId, CurrentUserId = userId }, tx, commandType: CommandType.StoredProcedure);
        var items = multi.Read().Count();
        multi.Read().Count(); // result set 2 (document links) phải tồn tại kể cả khi bị chặn
        return items;
    }

    private static int CountChecklistItem(SqlConnection c, IDbTransaction tx, Guid itemId, Guid? userId)
    {
        using var multi = c.QueryMultiple("sp_Admission_Checklist_GetById",
            new { Id = itemId, CurrentUserId = userId }, tx, commandType: CommandType.StoredProcedure);
        var items = multi.Read().Count();
        multi.Read().Count();
        return items;
    }

    private static int CountByStudentParty(SqlConnection c, IDbTransaction tx, Guid partyId, Guid? userId) =>
        c.Query("sp_Admission_Application_GetByStudentPartyId",
            new { StudentPartyId = partyId, CurrentUserId = userId }, tx, commandType: CommandType.StoredProcedure).Count();

    [HrActionSqlIntegrationTests.DatabaseFact]
    public void AdmissionReadSps_EnforceMembershipScope_FailClosed()
    {
        var (c, tx) = Open();
        using var _c = c;
        using var _t = tx;
        var s = CreateSeed(c, tx);

        // Cùng pháp nhân -> thấy
        CountApplicationDetail(c, tx, s.ApplicationId, s.UserFullA).Should().Be(1);
        CountChecklistByApplication(c, tx, s.ApplicationId, s.UserFullA).Should().Be(1);
        CountChecklistItem(c, tx, s.ChecklistItemId, s.UserFullA).Should().Be(1);
        CountByStudentParty(c, tx, s.PartyId, s.UserFullA).Should().Be(1);

        // Khác pháp nhân -> rỗng (IDOR)
        CountApplicationDetail(c, tx, s.ApplicationId, s.UserCrossB).Should().Be(0);
        CountChecklistByApplication(c, tx, s.ApplicationId, s.UserCrossB).Should().Be(0);
        CountChecklistItem(c, tx, s.ChecklistItemId, s.UserCrossB).Should().Be(0);
        CountByStudentParty(c, tx, s.PartyId, s.UserCrossB).Should().Be(0);

        // User inactive / NULL -> rỗng
        CountApplicationDetail(c, tx, s.ApplicationId, s.UserInactiveA).Should().Be(0);
        CountChecklistByApplication(c, tx, s.ApplicationId, s.UserInactiveA).Should().Be(0);
        CountByStudentParty(c, tx, s.PartyId, s.UserInactiveA).Should().Be(0);
        CountApplicationDetail(c, tx, s.ApplicationId, null).Should().Be(0);
        CountChecklistByApplication(c, tx, s.ApplicationId, null).Should().Be(0);
        CountChecklistItem(c, tx, s.ChecklistItemId, null).Should().Be(0);
        CountByStudentParty(c, tx, s.PartyId, null).Should().Be(0);

        tx.Rollback();
    }

    private sealed record StudentDetail(dynamic? Header, List<dynamic> Contacts, List<dynamic> Ids, List<dynamic> Relatives);

    private static StudentDetail ReadStudentDetail(SqlConnection c, IDbTransaction tx, Guid partyId, Guid? userId)
    {
        using var multi = c.QueryMultiple("sp_Party_Student_GetDetailById",
            new { Id = partyId, CurrentUserId = userId }, tx, commandType: CommandType.StoredProcedure);
        var header = multi.Read().FirstOrDefault();
        if (header == null) return new StudentDetail(null, new(), new(), new());
        multi.Read(); // roles
        var contacts = multi.Read().ToList();
        var ids = multi.Read().ToList();
        var relatives = multi.Read().ToList();
        return new StudentDetail(header, contacts, ids, relatives);
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public void PartyStudentDetail_ScopesRowAndMasksPiiOutsidePiiScope()
    {
        var (c, tx) = Open();
        using var _c = c;
        using var _t = tx;
        var s = CreateSeed(c, tx);

        // Cùng pháp nhân + có PII -> dữ liệu thô
        var full = ReadStudentDetail(c, tx, s.PartyId, s.UserFullA);
        ((object?)full.Header).Should().NotBeNull();
        full.Contacts.Select(x => (string)x.Value).Should().Contain(new[] { RawPhone, RawEmail });
        ((string)full.Ids.Single().IdNumber).Should().Be(RawPassport);
        ((string)full.Relatives.Single().NationalId).Should().Be(RawRelativeNationalId);

        // Khác pháp nhân -> không thấy hồ sơ
        ((object?)ReadStudentDetail(c, tx, s.PartyId, s.UserCrossB).Header).Should().BeNull();
        ((object?)ReadStudentDetail(c, tx, s.PartyId, s.UserInactiveA).Header).Should().BeNull();
        ((object?)ReadStudentDetail(c, tx, s.PartyId, null).Header).Should().BeNull();

        // Xem được tại A nhưng party.pii.view chỉ ở B -> mask
        var masked = ReadStudentDetail(c, tx, s.PartyId, s.UserNoPiiA);
        ((object?)masked.Header).Should().NotBeNull();
        masked.Contacts.Select(x => (string)x.Value).Should().BeEquivalentTo(new[] { "091***678", "st***@test.local" });
        ((string)masked.Ids.Single().IdNumber).Should().Be("***5678");
        ((string)masked.Relatives.Single().PhoneNumber).Should().Be("091***678");
        ((string)masked.Relatives.Single().NationalId).Should().Be("***6789");

        tx.Rollback();
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public void StudentDirectory_PiiAccessIsBoundToRowScope()
    {
        var (c, tx) = Open();
        using var _c = c;
        using var _t = tx;
        var s = CreateSeed(c, tx);

        dynamic? GetByPartyId(Guid userId)
        {
            var p = new DynamicParameters(new { PartyId = s.PartyId, CurrentUserId = userId });
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            return c.Query("sp_Student_Directory_GetByPartyId", p, tx, commandType: CommandType.StoredProcedure).FirstOrDefault();
        }

        var full = GetByPartyId(s.UserFullA);
        ((object?)full).Should().NotBeNull();
        ((string)full!.PrimaryPhone).Should().Be(RawPhone);
        ((string)full.PassportNumber).Should().Be(RawPassport);

        var masked = GetByPartyId(s.UserNoPiiA);
        ((object?)masked).Should().NotBeNull();
        ((string)masked!.PrimaryPhone).Should().Be("091***678");
        ((string)masked.PrimaryEmail).Should().Be("st***@test.local");
        ((string)masked.PassportNumber).Should().Be("***");

        ((object?)GetByPartyId(s.UserCrossB)).Should().BeNull();

        // Tìm theo SĐT thô không được làm "oracle" cho dòng ngoài scope PII
        int SearchByPhone(Guid userId)
        {
            var p = new DynamicParameters(new { SearchTerm = RawPhone, LegalEntityId = s.LeA, PageNumber = 1, PageSize = 10, CurrentUserId = userId });
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            c.Query("sp_Student_Directory_GetPagedList", p, tx, commandType: CommandType.StoredProcedure).ToList();
            return p.Get<int?>("TotalCount") ?? 0;
        }

        SearchByPhone(s.UserFullA).Should().Be(1);
        SearchByPhone(s.UserNoPiiA).Should().Be(0);

        // Directory export: số hộ chiếu bị mask ngoài scope PII
        var exportMasked = c.Query("sp_Student_Directory_Export",
            new { PartyIdsCsv = s.PartyId.ToString(), CurrentUserId = s.UserNoPiiA }, tx, commandType: CommandType.StoredProcedure).ToList();
        exportMasked.Should().ContainSingle();
        ((string)exportMasked[0].PrimaryPhone).Should().Be("091***678");
        ((string)exportMasked[0].PassportNumber).Should().Be("***");

        tx.Rollback();
    }
}
