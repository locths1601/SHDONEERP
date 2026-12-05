using System.Data;
using System.Text.Json;
using Dapper;
using FluentAssertions;
using ShdOneErp.Tests.Integration.TaEngine;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Roster tổng hợp, Task 3 — migration 20261206_0183: <c>sp_Ta_Schedule_RosterSummary_Get</c> đếm theo ngày cho TOÀN BỘ tập
/// nhân viên đã lọc (cùng bộ lọc với <c>sp_Ta_Schedule_Roster_GetPaged</c>, không chỉ trang đang xem): có ca / đi làm / nghỉ chắc /
/// công tác / có thể vắng, phút OT duyệt / chờ, giờ kế hoạch và phần có thể mất, cùng số người theo mã ca (spec §6.1 mục 3, R2).
/// Dữ liệu golden (<see cref="TaGoldenFixture"/>: ca HC 08:00–17:30, 480 phút chuẩn, T2–T6; năm 2099; rollback cuối test),
/// người gọi là tài khoản quản trị của lane DB.
/// </summary>
[Collection("SqlServer")]
public class TaRosterSummarySqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261206_0183 (sp_Ta_Schedule_RosterSummary_Get).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Schedule_RosterSummary_Get') IS NULL THEN 0 ELSE 1 END";

    public sealed class RosterSummaryFactAttribute : FactAttribute
    {
        public RosterSummaryFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class RosterSummaryTheoryAttribute : TheoryAttribute
    {
        public RosterSummaryTheoryAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class SummaryHeader
    {
        public int EmployeeCount { get; set; }
        public bool TooLarge { get; set; }
        public int MaxEmployees { get; set; }
    }

    public sealed class SummaryDay
    {
        public DateTime WorkDate { get; set; }
        public int ScheduledCount { get; set; }
        public int WorkingCount { get; set; }
        public int OnLeaveSureCount { get; set; }
        public int MissionCount { get; set; }
        public int MaybeAbsentCount { get; set; }
        public int OtApprovedMinutes { get; set; }
        public int OtPendingMinutes { get; set; }
        public int PlannedMinutes { get; set; }
        public int PlannedMinutesAtRisk { get; set; }
    }

    public sealed class SummaryShift
    {
        public DateTime WorkDate { get; set; }
        public string ShiftCode { get; set; } = string.Empty;
        public int Count { get; set; }
    }

    public sealed record Summary(SummaryHeader Header, List<SummaryDay> Days, List<SummaryShift> Shifts);

    /// <summary>Bộ lọc giống hệt tham số của roster.</summary>
    public sealed record Filter(Guid? LegalEntityId = null, Guid? BranchId = null, Guid? OrgUnitId = null, string? SearchTerm = null,
        string? EmployeeIds = null);

    // ------------------------------------------------------------------ Tập lọc

    [RosterSummaryFact]
    public async Task Summary_CountsTheWholeFilteredSet_NotOnePage()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        await BulkEmployeesAsync(f, 30);
        var filter = new Filter(LegalEntityId: f.LegalEntityId);

        var (pageRows, total) = await RosterAsync(f, admin, filter, D0, D0, pageSize: 25);
        pageRows.Should().Be(25);
        total.Should().Be(30);

        var summary = await SummaryAsync(f, admin, filter, D0, D0);
        summary.Header.Should().BeEquivalentTo(new SummaryHeader { EmployeeCount = 30, TooLarge = false, MaxEmployees = 500 });
        summary.Days.Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            WorkDate = D0.ToDateTime(TimeOnly.MinValue), ScheduledCount = 30, WorkingCount = 30, OnLeaveSureCount = 0, MissionCount = 0,
            MaybeAbsentCount = 0, PlannedMinutes = 30 * 480, PlannedMinutesAtRisk = 0
        });
    }

    public static IEnumerable<object[]> FilterCases() => new[]
    {
        new object[] { "none" }, new object[] { "legal entity" }, new object[] { "org unit with a child unit" }, new object[] { "branch" },
        new object[] { "search term" }, new object[] { "employeeIds" }, new object[] { "employment ends mid-range" }
    };

    [RosterSummaryTheory]
    [MemberData(nameof(FilterCases))]
    public async Task Summary_EmployeeCount_EqualsRosterTotalCount_ForEveryFilter(string @case)
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        var parent = Guid.NewGuid();
        var child = Guid.NewGuid();
        var branch = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name],[EffectiveFrom]) VALUES
                  (@Parent, @Le, NULL, @Tag + 'P', N'Khối thử', '2098-01-01'), (@Child, @Le, @Parent, @Tag + 'C', N'Phòng con thử', '2098-01-01');
              INSERT INTO [dbo].[Org_Branches] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Branch, @Le, @Tag + 'B', N'Chi nhánh thử');",
            new { Parent = parent, Child = child, Branch = branch, Le = f.LegalEntityId, f.Tag });

        var inParent = await f.NewEmployeeAsync();                                   // khối cha
        var inChild = await f.NewEmployeeAsync();                                    // phòng con, chi nhánh (theo phân công)
        var onBranch = await f.NewEmployeeAsync();                                   // chi nhánh (theo hồ sơ)
        var endsMidRange = await f.NewEmployeeAsync(employmentEnd: "2099-03-04");    // nghỉ việc thứ Tư
        await f.NewEmployeeAsync(employmentEnd: "2099-02-27");                       // nghỉ trước khoảng: không thuộc tập
        var otherEntity = await f.NewEmployeeAsync(legalEntityId: f.OtherLegalEntityId);
        await f.ExecAsync("UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @Parent WHERE [EmployeeId] = @Emp;", new { Parent = parent, Emp = inParent });
        await f.ExecAsync("UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @Child, [BranchId] = @Branch WHERE [EmployeeId] = @Emp;", new { Child = child, Branch = branch, Emp = inChild });
        await f.ExecAsync("UPDATE [dbo].[Hrm_Employees] SET [BranchId] = @Branch WHERE [Id] = @Emp;", new { Branch = branch, Emp = onBranch });

        var (filter, expected) = @case switch
        {
            "none" => (new Filter(), (int?)null),
            "legal entity" => (new Filter(LegalEntityId: f.LegalEntityId), 4),
            "org unit with a child unit" => (new Filter(OrgUnitId: parent), 2),
            "branch" => (new Filter(BranchId: branch), 2),
            "search term" => (new Filter(SearchTerm: $" {f.Tag}E2 "), 1),
            "employeeIds" => (new Filter(EmployeeIds: Json(inParent, otherEntity, Guid.NewGuid())), 2),
            "employment ends mid-range" => (new Filter(LegalEntityId: f.LegalEntityId, EmployeeIds: Json(endsMidRange)), 1),
            _ => throw new ArgumentOutOfRangeException(nameof(@case), @case, null)
        };

        var (_, total) = await RosterAsync(f, admin, filter, D0, D0.AddDays(6), pageSize: 25);
        var summary = await SummaryAsync(f, admin, filter, D0, D0.AddDays(6));

        summary.Header.EmployeeCount.Should().Be(total, @case);
        if (expected is { } count)
            total.Should().Be(count, @case);
        else
            total.Should().BeGreaterThanOrEqualTo(5, "không lọc: quản trị thấy mọi pháp nhân");

        if (@case == "employment ends mid-range")
            summary.Days.Select(d => d.ScheduledCount).Should().Equal(new[] { 1, 1, 1, 0, 0, 0, 0 },
                "sau ngày nghỉ việc không còn giờ chuẩn (R1)");
    }

    // ------------------------------------------------------------------ Chia nhóm theo phép / công tác

    [RosterSummaryFact]
    public async Task ApprovedHalfDayLeave_IsWorking()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "HalfDay", "AM", "08:00", "12:00");

        (await OneDayAsync(f, admin, employee, D0)).Should().BeEquivalentTo(new
        {
            ScheduledCount = 1, WorkingCount = 1, OnLeaveSureCount = 0, MissionCount = 0, MaybeAbsentCount = 0,
            PlannedMinutes = 240, PlannedMinutesAtRisk = 0
        });
    }

    [RosterSummaryFact]
    public async Task ApprovedFullDayLeave_IsOnLeaveForSure()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "Day", null, "08:00", "17:30");

        (await OneDayAsync(f, admin, employee, D0)).Should().BeEquivalentTo(new
        {
            ScheduledCount = 1, WorkingCount = 0, OnLeaveSureCount = 1, MissionCount = 0, MaybeAbsentCount = 0,
            PlannedMinutes = 0, PlannedMinutesAtRisk = 0
        });
    }

    [RosterSummaryFact]
    public async Task PendingFullDayLeave_IsMaybeAbsent_AndAtRisk()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "Day", null, "08:00", "17:30", status: "Submitted");

        (await OneDayAsync(f, admin, employee, D0)).Should().BeEquivalentTo(new
        {
            ScheduledCount = 1, WorkingCount = 1, OnLeaveSureCount = 0, MissionCount = 0, MaybeAbsentCount = 1,
            PlannedMinutes = 480, PlannedMinutesAtRisk = 480
        });
    }

    [RosterSummaryFact]
    public async Task ApprovedMission_IsWorking_AndCounted()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        var onMission = await f.NewEmployeeAsync();
        var pendingMission = await f.NewEmployeeAsync();
        var onLeave = await f.NewEmployeeAsync();
        await f.MissionAsync(onMission, D0, "Day", "08:00", "17:30");
        await f.MissionAsync(pendingMission, D0, "Day", "08:00", "17:30", status: "Submitted");
        // Nghỉ chắc thì không đi làm, nên không đếm vào công tác dù có đơn công tác đã duyệt.
        await f.LeaveAsync(onLeave, D0, "T_PAID", "Day", null, "08:00", "17:30");
        await f.MissionAsync(onLeave, D0, "Hour", "08:00", "10:00");

        var day = (await SummaryAsync(f, admin, new Filter(LegalEntityId: f.LegalEntityId), D0, D0)).Days.Should().ContainSingle().Subject;
        day.Should().BeEquivalentTo(new
        {
            ScheduledCount = 3, WorkingCount = 2, OnLeaveSureCount = 1, MissionCount = 1, MaybeAbsentCount = 0,
            PlannedMinutes = 960, PlannedMinutesAtRisk = 0
        });
    }

    // ------------------------------------------------------------------ Ngày lễ, OT, mã ca

    [RosterSummaryFact]
    public async Task Holiday_IsNotScheduled_AndPlansZero()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        var first = await f.NewEmployeeAsync();
        await f.NewEmployeeAsync();
        await f.LeaveAsync(first, Holiday, "T_PAID", "Day", null, "08:00", "17:30");

        var summary = await SummaryAsync(f, admin, new Filter(LegalEntityId: f.LegalEntityId), Holiday, Holiday);

        summary.Days.Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            WorkDate = Holiday.ToDateTime(TimeOnly.MinValue), ScheduledCount = 0, WorkingCount = 0, OnLeaveSureCount = 0, MissionCount = 0,
            MaybeAbsentCount = 0, PlannedMinutes = 0, PlannedMinutesAtRisk = 0
        });
        // Mã ca vẫn đếm mọi loại ngày.
        summary.Shifts.Should().ContainSingle().Which.Should().BeEquivalentTo(new { ShiftCode = f.Tag + "HC", Count = 2 });
    }

    [RosterSummaryFact]
    public async Task OtMinutes_SplitApprovedAndPending()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        var first = await f.NewEmployeeAsync();
        var second = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(first, D0, "17:30", "20:00");                               // 150 đã duyệt
        await f.OtByHourAsync(second, D0, after: 1.25m, status: "Submitted");               // 75 chờ duyệt
        await f.OtByHourAsync(second, D0, before: 0.5m, center: 0.5m);                      // 60 đã duyệt
        await f.OtTimeRangeAsync(first, D0, "20:00", "21:00", status: "Rejected");          // bỏ
        await f.OtTimeRangeAsync(second, D0, "20:00", "21:00", status: "Draft");            // bỏ
        await f.OtTimeRangeAsync(first, Saturday, "08:00", "12:00", status: "Submitted");   // ngày nghỉ vẫn tính

        var days = (await SummaryAsync(f, admin, new Filter(LegalEntityId: f.LegalEntityId), D0, D0.AddDays(6))).Days;

        days.Should().HaveCount(7);
        days.Select(d => (d.OtApprovedMinutes, d.OtPendingMinutes)).Should().Equal(
            (210, 75), (0, 0), (0, 0), (0, 0), (0, 0), (0, 240), (0, 0));
    }

    [RosterSummaryFact]
    public async Task ShiftCounts_PerDay()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        await f.NewEmployeeAsync();
        var morning = await f.NewEmployeeAsync();
        var night = await f.NewEmployeeAsync();
        await f.OverrideAsync(morning, D0, "D_HC_SANG");
        await f.OverrideAsync(night, D0, "D_NIGHT");
        await f.OverrideAsync(night, Saturday, "D_HC_OPT");

        var summary = await SummaryAsync(f, admin, new Filter(LegalEntityId: f.LegalEntityId), D0, D0.AddDays(6));

        var d0 = D0.ToDateTime(TimeOnly.MinValue);
        var expected = new List<(DateTime, string, int)> { (d0, f.Tag + "HC", 1), (d0, f.Tag + "HC_SANG", 1), (d0, f.Tag + "NIGHT", 1) };
        for (var i = 1; i <= 4; i++) expected.Add((d0.AddDays(i), f.Tag + "HC", 3));
        expected.Add((Saturday.ToDateTime(TimeOnly.MinValue), f.Tag + "HC", 1)); // ngày làm tuỳ chọn vẫn có mã ca
        summary.Shifts.Select(s => (s.WorkDate, s.ShiftCode, s.Count)).Should().Equal(expected);
        summary.Days.Select(d => d.ScheduledCount).Should().Equal(3, 3, 3, 3, 3, 0, 0);
        summary.Days[0].PlannedMinutes.Should().Be(480 + 240 + 480);
    }

    // ------------------------------------------------------------------ Trần và đầu vào sai

    [RosterSummaryFact]
    public async Task TooLarge_At501Employees()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        await BulkEmployeesAsync(f, 501);

        var summary = await SummaryAsync(f, admin, new Filter(LegalEntityId: f.LegalEntityId), D0, D0);

        summary.Header.Should().BeEquivalentTo(new SummaryHeader { EmployeeCount = 501, TooLarge = true, MaxEmployees = 500 });
        summary.Days.Should().BeEmpty();
        summary.Shifts.Should().BeEmpty();
    }

    [RosterSummaryFact]
    public async Task NotTooLarge_At500()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        await BulkEmployeesAsync(f, 500);

        var summary = await SummaryAsync(f, admin, new Filter(LegalEntityId: f.LegalEntityId), D0, D0);

        summary.Header.Should().BeEquivalentTo(new SummaryHeader { EmployeeCount = 500, TooLarge = false, MaxEmployees = 500 });
        summary.Days.Should().ContainSingle().Which.ScheduledCount.Should().Be(500);
        summary.Shifts.Should().ContainSingle().Which.Count.Should().Be(500);
    }

    public static IEnumerable<object[]> InvalidCases() => new[]
    {
        new object[] { "32 days" }, new object[] { "to before from" }, new object[] { "NULL from" }, new object[] { "non-JSON ids" }
    };

    [RosterSummaryTheory]
    [MemberData(nameof(InvalidCases))]
    public async Task InvalidInput_ReturnsZeroHeader_AndEmptySets(string @case)
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        await f.NewEmployeeAsync();

        DateOnly? from = D0, to = D0.AddDays(6);
        var filter = new Filter(LegalEntityId: f.LegalEntityId);
        switch (@case)
        {
            case "32 days": to = D0.AddDays(31); break;
            case "to before from": (from, to) = (to, from); break;
            case "NULL from": from = null; break;
            case "non-JSON ids": filter = filter with { EmployeeIds = "khong-phai-json" }; break;
            default: throw new ArgumentOutOfRangeException(nameof(@case), @case, null);
        }

        var summary = await SummaryAsync(f, admin, filter, from, to);

        summary.Header.Should().BeEquivalentTo(new SummaryHeader { EmployeeCount = 0, TooLarge = false, MaxEmployees = 500 }, @case);
        summary.Days.Should().BeEmpty(@case);
        summary.Shifts.Should().BeEmpty(@case);
    }

    // ------------------------------------------------------------------ Đối chiếu với hàm phút nghỉ

    [RosterSummaryFact]
    public async Task PlannedMinutes_EqualRequiredMinusApprovedLeave()
    {
        await using var f = await CreateAsync();
        var admin = await AdminAsync(f);
        var employee = await f.NewEmployeeAsync();
        await f.LeaveAsync(employee, D0, "T_PAID", "Hour", null, "08:00", "09:00");
        await f.LeaveAsync(employee, D0, "T_UNPAID", "Hour", null, "14:00", "15:00");
        await f.LeaveAsync(employee, D0, "T_PAID", "Hour", null, "15:00", "16:00", status: "Submitted");
        await f.LeaveAsync(employee, D0, "T_PAID", "Hour", null, "16:00", "17:00", status: "Rejected");

        var date = D0.ToDateTime(TimeOnly.MinValue);
        var required = await f.Connection.ExecuteScalarAsync<int>(
            "SELECT [RequiredMinutes] FROM [dbo].[fn_Ta_RosterDayMinutes](@Emp, @Date, @Date);", new { Emp = employee, Date = date }, f.Transaction);
        var leave = (await f.Connection.QueryAsync<(string Status, int Minutes)>(
            "SELECT [Status], [Minutes] FROM [dbo].[fn_Ta_RosterLeaveDayMinutes](@Emp, @Date, @Date);", new { Emp = employee, Date = date }, f.Transaction)).ToList();
        var approved = Math.Min(required, leave.Where(l => l.Status == "Approved").Sum(l => l.Minutes));
        var pending = leave.Where(l => l.Status == "Submitted").Sum(l => l.Minutes);

        var day = await OneDayAsync(f, admin, employee, D0);

        day.PlannedMinutes.Should().Be(required - approved);
        day.PlannedMinutesAtRisk.Should().Be(Math.Min(required - approved, pending));
        (day.PlannedMinutes, day.PlannedMinutesAtRisk).Should().Be((360, 60));
        day.Should().BeEquivalentTo(new { ScheduledCount = 1, WorkingCount = 1, OnLeaveSureCount = 0, MaybeAbsentCount = 0 });
    }

    // ------------------------------------------------------------------ Chống lệch bộ lọc

    /// <summary>
    /// Bộ lọc nhân viên của dòng tổng là bản chép nguyên văn của roster (kế hoạch bắt buộc chép); sửa một bên mà quên bên kia thì
    /// <c>EmployeeCount</c> lệch <c>@TotalCount</c> âm thầm. Test so định nghĩa ĐANG CHẠY của hai SP (<c>OBJECT_DEFINITION</c>):
    /// migration nào phát lại SP sau này cũng được so, không phải đoán file nào mới nhất. Mỗi đoạn neo bằng đoạn mã có sẵn trong
    /// cả hai thân (không cần thêm dấu vào roster), so sau khi bỏ chú thích <c>--</c> và gộp khoảng trắng; đoạn rỗng là lỗi.
    /// </summary>
    [RosterSummaryFact]
    public async Task EmployeeFilter_IsTheRosterFilter_Verbatim()
    {
        await using var conn = new Microsoft.Data.SqlClient.SqlConnection(TestDatabase.ConnectionString);
        await conn.OpenAsync();
        var roster = await conn.ExecuteScalarAsync<string?>("SELECT OBJECT_DEFINITION(OBJECT_ID(N'dbo.sp_Ta_Schedule_Roster_GetPaged'))");
        var summary = await conn.ExecuteScalarAsync<string?>("SELECT OBJECT_DEFINITION(OBJECT_ID(N'dbo.sp_Ta_Schedule_RosterSummary_Get'))");
        roster.Should().NotBeNullOrEmpty();
        summary.Should().NotBeNullOrEmpty();

        foreach (var (name, start, end) in FilterBlocks)
        {
            var fromRoster = Block(roster!, start, end);
            var fromSummary = Block(summary!, start, end);
            fromRoster.Should().NotBeNullOrWhiteSpace($"roster phải có đoạn '{name}' (neo '{start}' … '{end}')");
            fromSummary.Should().NotBeNullOrWhiteSpace($"dòng tổng phải có đoạn '{name}' (neo '{start}' … '{end}')");
            fromSummary.Should().Be(fromRoster, $"đoạn '{name}' của dòng tổng phải giống hệt roster, nếu không EmployeeCount ≠ @TotalCount");
        }
    }

    /// <summary>Các đoạn tạo nên bộ lọc: (tên, neo đầu — lần xuất hiện đầu tiên, neo cuối — lần đầu sau neo đầu, tính cả neo).</summary>
    private static readonly (string Name, string Start, string End)[] FilterBlocks =
    {
        ("search", "DECLARE @Search NVARCHAR(102)", "END;"),
        ("employee ids", "DECLARE @Ids TABLE", "WHERE x.[Id] IS NOT NULL;"),
        ("org unit tree", "DECLARE @Units TABLE", "INSERT @Units ([Id]) SELECT DISTINCT [Id] FROM tree;"),
        ("employee FROM / WHERE", "FROM [dbo].[Hrm_Employees] e", "LIKE @Search);")
    };

    private static string? Block(string definition, string start, string end)
    {
        var code = string.Join('\n', definition.Split('\n').Select(line =>
        {
            var comment = line.IndexOf("--", StringComparison.Ordinal);
            return comment < 0 ? line : line[..comment];
        }));
        var from = code.IndexOf(start, StringComparison.Ordinal);
        if (from < 0) return null;
        var to = code.IndexOf(end, from + start.Length, StringComparison.Ordinal);
        if (to < 0) return null;
        return System.Text.RegularExpressions.Regex.Replace(code[from..(to + end.Length)], @"\s+", " ").Trim();
    }

    // ------------------------------------------------------------------ Hỗ trợ

    private static string Json(params Guid[] ids) => JsonSerializer.Serialize(ids);

    private static async Task<Guid> AdminAsync(TaGoldenFixture f)
    {
        var admin = await f.Connection.ExecuteScalarAsync<Guid?>(
            @"SELECT TOP 1 u.[Id] FROM [dbo].[Identity_Users] u
              JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
              JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              WHERE g.[Code] = N'ADMINISTRATORS' AND u.[IsActive] = 1", transaction: f.Transaction);
        admin.Should().NotBeNull("lane database phải có tài khoản quản trị từ seed");
        return admin!.Value;
    }

    /// <summary><paramref name="count"/> nhân viên của pháp nhân golden, hợp đồng từ 01/01/2098, chèn theo tập (không vòng lặp).</summary>
    internal static Task BulkEmployeesAsync(TaGoldenFixture f, int count)
        => f.ExecAsync(
            @"DECLARE @t TABLE ([N] INT PRIMARY KEY, [Party] UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(), [Emp] UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                                [Employment] UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID());
              INSERT @t ([N]) SELECT TOP (@Count) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) FROM sys.all_objects a CROSS JOIN sys.all_objects b;
              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) SELECT [Party], 'Person', @Tag + 'B' + CAST([N] AS NVARCHAR(10)) FROM @t;
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) SELECT [Party], N'Hàng loạt', N'NV ' + CAST([N] AS NVARCHAR(10)) FROM @t;
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status])
              SELECT [Emp], @Tag + 'B' + CAST([N] AS NVARCHAR(10)), [Party], @Le, N'Thử', N'NV', 'Active' FROM @t;
              INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) SELECT [Employment], [Emp], @Le, '2098-01-01', 1 FROM @t;
              INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom])
              SELECT [Employment], [Emp], N'Phòng thử', N'NV', 1, '2098-01-01' FROM @t;",
            new { Count = count, f.Tag, Le = f.LegalEntityId });

    private static async Task<(int PageRows, int TotalCount)> RosterAsync(TaGoldenFixture f, Guid userId, Filter filter, DateOnly from, DateOnly to, int pageSize)
    {
        var p = new DynamicParameters(new
        {
            CurrentUserId = userId, filter.LegalEntityId, filter.BranchId, filter.OrgUnitId, filter.SearchTerm, filter.EmployeeIds,
            FromDate = from.ToDateTime(TimeOnly.MinValue), ToDate = to.ToDateTime(TimeOnly.MinValue), PageNumber = 1, PageSize = pageSize
        });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var rows = (await f.Connection.QueryAsync("sp_Ta_Schedule_Roster_GetPaged", p, f.Transaction, commandType: CommandType.StoredProcedure)).Count();
        return (rows, p.Get<int>("TotalCount"));
    }

    private static async Task<Summary> SummaryAsync(TaGoldenFixture f, Guid userId, Filter filter, DateOnly? from, DateOnly? to)
    {
        using var multi = await f.Connection.QueryMultipleAsync("sp_Ta_Schedule_RosterSummary_Get", new
        {
            CurrentUserId = userId, filter.LegalEntityId, filter.BranchId, filter.OrgUnitId, filter.SearchTerm, filter.EmployeeIds,
            FromDate = from?.ToDateTime(TimeOnly.MinValue), ToDate = to?.ToDateTime(TimeOnly.MinValue)
        }, f.Transaction, commandType: CommandType.StoredProcedure);
        var header = (await multi.ReadAsync<SummaryHeader>()).ToList();
        var days = (await multi.ReadAsync<SummaryDay>()).ToList();
        var shifts = (await multi.ReadAsync<SummaryShift>()).ToList();
        header.Should().ContainSingle("RS1 luôn có đúng một dòng");
        return new Summary(header[0], days, shifts);
    }

    private static async Task<SummaryDay> OneDayAsync(TaGoldenFixture f, Guid userId, Guid employee, DateOnly date)
    {
        var summary = await SummaryAsync(f, userId, new Filter(LegalEntityId: f.LegalEntityId, EmployeeIds: Json(employee)), date, date);
        summary.Header.EmployeeCount.Should().Be(1);
        return summary.Days.Should().ContainSingle().Subject;
    }
}
