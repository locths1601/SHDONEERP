using System.Text.Json;
using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using World = ShdOneErp.Tests.Integration.TaLeaveRequestSqlIntegrationTests.World;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Roster tổng hợp, Task 2 — migration 20261206_0182: <c>sp_Ta_Schedule_RosterRequests_GetList</c> trả các đơn nghỉ / công tác /
/// OT / trễ-sớm Submitted | Approved của các nhân viên trên trang, một dòng / (đơn, ngày công) trong khoảng, kèm cờ thao tác
/// theo từng dòng (<c>CanDecide</c> như <c>TaApprovalKernel.DecideAsync</c>, <c>DecideRoute</c>, <c>DetailScope</c>) và che
/// loại phép khi người xem không có <c>ta.leave_request.view</c> ở pháp nhân của nhân viên (spec §6.1 mục 2, §6.3; R4–R6).
/// Dùng "thế giới" thử của T19 (pháp nhân riêng, năm 2099, rollback cuối test): HrUser có view + create + approve mọi loại đơn
/// nhưng KHÔNG có ta.schedule.view; quản lý là người được giao bước 1 của đơn nhân viên.
/// </summary>
[Collection("SqlServer")]
public class TaRosterRequestsSqlIntegrationTests
{
    private const string MissingMigration = "DB chưa chạy migration 20261206_0182 (sp_Ta_Schedule_RosterRequests_GetList).";
    private const string Requirement = "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Schedule_RosterRequests_GetList') IS NULL THEN 0 ELSE 1 END";

    public sealed class RosterRequestsFactAttribute : FactAttribute
    {
        public RosterRequestsFactAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    public sealed class RosterRequestsTheoryAttribute : TheoryAttribute
    {
        public RosterRequestsTheoryAttribute() => Skip = TestDatabase.SkipReason(Requirement, MissingMigration);
    }

    // Thứ Hai 05/01/2099 … Chủ nhật 11/01/2099; thứ Tư 07/01 là ngày lễ của lịch thử, thứ Bảy / Chủ nhật nghỉ.
    private static readonly DateTime Mon = new(2099, 1, 5);
    private static readonly DateTime Sun = new(2099, 1, 11);

    private static readonly string[] ExpectedColumns =
    {
        "RequestType", "RequestId", "EmployeeId", "WorkDate", "Status", "StartAt", "EndAt", "Minutes", "RowVersion", "CanDecide",
        "DecideRoute", "DetailScope", "Unit", "HalfDaySession", "PayType", "LeaveTypeName", "Mode", "Compensation", "LateInMinutes",
        "EarlyOutMinutes", "MissionKind"
    };

    public sealed class RosterRequestRow
    {
        public string RequestType { get; set; } = string.Empty;
        public Guid RequestId { get; set; }
        public Guid EmployeeId { get; set; }
        public DateTime WorkDate { get; set; }
        public string Status { get; set; } = string.Empty;
        public DateTime? StartAt { get; set; }
        public DateTime? EndAt { get; set; }
        public int Minutes { get; set; }
        public byte[] RowVersion { get; set; } = Array.Empty<byte>();
        public bool CanDecide { get; set; }
        public string? DecideRoute { get; set; }
        public string? DetailScope { get; set; }
        public string? Unit { get; set; }
        public string? HalfDaySession { get; set; }
        public string? PayType { get; set; }
        public string? LeaveTypeName { get; set; }
        public string? Mode { get; set; }
        public string? Compensation { get; set; }
        public int? LateInMinutes { get; set; }
        public int? EarlyOutMinutes { get; set; }
        public string? MissionKind { get; set; }
    }

    // ------------------------------------------------------------------ Trạng thái và hình dạng

    [RosterRequestsFact]
    public async Task OnlySubmittedAndApproved_AreReturned()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        // Mỗi loại: 5 đơn trên 5 ngày làm khác nhau, rồi đặt trạng thái Draft / Submitted / Approved / Rejected / Cancelled.
        var days = new[] { Mon, Mon.AddDays(1), Mon.AddDays(3), Mon.AddDays(4), Mon.AddDays(7) };
        var statuses = new[] { "Draft", "Submitted", "Approved", "Rejected", "Cancelled" };
        var created = new List<(string Type, string Table, Guid Id, string Status)>();
        for (var i = 0; i < days.Length; i++)
        {
            created.Add(("Leave", "Ta_LeaveRequests", await LeaveAsync(world, days[i], days[i]), statuses[i]));
            created.Add(("Mission", "Ta_MissionRequests", await MissionAsync(world, days[i], days[i], "Day"), statuses[i]));
            created.Add(("Ot", "Ta_OtRequests", await OtAsync(world, Evening(days[i])), statuses[i]));
            created.Add(("LateEarly", "Ta_LateEarlyRequests", await LateEarlyAsync(world, days[i], days[i]), statuses[i]));
        }
        foreach (var (_, table, id, status) in created.Where(c => c.Status != "Submitted"))
            await world.ExecuteAsync($"UPDATE [dbo].[{table}] SET [Status] = @status WHERE [Id] = @id", new { status, id });
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");

        var rows = await ReadAsync(world, world.HrUser, Mon, Mon.AddDays(7), world.Employee);

        rows.Select(r => (r.RequestType, r.RequestId, r.Status)).Should().BeEquivalentTo(
            created.Where(c => c.Status is "Submitted" or "Approved").Select(c => (c.Type, c.Id, c.Status)));
        rows.Should().OnlyContain(r => r.EmployeeId == world.Employee && r.RowVersion.Length == 8);
        rows.Select(r => (r.EmployeeId, r.WorkDate, r.RequestType)).Should().BeInAscendingOrder(r => r.WorkDate);
    }

    [RosterRequestsFact]
    public async Task NoReasonColumn_IsReturned()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        await LeaveAsync(world, Mon, Mon);
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");

        var rows = await world.QueryAsync<dynamic>(ReadSql,
            new { userId = (Guid?)world.HrUser, ids = Json(world.Employee), from = (DateTime?)Mon, to = (DateTime?)Sun });

        rows.Should().ContainSingle();
        ((IDictionary<string, object>)rows[0]).Keys.Should().Equal(ExpectedColumns);
    }

    // ------------------------------------------------------------------ Che loại phép, phạm vi nhân viên

    [RosterRequestsFact]
    public async Task LeaveType_IsMasked_WithoutLeaveView()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var id = await LeaveAsync(world, Mon, Mon);
        await GrantAsync(world, world.StrangerUser, world.LegalEntity, "ta.schedule.view");

        var masked = (await ReadAsync(world, world.StrangerUser, Mon, Sun, world.Employee)).Should().ContainSingle().Subject;
        masked.Should().BeEquivalentTo(new { RequestType = "Leave", RequestId = id, Unit = "Day", Minutes = 480, LeaveTypeName = (string?)null, PayType = (string?)null });

        await GrantAsync(world, world.StrangerUser, world.LegalEntity, "ta.leave_request.view");
        (await ReadAsync(world, world.StrangerUser, Mon, Sun, world.Employee)).Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new { RequestId = id, LeaveTypeName = "Phép năm thử", PayType = "Paid" });
    }

    [RosterRequestsFact]
    public async Task EmployeeOfAnotherLegalEntity_IsInvisible()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        await LeaveAsync(world, Mon, Mon);
        await OtAsync(world, Evening(Mon));

        // ta.schedule.view ở pháp nhân khác, hoặc đủ quyền đơn từ nhưng không có ta.schedule.view → không thấy gì.
        var otherLe = Guid.NewGuid();
        var tag = $"RO{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        await world.ExecuteAsync("INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@otherLe, @tag, N'PN khác ' + @tag)", new { otherLe, tag });
        await GrantAsync(world, world.StrangerUser, otherLe, "ta.schedule.view", "ta.leave_request.view", "ta.leave_request.approve");
        (await ReadAsync(world, world.StrangerUser, Mon, Sun, world.Employee)).Should().BeEmpty();
        (await ReadAsync(world, world.HrUser, Mon, Sun, world.Employee)).Should().BeEmpty("HR không có ta.schedule.view");

        await GrantAsync(world, world.StrangerUser, world.LegalEntity, "ta.schedule.view");
        (await ReadAsync(world, world.StrangerUser, Mon, Sun, world.Employee)).Select(r => r.RequestType).Should().BeEquivalentTo("Leave", "Ot");
    }

    // ------------------------------------------------------------------ CanDecide / DecideRoute / DetailScope

    [RosterRequestsFact]
    public async Task CanDecide_Owner_False()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        await LeaveAsync(world, Mon, Mon);
        // Chủ đơn không tự duyệt, kể cả khi có quyền duyệt thay.
        await GrantAsync(world, world.EmployeeUser, world.LegalEntity, "ta.schedule.view", "ta.leave_request.approve");

        (await ReadAsync(world, world.EmployeeUser, Mon, Sun, world.Employee)).Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new { Status = "Submitted", CanDecide = false, DecideRoute = (string?)null, DetailScope = "me" });
    }

    [RosterRequestsFact]
    public async Task CanDecide_Assignee_True_RouteMe()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        await LeaveAsync(world, Mon, Mon);
        await MissionAsync(world, Mon.AddDays(1), Mon.AddDays(1), "Day");
        await OtAsync(world, Evening(Mon));
        await LateEarlyAsync(world, Mon, Mon);
        await GrantAsync(world, world.ManagerUser, world.LegalEntity, "ta.schedule.view");

        var rows = await ReadAsync(world, world.ManagerUser, Mon, Sun, world.Employee);

        rows.Select(r => r.RequestType).Should().BeEquivalentTo("Leave", "Mission", "Ot", "LateEarly");
        rows.Should().OnlyContain(r => r.CanDecide && r.DecideRoute == "Me" && r.DetailScope == "me");
    }

    [RosterRequestsFact]
    public async Task CanDecide_ApproveHolder_True_RouteHr()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        await LeaveAsync(world, Mon, Mon);
        await MissionAsync(world, Mon.AddDays(1), Mon.AddDays(1), "Day");
        await OtAsync(world, Evening(Mon));
        await LateEarlyAsync(world, Mon, Mon);
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");
        // Người chỉ xem lịch: không duyệt được, không mở được đơn.
        await GrantAsync(world, world.StrangerUser, world.LegalEntity, "ta.schedule.view");

        var forHr = await ReadAsync(world, world.HrUser, Mon, Sun, world.Employee);
        forHr.Should().HaveCount(4);
        forHr.Should().OnlyContain(r => r.CanDecide && r.DecideRoute == "Hr" && r.DetailScope == "hr");

        var forViewer = await ReadAsync(world, world.StrangerUser, Mon, Sun, world.Employee);
        forViewer.Should().HaveCount(4);
        forViewer.Should().OnlyContain(r => !r.CanDecide && r.DecideRoute == null && r.DetailScope == null);
    }

    [RosterRequestsFact]
    public async Task CanDecide_DecidedAnEarlierLevel_False()
    {
        await using var world = await World.CreateAsync();
        var (director, directorUser) = await AddDirectorAsync(world);
        await world.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_ApprovalLevelRules] ([LegalEntityId],[RequestType],[ConditionType],[Threshold],[ApproverEmployeeId],[SortOrder])
              VALUES (@le, N'Leave', N'LeaveDaysAbove', 3, @director, 1)", new { le = world.LegalEntity, director });
        world.SignIn(world.EmployeeUser);
        var id = await LeaveAsync(world, Mon, Sun); // 4 ngày làm > 3 → hai cấp: quản lý rồi giám đốc
        // Quản lý có cả quyền duyệt thay: trước khi quyết định cấp 1 thì được duyệt (đường HR).
        await GrantAsync(world, world.ManagerUser, world.LegalEntity, "ta.schedule.view", "ta.leave_request.approve");
        await GrantAsync(world, directorUser, world.LegalEntity, "ta.schedule.view");
        (await ReadAsync(world, world.ManagerUser, Mon, Sun, world.Employee)).Should().OnlyContain(r => r.CanDecide && r.DecideRoute == "Hr");
        (await ReadAsync(world, directorUser, Mon, Sun, world.Employee)).Should().OnlyContain(r => !r.CanDecide, "cấp 2 chưa tới lượt và giám đốc không có quyền duyệt thay");

        world.SignIn(world.ManagerUser);
        var rowVersion = (await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self))!.RowVersionBase64;
        (await world.Leave.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = rowVersion })).Success.Should().BeTrue();

        var forManager = await ReadAsync(world, world.ManagerUser, Mon, Sun, world.Employee);
        forManager.Should().HaveCount(4).And.OnlyContain(r => r.Status == "Submitted" && !r.CanDecide && r.DecideRoute == null,
            "người đã quyết định cấp 1 không quyết định tiếp cấp sau, kể cả khi có quyền duyệt thay");
        (await ReadAsync(world, directorUser, Mon, Sun, world.Employee)).Should().HaveCount(4)
            .And.OnlyContain(r => r.CanDecide && r.DecideRoute == "Me" && r.DetailScope == "me");
    }

    [RosterRequestsFact]
    public async Task CanDecide_Approved_False()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var id = await LeaveAsync(world, Mon, Mon);
        world.SignIn(world.ManagerUser);
        var rowVersion = (await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self))!.RowVersionBase64;
        (await world.Leave.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = rowVersion })).Success.Should().BeTrue();
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");
        await GrantAsync(world, world.ManagerUser, world.LegalEntity, "ta.schedule.view");

        (await ReadAsync(world, world.HrUser, Mon, Sun, world.Employee)).Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new { Status = "Approved", CanDecide = false, DecideRoute = (string?)null, DetailScope = "hr" });
        (await ReadAsync(world, world.ManagerUser, Mon, Sun, world.Employee)).Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new { Status = "Approved", CanDecide = false, DecideRoute = (string?)null, DetailScope = "me" });
    }

    [RosterRequestsFact]
    public async Task DetailScope_Hr_WithView_Me_ForAssignee_Null_ForScheduleViewerOnly()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        await OtAsync(world, Evening(Mon));
        foreach (var user in new[] { world.HrUser, world.ManagerUser, world.StrangerUser, world.EmployeeUser })
            await GrantAsync(world, user, world.LegalEntity, "ta.schedule.view");

        async Task<string?> ScopeOf(Guid user) => (await ReadAsync(world, user, Mon, Sun, world.Employee)).Should().ContainSingle().Subject.DetailScope;
        (await ScopeOf(world.HrUser)).Should().Be("hr");
        (await ScopeOf(world.ManagerUser)).Should().Be("me", "người được giao");
        (await ScopeOf(world.EmployeeUser)).Should().Be("me", "chủ đơn (R5)");
        (await ScopeOf(world.StrangerUser)).Should().BeNull("chỉ có quyền xem lịch");

        // R5: có quyền duyệt thay mà không có quyền xem đơn → mở được qua đường "me".
        await GrantAsync(world, world.StrangerUser, world.LegalEntity, "ta.ot_request.approve");
        (await ScopeOf(world.StrangerUser)).Should().Be("me");
    }

    // ------------------------------------------------------------------ Trải ngày, gộp khoảng, cắt theo khoảng

    [RosterRequestsFact]
    public async Task LateEarly_SpreadsOver_RequiredDays_InRange()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var id = await LateEarlyAsync(world, Mon, Sun, late: 60, early: 15);
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");

        var rows = await ReadAsync(world, world.HrUser, Mon, Sun, world.Employee);

        // Thứ Hai → thứ Sáu có giờ chuẩn (kể cả thứ Tư lễ — R6); thứ Bảy / Chủ nhật không.
        rows.Select(r => r.WorkDate).Should().Equal(Mon, Mon.AddDays(1), Mon.AddDays(2), Mon.AddDays(3), Mon.AddDays(4));
        rows.Should().OnlyContain(r => r.RequestType == "LateEarly" && r.RequestId == id && r.Minutes == 75
                                       && r.LateInMinutes == 60 && r.EarlyOutMinutes == 15 && r.StartAt == null && r.EndAt == null);
    }

    [RosterRequestsFact]
    public async Task MultiIntervalLeave_SameDay_IsOneRow()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var id = await LeaveAsync(world, Mon, Mon, "Hour", "08:00", "09:00");
        await world.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_LeaveRequestIntervals] ([LeaveRequestId],[WorkDate],[Unit],[HalfDaySession],[StartAt],[EndAt],[Minutes])
              VALUES (@id, @day, N'Hour', NULL, @start, @end, 60)", new { id, day = Mon, start = Mon.AddHours(14), end = Mon.AddHours(15) });
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");

        (await ReadAsync(world, world.HrUser, Mon, Sun, world.Employee)).Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            RequestType = "Leave", RequestId = id, WorkDate = Mon, Unit = "Hour", Minutes = 120,
            StartAt = (DateTime?)Mon.AddHours(8), EndAt = (DateTime?)Mon.AddHours(15)
        });
    }

    [RosterRequestsFact]
    public async Task Requests_StraddlingTheRange_ReturnOnlyInRangeDays()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var leave = await LeaveAsync(world, Mon, Mon.AddDays(4));                  // 05–09/01
        var mission = await MissionAsync(world, Mon.AddDays(7), Mon.AddDays(11), "MultiDay"); // 12–16/01
        var lateEarly = await LateEarlyAsync(world, Mon, Mon.AddDays(11));          // 05–16/01
        await OtAsync(world, Evening(Mon.AddDays(2)));                               // 07/01: ngoài khoảng
        var otInside = await OtAsync(world, Evening(Mon.AddDays(8)));               // 13/01
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");

        var from = Mon.AddDays(3); // thứ Năm 08/01
        var to = Mon.AddDays(8);   // thứ Ba 13/01
        var rows = await ReadAsync(world, world.HrUser, from, to, world.Employee);

        rows.Select(r => (r.RequestType, r.RequestId, r.WorkDate)).Should().Equal(
            ("LateEarly", lateEarly, from), ("Leave", leave, from),
            ("LateEarly", lateEarly, from.AddDays(1)), ("Leave", leave, from.AddDays(1)),
            ("LateEarly", lateEarly, to.AddDays(-1)), ("Mission", mission, to.AddDays(-1)),
            ("LateEarly", lateEarly, to), ("Mission", mission, to), ("Ot", otInside, to));
    }

    [RosterRequestsFact]
    public async Task OtByHour_HasNoTimes_AndRequestedMinutes()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var byHour = await OtAsync(world, new CreateMyTaOtRequestRequest
        {
            WorkDate = Mon, Mode = "ByHour", BeforeNonOtHours = 0.5m, AfterNonOtHours = 1.25m, Compensation = "Pay"
        });
        var range = await OtAsync(world, Evening(Mon.AddDays(1)));
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");

        var rows = await ReadAsync(world, world.HrUser, Mon, Sun, world.Employee);

        rows.Should().HaveCount(2);
        rows[0].Should().BeEquivalentTo(new
        {
            RequestType = "Ot", RequestId = byHour, WorkDate = Mon, Mode = "ByHour", Compensation = "Pay", Minutes = 105,
            StartAt = (DateTime?)null, EndAt = (DateTime?)null
        });
        rows[1].Should().BeEquivalentTo(new
        {
            RequestType = "Ot", RequestId = range, WorkDate = Mon.AddDays(1), Mode = "TimeRange", Minutes = 150,
            StartAt = (DateTime?)Mon.AddDays(1).AddHours(17.5), EndAt = (DateTime?)Mon.AddDays(1).AddHours(20)
        });
    }

    [RosterRequestsFact]
    public async Task AllMissionKinds_AreReturned()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var domestic = await MissionAsync(world, Mon, Mon, "Day", "Domestic");
        var overseas = await MissionAsync(world, Mon.AddDays(1), Mon.AddDays(1), "Day", "Overseas");
        var wfh = await MissionAsync(world, Mon.AddDays(3), Mon.AddDays(3), "Day", "Wfh");
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");

        var rows = await ReadAsync(world, world.HrUser, Mon, Sun, world.Employee);

        rows.Select(r => (r.RequestId, r.MissionKind, r.Unit, r.Minutes)).Should().Equal(
            (domestic, "Domestic", "Day", 480), (overseas, "Overseas", "Day", 480), (wfh, "Wfh", "Day", 480));
        rows.Should().OnlyContain(r => r.RequestType == "Mission" && r.StartAt != null && r.EndAt != null);
    }

    // ------------------------------------------------------------------ Fail closed

    public static IEnumerable<object[]> FailClosedCases() => new[]
    {
        new object[] { "101 ids" }, new object[] { "32 days" }, new object[] { "non-JSON ids" }, new object[] { "empty array" },
        new object[] { "no valid GUID" }, new object[] { "NULL user" }, new object[] { "to before from" }
    };

    [RosterRequestsTheory]
    [MemberData(nameof(FailClosedCases))]
    public async Task FailClosed_Returns_Nothing(string @case)
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        await LeaveAsync(world, Mon, Mon);
        await GrantAsync(world, world.HrUser, world.LegalEntity, "ta.schedule.view");
        (await ReadAsync(world, world.HrUser, Mon, Sun, world.Employee)).Should().ContainSingle("cùng dữ liệu, tham số hợp lệ");

        Guid? user = world.HrUser;
        var ids = Json(world.Employee);
        DateTime? from = Mon, to = Sun;
        switch (@case)
        {
            case "101 ids": ids = Json(Enumerable.Range(0, 100).Select(_ => Guid.NewGuid()).Prepend(world.Employee).ToArray()); break;
            case "32 days": to = Mon.AddDays(31); break;
            case "non-JSON ids": ids = "khong-phai-json"; break;
            case "empty array": ids = "[]"; break;
            case "no valid GUID": ids = "[\"khong-phai-guid\", 1]"; break;
            case "NULL user": user = null; break;
            case "to before from": from = Sun; to = Mon; break;
            default: throw new ArgumentOutOfRangeException(nameof(@case), @case, null);
        }

        (await world.QueryAsync<RosterRequestRow>(ReadSql, new { userId = user, ids, from, to })).Should().BeEmpty(@case);
    }

    // ------------------------------------------------------------------ Hỗ trợ

    private const string ReadSql =
        "EXEC [dbo].[sp_Ta_Schedule_RosterRequests_GetList] @CurrentUserId = @userId, @EmployeeIds = @ids, @FromDate = @from, @ToDate = @to";

    private static string Json(params Guid[] ids) => JsonSerializer.Serialize(ids);

    private static Task<List<RosterRequestRow>> ReadAsync(World world, Guid userId, DateTime from, DateTime to, params Guid[] employees)
        => world.QueryAsync<RosterRequestRow>(ReadSql, new { userId = (Guid?)userId, ids = Json(employees), from = (DateTime?)from, to = (DateTime?)to });

    /// <summary>Nhóm phạm vi LegalEntity riêng cho <paramref name="userId"/> tại <paramref name="legalEntityId"/> với các mã quyền cho trước.</summary>
    private static Task GrantAsync(World world, Guid userId, Guid legalEntityId, params string[] codes)
        => world.ExecuteAsync(
            @"DECLARE @Group UNIQUEIDENTIFIER = NEWID();
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@Group, LEFT(CONVERT(NVARCHAR(36), @Group), 20), N'Nhóm roster thử', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@userId, @Group, @legalEntityId);
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @Group, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN @codes;",
            new { userId, legalEntityId, codes });

    private static async Task<Guid> LeaveAsync(World world, DateTime from, DateTime to, string unit = "Day", string? start = null, string? end = null)
    {
        var created = await world.Leave.CreateMineAsync(new CreateMyTaLeaveRequestRequest
        {
            LeaveTypeId = world.LeaveTypeId, FromDate = from, ToDate = to, Unit = unit, StartTime = start, EndTime = end, Reason = "Bí mật"
        });
        created.Success.Should().BeTrue(created.Message);
        return created.Data!.Id;
    }

    private static async Task<Guid> MissionAsync(World world, DateTime from, DateTime to, string unit, string kind = "Domestic")
    {
        var created = await world.Mission.CreateMineAsync(new CreateMyTaMissionRequestRequest
        {
            MissionKind = kind, Unit = unit, FromDate = from, ToDate = to, Location = "Chi nhánh thử", Purpose = "Gặp khách hàng",
            CountryCode = kind == "Overseas" ? "JP" : null
        });
        created.Success.Should().BeTrue(created.Message);
        return created.Data!.Id;
    }

    private static CreateMyTaOtRequestRequest Evening(DateTime day) => new()
    {
        WorkDate = day, Mode = "TimeRange", StartTime = "17:30", EndTime = "20:00", Compensation = "Pay", Reason = "Bí mật"
    };

    private static async Task<Guid> OtAsync(World world, CreateMyTaOtRequestRequest payload)
    {
        var created = await world.Ot.CreateMineAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        return created.Data!.Id;
    }

    private static async Task<Guid> LateEarlyAsync(World world, DateTime from, DateTime to, int late = 30, int early = 0)
    {
        var created = await world.LateEarly.CreateMineAsync(new CreateMyTaLateEarlyRequestRequest
        {
            FromDate = from, ToDate = to, LateInMinutes = late, EarlyOutMinutes = early, ReasonType = "Personal", Reason = "Bí mật"
        });
        created.Success.Should().BeTrue(created.Message);
        return created.Data!.Id;
    }

    /// <summary>Giám đốc: nhân viên có tài khoản trong pháp nhân thử (không có quyền ta.* nào).</summary>
    private static async Task<(Guid Employee, Guid User)> AddDirectorAsync(World world)
    {
        var employee = Guid.NewGuid();
        var user = Guid.NewGuid();
        var party = Guid.NewGuid();
        var tag = $"GD{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        await world.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName]) VALUES (@user, LOWER(@tag), LOWER(@tag) + '@thu.local', 'x', N'GĐ thử');
              INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@party, 'Person', @tag);
              INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@party, N'Đốc', N'GIÁM ' + @tag);
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[UserId],[LegalEntityId],[Department],[JobTitle],[Status])
              VALUES (@employee, @tag, @party, @user, @le, N'Ban GĐ', N'Giám đốc', 'Active');",
            new { employee, user, party, tag, le = world.LegalEntity });
        return (employee, user);
    }
}
