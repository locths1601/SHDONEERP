using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T21 — các stored procedure quỹ phép (migration 20261205_0123) trên SQL Server thật: số học quỹ (khai báo − đã duyệt, đơn chờ
/// duyệt giữ chỗ, chỉ loại nghỉ có trừ quỹ, đơn nháp / từ chối / hủy không tính, quỹ theo tháng, không chuyển năm), phạm vi
/// fail-closed theo pháp nhân có quyền ta.leave_balance.view, "quỹ của tôi" chỉ trả quỹ của chính người đăng nhập.
/// Dữ liệu thử tự tạo (hai pháp nhân riêng) trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaLeaveBalanceSqlIntegrationTests
{
    public sealed class LeaveBalanceFactAttribute : FactAttribute
    {
        public LeaveBalanceFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_LeaveBalance_GetPaged') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0123 (sp_Ta_LeaveBalance_GetPaged).");
        }
    }

    /// <summary>"Hôm nay" của mọi lần gọi: 15/06/2099 → quỹ theo tháng dùng được đến tháng 6.</summary>
    private static readonly DateTime AsOf = new(2099, 6, 15);

    private sealed record Seed(
        string Tag, Guid LeA, Guid LeB, Guid Unit, Guid TypeAnnual, Guid TypeUnpaid, Guid TypeB,
        Guid Emp1, Guid Emp2, Guid EmpB,
        Guid UserViewA, Guid UserEditOnlyA, Guid UserNoGrant, Guid UserInactiveA, Guid UserEmp1, Guid UserEmp2);

    private sealed record Page(IReadOnlyList<TaLeaveBalanceRowDto> Rows, int TotalCount);

    private static async Task<Page> ListAsync(SqlConnection conn, IDbTransaction tx, Guid? userId, object? filters = null, int year = 2099)
    {
        var p = new DynamicParameters(filters);
        p.Add("CurrentUserId", userId);
        p.Add("Year", year);
        p.Add("AsOfDate", AsOf);
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = (await conn.QueryAsync<TaLeaveBalanceRowDto>("sp_Ta_LeaveBalance_GetPaged", p, tx, commandType: CommandType.StoredProcedure)).ToList();
        return new Page(rows, p.Get<int>("TotalCount"));
    }

    private static async Task<List<TaLeaveBalanceRowDto>> MineAsync(SqlConnection conn, IDbTransaction tx, Guid? userId, int year = 2099)
        => (await conn.QueryAsync<TaLeaveBalanceRowDto>("sp_Ta_LeaveBalance_GetMine", new { CurrentUserId = userId, Year = year, AsOfDate = AsOf }, tx,
            commandType: CommandType.StoredProcedure)).ToList();

    private static async Task<Guid> CreateUserAsync(SqlConnection conn, IDbTransaction tx, string name, bool isActive)
    {
        var userId = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive],[MustChangePassword],[CreatedAtUtc])
              VALUES (@U, @Name, @Name + '@test.local', '', N'Người thử ' + @Name, @Active, 0, SYSUTCDATETIME());",
            new { U = userId, Name = name, Active = isActive }, tx);
        return userId;
    }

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
    /// Pháp nhân A — nhân viên 01 (có tài khoản, thuộc một đơn vị), phép năm 2099: cả năm 6 + tháng 3: 1 + tháng 9: 1 = 8 ngày;
    ///   đã duyệt 2 ngày (tháng 1) + 5 ngày (tháng 10); chờ duyệt nửa ngày + 60 phút nghỉ theo giờ (0,125 ngày);
    ///   nháp / từ chối / hủy mỗi loại 1 ngày và 3 ngày nghỉ không lương đã duyệt — đều KHÔNG tính. Quỹ 2098: 3 ngày chưa dùng.
    /// Nhân viên 02: phép năm 12 ngày, chưa nghỉ. Pháp nhân B — nhân viên B1: 5 ngày loại nghỉ riêng của B.
    /// </summary>
    private static async Task<Seed> SeedAsync(SqlConnection conn, IDbTransaction tx)
    {
        var tag = $"T21{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var seed = new Seed(tag, Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            await CreateUserAsync(conn, tx, tag + "view", true),
            await CreateUserAsync(conn, tx, tag + "edit", true),
            await CreateUserAsync(conn, tx, tag + "none", true),
            await CreateUserAsync(conn, tx, tag + "off", false),
            await CreateUserAsync(conn, tx, tag + "emp1", true),
            await CreateUserAsync(conn, tx, tag + "emp2", true));

        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@LeA, @Tag + 'A', N'PN A ' + @Tag), (@LeB, @Tag + 'B', N'PN B ' + @Tag);
              INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Unit, @LeA, @Tag + 'U', @Tag + N' Phong');
              INSERT INTO [dbo].[Ta_LeaveTypes] ([Id],[LegalEntityId],[Code],[Name],[PayType],[DeductBalance],[AllowDay],[AllowHalfDay],[AllowHour],[OrderIndex])
              VALUES (@TypeAnnual, @LeA, @Tag + 'PN', N'Phép năm thử', N'Paid', 1, 1, 1, 1, 1),
                     (@TypeUnpaid, @LeA, @Tag + 'KL', N'Không lương thử', N'Unpaid', 0, 1, 1, 1, 2),
                     (@TypeB, @LeB, @Tag + 'PB', N'Phép năm B', N'Paid', 1, 1, 1, 1, 1);",
            seed, tx);

        async Task EmployeeAsync(Guid id, string suffix, string lastName, string firstName, Guid legalEntityId, Guid? userId, Guid? orgUnitId)
        {
            var ids = new { Emp = id, Party = Guid.NewGuid(), Employment = Guid.NewGuid(), Code = tag + suffix, LastName = lastName, FirstName = firstName,
                Le = legalEntityId, User = userId, Unit = orgUnitId };
            await conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Code);
                  INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, @FirstName, @LastName);
                  INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[UserId],[LegalEntityId],[Department],[JobTitle],[Status],[IsDeleted])
                  VALUES (@Emp, @Code, @Party, @User, @Le, N'Phòng trên hồ sơ', N'Nhân viên thử', 'Active', 0);",
                ids, tx);
            if (orgUnitId.HasValue)
                await conn.ExecuteAsync(
                    @"INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES (@Employment, @Emp, @Le, '2098-01-01', 1);
                      INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom],[OrgUnitId])
                      VALUES (@Employment, @Emp, N'Tên phòng cũ', N'Chuyên viên thử', 1, '2098-01-01', @Unit);",
                    ids, tx);
        }

        Task EntitleAsync(Guid employeeId, Guid legalEntityId, Guid typeId, int year, int? month, decimal days)
            => conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Ta_LeaveEntitlements] ([EmployeeId],[LegalEntityId],[LeaveTypeId],[Year],[Month],[Days])
                  VALUES (@Emp, @Le, @Type, @Year, @Month, @Days);",
                new { Emp = employeeId, Le = legalEntityId, Type = typeId, Year = year, Month = month, Days = days }, tx);

        // Một đơn nghỉ với các khoảng theo ngày liên tiếp từ <paramref name="from"/>; minutes = phút của MỖI khoảng.
        async Task RequestAsync(Guid typeId, string status, DateTime from, int intervals, string unit, int minutes, decimal totalDays)
        {
            var id = Guid.NewGuid();
            await conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Ta_LeaveRequests] ([Id],[EmployeeId],[LegalEntityId],[LeaveTypeId],[FromDate],[ToDate],[TotalMinutes],[TotalDays],[Status])
                  VALUES (@Id, @Emp, @Le, @Type, @From, @To, @Minutes, @Days, @Status);",
                new { Id = id, Emp = seed.Emp1, Le = seed.LeA, Type = typeId, From = from, To = from.AddDays(intervals - 1), Minutes = minutes * intervals, Days = totalDays, Status = status }, tx);
            for (var i = 0; i < intervals; i++)
            {
                var day = from.AddDays(i);
                await conn.ExecuteAsync(
                    @"INSERT INTO [dbo].[Ta_LeaveRequestIntervals] ([LeaveRequestId],[WorkDate],[Unit],[HalfDaySession],[StartAt],[EndAt],[Minutes])
                      VALUES (@Id, @Day, @Unit, @Session, @Start, @End, @Minutes);",
                    new { Id = id, Day = day, Unit = unit, Session = unit == "HalfDay" ? "AM" : null, Start = day.AddHours(8), End = day.AddHours(8).AddMinutes(minutes), Minutes = minutes }, tx);
            }
        }

        await EmployeeAsync(seed.Emp1, "01", "Tran", "An", seed.LeA, seed.UserEmp1, seed.Unit);
        await EmployeeAsync(seed.Emp2, "02", "Le", "Binh", seed.LeA, seed.UserEmp2, null);
        await EmployeeAsync(seed.EmpB, "B1", "Ngoai", "Pham Vi", seed.LeB, null, null);

        await EntitleAsync(seed.Emp1, seed.LeA, seed.TypeAnnual, 2099, null, 6m);
        await EntitleAsync(seed.Emp1, seed.LeA, seed.TypeAnnual, 2099, 3, 1m);
        await EntitleAsync(seed.Emp1, seed.LeA, seed.TypeAnnual, 2099, 9, 1m);
        await EntitleAsync(seed.Emp1, seed.LeA, seed.TypeAnnual, 2098, null, 3m);
        await EntitleAsync(seed.Emp2, seed.LeA, seed.TypeAnnual, 2099, null, 12m);
        await EntitleAsync(seed.EmpB, seed.LeB, seed.TypeB, 2099, null, 5m);

        await RequestAsync(seed.TypeAnnual, "Approved", new DateTime(2099, 1, 5), 2, "Day", 480, 2m);
        await RequestAsync(seed.TypeAnnual, "Approved", new DateTime(2099, 10, 5), 5, "Day", 480, 5m);
        await RequestAsync(seed.TypeAnnual, "Submitted", new DateTime(2099, 2, 2), 1, "HalfDay", 240, 0.5m);
        await RequestAsync(seed.TypeAnnual, "Submitted", new DateTime(2099, 2, 3), 1, "Hour", 60, 0.125m);
        await RequestAsync(seed.TypeAnnual, "Draft", new DateTime(2099, 3, 2), 1, "Day", 480, 1m);
        await RequestAsync(seed.TypeAnnual, "Rejected", new DateTime(2099, 3, 3), 1, "Day", 480, 1m);
        await RequestAsync(seed.TypeAnnual, "Cancelled", new DateTime(2099, 3, 4), 1, "Day", 480, 1m);
        await RequestAsync(seed.TypeUnpaid, "Approved", new DateTime(2099, 4, 6), 3, "Day", 480, 3m);

        await GrantAsync(conn, tx, tag + "V", "ta.leave_balance.view", seed.LeA, seed.UserViewA, seed.UserInactiveA);
        await GrantAsync(conn, tx, tag + "E", "ta.leave_balance.edit", seed.LeA, seed.UserEditOnlyA);
        return seed;
    }

    private static async Task<(SqlConnection Conn, SqlTransaction Tx, Seed Seed)> OpenAsync()
    {
        var conn = new SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        return (conn, tx, await SeedAsync(conn, tx));
    }

    // ------------------------------------------------------------------ Số học

    [LeaveBalanceFact]
    public async Task List_ComputesTheBalance_FromEntitlementsApprovedAndPendingDeductingLeaveOnly()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;
        await using var __ = tx;

        var page = await ListAsync(conn, tx, seed.UserViewA);

        // Chỉ phép năm của pháp nhân A: không có dòng "không lương" (không trừ quỹ), không có pháp nhân B.
        page.TotalCount.Should().Be(2);
        page.Rows.Select(r => r.EmployeeCode).Should().BeEquivalentTo(seed.Tag + "01", seed.Tag + "02");
        page.Rows.Should().OnlyContain(r => r.LeaveTypeId == seed.TypeAnnual && r.LegalEntityId == seed.LeA && r.Year == 2099);

        var first = page.Rows.Single(r => r.EmployeeId == seed.Emp1);
        first.EmployeeName.Should().Be("Tran An");
        first.OrgUnitId.Should().Be(seed.Unit);
        first.OrgUnitName.Should().Be(seed.Tag + " Phong");
        first.LeaveTypeCode.Should().Be(seed.Tag + "PN");
        first.EntitledDays.Should().Be(8m, "6 cả năm + 1 tháng 3 + 1 tháng 9");
        first.AvailableDays.Should().Be(7m, "giữa tháng 6 thì dòng tháng 9 chưa dùng được");
        first.UsedDays.Should().Be(7m, "2 + 5 ngày đã duyệt; nháp / từ chối / hủy / không lương không tính");
        first.PendingDays.Should().Be(0.625m, "nửa ngày + 60 phút ÷ 480 phút chuẩn đang chờ duyệt");
        // Đến tháng 6–9: 7 − (2 + 0,625) = 4,375; từ tháng 10: 8 − 7,625 = 0,375 → chỉ còn xin thêm được 0,375 ngày.
        first.RemainingDays.Should().Be(0.375m);

        var second = page.Rows.Single(r => r.EmployeeId == seed.Emp2);
        second.OrgUnitName.Should().Be("Phòng trên hồ sơ", "chưa có phân công thì lấy phòng ban trên hồ sơ");
        (second.EntitledDays, second.AvailableDays, second.UsedDays, second.PendingDays, second.RemainingDays).Should().Be((12m, 12m, 0m, 0m, 12m));
    }

    [LeaveBalanceFact]
    public async Task List_KeepsEachYearSeparate_NoCarryOver()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;
        await using var __ = tx;

        var lastYear = await ListAsync(conn, tx, seed.UserViewA, year: 2098);

        var row = lastYear.Rows.Should().ContainSingle().Subject;
        row.EmployeeId.Should().Be(seed.Emp1);
        (row.EntitledDays, row.AvailableDays, row.UsedDays, row.RemainingDays).Should().Be((3m, 3m, 0m, 3m));
        // 3 ngày chưa dùng của 2098 không cộng vào 2099 (đã kiểm ở test trên: quỹ 2099 vẫn là 8).
        (await ListAsync(conn, tx, seed.UserViewA)).Rows.Single(r => r.EmployeeId == seed.Emp1).EntitledDays.Should().Be(8m);
    }

    // ------------------------------------------------------------------ Phạm vi

    [LeaveBalanceFact]
    public async Task List_IsFailClosed_WithoutTheViewPermissionInTheLegalEntity()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;
        await using var __ = tx;

        foreach (var userId in new Guid?[] { null, seed.UserNoGrant, seed.UserInactiveA, seed.UserEditOnlyA, seed.UserEmp1 })
        {
            var page = await ListAsync(conn, tx, userId);
            page.Rows.Should().BeEmpty($"người dùng {userId} không có ta.leave_balance.view");
            page.TotalCount.Should().Be(0);
        }
        // Có quyền xem ở A nhưng lọc pháp nhân B → không dòng nào.
        (await ListAsync(conn, tx, seed.UserViewA, new { LegalEntityId = seed.LeB })).TotalCount.Should().Be(0);
    }

    [LeaveBalanceFact]
    public async Task List_FiltersSortsAndPages()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;
        await using var __ = tx;

        (await ListAsync(conn, tx, seed.UserViewA, new { OrgUnitId = seed.Unit })).Rows.Select(r => r.EmployeeId).Should().Equal(seed.Emp1);
        (await ListAsync(conn, tx, seed.UserViewA, new { SearchTerm = seed.Tag + "02" })).Rows.Select(r => r.EmployeeId).Should().Equal(seed.Emp2);
        (await ListAsync(conn, tx, seed.UserViewA, new { LeaveTypeId = seed.TypeUnpaid })).TotalCount.Should().Be(0);
        (await ListAsync(conn, tx, seed.UserViewA, new { LegalEntityId = seed.LeA, LeaveTypeId = seed.TypeAnnual })).TotalCount.Should().Be(2);

        (await ListAsync(conn, tx, seed.UserViewA, new { SortBy = "RemainingDays", SortOrder = "desc" })).Rows.Select(r => r.EmployeeId)
            .Should().Equal(seed.Emp2, seed.Emp1);
        (await ListAsync(conn, tx, seed.UserViewA, new { SortBy = "RemainingDays", SortOrder = "asc" })).Rows.Select(r => r.EmployeeId)
            .Should().Equal(seed.Emp1, seed.Emp2);

        var secondPage = await ListAsync(conn, tx, seed.UserViewA, new { SortBy = "EmployeeCode", PageNumber = 2, PageSize = 1 });
        secondPage.TotalCount.Should().Be(2);
        secondPage.Rows.Select(r => r.EmployeeId).Should().Equal(seed.Emp2);
    }

    // ------------------------------------------------------------------ Quỹ của tôi

    [LeaveBalanceFact]
    public async Task Mine_ReturnsOnlyTheSignedInEmployeesOwnBalance()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;
        await using var __ = tx;

        var mine = await MineAsync(conn, tx, seed.UserEmp1);
        var row = mine.Should().ContainSingle().Subject;
        row.EmployeeId.Should().Be(seed.Emp1);
        (row.EntitledDays, row.AvailableDays, row.UsedDays, row.PendingDays, row.RemainingDays).Should().Be((8m, 7m, 7m, 0.625m, 0.375m));

        (await MineAsync(conn, tx, seed.UserEmp2)).Should().ContainSingle().Which.EmployeeId.Should().Be(seed.Emp2);
        // HR có quyền xem cả pháp nhân nhưng không có hồ sơ nhân viên → "của tôi" vẫn rỗng; không tài khoản / tài khoản khóa → rỗng.
        (await MineAsync(conn, tx, seed.UserViewA)).Should().BeEmpty();
        (await MineAsync(conn, tx, null)).Should().BeEmpty();

        await conn.ExecuteAsync("UPDATE [dbo].[Identity_Users] SET [IsActive] = 0 WHERE [Id] = @U", new { U = seed.UserEmp1 }, tx);
        (await MineAsync(conn, tx, seed.UserEmp1)).Should().BeEmpty("tài khoản bị khóa không đọc được gì");
    }

    // ------------------------------------------------------------------ Dòng khai báo + loại nghỉ

    [LeaveBalanceFact]
    public async Task Entitlements_ListTheRowsOfOneEmployeeTypeAndYear_OnlyWithTheViewPermission()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;
        await using var __ = tx;

        Task<IEnumerable<TaLeaveEntitlementDto>> RowsAsync(Guid? userId, Guid employeeId, Guid typeId)
            => conn.QueryAsync<TaLeaveEntitlementDto>("sp_Ta_LeaveEntitlement_GetList",
                new { CurrentUserId = userId, EmployeeId = employeeId, LeaveTypeId = typeId, Year = 2099 }, tx, commandType: CommandType.StoredProcedure);

        var rows = (await RowsAsync(seed.UserViewA, seed.Emp1, seed.TypeAnnual)).ToList();
        rows.Select(r => (r.Month, r.Days)).Should().Equal((null, 6m), (3, 1m), (9, 1m));
        rows.Should().OnlyContain(r => r.Year == 2099 && r.EmployeeId == seed.Emp1 && r.LegalEntityId == seed.LeA && r.RowVersionBase64.Length > 0);

        (await RowsAsync(seed.UserNoGrant, seed.Emp1, seed.TypeAnnual)).Should().BeEmpty();
        (await RowsAsync(seed.UserEditOnlyA, seed.Emp1, seed.TypeAnnual)).Should().BeEmpty("quyền sửa không thay được quyền xem");
        (await RowsAsync(seed.UserViewA, seed.EmpB, seed.TypeB)).Should().BeEmpty("pháp nhân B ngoài phạm vi");
        (await RowsAsync(null, seed.Emp1, seed.TypeAnnual)).Should().BeEmpty();
    }

    [LeaveBalanceFact]
    public async Task LeaveTypes_ListOnlyDeductingTypesInScope_AndUseTheImportPermissionForTheTemplate()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;
        await using var __ = tx;

        async Task<List<Guid>> TypesAsync(Guid? userId, bool forImport = false)
            => (await conn.QueryAsync<TaLeaveBalanceLeaveTypeDto>("sp_Ta_LeaveBalance_LeaveType_GetList",
                    new { CurrentUserId = userId, ForImport = forImport }, tx, commandType: CommandType.StoredProcedure))
                .Select(t => t.Id).Where(id => id == seed.TypeAnnual || id == seed.TypeUnpaid || id == seed.TypeB).ToList();

        (await TypesAsync(seed.UserViewA)).Should().Equal(seed.TypeAnnual);
        (await TypesAsync(seed.UserViewA, forImport: true)).Should().BeEmpty("quyền xem không phải quyền nhập");
        (await TypesAsync(seed.UserNoGrant)).Should().BeEmpty();
        (await TypesAsync(seed.UserInactiveA)).Should().BeEmpty();
        (await TypesAsync(null)).Should().BeEmpty();

        await GrantAsync(conn, tx, seed.Tag + "I", "ta.leave_balance.import", seed.LeA, seed.UserEditOnlyA);
        (await TypesAsync(seed.UserEditOnlyA, forImport: true)).Should().Equal(seed.TypeAnnual);
        (await TypesAsync(seed.UserEditOnlyA)).Should().BeEmpty("quyền nhập không phải quyền xem");
    }

    // ------------------------------------------------------------------ Ghi qua EF trên SQL Server thật

    private static async Task<ShdOneErpDbContext> EfAsync(SqlConnection conn, SqlTransaction tx)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(conn).Options);
        await context.Database.UseTransactionAsync(tx);
        return context;
    }

    private static TaLeaveEntitlementWriteService WriteService(ShdOneErpDbContext context, Seed seed)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(seed.UserEditOnlyA);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(seed.UserEditOnlyA, "ta.leave_balance.edit", seed.LeA, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        return new TaLeaveEntitlementWriteService(context, user.Object, permissions.Object);
    }

    [LeaveBalanceFact]
    public async Task Entitlement_IsCreatedAndEdited_WithARowVersion_AndOneRowPerEmployeeTypeYearMonth()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;
        await using var __ = tx;
        // Mỗi lần gọi một DbContext mới, như mỗi request của API (context dùng chung sẽ giữ bản đã theo dõi từ lần gọi trước).
        async Task<T> CallAsync<T>(Func<TaLeaveEntitlementWriteService, Task<T>> call)
        {
            await using var context = await EfAsync(conn, tx);
            return await call(WriteService(context, seed));
        }

        // Nhân viên 02 đã có dòng "cả năm" 2099 (tháng NULL): thêm lần nữa bị chặn, thêm dòng tháng 7 thì được.
        var duplicate = await CallAsync(s => s.CreateAsync(new CreateTaLeaveEntitlementRequest { EmployeeId = seed.Emp2, LeaveTypeId = seed.TypeAnnual, Year = 2099, Days = 1m }));
        duplicate.ErrorCode.Should().Be("DUPLICATE_ENTITLEMENT");
        var created = await CallAsync(s => s.CreateAsync(new CreateTaLeaveEntitlementRequest { EmployeeId = seed.Emp2, LeaveTypeId = seed.TypeAnnual, Year = 2099, Month = 7, Days = 1.5m, Note = "Thâm niên" }));
        created.Success.Should().BeTrue(created.Message);
        (await CallAsync(s => s.CreateAsync(new CreateTaLeaveEntitlementRequest { EmployeeId = seed.EmpB, LeaveTypeId = seed.TypeB, Year = 2098, Days = 1m })))
            .ErrorCode.Should().Be("FORBIDDEN", "không có quyền sửa tại pháp nhân B");

        async Task<TaLeaveEntitlementDto> RowAsync() => (await conn.QueryAsync<TaLeaveEntitlementDto>("sp_Ta_LeaveEntitlement_GetList",
            new { CurrentUserId = seed.UserViewA, EmployeeId = seed.Emp2, LeaveTypeId = seed.TypeAnnual, Year = 2099 }, tx, commandType: CommandType.StoredProcedure))
            .Single(r => r.Month == 7);
        var seen = await RowAsync();
        (seen.Days, seen.Note, seen.Id).Should().Be((1.5m, "Thâm niên", created.Data));

        // Người khác sửa dòng sau khi màn hình đã tải → phiên bản đang giữ bị cũ.
        await conn.ExecuteAsync("UPDATE [dbo].[Ta_LeaveEntitlements] SET [Note] = N'Phiên khác' WHERE [Id] = @Id", new { seen.Id }, tx);
        (await CallAsync(s => s.UpdateAsync(seen.Id, new UpdateTaLeaveEntitlementRequest { Days = 3m, RowVersionBase64 = seen.RowVersionBase64 })))
            .ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        (await RowAsync()).Days.Should().Be(1.5m);

        var fresh = await RowAsync();
        (await CallAsync(s => s.UpdateAsync(fresh.Id, new UpdateTaLeaveEntitlementRequest { Days = 3m, Note = "Đã rà lại", RowVersionBase64 = fresh.RowVersionBase64 })))
            .Success.Should().BeTrue();
        var saved = await RowAsync();
        (saved.Days, saved.Note).Should().Be((3m, "Đã rà lại"));
        saved.RowVersionBase64.Should().NotBe(fresh.RowVersionBase64);

        // Màn hình thấy ngay quỹ mới: 12 cả năm + 3 của tháng 7, giữa tháng 6 mới dùng được 12.
        var balance = (await ListAsync(conn, tx, seed.UserViewA)).Rows.Single(r => r.EmployeeId == seed.Emp2);
        (balance.EntitledDays, balance.AvailableDays, balance.RemainingDays).Should().Be((15m, 12m, 12m));
    }

    [LeaveBalanceFact]
    public async Task Guard_ReadsEntitlementsAndOtherRequestsFromSqlServer_AndAgreesWithTheBalanceProcedure()
    {
        var (conn, tx, seed) = await OpenAsync();
        await using var _ = conn;
        await using var __ = tx;
        await using var context = await EfAsync(conn, tx);
        var guard = new TaLeaveBalanceGuard(context);
        var annual = await context.TaLeaveTypes.AsNoTracking().SingleAsync(t => t.Id == seed.TypeAnnual);
        var unpaid = await context.TaLeaveTypes.AsNoTracking().SingleAsync(t => t.Id == seed.TypeUnpaid);

        // Đơn mới của nhân viên 01 trong tháng 11/2099; SP báo còn 0,375 ngày.
        TaLeaveRequest Request(TaLeaveType type, string unit, int minutes, decimal days)
        {
            var day = new DateOnly(2099, 11, 2);
            var request = new TaLeaveRequest(seed.Emp1, seed.LeA, type.Id, day, day, null, null, null);
            var start = day.ToDateTime(new TimeOnly(8, 0));
            request.SetIntervals(new[] { new TaRequestIntervalValues(day, unit, unit == "HalfDay" ? "AM" : null, start, start.AddMinutes(minutes), minutes, days) }, null);
            return request;
        }

        (await guard.CheckAsync(Request(annual, "Hour", 180, 0.375m), annual)).Should().BeNull("0,375 ngày đúng bằng số còn lại");
        var blocked = await guard.CheckAsync(Request(annual, "HalfDay", 240, 0.5m), annual);
        blocked.Should().NotBeNull();
        blocked!.ErrorCode.Should().Be("LEAVE_BALANCE_EXCEEDED");
        blocked.Message.Should().Contain("còn 0,375 ngày").And.Contain("cần 0,5 ngày");
        (await guard.CheckAsync(Request(unpaid, "Day", 480, 1m), unpaid)).Should().BeNull("loại nghỉ không trừ quỹ không bị kiểm");
    }
}
