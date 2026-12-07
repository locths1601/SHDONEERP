using System.Data;
using System.Data.Common;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Báo cáo công việc theo kỳ (migration 0184) trên SQL Server thật — mọi thay đổi rollback.
/// Ngày cố định qua @AsOfDate: Thứ Tư 13/03/2030 → tuần này 11–17/03 (đang diễn ra, tính tới 13/03),
/// tuần trước 04–10/03 (so cùng số ngày: tới 06/03).
/// </summary>
[Collection("SqlServer")]
public class TaskReportPeriodSqlIntegrationTests
{
    public sealed class TaskReportFactAttribute : FactAttribute
    {
        public TaskReportFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN COUNT(1) = 2 THEN 1 ELSE 0 END FROM sys.procedures WHERE name IN ('sp_Task_Report_GetUserDetail', 'sp_Task_Report_GetTrend')",
                "DB chưa chạy migration 0184/0185 (sp_Task_Report_GetUserDetail, sp_Task_Report_GetTrend).");
        }
    }

    private static readonly DateTime AsOf = new(2030, 3, 13);

    private static ShdOneErpDbContext NewContext() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);

    private sealed class Fixture
    {
        public required DbConnection Conn { get; init; }
        public required DbTransaction Tx { get; init; }
        public required string Tag { get; init; }
        private int _seq;

        public async Task<Guid> Task(Guid assignee, DateTime planned, DateTime? due, string status = "Todo", DateTime? completed = null)
        {
            var id = Guid.NewGuid();
            await Conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Task_Tasks] ([Id], [Code], [Title], [Status], [PlannedDate], [DueDate], [CompletedDate],
                                                 [AssigneeUserId], [CreatedByUserId], [BlockedReason])
                  VALUES (@id, @code, @title, @status, @planned, @due, @completed, @assignee, @assignee,
                          CASE WHEN @status = N'Blocked' THEN N'Chờ số liệu' END)",
                new { id, code = $"{Tag}-{++_seq}", title = $"Việc thử {_seq}", status, planned, due, completed, assignee }, Tx);
            return id;
        }

        public Task Log(Guid taskId, Guid user, DateTime date, string? difficulty = null) =>
            Conn.ExecuteAsync(
                @"INSERT INTO [dbo].[Task_TaskWorkLogs] ([TaskId], [LogDate], [Hours], [Content], [Difficulty], [CreatedByUserId])
                  VALUES (@taskId, @date, 2, N'Đã làm', @difficulty, @user)",
                new { taskId, date, difficulty, user }, Tx);

        public async Task<(IDictionary<string, object> Period, List<IDictionary<string, object>> Users)> Report(
            Guid viewer, string periodType, DateTime? anchor = null)
        {
            using var grid = await Conn.QueryMultipleAsync("dbo.sp_Task_Report_GetPeriod",
                new { CurrentUserId = viewer, PeriodType = periodType, AnchorDate = anchor, AsOfDate = AsOf }, Tx,
                commandType: CommandType.StoredProcedure);
            var period = (IDictionary<string, object>)(await grid.ReadAsync()).Single();
            var users = (await grid.ReadAsync()).Select(r => (IDictionary<string, object>)r).ToList();
            return (period, users);
        }
    }

    [TaskReportFact]
    public async Task PeriodReport_FixesNoDataOverdueInProgressAndRateDefinitions()
    {
        await using var context = NewContext();
        await using var tx = await context.Database.BeginTransactionAsync();
        var f = new Fixture
        {
            Conn = context.Database.GetDbConnection(),
            Tx = context.Database.CurrentTransaction!.GetDbTransaction(),
            Tag = $"RP{Guid.NewGuid():N}"[..14],
        };

        var viewer = new User(f.Tag + "v", f.Tag + "v@test.local", string.Empty, "Người xem " + f.Tag);
        var stalled = new User(f.Tag + "a", f.Tag + "a@test.local", string.Empty, "Thử A " + f.Tag);
        var busy = new User(f.Tag + "b", f.Tag + "b@test.local", string.Empty, "Thử B " + f.Tag);
        var idleAccount = new User(f.Tag + "c", f.Tag + "c@test.local", string.Empty, "Tài khoản hệ thống " + f.Tag);
        var blocked = new User(f.Tag + "d", f.Tag + "d@test.local", string.Empty, "Thử D " + f.Tag);
        context.Users.AddRange(viewer, stalled, busy, idleAccount, blocked);
        await context.SaveChangesAsync();
        await f.Conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId], [UserGroupId])
              SELECT @viewer, [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS'",
            new { viewer = viewer.Id }, f.Tx);

        // A: một việc quá hạn từ tháng trước, không làm gì.
        await f.Task(stalled.Id, new DateTime(2030, 2, 1), new DateTime(2030, 2, 5));

        // B: cùng một việc quá hạn tồn ở cả hai kỳ + việc trong kỳ.
        await f.Task(busy.Id, new DateTime(2030, 2, 1), new DateTime(2030, 2, 5));
        await f.Task(busy.Id, new DateTime(2030, 3, 4), new DateTime(2030, 3, 5), "Done", new DateTime(2030, 3, 5));   // kỳ trước, trong khoảng so sánh
        await f.Task(busy.Id, new DateTime(2030, 3, 8), new DateTime(2030, 3, 9), "Done", new DateTime(2030, 3, 9));   // kỳ trước, SAU khoảng so sánh (06/03)
        await f.Task(busy.Id, new DateTime(2030, 3, 11), new DateTime(2030, 3, 11), "Done", new DateTime(2030, 3, 12)); // xong trễ 1 ngày
        await f.Task(busy.Id, new DateTime(2030, 3, 12), null, "Done", new DateTime(2030, 3, 12));                     // xong, không có hạn
        await f.Task(busy.Id, new DateTime(2030, 3, 13), new DateTime(2030, 3, 20));                                   // kế hoạch hôm nay, chưa xong
        await f.Task(busy.Id, new DateTime(2030, 3, 15), new DateTime(2030, 3, 15));                                   // kế hoạch sau hôm nay

        // D: một việc đang vướng + một việc xong tuần trước (để D có hoạt động khi xem tuần trước).
        await f.Task(blocked.Id, new DateTime(2030, 3, 12), new DateTime(2030, 3, 20), "Blocked");
        await f.Task(blocked.Id, new DateTime(2030, 3, 5), new DateTime(2030, 3, 5), "Done", new DateTime(2030, 3, 5));

        var (period, users) = await f.Report(viewer.Id, "Week");
        Row Get(User u) => new(users.Single(r => (Guid)r["UserId"] == u.Id));

        // L3: kỳ đang diễn ra → so cùng số ngày đã qua.
        period["IsInProgress"].Should().Be(true);
        period["CurrentFrom"].Should().Be(new DateTime(2030, 3, 11));
        period["CurrentEffectiveTo"].Should().Be(new DateTime(2030, 3, 13));
        period["PreviousEffectiveTo"].Should().Be(new DateTime(2030, 3, 6));

        // L1: quá hạn tồn mà không làm gì → Cần chú ý, không phải "Chưa có dữ liệu".
        var a = Get(stalled);
        a.Str("Trend").Should().Be("NeedsAttention");
        a.Str("TrendReason").Should().Be("StalledOverdue");

        var b = Get(busy);
        // L2: việc quá hạn cũ là số TỒN ở cả hai kỳ, không thành "tăng"; việc xong trễ là phát sinh mới trong kỳ.
        b.Int("PrevOverdue").Should().Be(1);
        b.Int("CurOverdue").Should().Be(1);
        b.Int("CurNewOverdue").Should().Be(1);
        // L3: việc xong 09/03 nằm sau khoảng so sánh của kỳ trước.
        b.Int("PrevDone").Should().Be(1);
        // L7: 3 việc kế hoạch tới hôm nay (không tính việc 15/03), 2 việc đã xong.
        b.Int("CurPlanned").Should().Be(3);
        b.Int("CurPlanDone").Should().Be(2);
        b.Int("CurCompletionRate").Should().Be(67);
        // L6: việc không hạn không vào mẫu số tỷ lệ đúng hạn.
        b.Int("CurDone").Should().Be(2);
        b.Int("CurDueDone").Should().Be(1);
        b.Int("CurOnTimeRate").Should().Be(0);
        b.Str("Trend").Should().Be("Improving");
        b.Str("TrendReason").Should().Be("DoneUp");

        // L9: tài khoản không có hồ sơ nhân sự và không có hoạt động bị ẩn; có hoạt động thì vẫn hiện (A, B).
        users.Should().NotContain(r => (Guid)r["UserId"] == idleAccount.Id);

        // L5: việc đang vướng chỉ tính khi kỳ hiện tại chứa hôm nay.
        Get(blocked).Obj("BlockedNow").Should().Be(1);
        var (_, pastUsers) = await f.Report(viewer.Id, "Week", new DateTime(2030, 3, 4));
        new Row(pastUsers.Single(r => (Guid)r["UserId"] == blocked.Id)).Obj("BlockedNow").Should().BeNull();

        // L4: kỳ Ngày vào Thứ Hai so với Thứ Sáu trước đó.
        var (dayPeriod, _) = await f.Report(viewer.Id, "Day", new DateTime(2030, 3, 11));
        dayPeriod["PreviousFrom"].Should().Be(new DateTime(2030, 3, 8));
        dayPeriod["PreviousTo"].Should().Be(new DateTime(2030, 3, 8));
        dayPeriod["IsInProgress"].Should().Be(false);
    }

    [TaskReportFact]
    public async Task UserDetail_ReturnsOnlyTheTwoPeriods_AndFailsClosedForUsersOutsideScope()
    {
        await using var context = NewContext();
        await using var tx = await context.Database.BeginTransactionAsync();
        var f = new Fixture
        {
            Conn = context.Database.GetDbConnection(),
            Tx = context.Database.CurrentTransaction!.GetDbTransaction(),
            Tag = $"RD{Guid.NewGuid():N}"[..14],
        };

        var owner = new User(f.Tag + "o", f.Tag + "o@test.local", string.Empty, "Thử chủ việc " + f.Tag);
        var stranger = new User(f.Tag + "s", f.Tag + "s@test.local", string.Empty, "Thử người ngoài " + f.Tag);
        context.Users.AddRange(owner, stranger);
        await context.SaveChangesAsync();

        var task = await f.Task(owner.Id, new DateTime(2030, 3, 8), new DateTime(2030, 3, 20));
        await f.Log(task, owner.Id, new DateTime(2030, 3, 8));                    // Thứ Sáu = kỳ trước
        await f.Log(task, owner.Id, new DateTime(2030, 3, 9), "Thiếu số liệu");   // Thứ Bảy = ngoài cả hai kỳ
        await f.Log(task, owner.Id, new DateTime(2030, 3, 11), "Chờ duyệt");      // Thứ Hai = kỳ này

        async Task<(List<dynamic> Acts, List<dynamic> Tasks, List<dynamic> Diffs)> Detail(Guid viewer)
        {
            using var grid = await f.Conn.QueryMultipleAsync("dbo.sp_Task_Report_GetUserDetail",
                new { CurrentUserId = viewer, UserId = owner.Id, PeriodType = "Day", AnchorDate = new DateTime(2030, 3, 11), AsOfDate = AsOf },
                f.Tx, commandType: CommandType.StoredProcedure);
            return ((await grid.ReadAsync()).ToList(), (await grid.ReadAsync()).ToList(), (await grid.ReadAsync()).ToList());
        }

        var own = await Detail(owner.Id);
        own.Acts.Select(x => ((DateTime)x.LogDate, (string)x.Period)).Should().BeEquivalentTo(new[]
        {
            (new DateTime(2030, 3, 11), "Current"),
            (new DateTime(2030, 3, 8), "Previous"),
        });
        ((string)own.Tasks.Should().ContainSingle().Which.Period).Should().Be("Previous");
        ((string)own.Diffs.Should().ContainSingle().Which.Content).Should().Be("Chờ duyệt");

        var outside = await Detail(stranger.Id);
        outside.Acts.Should().BeEmpty("người xem không quản lý chủ việc");
        outside.Tasks.Should().BeEmpty();
        outside.Diffs.Should().BeEmpty();
    }

    [TaskReportFact]
    public async Task Trend_SumsEachPeriod_WithSameMetricDefinitions_AndScope()
    {
        await using var context = NewContext();
        await using var tx = await context.Database.BeginTransactionAsync();
        var f = new Fixture
        {
            Conn = context.Database.GetDbConnection(),
            Tx = context.Database.CurrentTransaction!.GetDbTransaction(),
            Tag = $"RT{Guid.NewGuid():N}"[..14],
        };

        var owner = new User(f.Tag + "o", f.Tag + "o@test.local", string.Empty, "Thử xu hướng " + f.Tag);
        var stranger = new User(f.Tag + "s", f.Tag + "s@test.local", string.Empty, "Thử người ngoài " + f.Tag);
        context.Users.AddRange(owner, stranger);
        await context.SaveChangesAsync();

        await f.Task(owner.Id, new DateTime(2030, 2, 1), new DateTime(2030, 2, 5));                                       // quá hạn tồn ở mọi kỳ
        await f.Task(owner.Id, new DateTime(2030, 3, 4), new DateTime(2030, 3, 5), "Done", new DateTime(2030, 3, 5));     // tuần trước, đúng hạn
        var late = await f.Task(owner.Id, new DateTime(2030, 3, 11), new DateTime(2030, 3, 11), "Done", new DateTime(2030, 3, 12)); // tuần này, trễ
        await f.Task(owner.Id, new DateTime(2030, 3, 15), new DateTime(2030, 3, 15));                                     // sau hôm nay
        await f.Log(late, owner.Id, new DateTime(2030, 3, 12));

        async Task<List<dynamic>> Trend(Guid viewer) =>
            (await f.Conn.QueryAsync("dbo.sp_Task_Report_GetTrend",
                new { CurrentUserId = viewer, PeriodType = "Week", UserId = owner.Id, Periods = 3, AsOfDate = AsOf },
                f.Tx, commandType: CommandType.StoredProcedure)).ToList();

        var points = await Trend(owner.Id);
        points.Select(p => (int)p.PeriodIndex).Should().Equal(2, 1, 0);
        var cur = points[2];
        var prev = points[1];
        ((DateTime)cur.FromDate).Should().Be(new DateTime(2030, 3, 11));
        ((DateTime)cur.EffectiveTo).Should().Be(new DateTime(2030, 3, 13), "kỳ đang diễn ra tính tới hôm nay");
        ((DateTime)prev.EffectiveTo).Should().Be(new DateTime(2030, 3, 10), "kỳ cũ tính trọn kỳ");
        ((int)cur.Planned).Should().Be(1);
        ((int)cur.Done).Should().Be(1);
        ((int?)cur.OnTimeRate).Should().Be(0);
        ((int)cur.NewOverdue).Should().Be(1);
        ((decimal)cur.Hours).Should().Be(2m);
        ((int?)prev.OnTimeRate).Should().Be(100);
        points.Select(p => (int)p.Overdue).Should().Equal(1, 1, 1);

        var outside = await Trend(stranger.Id);
        outside.Select(p => (int)p.Done + (int)p.Overdue + (int)p.Planned).Should().AllBeEquivalentTo(0, "người ngoài phạm vi không thấy số liệu");
    }

    private sealed record Row(IDictionary<string, object> Values)
    {
        public object? Obj(string key) => Values[key];
        public int Int(string key) => Convert.ToInt32(Values[key]);
        public string Str(string key) => (string)Values[key];
    }
}
