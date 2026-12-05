using FluentAssertions;
using Moq;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Events;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using World = ShdOneErp.Tests.Integration.TaLeaveRequestSqlIntegrationTests.World;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T22 — đơn công tác trên SQL Server thật (migration 20261205_0125 / 0126): khoảng sinh từ fn_Ta_ResolveSchedule (đơn theo giờ
/// thì đúng giờ đã nhập), đơn + Wf_Instances + Wf_History + outbox trong MỘT transaction, phạm vi của các SP đọc (danh sách HR,
/// chi tiết, hộp chờ duyệt và "đơn của tôi" chung với đơn nghỉ, tệp đính kèm theo quyền xem đơn).
/// Dùng chung thế giới thử của đơn nghỉ: pháp nhân riêng, năm 2099, rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaMissionRequestSqlIntegrationTests
{
    public sealed class TaMissionDatabaseFactAttribute : FactAttribute
    {
        public TaMissionDatabaseFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_MissionRequest_GetById') IS NULL OR OBJECT_ID(N'dbo.sp_Ta_Request_Attachment_GetList') IS NULL THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0125 / 0126 (SP đọc của đơn công tác và phần dùng chung).");
        }
    }

    // Thứ Hai 05/01/2099 … Chủ nhật 11/01/2099; thứ Tư 07/01 là ngày lễ của lịch thử.
    private static readonly DateTime Mon = new(2099, 1, 5);
    private static readonly DateTime Sat = new(2099, 1, 10);
    private static readonly DateTime Sun = new(2099, 1, 11);

    private static CreateMyTaMissionRequestRequest Trip(DateTime from, DateTime to, string unit) => new()
    {
        MissionKind = "Domestic", Unit = unit, FromDate = from, ToDate = to, Location = "Chi nhánh Đà Nẵng", Purpose = "Gặp khách hàng"
    };

    [TaMissionDatabaseFact]
    public async Task SubmitAndApprove_SaveRequestIntervalsWorkflowAndEvent_AndTheReadProceduresAreScoped()
    {
        await using var world = await World.CreateAsync();

        // ---- Nhân viên gửi đơn nhiều ngày thứ Hai → Chủ nhật: 1 ngày lễ + 2 ngày nghỉ tuần → 4 ngày làm × 480 phút
        world.SignIn(world.EmployeeUser);
        var payload = Trip(Mon, Sun, "MultiDay");
        payload.EstimatedCost = 2_500_000m;
        payload.CurrencyCode = "VND";
        payload.ContactName = "Chị Lan";
        var created = await world.Mission.CreateMineAsync(payload);

        created.Success.Should().BeTrue(created.Message);
        created.Data.Should().BeEquivalentTo(new { Status = "Submitted", TotalMinutes = 1920, DayCount = 4, ApproverUserId = (Guid?)world.ManagerUser });
        var id = created.Data!.Id;
        (await world.QueryAsync<DateTime>("SELECT [WorkDate] FROM [dbo].[Ta_MissionRequestIntervals] WHERE [MissionRequestId] = @id ORDER BY [WorkDate]", new { id }))
            .Should().Equal(Mon, Mon.AddDays(1), Mon.AddDays(3), Mon.AddDays(4));
        (await world.ScalarAsync<int>(
            @"SELECT COUNT(1) FROM [dbo].[Wf_Instances] i JOIN [dbo].[Ta_MissionRequests] r ON r.[WorkflowInstanceId] = i.[Id]
              WHERE r.[Id] = @id AND i.[Status] = N'Pending' AND i.[AssignedUserId] = @manager AND i.[EntityType] = N'TaMissionRequest'",
            new { id, manager = world.ManagerUser })).Should().Be(1);

        // ---- Hộp "Chờ tôi duyệt": cùng hộp với đơn nghỉ, lọc được theo loại đơn; chỉ người được giao thấy
        var leaveId = (await world.Leave.CreateMineAsync(new CreateMyTaLeaveRequestRequest { LeaveTypeId = world.LeaveTypeId, FromDate = Mon.AddDays(7), ToDate = Mon.AddDays(7), Unit = "Day" })).Data!.Id;
        world.SignIn(world.ManagerUser);
        (await world.Inbox.GetInboxAsync()).Select(i => (i.RequestType, i.RequestId)).Should().BeEquivalentTo(new[] { ("Mission", id), ("Leave", leaveId) });
        (await world.Inbox.GetInboxAsync("Mission")).Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { RequestType = "Mission", RequestId = id, Title = "Domestic", Reason = "Gặp khách hàng", TotalMinutes = (int?)1920, TotalDays = (decimal?)null, AssignedToMe = true, EmployeeId = world.Employee });
        (await world.Inbox.GetInboxAsync("Leave")).Select(i => i.RequestId).Should().Equal(leaveId);
        foreach (var other in new[] { world.EmployeeUser, world.HrUser, world.StrangerUser })
        {
            world.SignIn(other);
            (await world.Inbox.GetInboxAsync("Mission")).Should().BeEmpty();
        }

        // ---- "Đơn của tôi": đơn nghỉ và đơn công tác chung một danh sách, lọc theo loại
        world.SignIn(world.EmployeeUser);
        (await world.Shared.GetMineAsync(new MyTaRequestQuery())).Items.Select(x => (x.RequestType, x.Id)).Should().Equal(("Leave", leaveId), ("Mission", id));
        var mine = await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "Mission" });
        mine.TotalItems.Should().Be(1);
        mine.Items[0].Should().BeEquivalentTo(new
        {
            RequestType = "Mission", Id = id, Title = "Domestic", Place = "Chi nhánh Đà Nẵng", Unit = "MultiDay", TotalMinutes = 1920, DayCount = (int?)4, TotalDays = (decimal?)null, Status = "Submitted",
            StartAt = (DateTime?)Mon.AddHours(8), EndAt = (DateTime?)Mon.AddDays(4).AddHours(17), ApproverUserId = (Guid?)world.ManagerUser
        });
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "Leave", Status = "Submitted" })).Items.Select(x => x.Id).Should().Equal(leaveId);
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { Status = "Approved" })).TotalItems.Should().Be(0);

        // ---- Chi tiết theo vai
        var own = await world.MissionRead.GetByIdAsync(id, TaRequestActor.Self);
        own.Should().BeEquivalentTo(new
        {
            IsMine = true, CanDecide = false, CanHrCancel = false, MissionKind = "Domestic", Unit = "MultiDay", EstimatedCost = (decimal?)2_500_000m,
            CurrencyCode = "VND", ContactName = "Chị Lan", TotalMinutes = 1920, DayCount = 4
        });
        own!.Intervals.Should().HaveCount(4);
        own.Intervals[0].Should().BeEquivalentTo(new { WorkDate = Mon, StartAt = Mon.AddHours(8), EndAt = Mon.AddHours(17), Minutes = 480 });
        own.History.Select(h => h.Action).Should().Equal("Submit");
        (await world.MissionRead.GetByIdAsync(id, TaRequestActor.Hr)).Should().BeNull("nhân viên không có quyền xem của HR");

        // ---- Danh sách HR: chỉ người có quyền xem tại pháp nhân của đơn
        world.SignIn(world.StrangerUser);
        (await world.MissionRead.GetPagedAsync(new TaMissionRequestQuery { LegalEntityId = world.LegalEntity })).TotalItems.Should().Be(0);
        world.SignIn(world.ManagerUser);
        (await world.MissionRead.GetPagedAsync(new TaMissionRequestQuery { LegalEntityId = world.LegalEntity })).TotalItems.Should().Be(0, "được giao duyệt không phải là quyền xem danh sách của HR");
        world.SignIn(world.HrUser);
        (await world.MissionRead.GetByIdAsync(id, TaRequestActor.Hr)).Should().BeEquivalentTo(new { IsMine = false, CanDecide = true, CanHrCancel = true, CanHrSubmit = true });
        (await world.MissionRead.GetPagedAsync(new TaMissionRequestQuery { LegalEntityId = world.LegalEntity, SearchTerm = "Đà Nẵng", MissionKind = "Domestic" })).TotalItems.Should().Be(1);
        (await world.MissionRead.GetPagedAsync(new TaMissionRequestQuery { LegalEntityId = world.LegalEntity, MissionKind = "Overseas" })).TotalItems.Should().Be(0);

        // ---- Quản lý duyệt bằng phiên bản dòng lấy từ SP: đơn, quy trình, lịch sử và sự kiện cùng lưu
        world.SignIn(world.ManagerUser);
        var forManager = await world.MissionRead.GetByIdAsync(id, TaRequestActor.Self);
        forManager.Should().BeEquivalentTo(new { IsMine = false, CanDecide = true });
        var approved = await world.Mission.ApproveAsync(id, new TaRequestDecisionRequest { Comment = "Đồng ý", RowVersionBase64 = forManager!.RowVersionBase64 });

        approved.Success.Should().BeTrue(approved.Message);
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_MissionRequests] WHERE [Id] = @id", new { id })).Should().Be("Approved");
        (await world.ScalarAsync<string>(
            "SELECT i.[Status] FROM [dbo].[Wf_Instances] i JOIN [dbo].[Ta_MissionRequests] r ON r.[WorkflowInstanceId] = i.[Id] WHERE r.[Id] = @id", new { id })).Should().Be("Approved");
        (await world.QueryAsync<string>(
            @"SELECT h.[Action] FROM [dbo].[Wf_History] h JOIN [dbo].[Ta_MissionRequests] r ON r.[WorkflowInstanceId] = h.[InstanceId]
              WHERE r.[Id] = @id ORDER BY h.[OccurredAtUtc], h.[Id]", new { id })).Should().Equal("Submit", "Approve");
        (await world.OutboxCountAsync<TaRequestApprovedEvent>(id)).Should().Be(1, "duyệt đơn phải ghi sự kiện vào outbox trong cùng transaction");
        (await world.Inbox.GetInboxAsync("Mission")).Should().BeEmpty();

        // ---- HR hủy đơn đã duyệt: sự kiện hủy-sau-duyệt cũng vào outbox
        world.SignIn(world.HrUser);
        var listed = (await world.MissionRead.GetPagedAsync(new TaMissionRequestQuery { Status = "Approved", LegalEntityId = world.LegalEntity })).Items.Should().ContainSingle().Subject;
        listed.Should().BeEquivalentTo(new { Id = id, DecidedByUserId = (Guid?)world.ManagerUser, DecisionNote = "Đồng ý" });
        (await world.Mission.CancelAsync(id, TaRequestActor.Hr, new TaRequestCancelRequest { Reason = "Hoãn chuyến đi", RowVersionBase64 = listed.RowVersionBase64 })).Success.Should().BeTrue();
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_MissionRequests] WHERE [Id] = @id", new { id })).Should().Be("Cancelled");
        (await world.OutboxCountAsync<TaRequestCancelledAfterApprovalEvent>(id)).Should().Be(1);
    }

    [TaMissionDatabaseFact]
    public async Task HourMission_OnADayOff_KeepsTheEnteredTimes_AndAnOverseasTripStoresItsCountry()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);

        var evening = Trip(Sat, Sat, "Hour");
        evening.StartTime = "22:00";
        evening.EndTime = "01:30"; // qua nửa đêm
        var created = await world.Mission.CreateMineAsync(evening);

        created.Success.Should().BeTrue(created.Message);
        created.Data!.TotalMinutes.Should().Be(210);
        var detail = await world.MissionRead.GetByIdAsync(created.Data.Id, TaRequestActor.Self);
        detail!.Intervals.Should().ContainSingle().Which.Should().BeEquivalentTo(new { WorkDate = Sat, StartAt = Sat.AddHours(22), EndAt = Sun.AddHours(1.5), Minutes = 210 });

        // Cả ngày vào ngày nghỉ tuần: lịch không có giờ làm.
        (await world.Mission.CreateMineAsync(Trip(Sun, Sun, "Day"))).ErrorCode.Should().Be("NO_WORKING_TIME");

        var overseas = Trip(Mon, Mon, "HalfDay");
        overseas.MissionKind = "Overseas";
        overseas.HalfDaySession = "PM";
        overseas.CountryCode = "jp";
        var trip = await world.Mission.CreateMineAsync(overseas);
        trip.Success.Should().BeTrue(trip.Message);
        (await world.MissionRead.GetByIdAsync(trip.Data!.Id, TaRequestActor.Self)).Should().BeEquivalentTo(
            new { CountryCode = "JP", Unit = "HalfDay", TotalMinutes = 240, StartAt = (DateTime?)Mon.AddHours(13), EndAt = (DateTime?)Mon.AddHours(17) });
    }

    [TaMissionDatabaseFact]
    public async Task AnotherEmployee_SeesNothingOfSomeoneElsesMission_ThroughSelfService()
    {
        await using var world = await World.CreateAsync();
        // Đơn của quản lý (không có quản lý trực tiếp → không giao đích danh cho ai, chuyển người có quyền duyệt).
        world.SignIn(world.ManagerUser);
        var id = (await world.Mission.CreateMineAsync(Trip(Mon, Mon, "Day"))).Data!.Id;
        (await world.Shared.GetMineAsync(new MyTaRequestQuery())).Items.Select(x => x.Id).Should().Equal(id);

        // Một nhân viên khác cùng pháp nhân, có hồ sơ và tài khoản, không có quyền ta.*.
        world.SignIn(world.EmployeeUser);

        (await world.Shared.GetMineAsync(new MyTaRequestQuery())).TotalItems.Should().Be(0);
        (await world.Shared.GetMineAsync(new MyTaRequestQuery { RequestType = "Mission" })).TotalItems.Should().Be(0);
        (await world.MissionRead.GetByIdAsync(id, TaRequestActor.Self)).Should().BeNull();
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        (await world.Mission.CancelAsync(id, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await world.Mission.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("FORBIDDEN");
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_MissionRequests] WHERE [Id] = @id", new { id })).Should().Be("Submitted");

        // Người có quyền duyệt thay của pháp nhân thấy đơn trong hộp (chưa có người duyệt) — tài khoản lạ thì không.
        world.SignIn(world.HrUser);
        (await world.Inbox.GetInboxAsync("Mission")).Should().ContainSingle().Which.Should().BeEquivalentTo(new { RequestId = id, AssignedToMe = false });
        world.SignIn(world.StrangerUser);
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        (await world.Shared.GetMineAsync(new MyTaRequestQuery())).TotalItems.Should().Be(0);
    }

    [TaMissionDatabaseFact]
    public async Task Attachments_AreListedAndOpenedOnlyForThoseWhoMaySeeTheRequest()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var invitation = await world.AddAttachmentAsync(world.EmployeeUser, "giay-moi.pdf");
        var agenda = await world.AddAttachmentAsync(world.EmployeeUser, "lich-trinh.pdf");
        var unrelated = await world.AddAttachmentAsync(world.EmployeeUser, "khong-dinh-kem.pdf");
        var payload = Trip(Mon, Mon, "Day");
        payload.AttachmentDocumentIds = new() { invitation, agenda };
        var id = (await world.Mission.CreateMineAsync(payload)).Data!.Id;
        world.Storage.Setup(s => s.GetDocumentStreamForModuleAsync(It.IsAny<Guid>(), TaRequestAttachmentService.DocumentType, It.IsAny<CancellationToken>()))
            .ReturnsAsync(() => new MemoryStream(new byte[] { 1 }));

        // Chủ đơn và người duyệt được giao (không phải người tải tệp, không có quyền ta.*) đều thấy và tải được.
        foreach (var viewer in new[] { world.EmployeeUser, world.ManagerUser })
        {
            world.SignIn(viewer);
            var files = await world.Attachments.ListAsync(TaRequestTypes.Mission, id, TaRequestActor.Self);
            files.Select(f => (f.DocumentId, f.FileName, f.FileSizeBytes)).Should().BeEquivalentTo(new[] { (invitation, "giay-moi.pdf", 1234L), (agenda, "lich-trinh.pdf", 1234L) });
            (await world.Attachments.OpenAsync(TaRequestTypes.Mission, id, invitation, TaRequestActor.Self)).Success.Should().BeTrue();
            (await world.MissionRead.GetByIdAsync(id, TaRequestActor.Self))!.AttachmentCount.Should().Be(2);
        }

        // Tệp không gắn vào đơn này thì không mở được qua đơn, kể cả với chủ tệp; sai loại đơn cũng vậy.
        world.SignIn(world.EmployeeUser);
        (await world.Attachments.OpenAsync(TaRequestTypes.Mission, id, unrelated, TaRequestActor.Self)).ErrorCode.Should().Be("NOT_FOUND");
        (await world.Attachments.ListAsync(TaRequestTypes.Leave, id, TaRequestActor.Self)).Should().BeEmpty();
        (await world.Attachments.ListAsync(TaRequestTypes.Mission, id, TaRequestActor.Hr)).Should().BeEmpty("đường HR cần quyền xem đơn công tác");

        // Người ngoài: không thấy danh sách, không tải được.
        world.SignIn(world.StrangerUser);
        (await world.Attachments.ListAsync(TaRequestTypes.Mission, id, TaRequestActor.Self)).Should().BeEmpty();
        (await world.Attachments.ListAsync(TaRequestTypes.Mission, id, TaRequestActor.Hr)).Should().BeEmpty();
        (await world.Attachments.OpenAsync(TaRequestTypes.Mission, id, invitation, TaRequestActor.Self)).ErrorCode.Should().Be("NOT_FOUND");

        // HR có quyền xem tại pháp nhân của đơn: cả hai đường.
        world.SignIn(world.HrUser);
        (await world.Attachments.ListAsync(TaRequestTypes.Mission, id, TaRequestActor.Hr)).Should().HaveCount(2);
        (await world.Attachments.OpenAsync(TaRequestTypes.Mission, id, agenda, TaRequestActor.Hr)).Success.Should().BeTrue();

        // Đơn nghỉ dùng chung cơ chế: tệp của đơn nghỉ liệt kê được theo cùng quy tắc.
        world.SignIn(world.EmployeeUser);
        var note = await world.AddAttachmentAsync(world.EmployeeUser, "giay-kham.pdf");
        var leaveId = (await world.Leave.CreateMineAsync(new CreateMyTaLeaveRequestRequest
        {
            LeaveTypeId = world.LeaveTypeId, FromDate = Mon.AddDays(1), ToDate = Mon.AddDays(1), Unit = "Day", AttachmentDocumentIds = new() { note }
        })).Data!.Id;
        world.SignIn(world.ManagerUser);
        (await world.Attachments.ListAsync(TaRequestTypes.Leave, leaveId, TaRequestActor.Self)).Select(f => f.DocumentId).Should().Equal(note);
        world.SignIn(world.StrangerUser);
        (await world.Attachments.ListAsync(TaRequestTypes.Leave, leaveId, TaRequestActor.Self)).Should().BeEmpty();
    }
}
