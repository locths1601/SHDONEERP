using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T26 — các stored procedure sổ nghỉ bù (migration 20261205_0162) trên SQL Server thật: tổng theo nhân viên (phát sinh / đã dùng /
/// điều chỉnh / số dư / giữ chỗ / dùng được), phần còn lại theo thứ tự hết hạn trước dùng trước, cờ sắp hết hạn / quá hạn (chỉ cảnh
/// báo — TA-DEC-02), phạm vi fail-closed theo quyền ta.leave_balance.view tại pháp nhân, "sổ của tôi" chỉ trả sổ của chính người gọi.
/// Dữ liệu thử tự tạo trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaCompOffLedgerReadSqlIntegrationTests
{
    public sealed class CompOffFactAttribute : FactAttribute
    {
        public CompOffFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_CompOffBalance_GetPaged') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0162 (sp_Ta_CompOffBalance_GetPaged).");
        }
    }

    /// <summary>"Hôm nay" của mọi lần gọi; cảnh báo 30 ngày → sắp hết hạn = hạn trong 15/06 … 15/07/2099.</summary>
    private static readonly DateTime AsOf = new(2099, 6, 15);

    private sealed record Seed(string Tag, Guid LeA, Guid LeB, Guid Emp1, Guid Emp2, Guid EmpB,
        Guid UserViewA, Guid UserEditOnlyA, Guid UserNoGrant, Guid UserEmp1, Guid UserEmp2, Guid UserNoEmployee,
        Guid Earned135, Guid Earned40, Guid Earned200, Guid Earned300, Guid PostedLeave);

    private sealed record Ledger(TaCompOffBalanceRowDto? Summary, IReadOnlyList<TaCompOffEntryDto> Entries);

    private static async Task<(List<TaCompOffBalanceRowDto> Rows, int Total)> ListAsync(SqlConnection conn, IDbTransaction tx, Guid? userId, object? filters = null)
    {
        var p = new DynamicParameters(filters);
        p.Add("CurrentUserId", userId);
        p.Add("AsOfDate", AsOf);
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = (await conn.QueryAsync<TaCompOffBalanceRowDto>("sp_Ta_CompOffBalance_GetPaged", p, tx, commandType: CommandType.StoredProcedure)).ToList();
        return (rows, p.Get<int>("TotalCount"));
    }

    private static async Task<Ledger> ReadLedgerAsync(SqlConnection conn, IDbTransaction tx, string procedure, object args)
    {
        using var grid = await conn.QueryMultipleAsync(procedure, args, tx, commandType: CommandType.StoredProcedure);
        var summary = (await grid.ReadAsync<TaCompOffBalanceRowDto>()).SingleOrDefault();
        var entries = (await grid.ReadAsync<TaCompOffEntryDto>()).ToList();
        return new Ledger(summary, entries);
    }

    private static Task<Ledger> LedgerAsync(SqlConnection conn, IDbTransaction tx, Guid? userId, Guid employeeId)
        => ReadLedgerAsync(conn, tx, "sp_Ta_CompOffLedger_GetList", new { CurrentUserId = userId, EmployeeId = employeeId, AsOfDate = AsOf });

    private static Task<Ledger> MineAsync(SqlConnection conn, IDbTransaction tx, Guid? userId)
        => ReadLedgerAsync(conn, tx, "sp_Ta_CompOffLedger_GetMine", new { CurrentUserId = userId, AsOfDate = AsOf });

    private static async Task<Guid> CreateUserAsync(SqlConnection conn, IDbTransaction tx, string name)
    {
        var userId = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc])
              VALUES (@U, @Name, @Name + '@test.local', '', N'Người thử ' + @Name, 1, 0, SYSUTCDATETIME());",
            new { U = userId, Name = name }, tx);
        return userId;
    }

    private static async Task GrantAsync(SqlConnection conn, IDbTransaction tx, string groupCode, string permissionCode, Guid legalEntityId, Guid userId)
    {
        var groupId = Guid.NewGuid();
        var granted = await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType],[IsSystem],[IsActive],[CreatedAtUtc])
              VALUES (@G, @Code, N'Nhóm thử ' + @Code, 'LegalEntity', 0, 1, SYSUTCDATETIME());
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId],[GrantedAtUtc])
              SELECT @G, p.[Id], SYSUTCDATETIME() FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = @Permission;
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([Id],[UserId],[UserGroupId],[ScopeLegalEntityId],[AssignedAtUtc])
              VALUES (NEWID(), @U, @G, @Le, SYSUTCDATETIME());",
            new { G = groupId, Code = groupCode, Permission = permissionCode, U = userId, Le = legalEntityId }, tx);
        granted.Should().Be(3, $"mã quyền {permissionCode} phải có sẵn (migration 0099)");
    }

    /// <summary>
    /// Pháp nhân A — nhân viên 01: OT +135 (hạn 05/04), +40 (hạn 01/05), +200 (hạn 01/07), +300 (không hạn); dùng nghỉ bù −100 (đơn L1 đã
    /// duyệt, đã vào sổ); điều chỉnh −50. Tổng trừ 150 ăn hết 135 rồi 15 của dòng 40 → còn 25 (quá hạn), 200 (sắp hết hạn), 300.
    /// Đơn nghỉ bù: chờ duyệt 60 phút + đã duyệt chưa vào sổ 30 phút = giữ chỗ 90; nháp / từ chối không tính.
    /// Nhân viên 02 (A): một dòng +60 không hạn. Pháp nhân B — nhân viên B1: +500.
    /// </summary>
    private static async Task<Seed> SeedAsync(SqlConnection conn, IDbTransaction tx)
    {
        var tag = $"T26{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var seed = new Seed(tag, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            await CreateUserAsync(conn, tx, tag + "view"), await CreateUserAsync(conn, tx, tag + "edit"), await CreateUserAsync(conn, tx, tag + "none"),
            await CreateUserAsync(conn, tx, tag + "emp1"), await CreateUserAsync(conn, tx, tag + "emp2"), await CreateUserAsync(conn, tx, tag + "noemp"),
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        var compOffType = Guid.NewGuid();

        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, @Tag + 'A', N'PN A ' + @Tag), (@LeB, @Tag + 'B', N'PN B ' + @Tag);",
            seed, tx);
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_LeaveTypes] ([Id],[LegalEntityId],[Code],[Name],[PayType],[DebitsCompOff],[AllowHour]) VALUES (@Type, @Le, @Code, N'Nghỉ bù thử', N'Paid', 1, 1);",
            new { Type = compOffType, Le = seed.LeA, Code = tag + "NB" }, tx);

        async Task EmployeeAsync(Guid id, string suffix, Guid legalEntityId, Guid? userId)
            => await conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Code);
                  INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, N'Thử', N'NV ' + @Code);
                  INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[UserId],[LegalEntityId],[Department],[JobTitle],[Status],[IsDeleted])
                  VALUES (@Emp, @Code, @Party, @User, @Le, N'Phòng thử', N'Nhân viên thử', 'Active', 0);",
                new { Emp = id, Party = Guid.NewGuid(), Code = tag + suffix, User = userId, Le = legalEntityId }, tx);
        await EmployeeAsync(seed.Emp1, "01", seed.LeA, seed.UserEmp1);
        await EmployeeAsync(seed.Emp2, "02", seed.LeA, seed.UserEmp2);
        await EmployeeAsync(seed.EmpB, "B1", seed.LeB, null);

        Task LedgerRowAsync(Guid id, Guid employeeId, Guid legalEntityId, string entryDate, int minutes, string sourceType, Guid? sourceId, string? expireDate, string? note = null)
            => conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Ta_CompOffLedger] ([Id],[EmployeeId],[LegalEntityId],[EntryDate],[Minutes],[SourceType],[SourceId],[ExpireDate],[Note])
                  VALUES (@Id, @Emp, @Le, @EntryDate, @Minutes, @SourceType, @SourceId, @ExpireDate, @Note);",
                new { Id = id, Emp = employeeId, Le = legalEntityId, EntryDate = entryDate, Minutes = minutes, SourceType = sourceType, SourceId = sourceId, ExpireDate = expireDate, Note = note }, tx);
        await LedgerRowAsync(seed.Earned135, seed.Emp1, seed.LeA, "2099-01-05", 135, "Ot", Guid.NewGuid(), "2099-04-05");
        await LedgerRowAsync(seed.Earned40, seed.Emp1, seed.LeA, "2099-02-01", 40, "Ot", Guid.NewGuid(), "2099-05-01");
        await LedgerRowAsync(seed.Earned200, seed.Emp1, seed.LeA, "2099-04-01", 200, "Ot", Guid.NewGuid(), "2099-07-01");
        await LedgerRowAsync(seed.Earned300, seed.Emp1, seed.LeA, "2099-05-01", 300, "Ot", Guid.NewGuid(), null);
        await LedgerRowAsync(Guid.NewGuid(), seed.Emp1, seed.LeA, "2099-02-02", -100, "LeaveUse", seed.PostedLeave, null);
        await LedgerRowAsync(Guid.NewGuid(), seed.Emp1, seed.LeA, "2099-03-01", -50, "Adjust", null, null, "Thu hồi phần ghi nhầm");
        await LedgerRowAsync(Guid.NewGuid(), seed.Emp2, seed.LeA, "2099-06-01", 60, "Ot", Guid.NewGuid(), null);
        await LedgerRowAsync(Guid.NewGuid(), seed.EmpB, seed.LeB, "2099-06-01", 500, "Ot", Guid.NewGuid(), null);

        Task LeaveAsync(Guid id, string status, string date, int minutes)
            => conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Ta_LeaveRequests] ([Id],[EmployeeId],[LegalEntityId],[LeaveTypeId],[FromDate],[ToDate],[TotalMinutes],[TotalDays],[Status])
                  VALUES (@Id, @Emp, @Le, @Type, @Date, @Date, @Minutes, 0.2, @Status);
                  INSERT INTO [dbo].[Ta_LeaveRequestIntervals] ([LeaveRequestId],[WorkDate],[Unit],[StartAt],[EndAt],[Minutes])
                  VALUES (@Id, @Date, N'Hour', DATEADD(HOUR, 8, CAST(@Date AS DATETIME2)), DATEADD(MINUTE, @Minutes, DATEADD(HOUR, 8, CAST(@Date AS DATETIME2))), @Minutes);",
                new { Id = id, Emp = seed.Emp1, Le = seed.LeA, Type = compOffType, Date = date, Minutes = minutes, Status = status }, tx);
        await LeaveAsync(seed.PostedLeave, "Approved", "2099-02-02", 100);   // đã vào sổ (−100 ở trên)
        await LeaveAsync(Guid.NewGuid(), "Approved", "2099-06-10", 30);      // đã duyệt, tính công chưa chạy → giữ chỗ
        await LeaveAsync(Guid.NewGuid(), "Submitted", "2099-06-20", 60);     // chờ duyệt → giữ chỗ
        await LeaveAsync(Guid.NewGuid(), "Draft", "2099-06-21", 480);        // không tính
        await LeaveAsync(Guid.NewGuid(), "Rejected", "2099-06-22", 480);     // không tính

        await GrantAsync(conn, tx, tag + "V", "ta.leave_balance.view", seed.LeA, seed.UserViewA);
        await GrantAsync(conn, tx, tag + "E", "ta.leave_balance.edit", seed.LeA, seed.UserEditOnlyA);
        return seed;
    }

    [CompOffFact]
    public async Task Summary_AddsUpTheLedger_ReservesPendingLeave_AndFlagsWhatIsAboutToExpire()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = await conn.BeginTransactionAsync();
        var s = await SeedAsync(conn, (SqlTransaction)tx);

        var ledger = await LedgerAsync(conn, tx, s.UserViewA, s.Emp1);

        var sum = ledger.Summary!;
        (sum.EarnedMinutes, sum.UsedMinutes, sum.AdjustedMinutes, sum.BalanceMinutes, sum.PendingMinutes, sum.AvailableMinutes)
            .Should().Be((675, 100, -50, 525, 90, 435));
        (sum.ExpiringSoonMinutes, sum.ExpiredMinutes, sum.NextExpireDate).Should().Be((200, 25, (DateTime?)new DateTime(2099, 7, 1)));

        ledger.Entries.Should().HaveCount(6);
        var byId = ledger.Entries.ToDictionary(e => e.Id);
        (byId[s.Earned135].RemainingMinutes, byId[s.Earned135].ExpiryState).Should().Be((0, (string?)null), "đã dùng hết nên không cảnh báo");
        (byId[s.Earned40].RemainingMinutes, byId[s.Earned40].ExpiryState).Should().Be((25, "Expired"));
        (byId[s.Earned200].RemainingMinutes, byId[s.Earned200].ExpiryState).Should().Be((200, "ExpiringSoon"));
        (byId[s.Earned300].RemainingMinutes, byId[s.Earned300].ExpiryState).Should().Be((300, (string?)null));
        ledger.Entries.Single(e => e.SourceType == "LeaveUse").LeaveTypeName.Should().Be("Nghỉ bù thử");
        ledger.Entries.Single(e => e.SourceType == "Adjust").Note.Should().Be("Thu hồi phần ghi nhầm");
        ledger.Entries.Select(e => e.EntryDate).Should().BeInDescendingOrder();
    }

    [CompOffFact]
    public async Task List_IsScopedToTheLegalEntitiesTheUserMayView_AndEditAloneShowsNothing()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = await conn.BeginTransactionAsync();
        var s = await SeedAsync(conn, (SqlTransaction)tx);

        var (rows, total) = await ListAsync(conn, tx, s.UserViewA, new { LegalEntityId = (Guid?)null, SearchTerm = s.Tag });
        rows.Select(r => r.EmployeeId).Should().BeEquivalentTo(new[] { s.Emp1, s.Emp2 });
        total.Should().Be(2);

        (await ListAsync(conn, tx, s.UserViewA, new { LegalEntityId = s.LeB })).Rows.Should().BeEmpty();
        (await ListAsync(conn, tx, s.UserEditOnlyA, new { SearchTerm = s.Tag })).Rows.Should().BeEmpty("quyền điều chỉnh không gồm quyền xem");
        (await ListAsync(conn, tx, s.UserNoGrant, new { SearchTerm = s.Tag })).Rows.Should().BeEmpty();
        (await ListAsync(conn, tx, null, new { SearchTerm = s.Tag })).Rows.Should().BeEmpty();

        var expiring = await ListAsync(conn, tx, s.UserViewA, new { SearchTerm = s.Tag, ExpiringOnly = true });
        expiring.Rows.Select(r => r.EmployeeId).Should().Equal(s.Emp1);

        var sorted = await ListAsync(conn, tx, s.UserViewA, new { SearchTerm = s.Tag, SortBy = "AvailableMinutes", SortOrder = "DESC" });
        sorted.Rows.Select(r => r.AvailableMinutes).Should().Equal(435, 60);
    }

    [CompOffFact]
    public async Task OneEmployeesLedger_OutsideTheViewScope_ReturnsNothingAtAll()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = await conn.BeginTransactionAsync();
        var s = await SeedAsync(conn, (SqlTransaction)tx);

        foreach (var (user, employee) in new[] { (s.UserViewA, s.EmpB), (s.UserEditOnlyA, s.Emp1), (s.UserNoGrant, s.Emp1) })
        {
            var ledger = await LedgerAsync(conn, tx, user, employee);
            ledger.Summary.Should().BeNull();
            ledger.Entries.Should().BeEmpty();
        }
        var nobody = await LedgerAsync(conn, tx, null, s.Emp1);
        (nobody.Summary, nobody.Entries.Count).Should().Be(((TaCompOffBalanceRowDto?)null, 0));
    }

    [CompOffFact]
    public async Task Mine_ReturnsOnlyTheSignedInEmployeesOwnLedger()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        await using var tx = await conn.BeginTransactionAsync();
        var s = await SeedAsync(conn, (SqlTransaction)tx);

        var mine = await MineAsync(conn, tx, s.UserEmp1);
        mine.Summary!.EmployeeId.Should().Be(s.Emp1);
        mine.Summary.AvailableMinutes.Should().Be(435);
        mine.Entries.Should().HaveCount(6).And.OnlyContain(e => e.EmployeeId == s.Emp1 && e.CreatedByUserId == null);

        var colleague = await MineAsync(conn, tx, s.UserEmp2);
        colleague.Summary!.EmployeeId.Should().Be(s.Emp2);
        colleague.Entries.Should().ContainSingle().Which.Minutes.Should().Be(60);

        (await MineAsync(conn, tx, s.UserNoEmployee)).Summary.Should().BeNull();
        (await MineAsync(conn, tx, null)).Entries.Should().BeEmpty();
    }
}
