using System.Data;
using System.Data.Common;
using System.Runtime.CompilerServices;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T19 — nhân duyệt + đơn nghỉ trên SQL Server thật (migration 20261205_0112 / 0113): khoảng nghỉ sinh từ
/// fn_Ta_ResolveSchedule, đơn + Wf_Instances + Wf_History + outbox lưu trong MỘT transaction, phiên bản dòng cũ bị từ chối
/// và không để lại gì, phạm vi của các SP đọc (hộp chờ duyệt, đơn của tôi, danh sách HR, chi tiết).
/// Dữ liệu thử tự tạo (pháp nhân riêng, năm 2099) trong một transaction và rollback cuối test; các SP được gọi trên
/// CHÍNH kết nối / transaction đó nên thấy dữ liệu chưa commit.
/// </summary>
[Collection("SqlServer")]
public class TaLeaveRequestSqlIntegrationTests
{
    public sealed class TaRequestDatabaseFactAttribute : FactAttribute
    {
        public TaRequestDatabaseFactAttribute()
        {
            Skip = TestDatabase.SkipReason(
                "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_LeaveRequest_GetById') IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Wf_Definitions] WHERE [Code] = 'TA_LEAVE_REQUEST_APPROVAL') THEN 0 ELSE 1 END",
                "DB chưa chạy migration 20261205_0112 / 0113 (quy trình duyệt và SP đọc của đơn nghỉ).");
        }
    }

    // Thứ Hai 05/01/2099 … Chủ nhật 11/01/2099; thứ Tư 07/01 là ngày lễ của lịch thử.
    private static readonly DateTime Mon = new(2099, 1, 5);
    private static readonly DateTime Sun = new(2099, 1, 11);

    [TaRequestDatabaseFact]
    public async Task SubmitAndApprove_SaveRequestWorkflowHistoryAndEvent_AndTheReadProceduresAreScoped()
    {
        await using var world = await World.CreateAsync();

        // ---- Nhân viên lập và gửi đơn: thứ Hai → Chủ nhật, có 1 ngày lễ và 2 ngày nghỉ tuần → 4 ngày làm × 480 phút
        world.SignIn(world.EmployeeUser);
        var created = await world.Leave.CreateMineAsync(new CreateMyTaLeaveRequestRequest { LeaveTypeId = world.LeaveTypeId, FromDate = Mon, ToDate = Sun, Unit = "Day", Reason = "Về quê" });

        created.Success.Should().BeTrue(created.Message);
        created.Data!.TotalMinutes.Should().Be(1920);
        created.Data.TotalDays.Should().Be(4m);
        created.Data.ApproverUserId.Should().Be(world.ManagerUser);
        var id = created.Data.Id;

        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_LeaveRequests] WHERE [Id] = @id", new { id })).Should().Be("Submitted");
        (await world.QueryAsync<DateTime>("SELECT [WorkDate] FROM [dbo].[Ta_LeaveRequestIntervals] WHERE [LeaveRequestId] = @id ORDER BY [WorkDate]", new { id }))
            .Should().Equal(Mon, Mon.AddDays(1), Mon.AddDays(3), Mon.AddDays(4));
        (await world.ScalarAsync<int>(
            @"SELECT COUNT(1) FROM [dbo].[Wf_Instances] i JOIN [dbo].[Ta_LeaveRequests] r ON r.[WorkflowInstanceId] = i.[Id]
              WHERE r.[Id] = @id AND i.[Status] = N'Pending' AND i.[AssignedUserId] = @manager AND i.[EntityType] = N'TaLeaveRequest'",
            new { id, manager = world.ManagerUser })).Should().Be(1);
        (await world.HistoryActionsAsync(id)).Should().Equal("Submit");

        // ---- Hộp "Chờ tôi duyệt": chỉ người được giao thấy (HR có quyền duyệt thay không thấy đơn đã có người duyệt)
        world.SignIn(world.ManagerUser);
        var inbox = await world.Inbox.GetInboxAsync();
        inbox.Should().ContainSingle().Which.Should().BeEquivalentTo(new { RequestType = "Leave", RequestId = id, AssignedToMe = true, TotalDays = 4m, EmployeeId = world.Employee });
        foreach (var other in new[] { world.EmployeeUser, world.HrUser, world.StrangerUser })
        {
            world.SignIn(other);
            (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        }

        // ---- Đơn của tôi và chi tiết theo vai
        world.SignIn(world.EmployeeUser);
        var mine = await world.LeaveRead.GetMineAsync(new MyTaLeaveRequestQuery());
        mine.TotalItems.Should().Be(1);
        mine.Items[0].Should().BeEquivalentTo(new { Id = id, Unit = "Day", Status = "Submitted", ApproverUserId = (Guid?)world.ManagerUser, ApproverName = "QL thử" });
        var own = await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self);
        own.Should().BeEquivalentTo(new { IsMine = true, CanDecide = false, CanHrCancel = false });
        own!.Intervals.Should().HaveCount(4);
        own.Intervals[0].Should().BeEquivalentTo(new { WorkDate = Mon, StartAt = Mon.AddHours(8), EndAt = Mon.AddHours(17), Minutes = 480 });
        own.History.Select(h => h.Action).Should().Equal("Submit");
        (await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Hr)).Should().BeNull("nhân viên không có quyền xem của HR");

        world.SignIn(world.StrangerUser);
        (await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self)).Should().BeNull();
        (await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Hr)).Should().BeNull();
        (await world.LeaveRead.GetMineAsync(new MyTaLeaveRequestQuery())).TotalItems.Should().Be(0);
        (await world.LeaveRead.GetPagedAsync(new TaLeaveRequestQuery { LegalEntityId = world.LegalEntity })).TotalItems.Should().Be(0);

        world.SignIn(world.HrUser);
        (await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Hr)).Should().BeEquivalentTo(new { IsMine = false, CanDecide = true, CanHrCancel = true });
        (await world.LeaveRead.GetPagedAsync(new TaLeaveRequestQuery { LegalEntityId = world.LegalEntity, SearchTerm = "Về quê" })).TotalItems.Should().Be(1);

        // ---- Quản lý duyệt bằng phiên bản dòng lấy từ SP
        world.SignIn(world.ManagerUser);
        var forManager = await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self);
        forManager.Should().BeEquivalentTo(new { IsMine = false, CanDecide = true });
        var approved = await world.Leave.ApproveAsync(id, new TaRequestDecisionRequest { Comment = "Đồng ý", RowVersionBase64 = forManager!.RowVersionBase64 });

        approved.Success.Should().BeTrue(approved.Message);
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_LeaveRequests] WHERE [Id] = @id", new { id })).Should().Be("Approved");
        (await world.ScalarAsync<string>(
            "SELECT i.[Status] FROM [dbo].[Wf_Instances] i JOIN [dbo].[Ta_LeaveRequests] r ON r.[WorkflowInstanceId] = i.[Id] WHERE r.[Id] = @id", new { id })).Should().Be("Approved");
        (await world.HistoryActionsAsync(id)).Should().Equal("Submit", "Approve");
        (await world.OutboxCountAsync<TaRequestApprovedEvent>(id)).Should().Be(1, "duyệt đơn phải ghi sự kiện vào outbox trong cùng transaction");
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();

        world.SignIn(world.HrUser);
        var listed = await world.LeaveRead.GetPagedAsync(new TaLeaveRequestQuery { Status = "Approved", LegalEntityId = world.LegalEntity });
        listed.Items.Should().ContainSingle().Which.Should().BeEquivalentTo(new { Id = id, DecidedByUserId = (Guid?)world.ManagerUser, DecidedByName = "QL thử", DecisionNote = "Đồng ý" });
    }

    [TaRequestDatabaseFact]
    public async Task Approve_WithARowChangedByAnotherSession_IsAConflict_AndNothingOfTheDecisionIsSaved()
    {
        await using var world = await World.CreateAsync();
        world.SignIn(world.EmployeeUser);
        var id = (await world.Leave.CreateMineAsync(new CreateMyTaLeaveRequestRequest { LeaveTypeId = world.LeaveTypeId, FromDate = Mon, ToDate = Mon, Unit = "Day" })).Data!.Id;

        world.SignIn(world.ManagerUser);
        var seen = await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self);
        // Phiên khác vừa sửa dòng: phiên bản người duyệt đang cầm (và bản EF đang theo dõi) đã cũ.
        await world.ExecuteAsync("UPDATE [dbo].[Ta_LeaveRequests] SET [Reason] = N'Phiên khác vừa sửa' WHERE [Id] = @id", new { id });

        var result = await world.Leave.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = seen!.RowVersionBase64 });

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_LeaveRequests] WHERE [Id] = @id", new { id })).Should().Be("Submitted");
        (await world.ScalarAsync<string>(
            "SELECT i.[Status] FROM [dbo].[Wf_Instances] i JOIN [dbo].[Ta_LeaveRequests] r ON r.[WorkflowInstanceId] = i.[Id] WHERE r.[Id] = @id", new { id })).Should().Be("Pending");
        (await world.HistoryActionsAsync(id)).Should().Equal(new[] { "Submit" }, "lịch sử duyệt không được lưu khi đơn không lưu được");
        (await world.OutboxCountAsync<TaRequestApprovedEvent>(id)).Should().Be(0);
    }

    [TaRequestDatabaseFact]
    public async Task RequestWithoutAManager_GoesToTheApproversOfTheLegalEntity_AndLeaveTypeOptionsAreScoped()
    {
        await using var world = await World.CreateAsync();

        // Quản lý không có quản lý trực tiếp → đơn của họ chuyển cho người có quyền duyệt thay của pháp nhân.
        world.SignIn(world.ManagerUser);
        var created = await world.Leave.CreateMineAsync(new CreateMyTaLeaveRequestRequest { LeaveTypeId = world.LeaveTypeId, FromDate = Mon, ToDate = Mon, Unit = "HalfDay", HalfDaySession = "PM" });

        created.Success.Should().BeTrue(created.Message);
        created.Data!.ApproverUserId.Should().BeNull();
        created.Data.TotalMinutes.Should().Be(240);
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty("chủ đơn không tự duyệt");

        world.SignIn(world.HrUser);
        (await world.Inbox.GetInboxAsync()).Should().ContainSingle().Which.Should().BeEquivalentTo(new { RequestId = created.Data.Id, AssignedToMe = false });
        world.SignIn(world.StrangerUser);
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();

        // Loại nghỉ: chính mình thấy loại dùng chung + loại của pháp nhân mình; lập thay cần quyền create tại pháp nhân của nhân viên.
        world.SignIn(world.EmployeeUser);
        (await world.LeaveRead.GetLeaveTypeOptionsAsync(null)).Select(t => t.Id).Should().Contain(world.LeaveTypeId);
        (await world.LeaveRead.GetLeaveTypeOptionsAsync(world.Manager)).Should().BeEmpty("nhân viên không có quyền lập đơn thay");
        world.SignIn(world.StrangerUser);
        (await world.LeaveRead.GetLeaveTypeOptionsAsync(null)).Should().BeEmpty("tài khoản không gắn hồ sơ nhân viên");
        world.SignIn(world.HrUser);
        (await world.LeaveRead.GetLeaveTypeOptionsAsync(world.Employee)).Select(t => t.Id).Should().Contain(world.LeaveTypeId);
    }

    [TaRequestDatabaseFact]
    public async Task AnotherEmployee_SeesNeitherTheListNorTheDetail_OfSomeoneElsesRequest_ThroughSelfService()
    {
        await using var world = await World.CreateAsync();
        // Đơn của quản lý (không có quản lý trực tiếp → không giao đích danh cho ai).
        world.SignIn(world.ManagerUser);
        var id = (await world.Leave.CreateMineAsync(new CreateMyTaLeaveRequestRequest { LeaveTypeId = world.LeaveTypeId, FromDate = Mon, ToDate = Mon, Unit = "Day" })).Data!.Id;
        (await world.LeaveRead.GetMineAsync(new MyTaLeaveRequestQuery())).Items.Select(x => x.Id).Should().Equal(id);

        // Một nhân viên khác cùng pháp nhân, có hồ sơ và tài khoản, không có quyền ta.*.
        world.SignIn(world.EmployeeUser);

        (await world.LeaveRead.GetMineAsync(new MyTaLeaveRequestQuery())).TotalItems.Should().Be(0);
        (await world.LeaveRead.GetByIdAsync(id, TaRequestActor.Self)).Should().BeNull();
        (await world.Inbox.GetInboxAsync()).Should().BeEmpty();
        (await world.Leave.CancelAsync(id, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
        (await world.Leave.ApproveAsync(id, new TaRequestDecisionRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("FORBIDDEN");
        (await world.ScalarAsync<string>("SELECT [Status] FROM [dbo].[Ta_LeaveRequests] WHERE [Id] = @id", new { id })).Should().Be("Submitted");
    }

    /// <summary>
    /// T38: thủ tục đọc lịch để sinh khoảng của đơn nhận người gọi và fail-closed như mọi <c>sp_Ta_*</c>: chỉ chủ hồ sơ, hoặc người có
    /// quyền lập đơn nghỉ / công tác thay tại pháp nhân của nhân viên; chưa đăng nhập, người khác, quản lý không có quyền lập → rỗng.
    /// </summary>
    [TaRequestDatabaseFact]
    public async Task TheScheduleReadBehindRequestIntervals_ReturnsDaysOnlyToTheOwner_OrToWhoeverMayCreateRequestsAtTheirLegalEntity()
    {
        await using var world = await World.CreateAsync();
        var from = DateOnly.FromDateTime(Mon);
        var to = DateOnly.FromDateTime(Sun);

        world.SignIn(world.EmployeeUser);
        (await world.Inbox.GetDaysAsync(world.Employee, from, to)).Should().HaveCount(7, "chủ hồ sơ");
        world.SignIn(world.HrUser);
        (await world.Inbox.GetDaysAsync(world.Employee, from, to)).Should().HaveCount(7, "HR lập đơn thay tại pháp nhân của nhân viên");

        foreach (var other in new[] { world.ManagerUser, world.StrangerUser })
        {
            world.SignIn(other);
            (await world.Inbox.GetDaysAsync(world.Employee, from, to)).Should().BeEmpty();
        }
        world.SignOut();
        (await world.Inbox.GetDaysAsync(world.Employee, from, to)).Should().BeEmpty("chưa đăng nhập");
    }

    // ------------------------------------------------------------------ Dữ liệu và service thật trên một transaction

    internal sealed class World : IAsyncDisposable
    {
        private readonly ShdOneErpDbContext _context;
        private readonly IDbContextTransaction _tx;
        private readonly Mock<ICurrentUser> _currentUser;

        public Guid LegalEntity { get; } = Guid.NewGuid();
        public Guid Employee { get; } = Guid.NewGuid();
        public Guid Manager { get; } = Guid.NewGuid();
        public Guid EmployeeUser { get; } = Guid.NewGuid();
        public Guid ManagerUser { get; } = Guid.NewGuid();
        public Guid HrUser { get; } = Guid.NewGuid();
        public Guid StrangerUser { get; } = Guid.NewGuid();
        public Guid LeaveTypeId { get; } = Guid.NewGuid();

        public TaLeaveRequestService Leave { get; }
        public TaLeaveRequestReadService LeaveRead { get; }
        public TaRequestReadService Inbox { get; }
        public TaMissionRequestService Mission { get; }
        public TaMissionRequestReadService MissionRead { get; }
        public TaOtRequestService Ot { get; }
        public TaOtRequestReadService OtRead { get; }
        public TaExplanationService Explanation { get; }
        public TaExplanationReadService ExplanationRead { get; }
        public TaLateEarlyRequestService LateEarly { get; }
        public TaLateEarlyRequestReadService LateEarlyRead { get; }
        public TaRequestSharedReadService Shared { get; }
        public TaRequestAttachmentService Attachments { get; }
        /// <summary>Kho tệp giả: service lưu / mở tệp qua đây; dòng Doc_Documents do test tự chèn.</summary>
        public Mock<IDocumentStorageService> Storage { get; } = new();

        private DbConnection Connection => _context.Database.GetDbConnection();
        private DbTransaction Transaction => _tx.GetDbTransaction();

        private World(ShdOneErpDbContext context, IDbContextTransaction tx, Mock<ICurrentUser> currentUser)
        {
            _context = context;
            _tx = tx;
            _currentUser = currentUser;

            // Quyền ở tầng service khớp với dữ liệu phân quyền seed cho các SP: chỉ HrUser có view + approve + create tại pháp nhân thử.
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(HrUser, It.IsIn("ta.leave_request.view", "ta.leave_request.create", "ta.leave_request.approve",
                    "ta.mission_request.view", "ta.mission_request.create", "ta.mission_request.approve",
                    "ta.ot_request.view", "ta.ot_request.create", "ta.ot_request.approve",
                    "ta.explanation.view", "ta.explanation.create", "ta.explanation.approve",
                    "ta.late_early_request.view", "ta.late_early_request.create", "ta.late_early_request.approve"),
                LegalEntity, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

            var sp = new TransactionSpExecutor(Connection, Transaction);
            var schedule = new TaRequestReadService(sp, currentUser.Object);
            var kernel = new TaApprovalKernel(context, currentUser.Object, permissions.Object, new TaCurrentEmployeeResolver(context, currentUser.Object),
                new WorkflowExecutionService(context, currentUser.Object, permissions.Object));
            Shared = new TaRequestSharedReadService(sp, currentUser.Object);
            Attachments = new TaRequestAttachmentService(context, currentUser.Object, kernel, Storage.Object, Shared);
            Leave = new TaLeaveRequestService(context, kernel, Attachments, schedule);
            LeaveRead = new TaLeaveRequestReadService(sp, currentUser.Object);
            Inbox = schedule;
            Mission = new TaMissionRequestService(context, kernel, Attachments, schedule);
            MissionRead = new TaMissionRequestReadService(sp, currentUser.Object);
            Ot = new TaOtRequestService(context, kernel);
            OtRead = new TaOtRequestReadService(sp, currentUser.Object);
            Explanation = new TaExplanationService(context, kernel);
            ExplanationRead = new TaExplanationReadService(sp, currentUser.Object);
            LateEarly = new TaLateEarlyRequestService(context, kernel);
            LateEarlyRead = new TaLateEarlyRequestReadService(sp, currentUser.Object);
        }

        public static async Task<World> CreateAsync()
        {
            var currentUser = new Mock<ICurrentUser>();
            var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
                .UseSqlServer(TestDatabase.ConnectionString)
                .AddInterceptors(new AuditSaveChangesInterceptor(currentUser.Object)) // domain event → System_OutboxMessages như lúc chạy thật
                .Options);
            var tx = await context.Database.BeginTransactionAsync();
            var world = new World(context, tx, currentUser);
            await world.SeedAsync();
            return world;
        }

        public void SignIn(Guid userId) => _currentUser.Setup(u => u.UserId).Returns(userId);
        public void SignOut() => _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        public Task<T?> ScalarAsync<T>(string sql, object args) => Connection.ExecuteScalarAsync<T>(sql, args, Transaction);
        public async Task<List<T>> QueryAsync<T>(string sql, object args) => (await Connection.QueryAsync<T>(sql, args, Transaction)).ToList();
        public Task ExecuteAsync(string sql, object args) => Connection.ExecuteAsync(sql, args, Transaction);

        /// <summary>Chèn một dòng Doc_Documents là tệp đính kèm đơn TA do <paramref name="ownerUserId"/> tải lên cho pháp nhân thử.</summary>
        public async Task<Guid> AddAttachmentAsync(Guid ownerUserId, string fileName)
        {
            var id = Guid.NewGuid();
            await ExecuteAsync(
                @"INSERT INTO [dbo].[Doc_Documents] ([Id],[LegalEntityId],[Title],[DocumentType],[DataClassification],[OwnerUserId],[StoragePath],[OriginalFileName],[ContentType],[FileSizeBytes],[Sha256Checksum])
                  VALUES (@id, @le, @fileName, N'TaRequestAttachment', N'Confidential', @ownerUserId, N'ta/' + CONVERT(NVARCHAR(36), @id), @fileName, N'application/pdf', 1234, N'sha')",
                new { id, le = LegalEntity, ownerUserId, fileName });
            return id;
        }

        public Task<List<string>> HistoryActionsAsync(Guid requestId) => QueryAsync<string>(
            @"SELECT h.[Action] FROM [dbo].[Wf_History] h JOIN [dbo].[Ta_LeaveRequests] r ON r.[WorkflowInstanceId] = h.[InstanceId]
              WHERE r.[Id] = @requestId ORDER BY h.[OccurredAtUtc], h.[Id]", new { requestId });

        public Task<int> OutboxCountAsync<TEvent>(Guid requestId) => ScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[System_OutboxMessages] WHERE [EventType] = @type AND [AggregateId] = @aggregateId",
            new { type = typeof(TEvent).FullName, aggregateId = requestId.ToString() });

        private async Task SeedAsync()
        {
            var tag = $"TL{Guid.NewGuid():N}"[..10].ToUpperInvariant();
            var ids = new
            {
                Tag = tag, Le = LegalEntity, Emp = Employee, Mgr = Manager, EmpUser = EmployeeUser, MgrUser = ManagerUser, HrUser, StrangerUser, LeaveType = LeaveTypeId,
                EmpParty = Guid.NewGuid(), MgrParty = Guid.NewGuid(), EmpEmployment = Guid.NewGuid(), MgrEmployment = Guid.NewGuid(),
                Cal = Guid.NewGuid(), Shift = Guid.NewGuid(), DWork = Guid.NewGuid(), DOff = Guid.NewGuid(), Week = Guid.NewGuid(), HrGroup = Guid.NewGuid()
            };

            await Connection.ExecuteAsync(
                @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN thử ' + @Tag);

                  INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName]) VALUES
                      (@EmpUser, LOWER(@Tag) + 'nv', LOWER(@Tag) + 'nv@thu.local', 'x', N'NV thử'),
                      (@MgrUser, LOWER(@Tag) + 'ql', LOWER(@Tag) + 'ql@thu.local', 'x', N'QL thử'),
                      (@HrUser, LOWER(@Tag) + 'hr', LOWER(@Tag) + 'hr@thu.local', 'x', N'HR thử'),
                      (@StrangerUser, LOWER(@Tag) + 'kh', LOWER(@Tag) + 'kh@thu.local', 'x', N'Người khác');

                  -- Nhóm HR của pháp nhân thử: xem + lập thay + duyệt thay đơn nghỉ (phạm vi LegalEntity).
                  INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@HrGroup, @Tag + 'HR', N'HR thử ' + @Tag, 'LegalEntity');
                  INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@HrUser, @HrGroup, @Le);
                  INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
                  SELECT @HrGroup, p.[Id] FROM [dbo].[Identity_Permissions] p
                  WHERE p.[Code] IN ('ta.leave_request.view', 'ta.leave_request.create', 'ta.leave_request.approve',
                                     'ta.mission_request.view', 'ta.mission_request.create', 'ta.mission_request.approve',
                                     'ta.ot_request.view', 'ta.ot_request.create', 'ta.ot_request.approve',
                                     'ta.explanation.view', 'ta.explanation.create', 'ta.explanation.approve',
                                     'ta.late_early_request.view', 'ta.late_early_request.create', 'ta.late_early_request.approve');

                  INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@EmpParty, 'Person', @Tag + 'N'), (@MgrParty, 'Person', @Tag + 'Q');
                  INSERT INTO [dbo].[Party_Persons] ([PartyId],[FirstName],[LastName]) VALUES (@EmpParty, N'Viên', N'NHÂN ' + @Tag), (@MgrParty, N'Lý', N'QUẢN ' + @Tag);
                  INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[UserId],[LegalEntityId],[Department],[JobTitle],[Status]) VALUES
                      (@Mgr, @Tag + 'Q', @MgrParty, @MgrUser, @Le, N'Thử', N'Trưởng phòng', 'Active'),
                      (@Emp, @Tag + 'N', @EmpParty, @EmpUser, @Le, N'Thử', N'Nhân viên', 'Active');
                  INSERT INTO [dbo].[Hrm_Employments] ([Id],[EmployeeId],[LegalEntityId],[StartDate],[IsPrimary]) VALUES
                      (@EmpEmployment, @Emp, @Le, '2020-01-01', 1), (@MgrEmployment, @Mgr, @Le, '2020-01-01', 1);
                  -- Quản lý trực tiếp của nhân viên nằm trên phân công công việc chính đang hiệu lực.
                  INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom],[ReportingManagerEmployeeId])
                  VALUES (@EmpEmployment, @Emp, N'Thử', N'Nhân viên', 1, '2020-01-01', @Mgr),
                         (@MgrEmployment, @Mgr, N'Thử', N'Trưởng phòng', 1, '2020-01-01', NULL);

                  INSERT INTO [dbo].[Sys_BusinessCalendars] ([Id],[Code],[Name],[TimeZoneId]) VALUES (@Cal, @Tag, N'Lịch thử', 'SE Asia Standard Time');
                  INSERT INTO [dbo].[Sys_BusinessCalendarHolidays] ([CalendarId],[Date],[Name],[IsWorkingDay]) VALUES (@Cal, '2099-01-07', N'Lễ thử', 0);
                  INSERT INTO [dbo].[Ta_LegalEntitySettings] ([LegalEntityId],[DefaultCalendarId]) VALUES (@Le, @Cal);

                  -- Ca hành chính 08:00–12:00, nghỉ 12:00–13:00, 13:00–17:00 + khoảng OT 17:00–20:00 (không được tính vào khoảng nghỉ).
                  INSERT INTO [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Shift, @Le, @Tag + 'HC', N'Ca HC thử');
                  INSERT INTO [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired],[OtIndex]) VALUES
                      (NEWID(), @Shift, 1, 480, 720, 1, 1, 1, 0), (NEWID(), @Shift, 2, 720, 780, 0, 0, 0, 0),
                      (NEWID(), @Shift, 3, 780, 1020, 1, 1, 1, 0), (NEWID(), @Shift, 4, 1020, 1200, 1, 0, 0, 1);
                  INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift]) VALUES
                      (@DWork, @Le, @Tag + 'W', N'Đi làm', @Shift, 1), (@DOff, @Le, @Tag + 'O', N'Nghỉ', NULL, 0);
                  INSERT INTO [dbo].[Ta_WeeklyPatterns] ([Id],[LegalEntityId],[Code],[Name],[MonPatternId],[TuePatternId],[WedPatternId],[ThuPatternId],[FriPatternId],[SatPatternId],[SunPatternId])
                  VALUES (@Week, @Le, @Tag, N'Tuần thử', @DWork, @DWork, @DWork, @DWork, @DWork, @DOff, @DOff);
                  INSERT INTO [dbo].[Ta_ScheduleAssignments] ([Id],[ScopeType],[ScopeId],[LegalEntityId],[WeeklyPatternId],[EffectiveFrom])
                  VALUES (NEWID(), N'LegalEntity', @Le, @Le, @Week, '2099-01-01');

                  INSERT INTO [dbo].[Ta_LeaveTypes] ([Id],[LegalEntityId],[Code],[Name],[PayType],[DeductBalance],[AllowDay],[AllowHalfDay],[AllowHour])
                  VALUES (@LeaveType, @Le, @Tag, N'Phép năm thử', N'Paid', 1, 1, 1, 1);",
                ids, Transaction);
        }

        public async ValueTask DisposeAsync()
        {
            await _tx.RollbackAsync();
            await _tx.DisposeAsync();
            await _context.DisposeAsync();
        }
    }

    /// <summary>
    /// <see cref="ISpExecutor"/> chạy SP trên kết nối + transaction của test (SpExecutor thật mở kết nối riêng nên không thấy
    /// dữ liệu chưa commit). Chỉ nhận tham số dạng object ẩn danh — đủ cho các read service của đơn TA.
    /// </summary>
    private sealed class TransactionSpExecutor : ISpExecutor
    {
        private readonly DbConnection _connection;
        private readonly DbTransaction _transaction;

        public TransactionSpExecutor(DbConnection connection, DbTransaction transaction)
        {
            // Đăng ký bộ đọc DateOnly của Dapper giống lúc chạy thật (nằm ở static constructor của SpExecutor).
            RuntimeHelpers.RunClassConstructor(typeof(SpExecutor).TypeHandle);
            _connection = connection;
            _transaction = transaction;
        }

        public async Task<PagedResult<T>> ExecuteStoredProcedurePagedAsync<T>(string procedureName, object? parameters = null, string totalCountParamName = "TotalCount",
            CancellationToken cancellationToken = default)
        {
            var p = new DynamicParameters(parameters);
            p.Add(totalCountParamName, dbType: DbType.Int32, direction: ParameterDirection.Output);
            var items = (await _connection.QueryAsync<T>(procedureName, p, _transaction, commandType: CommandType.StoredProcedure)).ToList();
            return new PagedResult<T>(items, p.Get<int>("PageNumber"), p.Get<int>("PageSize"), p.Get<int>(totalCountParamName));
        }

        public Task<T?> ExecuteStoredProcedureSingleAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => _connection.QueryFirstOrDefaultAsync<T>(procedureName, parameters, _transaction, commandType: CommandType.StoredProcedure);

        public async Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => (await _connection.QueryAsync<T>(procedureName, parameters, _transaction, commandType: CommandType.StoredProcedure)).ToList();

        public async Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(string procedureName, Func<IMultipleResultReader, Task<TResult>> mapFunc,
            object? parameters = null, CancellationToken cancellationToken = default)
        {
            using var grid = await _connection.QueryMultipleAsync(procedureName, parameters, _transaction, commandType: CommandType.StoredProcedure);
            return await mapFunc(new GridReader(grid));
        }

        private sealed class GridReader : IMultipleResultReader
        {
            private readonly SqlMapper.GridReader _grid;
            public GridReader(SqlMapper.GridReader grid) => _grid = grid;
            public Task<T?> ReadFirstOrDefaultAsync<T>() => _grid.ReadFirstOrDefaultAsync<T>();
            public async Task<IReadOnlyList<T>> ReadListAsync<T>() => (await _grid.ReadAsync<T>()).ToList();
        }
    }
}
