using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// TA-1 — fn_Ta_ResolveSchedule (migration 20261204_0100) trên SQL Server thật: đủ 6 tầng
/// (Đổi ca ngày &gt; Nhân viên &gt; Đơn vị (kế thừa tổ tiên, gần nhất thắng) &gt; Chi nhánh &gt; Pháp nhân &gt; Toàn hệ thống),
/// ngày lễ theo lịch nghiệp vụ của pháp nhân, và kiểm tra phạm vi của sp_Ta_Schedule_GetResolved.
/// Dữ liệu thử tự tạo (pháp nhân riêng, năm 2099) trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaScheduleResolveSqlIntegrationTests
{
    public sealed class TaDatabaseFactAttribute : FactAttribute
    {
        public TaDatabaseFactAttribute()
        {
            try
            {
                using var probe = new SqlConnection(HrActionSqlIntegrationTests.Resolve());
                probe.Open();
                using var cmd = new SqlCommand("SELECT CASE WHEN OBJECT_ID(N'dbo.fn_Ta_ResolveSchedule') IS NULL THEN 0 ELSE 1 END", probe);
                if ((int)cmd.ExecuteScalar()! == 0) Skip = "DB chưa chạy migration 20261204_0100 (fn_Ta_ResolveSchedule).";
            }
            catch (Exception ex)
            {
                Skip = $"Không kết nối được SQL Server: {ex.Message}";
            }
        }
    }

    private sealed class Day
    {
        public DateTime WorkDate { get; set; }
        public int IsoDayOfWeek { get; set; }
        public string Source { get; set; } = string.Empty;
        public Guid? WeeklyPatternId { get; set; }
        public Guid? DailyPatternId { get; set; }
        public Guid? ShiftId { get; set; }
        public string? DayType { get; set; }
        public string? HolidayName { get; set; }
        public Guid? CalendarId { get; set; }
        public bool HasEmployment { get; set; }
        public int? StartOffsetMinutes { get; set; }
        public int? EndOffsetMinutes { get; set; }
    }

    [TaDatabaseFact]
    public async Task Resolve_AllSixTiers_OrgUnitAncestor_AndHoliday()
    {
        await using var conn = new SqlConnection(HrActionSqlIntegrationTests.Resolve());
        await conn.OpenAsync();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();

        var tag = $"ta{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var ids = new
        {
            Tag = tag,
            Le = Guid.NewGuid(), Bu = Guid.NewGuid(), Br = Guid.NewGuid(),
            OuParent = Guid.NewGuid(), OuChild = Guid.NewGuid(),
            Party = Guid.NewGuid(), Emp = Guid.NewGuid(), Employment = Guid.NewGuid(),
            Cal = Guid.NewGuid(),
            Shift = Guid.NewGuid(), DWork = Guid.NewGuid(), DOff = Guid.NewGuid(), DOverride = Guid.NewGuid(),
            WGlobal = Guid.NewGuid(), WLe = Guid.NewGuid(), WBr = Guid.NewGuid(), WOuParent = Guid.NewGuid(), WOuChild = Guid.NewGuid(), WEmp = Guid.NewGuid()
        };

        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN thử ' + @Tag);
              INSERT INTO [dbo].[Org_BusinessUnits] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Bu, @Le, @Tag + 'B', N'BU thử');
              INSERT INTO [dbo].[Org_Branches] ([Id],[LegalEntityId],[BusinessUnitId],[Code],[Name]) VALUES (@Br, @Le, @Bu, @Tag + 'R', N'CN thử');
              INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@OuParent, @Le, @Tag + 'P', N'Khối thử');
              INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name]) VALUES (@OuChild, @Le, @OuParent, @Tag + 'C', N'Phòng thử');

              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Tag);
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, N'Lịch', N'THỬ ' + @Tag);
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status])
              VALUES (@Emp, @Tag, @Party, @Le, N'Thử', N'Thử', 'Active');
              INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES (@Employment, @Emp, @Le, '2098-01-01', 1);
              INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom],[BranchId],[BusinessUnitId],[OrgUnitId])
              VALUES (@Employment, @Emp, N'Phòng thử', N'NV', 1, '2098-01-01', @Br, @Bu, @OuChild);

              INSERT INTO [dbo].[Sys_BusinessCalendars] ([Id],[Code],[Name],[TimeZoneId]) VALUES (@Cal, @Tag, N'Lịch thử', 'SE Asia Standard Time');
              INSERT INTO [dbo].[Sys_BusinessCalendarHolidays] ([CalendarId],[Date],[Name],[IsWorkingDay])
              VALUES (@Cal, '2099-01-06', N'Lễ thử', 0), (@Cal, '2099-01-10', N'Làm bù thử', 1);
              INSERT INTO [dbo].[Ta_LegalEntitySettings] ([LegalEntityId],[DefaultCalendarId]) VALUES (@Le, @Cal);

              INSERT INTO [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Shift, @Le, @Tag + 'HC', N'Ca HC thử');
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired])
              VALUES (NEWID(), @Shift, 1, 480, 720, 1, 1, 1), (NEWID(), @Shift, 2, 720, 780, 0, 0, 0), (NEWID(), @Shift, 3, 780, 1020, 1, 1, 1);
              -- Khoảng OT sau ca: không được tính vào ""giờ ca"" (migration 0101)
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired],[OtIndex])
              VALUES (NEWID(), @Shift, 4, 1020, 1200, 1, 0, 0, 1);
              INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift]) VALUES
                  (@DWork, @Le, @Tag + 'W', N'Đi làm', @Shift, 1),
                  (@DOff, @Le, @Tag + 'O', N'Nghỉ', NULL, 0),
                  (@DOverride, @Le, @Tag + 'X', N'Đổi ca', @Shift, 1);

              INSERT INTO [dbo].[Ta_WeeklyPatterns] ([Id],[LegalEntityId],[Code],[Name],[MonPatternId],[TuePatternId],[WedPatternId],[ThuPatternId],[FriPatternId],[SatPatternId],[SunPatternId])
              SELECT v.[Id], @Le, @Tag + v.[Suffix], v.[Suffix], @DWork, @DWork, @DWork, @DWork, @DWork, @DOff, @DOff
              FROM (VALUES (@WGlobal, 'G'), (@WLe, 'L'), (@WBr, 'B'), (@WOuParent, 'UP'), (@WOuChild, 'UC'), (@WEmp, 'E')) v([Id], [Suffix]);",
            ids, tx);

        // Tầng có hiệu lực tăng dần theo thời gian → mỗi khoảng ngày chỉ ra 1 tầng thắng.
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_ScheduleAssignments] ([Id],[ScopeType],[ScopeId],[LegalEntityId],[WeeklyPatternId],[EffectiveFrom]) VALUES
                  (NEWID(), N'Global', NULL, NULL, @WGlobal, '2099-01-01'),
                  (NEWID(), N'LegalEntity', @Le, @Le, @WLe, '2099-02-01'),
                  (NEWID(), N'Branch', @Br, @Le, @WBr, '2099-03-01'),
                  (NEWID(), N'OrgUnit', @OuParent, @Le, @WOuParent, '2099-04-01'),
                  (NEWID(), N'OrgUnit', @OuChild, @Le, @WOuChild, '2099-04-15'),
                  (NEWID(), N'Employee', @Emp, @Le, @WEmp, '2099-05-01');
              INSERT INTO [dbo].[Ta_DailyOverrides] ([Id],[EmployeeId],[LegalEntityId],[WorkDate],[DailyPatternId],[Source],[Reason])
              VALUES (NEWID(), @Emp, @Le, '2099-05-16', @DOverride, N'Manual', N'Đổi ca thử');",
            ids, tx);

        var days = (await conn.QueryAsync<Day>(
            "SELECT * FROM [dbo].[fn_Ta_ResolveSchedule](@Emp, '2099-01-01', '2099-05-31') ORDER BY [WorkDate]",
            new { ids.Emp }, tx)).ToDictionary(d => DateOnly.FromDateTime(d.WorkDate));

        days.Should().HaveCount(151);
        Day At(int m, int d) => days[new DateOnly(2099, m, d)];

        // Thứ trong tuần chuẩn ISO, không phụ thuộc DATEFIRST
        foreach (var d in days.Values)
            d.IsoDayOfWeek.Should().Be(d.WorkDate.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)d.WorkDate.DayOfWeek);

        // 6 tầng. Global chỉ thắng khi không có tầng nào khác — có thể DB có sẵn gán Global khác; chỉ so tầng.
        At(1, 20).Source.Should().Be("Global");
        At(2, 20).Source.Should().Be("LegalEntity");
        At(2, 20).WeeklyPatternId.Should().Be(ids.WLe);
        At(3, 20).Source.Should().Be("Branch");
        At(3, 20).WeeklyPatternId.Should().Be(ids.WBr);
        At(4, 7).Source.Should().Be("OrgUnit");
        At(4, 7).WeeklyPatternId.Should().Be(ids.WOuParent, "nhân viên ở phòng con kế thừa lịch của khối cha");
        At(4, 20).WeeklyPatternId.Should().Be(ids.WOuChild, "đơn vị gần nhất thắng tổ tiên");
        At(5, 20).Source.Should().Be("Employee");
        At(5, 20).WeeklyPatternId.Should().Be(ids.WEmp);
        At(5, 16).Source.Should().Be("DailyOverride");
        At(5, 16).DailyPatternId.Should().Be(ids.DOverride, "đổi ca ngày thắng mọi tầng gán lịch, kể cả ngày nghỉ của mẫu tuần");
        At(5, 16).DayType.Should().Be("Workday");

        // Mẫu tuần: T2–T6 đi làm, T7–CN nghỉ
        var workday = days.Values.First(d => d.WorkDate.Month == 3 && d.IsoDayOfWeek == 3);
        workday.DailyPatternId.Should().Be(ids.DWork);
        workday.ShiftId.Should().Be(ids.Shift);
        workday.DayType.Should().Be("Workday");
        workday.StartOffsetMinutes.Should().Be(480);
        workday.EndOffsetMinutes.Should().Be(1020, "giờ ca chỉ tính period không phải OT");
        var sunday = days.Values.First(d => d.WorkDate.Month == 3 && d.IsoDayOfWeek == 7);
        sunday.DailyPatternId.Should().Be(ids.DOff);
        sunday.ShiftId.Should().BeNull();
        sunday.DayType.Should().Be("Weekend");

        // Lễ theo lịch mặc định của cài đặt TA pháp nhân; ngày làm bù không phải Holiday
        At(1, 6).CalendarId.Should().Be(ids.Cal);
        At(1, 6).DayType.Should().Be("Holiday");
        At(1, 6).HolidayName.Should().Be("Lễ thử");
        At(1, 10).DayType.Should().NotBe("Holiday");
        At(1, 10).HolidayName.Should().Be("Làm bù thử");

        days.Values.Should().OnlyContain(d => d.HasEmployment);

        // SP: người dùng không tồn tại / không có quyền → không trả dòng nào; khoảng > 62 ngày → rỗng
        var denied = await conn.QueryAsync("sp_Ta_Schedule_GetResolved",
            new { CurrentUserId = Guid.NewGuid(), EmployeeId = ids.Emp, FromDate = new DateTime(2099, 5, 1), ToDate = new DateTime(2099, 5, 31) },
            tx, commandType: CommandType.StoredProcedure);
        denied.Should().BeEmpty();

        await tx.RollbackAsync();
    }

    [TaDatabaseFact]
    public async Task Resolve_EmployeeWithoutAnyAssignment_ReturnsNoneSource()
    {
        await using var conn = new SqlConnection(HrActionSqlIntegrationTests.Resolve());
        await conn.OpenAsync();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        var tag = $"tn{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var le = Guid.NewGuid();
        var party = Guid.NewGuid();
        var emp = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN thử');
              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Tag);
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@Party, N'Không lịch', N'THỬ');
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status])
              VALUES (@Emp, @Tag, @Party, @Le, N'Thử', N'Thử', 'Active');",
            new { Le = le, Party = party, Emp = emp, Tag = tag }, tx);

        // Chỉ có ý nghĩa khi DB không có gán Global nào phủ năm 2097
        var hasGlobal = await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[Ta_ScheduleAssignments] WHERE [ScopeType] = N'Global' AND [EffectiveFrom] <= '2097-01-07'", transaction: tx);

        var rows = (await conn.QueryAsync<Day>("SELECT * FROM [dbo].[fn_Ta_ResolveSchedule](@Emp, '2097-01-01', '2097-01-07')", new { Emp = emp }, tx)).ToList();

        rows.Should().HaveCount(7);
        rows.Should().OnlyContain(r => !r.HasEmployment);
        if (hasGlobal == 0)
            rows.Should().OnlyContain(r => r.Source == "None" && r.DayType == null);

        await tx.RollbackAsync();
    }

    /// <summary>Migration 0102: @SortBy / @SortOrder theo whitelist; cột lạ → thứ tự mặc định, không lỗi.</summary>
    [TaDatabaseFact]
    public async Task AssignmentPaged_SortsByWhitelistedColumn_AndIgnoresUnknownColumn()
    {
        await using var conn = new SqlConnection(HrActionSqlIntegrationTests.Resolve());
        await conn.OpenAsync();
        if (await conn.ExecuteScalarAsync<int>(
                "SELECT COUNT(1) FROM sys.parameters WHERE object_id = OBJECT_ID(N'dbo.sp_Ta_Schedule_Assignment_GetPaged') AND name = N'@SortBy'") == 0)
            return; // DB chưa chạy migration 0102
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();

        var tag = $"TS{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var userId = await conn.ExecuteScalarAsync<Guid?>("SELECT TOP 1 [Id] FROM [dbo].[Identity_Users] WHERE [IsActive] = 1", transaction: tx);
        if (userId == null) return;
        var ids = new { Tag = tag, D = Guid.NewGuid(), W = Guid.NewGuid() };
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[Code],[Name],[RequiredOneShift]) VALUES (@D, @Tag + 'D', N'Nghỉ thử', 0);
              INSERT INTO [dbo].[Ta_WeeklyPatterns] ([Id],[Code],[Name],[MonPatternId],[TuePatternId],[WedPatternId],[ThuPatternId],[FriPatternId],[SatPatternId],[SunPatternId])
              VALUES (@W, @Tag, N'Tuần thử sắp xếp', @D, @D, @D, @D, @D, @D, @D);
              INSERT INTO [dbo].[Ta_ScheduleAssignments] ([Id],[ScopeType],[ScopeId],[LegalEntityId],[WeeklyPatternId],[EffectiveFrom],[EffectiveTo]) VALUES
                  (NEWID(), N'Global', NULL, NULL, @W, '2097-01-01', '2097-12-31'),
                  (NEWID(), N'Global', NULL, NULL, @W, '2099-01-01', '2099-12-31'),
                  (NEWID(), N'Global', NULL, NULL, @W, '2098-01-01', '2098-12-31');",
            ids, tx);

        async Task<List<int>> Years(string? sortBy, string? sortOrder)
        {
            var p = new DynamicParameters(new { CurrentUserId = userId, SearchTerm = tag, SortBy = sortBy, SortOrder = sortOrder, PageNumber = 1, PageSize = 20 });
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var rows = await conn.QueryAsync("sp_Ta_Schedule_Assignment_GetPaged", p, tx, commandType: CommandType.StoredProcedure);
            p.Get<int>("TotalCount").Should().Be(3);
            return rows.Select(r => ((DateTime)r.EffectiveFrom).Year).ToList();
        }

        (await Years("EffectiveFrom", "asc")).Should().Equal(2097, 2098, 2099);
        (await Years("EffectiveFrom", "DESC")).Should().Equal(2099, 2098, 2097);
        (await Years(null, null)).Should().Equal(new[] { 2099, 2098, 2097 }, "mặc định: cùng phạm vi thì ngày hiệu lực mới nhất trước");
        (await Years("Id; DROP TABLE x", "asc")).Should().Equal(new[] { 2099, 2098, 2097 }, "cột ngoài whitelist bị bỏ qua");

        await tx.RollbackAsync();
    }

    /// <summary>Migration 0103: bảng phân ca — phân trang theo nhân viên, ngày trả trong DaysJson, lọc đơn vị gồm đơn vị con, chặn theo quyền.</summary>
    [TaDatabaseFact]
    public async Task Roster_PagesByEmployee_FiltersOrgUnitSubtree_AndRespectsScope()
    {
        await using var conn = new SqlConnection(HrActionSqlIntegrationTests.Resolve());
        await conn.OpenAsync();
        if (await conn.ExecuteScalarAsync<int>("SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Schedule_Roster_GetPaged') IS NULL THEN 0 ELSE 1 END") == 0)
            return; // DB chưa chạy migration 0103
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();

        var admin = await conn.ExecuteScalarAsync<Guid?>(
            @"SELECT TOP 1 u.[Id] FROM [dbo].[Identity_Users] u
              JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
              JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              WHERE g.[Code] = N'ADMINISTRATORS' AND u.[IsActive] = 1", transaction: tx);
        if (admin == null) return;

        var tag = $"TR{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        var ids = new
        {
            Tag = tag, Le = Guid.NewGuid(), OuParent = Guid.NewGuid(), OuChild = Guid.NewGuid(), OuOther = Guid.NewGuid(),
            P1 = Guid.NewGuid(), P2 = Guid.NewGuid(), P3 = Guid.NewGuid(), E1 = Guid.NewGuid(), E2 = Guid.NewGuid(), E3 = Guid.NewGuid(),
            M1 = Guid.NewGuid(), M2 = Guid.NewGuid(), M3 = Guid.NewGuid(),
            Shift = Guid.NewGuid(), DWork = Guid.NewGuid(), DOff = Guid.NewGuid(), Weekly = Guid.NewGuid()
        };
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN roster ' + @Tag);
              INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@OuParent, @Le, @Tag + 'P', N'Khối A'), (@OuOther, @Le, @Tag + 'O', N'Khối B');
              INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name]) VALUES (@OuChild, @Le, @OuParent, @Tag + 'C', N'Phòng A1');

              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@P1, 'Person', @Tag + '1'), (@P2, 'Person', @Tag + '2'), (@P3, 'Person', @Tag + '3');
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@P1, N'An', N'Roster'), (@P2, N'Bình', N'Roster'), (@P3, N'Chi', N'Roster');
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status]) VALUES
                  (@E1, @Tag + '1', @P1, @Le, N'Thử', N'NV', 'Active'), (@E2, @Tag + '2', @P2, @Le, N'Thử', N'NV', 'Active'), (@E3, @Tag + '3', @P3, @Le, N'Thử', N'NV', 'Resigned');
              -- E3 nghỉ việc trước khoảng xem → không nằm trong bảng phân ca
              INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[EndDate],[IsPrimary]) VALUES
                  (@M1, @E1, @Le, '2098-01-01', NULL, 1), (@M2, @E2, @Le, '2098-01-01', NULL, 1), (@M3, @E3, @Le, '2098-01-01', '2098-12-31', 1);
              INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom],[OrgUnitId]) VALUES
                  (@M1, @E1, N'Phòng A1', N'NV', 1, '2098-01-01', @OuChild), (@M2, @E2, N'Khối B', N'NV', 1, '2098-01-01', @OuOther);

              INSERT INTO [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Shift, @Le, @Tag + 'S', N'Ca thử');
              INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired]) VALUES (NEWID(), @Shift, 1, 480, 1020, 1, 1, 1);
              INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift]) VALUES (@DWork, @Le, @Tag + 'W', N'Đi làm', @Shift, 1), (@DOff, @Le, @Tag + 'F', N'Nghỉ', NULL, 0);
              INSERT INTO [dbo].[Ta_WeeklyPatterns] ([Id],[LegalEntityId],[Code],[Name],[MonPatternId],[TuePatternId],[WedPatternId],[ThuPatternId],[FriPatternId],[SatPatternId],[SunPatternId])
              VALUES (@Weekly, @Le, @Tag + 'K', N'T2–T6', @DWork, @DWork, @DWork, @DWork, @DWork, @DOff, @DOff);
              INSERT INTO [dbo].[Ta_ScheduleAssignments] ([Id],[ScopeType],[ScopeId],[LegalEntityId],[WeeklyPatternId],[EffectiveFrom]) VALUES (NEWID(), N'LegalEntity', @Le, @Le, @Weekly, '2099-01-01');
              INSERT INTO [dbo].[Ta_DailyOverrides] ([Id],[EmployeeId],[LegalEntityId],[WorkDate],[DailyPatternId],[Source],[Reason]) VALUES (NEWID(), @E1, @Le, '2099-03-07', @DWork, N'MissionWeekend', N'Trực thứ 7');",
            ids, tx);

        async Task<(List<dynamic> Rows, int Total)> Roster(object args)
        {
            var p = new DynamicParameters(args);
            p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
            var rows = (await conn.QueryAsync("sp_Ta_Schedule_Roster_GetPaged", p, tx, commandType: CommandType.StoredProcedure)).ToList();
            return (rows, p.Get<int>("TotalCount"));
        }
        var from = new DateTime(2099, 3, 2); // Thứ 2
        var to = new DateTime(2099, 3, 8);   // Chủ nhật

        // Toàn pháp nhân: 2 nhân viên đang làm (E3 đã nghỉ bị loại), sắp theo đơn vị rồi mã
        var all = await Roster(new { CurrentUserId = admin, LegalEntityId = ids.Le, FromDate = from, ToDate = to, PageNumber = 1, PageSize = 25 });
        all.Total.Should().Be(2);
        all.Rows.Select(r => (string)r.EmployeeCode).Should().Equal(tag + "2", tag + "1"); // Khối B < Phòng A1
        var days = System.Text.Json.JsonDocument.Parse((string)all.Rows[1].DaysJson).RootElement;
        days.GetArrayLength().Should().Be(7);
        days[0].GetProperty("shiftCode").GetString().Should().Be(tag + "S");
        days[0].GetProperty("source").GetString().Should().Be("LegalEntity");
        days[0].GetProperty("startOffsetMinutes").GetInt32().Should().Be(480);
        days[5].GetProperty("source").GetString().Should().Be("DailyOverride", "E1 được đổi ca đi làm thứ 7");
        days[5].GetProperty("dayType").GetString().Should().Be("Workday");
        days[6].GetProperty("dayType").GetString().Should().Be("Weekend");
        days[6].GetProperty("shiftCode").ValueKind.Should().Be(System.Text.Json.JsonValueKind.Null);

        // Phân trang theo nhân viên: trang 2 cỡ 1 → còn đúng 1 dòng, tổng vẫn 2
        var page2 = await Roster(new { CurrentUserId = admin, LegalEntityId = ids.Le, FromDate = from, ToDate = to, PageNumber = 2, PageSize = 1 });
        page2.Total.Should().Be(2);
        page2.Rows.Select(r => (string)r.EmployeeCode).Should().Equal(tag + "1");

        // Lọc theo khối cha → lấy cả nhân viên ở phòng con
        var subtree = await Roster(new { CurrentUserId = admin, OrgUnitId = ids.OuParent, FromDate = from, ToDate = to, PageNumber = 1, PageSize = 25 });
        subtree.Rows.Select(r => (string)r.EmployeeCode).Should().Equal(tag + "1");

        // Tìm theo mã; sắp xếp theo whitelist
        var search = await Roster(new { CurrentUserId = admin, SearchTerm = tag + "2", FromDate = from, ToDate = to, PageNumber = 1, PageSize = 25 });
        search.Rows.Should().ContainSingle();
        var sorted = await Roster(new { CurrentUserId = admin, LegalEntityId = ids.Le, SortBy = "EmployeeCode", SortOrder = "DESC", FromDate = from, ToDate = to, PageNumber = 1, PageSize = 25 });
        sorted.Rows.Select(r => (string)r.EmployeeCode).Should().Equal(tag + "2", tag + "1");

        // Người dùng không có quyền / khoảng ngày quá 31 ngày → không có dòng nào
        (await Roster(new { CurrentUserId = Guid.NewGuid(), LegalEntityId = ids.Le, FromDate = from, ToDate = to, PageNumber = 1, PageSize = 25 })).Total.Should().Be(0);
        (await Roster(new { CurrentUserId = admin, LegalEntityId = ids.Le, FromDate = from, ToDate = from.AddDays(31), PageNumber = 1, PageSize = 25 })).Rows.Should().BeEmpty();

        await tx.RollbackAsync();
    }
}
