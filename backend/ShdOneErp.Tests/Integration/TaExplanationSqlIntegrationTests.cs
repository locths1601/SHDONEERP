using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Events;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using World = ShdOneErp.Tests.Integration.TaLeaveRequestSqlIntegrationTests.World;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T28 — đơn giải trình công trên SQL Server thật (migration 20261205_0153 / 0154): duyệt ghi đơn + quy trình + log nguồn
/// Explanation + outbox trong MỘT transaction (lỗi lúc lưu thì không còn log nào), log qua được CHECK / FK / index duy nhất của
/// Ta_AttendanceLogs, hủy đơn đã duyệt hủy đúng các log đó, phạm vi của các SP đọc (danh sách HR, chi tiết kèm log, hộp chờ
/// duyệt, "đơn của tôi"). Dùng chung thế giới thử của đơn nghỉ (pháp nhân riêng, rollback cuối test); ngày giải trình là một
/// ngày đã qua.
/// </summary>
[Collection("SqlServer")]
public class TaExplanationSqlIntegrationTests
{
    public sealed class TaExplanationDatabaseFactAttribute : FactAttribute
    {
        public TaExplanationDatabaseFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Explanation_GetById') IS NULL OR OBJECT_ID(N'dbo.fn_Ta_Explanation_List') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0153 / 0154 (SP đọc của đơn giải trình).");
        }
    }

    private static readonly DateTime Day = new(2025, 3, 4);

    private static CreateMyTaExplanationRequest Forgot(DateTime day, string missing = "Both", string? inTime = "08:00", string? outTime = "17:30", bool outNextDay = false) => new()
    {
        WorkDate = day, MissingType = missing, ProposedInTime = inTime, ProposedOutTime = outTime, OutNextDay = outNextDay, Reason = "Quên chấm công"
    };

    private static async Task<Guid> CreateAsync(World world, CreateMyTaExplanationRequest payload)
    {
        var created = await world.Explanation.CreateMineAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        return created.Data!.Id;
    }

    private static Task<List<(DateTime LogTime, string Source, string Status, string? VoidReason)>> LogsAsync(World world, Guid explanationId)
        => world.QueryAsync<(DateTime, string, string, string?)>(
            "SELECT [LogTime], [Source], [Status], [VoidReason] FROM [dbo].[Ta_AttendanceLogs] WHERE [ExplanationId] = @explanationId ORDER BY [LogTime]",
            new { explanationId });

    private static Task<int> LogChangedCountAsync(World world)
        => world.ScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[System_OutboxMessages] WHERE [EventType] = @type AND [PayloadJson] LIKE N'%' + CONVERT(NVARCHAR(36), @emp) + N'%'",
            new { type = typeof(TaAttendanceLogChangedEvent).FullName, emp = world.Employee });

    [TaExplanationDatabaseFact]
    public async Task SubmitApproveCancel_WritesAndVoidsTheExplanationLogs_AndTheReadProceduresAreScoped()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);

        var id = await CreateAsync(world, Forgot(Day));

        // ---- Hộp "Chờ tôi duyệt" và "Đơn của tôi" chung với các loại đơn khác
        world.SignIn(world.ManagerUser);
        (await world.Inbox.GetInboxAsync("Explanation")).Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            RequestType = "Explanation", RequestId = id, Title = "Both", FromDate = Day, ToDate = Day, Reason = "Quên chấm công",
            TotalMinutes = (int?)null, TotalDays = (decimal?)null, AssignedToMe = true
        });
        (await world.Inbox.GetInboxAsync("Ot")).Should().BeEmpty();
        world.SignIn(world.EmployeeUser);
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "Explanation" })).Items.Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            RequestType = "Explanation", Id = id, Title = "Both", Unit = "Both", FromDate = Day, ToDate = Day,
            StartAt = (DateTime?)Day.AddHours(8), EndAt = (DateTime?)Day.AddHours(17.5), Status = "Submitted", ApproverUserId = (Guid?)world.ManagerUser
        });

        // ---- Danh sách HR: chỉ người có quyền xem tại pháp nhân của đơn
        world.SignIn(world.ManagerUser);
        (await world.ExplanationRead.GetPagedAsync(new TaExplanationQuery { LegalEntityId = world.LegalEntity })).TotalItems.Should().Be(0, "được giao duyệt không phải là quyền xem của HR");
        world.SignIn(world.HrUser);
        (await world.ExplanationRead.GetPagedAsync(new TaExplanationQuery { LegalEntityId = world.LegalEntity, MissingType = "Both", FromDate = Day, ToDate = Day }))
            .Items.Should().ContainSingle().Which.Should().BeEquivalentTo(new { Id = id, ProposedIn = (DateTime?)Day.AddHours(8), ProposedOut = (DateTime?)Day.AddHours(17.5), Status = "Submitted" });

        // ---- Quản lý duyệt: hai log nguồn Explanation gắn với đơn, cùng lưu với trạng thái, lịch sử và sự kiện
        world.SignIn(world.ManagerUser);
        var forManager = await world.ExplanationRead.GetByIdAsync(id, TaRequestActor.Self);
        forManager.Should().BeEquivalentTo(new { IsMine = false, CanDecide = true, Logs = new List<TaExplanationLogDto>() });
        var approved = await world.Explanation.ApproveAsync(id, new TaRequestDecisionRequest { Comment = "Đồng ý", RowVersionBase64 = forManager!.RowVersionBase64 });

        approved.Success.Should().BeTrue(approved.Message);
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_AttendanceExplanations] WHERE [Id] = @id", new { id })).Should().Be("Approved");
        (await LogsAsync(world, id)).Should().Equal((Day.AddHours(8), "Explanation", "Active", (string?)null), (Day.AddHours(17.5), "Explanation", "Active", (string?)null));
        (await LogChangedCountAsync(world)).Should().Be(2, "mỗi log tạo ra phát một sự kiện log-thay-đổi vào outbox (T18 tính lại công)");
        (await world.OutboxCountAsync<TaRequestApprovedEvent>(id)).Should().Be(1);
        var detail = await world.ExplanationRead.GetByIdAsync(id, TaRequestActor.Self);
        detail!.Logs.Select(l => (l.LogTime, l.Status)).Should().Equal((Day.AddHours(8), "Active"), (Day.AddHours(17.5), "Active"));
        detail.History.Select(h => h.Action).Should().Equal("Submit", "Approve");

        // ---- HR hủy đơn đã duyệt: đúng hai log đó bị hủy với lý do tự động
        world.SignIn(world.HrUser);
        var forHr = await world.ExplanationRead.GetByIdAsync(id, TaRequestActor.Hr);
        forHr.Should().BeEquivalentTo(new { CanHrCancel = true, Status = "Approved" });
        (await world.Explanation.CancelAsync(id, TaRequestActor.Hr, new TaRequestCancelRequest { Reason = "Khai nhầm", RowVersionBase64 = forHr!.RowVersionBase64 }))
            .Success.Should().BeTrue();

        var voided = await LogsAsync(world, id);
        voided.Should().HaveCount(2).And.OnlyContain(l => l.Status == "Voided" && l.VoidReason!.Contains("đơn giải trình"));
        (await LogChangedCountAsync(world)).Should().Be(4);
        (await world.OutboxCountAsync<TaRequestCancelledAfterApprovalEvent>(id)).Should().Be(1);
    }

    [TaExplanationDatabaseFact]
    public async Task Approve_WhenTheSaveFails_LeavesNeitherTheStatusChangeNorAnyLog()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var id = await CreateAsync(world, Forgot(Day));
        world.SignIn(world.ManagerUser);
        var seen = (await world.ExplanationRead.GetByIdAsync(id, TaRequestActor.Self))!.RowVersionBase64;
        // Ai đó sửa đơn ngay sau khi người duyệt đã đọc nó (đơn còn nằm trong DbContext với phiên bản cũ): kiểm phiên bản lúc
        // duyệt vẫn qua, nhưng lần lưu (đơn + quy trình + lịch sử + 2 log + outbox) phải hỏng toàn bộ.
        await world.ExecuteAsync("UPDATE [dbo].[Ta_AttendanceExplanations] SET [Reason] = [Reason] + N'.' WHERE [Id] = @id", new { id });

        var result = await world.Explanation.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = seen });

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        result.Message.Should().StartWith("Đơn vừa được người khác xử lý", "lỗi phải đến từ lần lưu, không phải từ bước kiểm phiên bản");
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_AttendanceExplanations] WHERE [Id] = @id", new { id })).Should().Be("Submitted");
        (await LogsAsync(world, id)).Should().BeEmpty("log và trạng thái đơn đi chung một transaction");
        (await LogChangedCountAsync(world)).Should().Be(0);
    }

    [TaExplanationDatabaseFact]
    public async Task Approve_DoesNotDuplicateAPunchAlreadyOnRecord_AndAnOvernightOutLandsOnTheNextDay()
    {
        await using var world = await World.CreateAsync();
        await world.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_AttendanceLogs] ([Id],[EmployeeId],[LegalEntityId],[LogTime],[Source]) VALUES (NEWID(), @emp, @le, @at, N'Manual')",
            new { emp = world.Employee, le = world.LegalEntity, at = Day.AddHours(22) });
        world.SignIn(world.EmployeeUser);
        var id = await CreateAsync(world, Forgot(Day, "Both", "22:00", "06:00", outNextDay: true));

        world.SignIn(world.ManagerUser);
        var seen = (await world.ExplanationRead.GetByIdAsync(id, TaRequestActor.Self))!.RowVersionBase64;
        var approved = await world.Explanation.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = seen });
        approved.Success.Should().BeTrue(approved.ErrorCode + " " + approved.Message);

        (await LogsAsync(world, id)).Should().Equal((Day.AddDays(1).AddHours(6), "Explanation", "Active", (string?)null));
        (await world.ScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[Ta_AttendanceLogs] WHERE [EmployeeId] = @emp AND [LogTime] = @at AND [Status] = N'Active'",
            new { emp = world.Employee, at = Day.AddHours(22) })).Should().Be(1);
    }

    [TaExplanationDatabaseFact]
    public async Task AnotherEmployee_SeesNothingOfSomeoneElsesExplanation_ThroughSelfService()
    {
        await using var world = await World.CreateAsync();
        // Đơn của quản lý (không có quản lý trực tiếp → chuyển người có quyền duyệt của pháp nhân).
        world.SignIn(world.ManagerUser);
        var id = await CreateAsync(world, Forgot(Day));
        (await world.Shared.GetMineAsync(new MyTaRequestQuery())).Items.Select(x => x.Id).Should().Equal(id);

        world.SignIn(world.EmployeeUser);
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "Explanation" })).TotalItems.Should().Be(0);
        (await world.ExplanationRead.GetByIdAsync(id, TaRequestActor.Self)).Should().BeNull();
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        (await world.Explanation.SubmitAsync(id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await world.Explanation.CancelAsync(id, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await world.Explanation.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("FORBIDDEN");
        (await LogsAsync(world, id)).Should().BeEmpty();

        world.SignIn(world.HrUser);
        (await world.Inbox.GetInboxAsync("Explanation")).Should().ContainSingle().Which.Should().BeEquivalentTo(new { RequestId = id, AssignedToMe = false });
        world.SignIn(world.StrangerUser);
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        (await world.ExplanationRead.GetByIdAsync(id, TaRequestActor.Self)).Should().BeNull();
        (await world.ExplanationRead.GetByIdAsync(id, TaRequestActor.Hr)).Should().BeNull();
    }
}
