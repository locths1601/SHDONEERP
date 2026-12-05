using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Events;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using World = ShdOneErp.Tests.Integration.TaLeaveRequestSqlIntegrationTests.World;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T24 — đơn làm thêm giờ trên SQL Server thật (migration 20261205_0141 / 0142): đơn + Wf_Instances + Wf_History + outbox trong
/// MỘT transaction, mọi đơn service nhận đều qua được CHECK của bảng, phạm vi của các SP đọc (danh sách HR, chi tiết kèm
/// lũy kế tháng, lựa chọn khi lập đơn, hộp chờ duyệt và "đơn của tôi" chung với đơn nghỉ / công tác).
/// Dùng chung thế giới thử của đơn nghỉ: pháp nhân riêng, năm 2099, rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaOtRequestSqlIntegrationTests
{
    public sealed class TaOtDatabaseFactAttribute : FactAttribute
    {
        public TaOtDatabaseFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_OtRequest_GetById') IS NULL OR OBJECT_ID(N'dbo.sp_Ta_OtRequest_Options_Get') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0141 / 0142 (SP đọc của đơn làm thêm giờ).");
        }
    }

    private static readonly DateTime Mon = new(2099, 1, 5);

    private static CreateMyTaOtRequestRequest Evening(DateTime day, string start = "17:30", string end = "20:00") => new()
    {
        WorkDate = day, Mode = "TimeRange", StartTime = start, EndTime = end, Compensation = "Pay", Reason = "Chốt số liệu"
    };

    private static CreateMyTaOtRequestRequest Hours(DateTime day, decimal? before, decimal? center, decimal? after) => new()
    {
        WorkDate = day, Mode = "ByHour", BeforeNonOtHours = before, CenterNonOtHours = center, AfterNonOtHours = after, Compensation = "Pay"
    };

    private static async Task<Guid> CreateAsync(World world, CreateMyTaOtRequestRequest payload)
    {
        var created = await world.Ot.CreateMineAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        return created.Data!.Id;
    }

    [TaOtDatabaseFact]
    public async Task SubmitAndApprove_SaveRequestWorkflowAndEvent_AndTheReadProceduresAreScoped_WithTheMonthToDateTotal()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);

        // Lũy kế tháng 01/2099 tính tới ngày 05: đơn 02/01 đã duyệt (120 phút), đơn 03/01 đang chờ (60 phút).
        // Không tính: đơn 20/01 (sau ngày của đơn), đơn 31/12/2098 (tháng khác), đơn đã hủy, và chính đơn đang xem.
        var approvedEarlier = await CreateAsync(world, Hours(Mon.AddDays(-3), null, null, 2));
        await CreateAsync(world, Evening(Mon.AddDays(-2), "18:00", "19:00"));
        await CreateAsync(world, Evening(Mon.AddDays(15)));
        var lastMonth = await CreateAsync(world, Evening(new DateTime(2098, 12, 31)));
        var cancelled = await CreateAsync(world, Evening(Mon.AddDays(-1)));
        var toCancel = (await world.OtRead.GetByIdAsync(cancelled, TaRequestActor.Self))!.RowVersionBase64;
        (await world.Ot.CancelAsync(cancelled, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = toCancel })).Success.Should().BeTrue();
        world.SignIn(world.ManagerUser);
        foreach (var id0 in new[] { approvedEarlier, lastMonth })
            (await world.Ot.ApproveAsync(id0, new TaRequestDecisionRequest { RowVersionBase64 = (await world.OtRead.GetByIdAsync(id0, TaRequestActor.Self))!.RowVersionBase64 }))
                .Success.Should().BeTrue();

        // ---- Nhân viên gửi đơn theo khoảng giờ 17:30–20:00 ngày 05/01
        world.SignIn(world.EmployeeUser);
        var created = await world.Ot.CreateMineAsync(Evening(Mon));
        created.Success.Should().BeTrue(created.Message);
        created.Data.Should().BeEquivalentTo(new { Status = "Submitted", RequestedMinutes = 150, IsLateRegistration = false, ApproverUserId = (Guid?)world.ManagerUser });
        var id = created.Data!.Id;
        (await world.ScalarAsync<int>(
            @"SELECT COUNT(1) FROM [dbo].[Wf_Instances] i JOIN [dbo].[Ta_OtRequests] r ON r.[WorkflowInstanceId] = i.[Id]
              WHERE r.[Id] = @id AND i.[Status] = N'Pending' AND i.[AssignedUserId] = @manager AND i.[EntityType] = N'TaOtRequest'",
            new { id, manager = world.ManagerUser })).Should().Be(1);

        // ---- Hộp "Chờ tôi duyệt": cùng hộp với các loại đơn khác, lọc được theo loại; chỉ người được giao thấy
        world.SignIn(world.ManagerUser);
        var inbox = await world.Inbox.GetInboxAsync("Ot");
        inbox.Select(i => i.RequestId).Should().Contain(id);
        inbox.Single(i => i.RequestId == id).Should().BeEquivalentTo(new
        {
            RequestType = "Ot", Title = "Pay", Reason = "Chốt số liệu", TotalMinutes = (int?)150, TotalDays = (decimal?)null, AssignedToMe = true,
            EmployeeId = world.Employee, FromDate = Mon, ToDate = Mon
        });
        (await world.Inbox.GetInboxAsync()).Should().Contain(i => i.RequestType == "Ot" && i.RequestId == id);
        (await world.Inbox.GetInboxAsync("Leave")).Should().NotContain(i => i.RequestId == id);
        foreach (var other in new[] { world.EmployeeUser, world.HrUser, world.StrangerUser })
        {
            world.SignIn(other);
            (await world.Inbox.GetInboxAsync("Ot")).Should().BeEmpty();
        }

        // ---- "Đơn của tôi": chung danh sách với các loại đơn khác, lọc theo loại
        world.SignIn(world.EmployeeUser);
        var mine = await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "Ot", Status = "Submitted" });
        mine.Items.Select(x => x.Id).Should().Contain(id);
        mine.Items.Single(x => x.Id == id).Should().BeEquivalentTo(new
        {
            RequestType = "Ot", Title = "Pay", Unit = "TimeRange", FromDate = Mon, ToDate = Mon, TotalMinutes = 150, StartAt = (DateTime?)Mon.AddHours(17.5),
            EndAt = (DateTime?)Mon.AddHours(20), Reason = "Chốt số liệu", ApproverUserId = (Guid?)world.ManagerUser, TotalDays = (decimal?)null, DayCount = (int?)null
        });
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "Mission" })).TotalItems.Should().Be(0);

        // ---- Chi tiết theo vai, kèm lũy kế tháng
        var own = await world.OtRead.GetByIdAsync(id, TaRequestActor.Self);
        own.Should().BeEquivalentTo(new
        {
            IsMine = true, CanDecide = false, Mode = "TimeRange", WorkDate = Mon, StartAt = (DateTime?)Mon.AddHours(17.5), EndAt = (DateTime?)Mon.AddHours(20),
            RequestedMinutes = 150, Compensation = "Pay", IsLateRegistration = false,
            MonthFromDate = new DateTime(2099, 1, 1), MonthApprovedMinutes = 120, MonthPendingMinutes = 60
        });
        own!.History.Select(h => h.Action).Should().Equal("Submit");
        (await world.OtRead.GetByIdAsync(id, TaRequestActor.Hr)).Should().BeNull("nhân viên không có quyền xem của HR");

        // ---- Danh sách HR: chỉ người có quyền xem tại pháp nhân của đơn
        world.SignIn(world.StrangerUser);
        (await world.OtRead.GetPagedAsync(new TaOtRequestQuery { LegalEntityId = world.LegalEntity })).TotalItems.Should().Be(0);
        world.SignIn(world.ManagerUser);
        (await world.OtRead.GetPagedAsync(new TaOtRequestQuery { LegalEntityId = world.LegalEntity })).TotalItems.Should().Be(0, "được giao duyệt không phải là quyền xem danh sách của HR");
        world.SignIn(world.HrUser);
        (await world.OtRead.GetByIdAsync(id, TaRequestActor.Hr)).Should().BeEquivalentTo(new { IsMine = false, CanDecide = true, CanHrCancel = true, CanHrSubmit = true, MonthApprovedMinutes = 120 });
        (await world.OtRead.GetPagedAsync(new TaOtRequestQuery { LegalEntityId = world.LegalEntity, FromDate = Mon, ToDate = Mon, Mode = "TimeRange", Compensation = "Pay" }))
            .Items.Select(x => x.Id).Should().Equal(id);
        (await world.OtRead.GetPagedAsync(new TaOtRequestQuery { LegalEntityId = world.LegalEntity, Mode = "ByHour" })).Items.Select(x => x.Id).Should().Equal(approvedEarlier);
        (await world.OtRead.GetPagedAsync(new TaOtRequestQuery { LegalEntityId = world.LegalEntity, SearchTerm = "Chốt số liệu", Status = "Approved" }))
            .Items.Select(x => x.Id).Should().Equal(lastMonth);

        // ---- Quản lý duyệt bằng phiên bản dòng lấy từ SP: đơn, quy trình, lịch sử và sự kiện cùng lưu
        world.SignIn(world.ManagerUser);
        var forManager = await world.OtRead.GetByIdAsync(id, TaRequestActor.Self);
        forManager.Should().BeEquivalentTo(new { IsMine = false, CanDecide = true, MonthApprovedMinutes = 120, MonthPendingMinutes = 60 });
        var approved = await world.Ot.ApproveAsync(id, new TaRequestDecisionRequest { Comment = "Đồng ý", RowVersionBase64 = forManager!.RowVersionBase64 });

        approved.Success.Should().BeTrue(approved.Message);
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_OtRequests] WHERE [Id] = @id", new { id })).Should().Be("Approved");
        (await world.QueryAsync<string>(
            @"SELECT h.[Action] FROM [dbo].[Wf_History] h JOIN [dbo].[Ta_OtRequests] r ON r.[WorkflowInstanceId] = h.[InstanceId]
              WHERE r.[Id] = @id ORDER BY h.[OccurredAtUtc], h.[Id]", new { id })).Should().Equal("Submit", "Approve");
        (await world.OutboxCountAsync<TaRequestApprovedEvent>(id)).Should().Be(1, "duyệt đơn phải ghi sự kiện vào outbox trong cùng transaction");

        // ---- HR hủy đơn đã duyệt: sự kiện hủy-sau-duyệt cũng vào outbox
        world.SignIn(world.HrUser);
        var listed = (await world.OtRead.GetPagedAsync(new TaOtRequestQuery { LegalEntityId = world.LegalEntity, FromDate = Mon, ToDate = Mon })).Items.Should().ContainSingle().Subject;
        listed.Should().BeEquivalentTo(new { Id = id, Status = "Approved", DecidedByUserId = (Guid?)world.ManagerUser, DecisionNote = "Đồng ý" });
        (await world.Ot.CancelAsync(id, TaRequestActor.Hr, new TaRequestCancelRequest { Reason = "Không làm thêm", RowVersionBase64 = listed.RowVersionBase64 })).Success.Should().BeTrue();
        (await world.OutboxCountAsync<TaRequestCancelledAfterApprovalEvent>(id)).Should().Be(1);
    }

    [TaOtDatabaseFact]
    public async Task EveryShapeTheServiceAccepts_PassesTheTableCheck_AndIsStoredAsEntered()
    {
        await using var world = await World.CreateAsync();
        await world.ExecuteAsync("UPDATE [dbo].[Ta_LegalEntitySettings] SET [CompOffEnabled] = 1, [OtLateRegistrationDays] = 2 WHERE [LegalEntityId] = @le", new { le = world.LegalEntity });
        world.SignIn(world.EmployeeUser);

        var overnight = await CreateAsync(world, Evening(Mon, "22:00", "02:30"));
        var onlyAfter = await CreateAsync(world, Hours(Mon.AddDays(1), null, null, 1.5m));
        var allThree = Hours(Mon.AddDays(2), 0.5m, 1, 0);
        allThree.Compensation = "CompOff";
        var compOff = await CreateAsync(world, allThree);
        var late = await CreateAsync(world, Evening(TaClock.Today().AddDays(-2).ToDateTime(TimeOnly.MinValue)));

        var rows = await world.QueryAsync<(Guid Id, string Mode, DateTime? StartAt, DateTime? EndAt, decimal? Before, decimal? Center, decimal? After, string Compensation, bool IsLate)>(
            @"SELECT [Id], [Mode], [StartAt], [EndAt], [BeforeNonOtHours], [CenterNonOtHours], [AfterNonOtHours], [Compensation], [IsLateRegistration]
              FROM [dbo].[Ta_OtRequests] WHERE [EmployeeId] = @emp", new { emp = world.Employee });
        rows.Should().BeEquivalentTo(new[]
        {
            (overnight, "TimeRange", (DateTime?)Mon.AddHours(22), (DateTime?)Mon.AddDays(1).AddHours(2.5), (decimal?)null, (decimal?)null, (decimal?)null, "Pay", false),
            (onlyAfter, "ByHour", (DateTime?)null, (DateTime?)null, (decimal?)null, (decimal?)null, (decimal?)1.5m, "Pay", false),
            (compOff, "ByHour", (DateTime?)null, (DateTime?)null, (decimal?)0.5m, (decimal?)1m, (decimal?)0m, "CompOff", false),
            (late, "TimeRange", (DateTime?)TaClock.Today().AddDays(-2).ToDateTime(new TimeOnly(17, 30)), (DateTime?)TaClock.Today().AddDays(-2).ToDateTime(new TimeOnly(20, 0)),
                (decimal?)null, (decimal?)null, (decimal?)null, "Pay", true),
        });
        (await world.OtRead.GetByIdAsync(overnight, TaRequestActor.Self))!.RequestedMinutes.Should().Be(270);
        (await world.OtRead.GetByIdAsync(compOff, TaRequestActor.Self))!.RequestedMinutes.Should().Be(90);
    }

    [TaOtDatabaseFact]
    public async Task AnotherEmployee_SeesNothingOfSomeoneElsesOtRequest_ThroughSelfService()
    {
        await using var world = await World.CreateAsync();
        // Đơn của quản lý (không có quản lý trực tiếp → không giao đích danh cho ai, chuyển người có quyền duyệt).
        world.SignIn(world.ManagerUser);
        var id = await CreateAsync(world, Evening(Mon));
        (await world.Shared.GetMineAsync(new MyTaRequestQuery())).Items.Select(x => x.Id).Should().Equal(id);

        // Một nhân viên khác cùng pháp nhân, có hồ sơ và tài khoản, không có quyền ta.*.
        world.SignIn(world.EmployeeUser);
        (await world.Shared.GetMineAsync(new MyTaRequestQuery())).TotalItems.Should().Be(0);
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "Ot" })).TotalItems.Should().Be(0);
        (await world.OtRead.GetByIdAsync(id, TaRequestActor.Self)).Should().BeNull();
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        (await world.Ot.SubmitAsync(id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await world.Ot.CancelAsync(id, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await world.Ot.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("FORBIDDEN");
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_OtRequests] WHERE [Id] = @id", new { id })).Should().Be("Submitted");

        // Người có quyền duyệt thay của pháp nhân thấy đơn trong hộp (chưa có người duyệt) — tài khoản lạ thì không.
        world.SignIn(world.HrUser);
        (await world.Inbox.GetInboxAsync("Ot")).Should().ContainSingle().Which.Should().BeEquivalentTo(new { RequestId = id, AssignedToMe = false });
        world.SignIn(world.StrangerUser);
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        (await world.OtRead.GetByIdAsync(id, TaRequestActor.Self)).Should().BeNull();
    }

    [TaOtDatabaseFact]
    public async Task OtRequestOptions_AreThoseOfTheCallersOwnLegalEntity_AndHrNeedsTheCreatePermission()
    {
        await using var world = await World.CreateAsync();
        await world.ExecuteAsync("UPDATE [dbo].[Ta_LegalEntitySettings] SET [CompOffEnabled] = 1, [OtLateRegistrationDays] = 3 WHERE [LegalEntityId] = @le", new { le = world.LegalEntity });
        var today = TaClock.Today().ToDateTime(TimeOnly.MinValue);

        world.SignIn(world.EmployeeUser);
        (await world.OtRead.GetOptionsAsync(null)).Should().BeEquivalentTo(new
        {
            Available = true, CompOffEnabled = true, LateRegistrationDays = 3, Today = today, EarliestWorkDate = today.AddDays(-3)
        });
        (await world.OtRead.GetOptionsAsync(world.Employee)).Should().BeEquivalentTo(new { Available = false, CompOffEnabled = false, LateRegistrationDays = 0 },
            "lập thay nhân viên (kể cả chính mình qua đường HR) cần quyền ta.ot_request.create");

        // Tài khoản không có hồ sơ nhân viên: không có gì để lập.
        world.SignIn(world.StrangerUser);
        (await world.OtRead.GetOptionsAsync(null)).Available.Should().BeFalse();
        (await world.OtRead.GetOptionsAsync(world.Employee)).Available.Should().BeFalse();

        world.SignIn(world.HrUser);
        (await world.OtRead.GetOptionsAsync(world.Employee)).Should().BeEquivalentTo(new { Available = true, CompOffEnabled = true, LateRegistrationDays = 3 });
    }
}
