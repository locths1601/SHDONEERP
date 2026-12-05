using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Events;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using World = ShdOneErp.Tests.Integration.TaLeaveRequestSqlIntegrationTests.World;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T27 — đơn vào trễ / ra sớm trên SQL Server thật (migration 20261205_0167): lập / gửi / duyệt / hủy qua nhân duyệt ghi đơn +
/// quy trình + outbox, CHECK của bảng nhận đúng những gì service cho qua, và phạm vi của các SP đọc (danh sách HR, chi tiết,
/// hộp chờ duyệt và "đơn của tôi" chung với các loại đơn khác). Dùng chung thế giới thử của đơn nghỉ (pháp nhân riêng,
/// rollback cuối test).
/// </summary>
[Collection("SqlServer")]
public class TaLateEarlyRequestSqlIntegrationTests
{
    public sealed class TaLateEarlyDatabaseFactAttribute : FactAttribute
    {
        public TaLateEarlyDatabaseFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_LateEarlyRequest_GetById') IS NULL OR OBJECT_ID(N'dbo.fn_Ta_LateEarlyRequest_List') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0167 (SP đọc của đơn vào trễ / ra sớm).");
        }
    }

    private static readonly DateTime From = new(2099, 2, 2);
    private static readonly DateTime To = new(2099, 2, 27);

    private static CreateMyTaLateEarlyRequestRequest Ask(DateTime from, DateTime to, int late = 60, int early = 15) => new()
    {
        FromDate = from, ToDate = to, LateInMinutes = late, EarlyOutMinutes = early, ReasonType = "ChildCare", Reason = "Nuôi con nhỏ"
    };

    private static async Task<Guid> CreateAsync(World world, CreateMyTaLateEarlyRequestRequest payload)
    {
        var created = await world.LateEarly.CreateMineAsync(payload);
        created.Success.Should().BeTrue(created.Message);
        return created.Data!.Id;
    }

    [TaLateEarlyDatabaseFact]
    public async Task SubmitApproveCancel_GoThroughTheSharedFlow_AndTheReadProceduresAreScoped()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);

        var id = await CreateAsync(world, Ask(From, To));

        // ---- Hộp "Chờ tôi duyệt" và "Đơn của tôi" chung với các loại đơn khác
        world.SignIn(world.ManagerUser);
        (await world.Inbox.GetInboxAsync("LateEarly")).Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            RequestType = "LateEarly", RequestId = id, Title = "ChildCare", FromDate = From, ToDate = To, Reason = "Nuôi con nhỏ",
            LateInMinutes = (int?)60, EarlyOutMinutes = (int?)15, TotalMinutes = (int?)null, TotalDays = (decimal?)null, AssignedToMe = true
        });
        (await world.Inbox.GetInboxAsync("Explanation")).Should().BeEmpty();
        (await world.Inbox.GetInboxAsync()).Should().ContainSingle();
        world.SignIn(world.EmployeeUser);
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "LateEarly" })).Items.Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            RequestType = "LateEarly", Id = id, Title = "ChildCare", FromDate = From, ToDate = To, Unit = (string?)null, DayCount = (int?)26,
            LateInMinutes = (int?)60, EarlyOutMinutes = (int?)15, TotalMinutes = 0, Status = "Submitted", ApproverUserId = (Guid?)world.ManagerUser
        });
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "Leave" })).TotalItems.Should().Be(0);

        // ---- Danh sách HR: chỉ người có quyền xem tại pháp nhân của đơn; lọc theo khoảng ngày giao nhau
        world.SignIn(world.ManagerUser);
        (await world.LateEarlyRead.GetPagedAsync(new TaLateEarlyQuery { LegalEntityId = world.LegalEntity })).TotalItems.Should().Be(0, "được giao duyệt không phải là quyền xem của HR");
        world.SignIn(world.HrUser);
        (await world.LateEarlyRead.GetPagedAsync(new TaLateEarlyQuery { LegalEntityId = world.LegalEntity, ReasonType = "ChildCare", FromDate = To, ToDate = To.AddDays(5) }))
            .Items.Should().ContainSingle().Which.Should().BeEquivalentTo(new { Id = id, LateInMinutes = 60, EarlyOutMinutes = 15, DayCount = 26, Status = "Submitted" });
        (await world.LateEarlyRead.GetPagedAsync(new TaLateEarlyQuery { LegalEntityId = world.LegalEntity, FromDate = To.AddDays(1) })).TotalItems.Should().Be(0);

        // ---- Quản lý duyệt: trạng thái, lịch sử và sự kiện (tính lại công) cùng một lần lưu
        world.SignIn(world.ManagerUser);
        var forManager = await world.LateEarlyRead.GetByIdAsync(id, TaRequestActor.Self);
        forManager.Should().BeEquivalentTo(new { IsMine = false, CanDecide = true, CanHrCancel = false });
        var approved = await world.LateEarly.ApproveAsync(id, new TaRequestDecisionRequest { Comment = "Đồng ý", RowVersionBase64 = forManager!.RowVersionBase64 });

        approved.Success.Should().BeTrue(approved.Message);
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_LateEarlyRequests] WHERE [Id] = @id", new { id })).Should().Be("Approved");
        (await world.OutboxCountAsync<TaRequestApprovedEvent>(id)).Should().Be(1);
        var detail = await world.LateEarlyRead.GetByIdAsync(id, TaRequestActor.Self);
        detail!.History.Select(h => h.Action).Should().Equal("Submit", "Approve");
        detail.Should().BeEquivalentTo(new { CanDecide = false, DecidedByUserId = (Guid?)world.ManagerUser, DecisionNote = "Đồng ý" });

        // ---- HR hủy đơn đã duyệt → sự kiện gỡ hiệu lực
        world.SignIn(world.HrUser);
        var forHr = await world.LateEarlyRead.GetByIdAsync(id, TaRequestActor.Hr);
        forHr.Should().BeEquivalentTo(new { CanHrCancel = true, CanHrSubmit = true, Status = "Approved" });
        (await world.LateEarly.CancelAsync(id, TaRequestActor.Hr, new TaRequestCancelRequest { Reason = "Hết thời gian nuôi con nhỏ", RowVersionBase64 = forHr!.RowVersionBase64 }))
            .Success.Should().BeTrue();
        (await world.OutboxCountAsync<TaRequestCancelledAfterApprovalEvent>(id)).Should().Be(1);
    }

    [TaLateEarlyDatabaseFact]
    public async Task HrCreatesOnBehalf_AtTheMinuteLimits_AndTheTableAcceptsIt()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.HrUser);

        var created = await world.LateEarly.CreateForEmployeeAsync(new CreateTaLateEarlyRequestRequest
        {
            EmployeeId = world.Employee, FromDate = From, ToDate = From, LateInMinutes = 480, EarlyOutMinutes = 0, ReasonType = "Other", Reason = "Lịch khám định kỳ"
        });

        created.Success.Should().BeTrue(created.Message);
        (await world.QueryAsync<(int, int, string, Guid?)>(
            "SELECT [LateInMinutes], [EarlyOutMinutes], [ReasonType], [CreatedByUserId] FROM [dbo].[Ta_LateEarlyRequests] WHERE [Id] = @id", new { id = created.Data!.Id }))
            .Should().Equal((480, 0, "Other", (Guid?)world.HrUser));
    }

    [TaLateEarlyDatabaseFact]
    public async Task AnotherEmployee_SeesNothingOfSomeoneElsesRequest_ThroughSelfService()
    {
        await using var world = await World.CreateAsync();
        // Đơn của quản lý (không có quản lý trực tiếp → chuyển người có quyền duyệt của pháp nhân).
        world.SignIn(world.ManagerUser);
        var id = await CreateAsync(world, Ask(From, From));
        (await world.Shared.GetMineAsync(new MyTaRequestQuery())).Items.Select(x => x.Id).Should().Equal(id);

        world.SignIn(world.EmployeeUser);
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "LateEarly" })).TotalItems.Should().Be(0);
        (await world.LateEarlyRead.GetByIdAsync(id, TaRequestActor.Self)).Should().BeNull();
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        (await world.LateEarly.SubmitAsync(id, TaRequestActor.Self, new TaRequestSubmitRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await world.LateEarly.CancelAsync(id, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await world.LateEarly.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("FORBIDDEN");

        world.SignIn(world.HrUser);
        (await world.Inbox.GetInboxAsync("LateEarly")).Should().ContainSingle().Which.Should().BeEquivalentTo(new { RequestId = id, AssignedToMe = false });
        world.SignIn(world.StrangerUser);
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        (await world.LateEarlyRead.GetByIdAsync(id, TaRequestActor.Self)).Should().BeNull();
        (await world.LateEarlyRead.GetByIdAsync(id, TaRequestActor.Hr)).Should().BeNull();
        (await world.LateEarlyRead.GetPagedAsync(new TaLateEarlyQuery())).TotalItems.Should().Be(0);
    }
}
