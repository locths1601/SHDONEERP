using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Application.Modules.Hrm.Services;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Services.Email;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>E5.1 — Nghỉ việc: đơn tự tạo → chuỗi duyệt → ghi nhận vào hồ sơ; HR tạo trực tiếp; email; job ngày nghỉ.</summary>
public partial class HrmOffboardingE5Tests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private static readonly DateTime Today = DateTime.UtcNow.Date;
    private static readonly DateTime HireDate = Today.AddMonths(-6);

    private Guid _currentUserId;
    /// <summary>Người dùng có quyền "theo quyền" (HR) — mọi người khác chỉ có quyền tự phục vụ.</summary>
    private readonly HashSet<Guid> _hrUsers = new();

    private sealed class World
    {
        public ShdOneErpDbContext Context = null!;
        public User EmployeeUser = null!, ManagerUser = null!, HrUser = null!;
        public Guid EmployeeId, ManagerId;
        public TerminationReason Voluntary = null!, ContractEnd = null!;
    }

    private (Mock<ICurrentUser>, Mock<IPermissionResolver>) Auth()
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(() => _currentUserId);
        var permissions = new Mock<IPermissionResolver>();
        bool Allowed(Guid uid, string code) => code == OffboardingService.SelfPermission || _hrUsers.Contains(uid);
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid uid, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => Allowed(uid, code));
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid uid, string code, CancellationToken _) => Allowed(uid, code));
        permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid uid, string _, CancellationToken _) => _hrUsers.Contains(uid));
        permissions.Setup(p => p.GetUserPermissionsAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid uid, CancellationToken _) => TestGrants.Global(_hrUsers.Contains(uid) ? TestGrants.AllCodes : new[] { OffboardingService.SelfPermission }));
        return (user, permissions);
    }

    private sealed class NoRead : IHrActionReadService
    {
        public Task<IReadOnlyList<HrTimelineItemDto>> GetTimelineAsync(Guid employeeId, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrTimelineItemDto>>(Array.Empty<HrTimelineItemDto>());
        public Task<IReadOnlyList<HrPendingActionDto>> GetPendingAsync(Guid? legalEntityId, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrPendingActionDto>>(Array.Empty<HrPendingActionDto>());
        public Task<ShdOneErp.Application.Common.Models.PagedResult<WorkHistoryItemDto>> GetWorkHistoryPagedAsync(WorkHistoryQuery query, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new ShdOneErp.Application.Common.Models.PagedResult<WorkHistoryItemDto>(Array.Empty<WorkHistoryItemDto>(), 0, 1, 25));
        public Task<WorkHistorySummaryDto> GetWorkHistorySummaryAsync(Guid? legalEntityId, Guid? orgUnitId, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new WorkHistorySummaryDto());
        public Task<ShdOneErp.Application.Common.Models.PagedResult<HrActionBatchListItemDto>> GetBatchesPagedAsync(HrActionBatchQuery query, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new ShdOneErp.Application.Common.Models.PagedResult<HrActionBatchListItemDto>(Array.Empty<HrActionBatchListItemDto>(), 0, 1, 20));
        public Task<HrActionBatchDetailDto?> GetBatchDetailAsync(Guid batchId, CancellationToken ct = default)
            => Task.FromResult<HrActionBatchDetailDto?>(null);
    }

    private (OffboardingService Service, ApprovalChainService Chains) Services(ShdOneErpDbContext context)
    {
        var (user, permissions) = Auth();
        var actions = new HrActionService(context, user.Object, permissions.Object, new AssignmentCatalogResolver(context), new NoRead());
        var read = new EfOffboardingReadService(context);
        var chains = new ApprovalChainService(context, user.Object, permissions.Object, read);
        var employees = HrmTestServices.CreateEmployeeWriteService(context, actions: actions);
        return (new OffboardingService(context, user.Object, permissions.Object, chains, employees, new EmailQueue(context), read, null, actions), chains);
    }

    private ExitInterviewService ExitInterviews(ShdOneErpDbContext context)
    {
        var (user, permissions) = Auth();
        return new ExitInterviewService(context, user.Object, permissions.Object, new EfExitInterviewReadService(context), new EmailQueue(context));
    }

    private ExitInterviewSetupService ExitSetup(ShdOneErpDbContext context)
    {
        var (user, permissions) = Auth();
        return new ExitInterviewSetupService(context, user.Object, permissions.Object, new EfExitInterviewReadService(context));
    }

    private OffboardingService Offboarding(ShdOneErpDbContext context) => Services(context).Service;

    private async Task<World> CreateWorldAsync(bool withManager = true)
    {
        var w = new World();
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        w.Context = context;
        var le = new LegalEntity("SHDHCM", "SHD HCM", status: EntityStatus.Active);
        typeof(LegalEntity).GetProperty("Id")!.SetValue(le, LegalEntityA);
        context.LegalEntities.Add(le);
        w.EmployeeUser = new User("an", "an@shd.vn", "x", "Nguyễn Văn An");
        w.ManagerUser = new User("binh", "binh@shd.vn", "x", "Trần Bình");
        w.HrUser = new User("hr", "hr@shd.vn", "x", "Lê HR");
        context.Users.AddRange(w.EmployeeUser, w.ManagerUser, w.HrUser);
        _hrUsers.Add(w.HrUser.Id);
        // Nhóm HR có quyền duyệt "theo quyền" — email bước HR gửi cho thành viên nhóm này
        var hrGroup = new UserGroup("HR", "Phòng Nhân sự", null, ScopeType.Global);
        var approve = new Permission(OffboardingService.ApprovePermission, "Duyệt nghỉ việc", "HRM");
        context.UserGroups.Add(hrGroup);
        context.Permissions.Add(approve);
        context.UserGroupPermissions.Add(new UserGroupPermission(hrGroup.Id, approve.Id));
        context.UserGroupMembers.Add(new UserGroupMember(w.HrUser.Id, hrGroup.Id));

        var vol = new TerminationReasonGroup(null, "VOL", "Tự nguyện", null, 10, "Voluntary");
        var inv = new TerminationReasonGroup(null, "INV", "Không tự nguyện", null, 20, "Involuntary");
        context.TerminationReasonGroups.AddRange(vol, inv);
        w.Voluntary = new TerminationReason(null, vol.Id, "VOL_BETTER", "Cơ hội tốt hơn", null, 10, true, true, true, true, null);
        w.ContractEnd = new TerminationReason(null, inv.Id, "INV_END", "Hết hạn HĐ", null, 20, false, true, true, false, null);
        context.TerminationReasons.AddRange(w.Voluntary, w.ContractEnd);

        var chain = new ApprovalChain(OffboardingCase.ProcessCode, null, "Mặc định");
        chain.ReplaceSteps(new[]
        {
            new ApprovalChainStep(1, "Quản lý trực tiếp", ApproverTypes.DirectManager, null, ApproverMissingBehaviors.Skip, true, false, 3),
            new ApprovalChainStep(2, "Phòng Nhân sự", ApproverTypes.Permission, null, ApproverMissingBehaviors.Escalate, true, true, 3),
        });
        context.ApprovalChains.Add(chain);
        foreach (var s in chain.Steps) context.ApprovalChainSteps.Add(s);
        await context.SaveChangesAsync();

        var write = HrmTestServices.CreateEmployeeWriteService(context);
        var manager = await write.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = "QL01", FirstName = "Bình", LastName = "Trần", LegalEntityId = LegalEntityA, UserId = w.ManagerUser.Id,
                Department = "Phòng Tuyển sinh", JobTitle = "Trưởng phòng", JoinedDate = HireDate.AddYears(-1), Status = "Active",
            }
        }, null);
        manager.Success.Should().BeTrue(manager.Message);
        w.ManagerId = manager.Data;
        var employee = await write.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = "NV01", FirstName = "An", LastName = "Nguyễn Văn", LegalEntityId = LegalEntityA, UserId = w.EmployeeUser.Id,
                Department = "Phòng Tuyển sinh", JobTitle = "Chuyên viên", JoinedDate = HireDate, Status = "Active",
                DirectManagerEmployeeId = withManager ? w.ManagerId : null,
            }
        }, null);
        employee.Success.Should().BeTrue(employee.Message);
        w.EmployeeId = employee.Data;
        context.ChangeTracker.Clear();
        return w;
    }

    private SaveMyOffboardingRequest MyRequest(World w, int daysAhead = 30, bool submit = true) => new()
    {
        RequestedLastDay = Today.AddDays(daysAhead), TerminationReasonId = w.Voluntary.Id, ReasonNote = "Chuyển nơi ở", Submit = submit,
    };

    // ================================================================== Luồng chính

    [Fact]
    public async Task SelfService_Submit_ManagerThenHr_RecordsTermination_AndQueuesEmails()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.EmployeeUser.Id;
        var created = await Offboarding(w.Context).SaveMyAsync(null, MyRequest(w));
        created.Success.Should().BeTrue(created.Message);
        created.Data!.Status.Should().Be(OffboardingStatuses.InApproval);
        created.Data.CaseNumber.Should().Be($"SHDHCM/{Today.Year}/NV-0001");
        created.Data.Steps.Select(s => (s.StepName, s.Status, s.ApproverDisplay))
            .Should().Equal(("Quản lý trực tiếp", ApprovalTaskStatuses.Pending, "Trần Bình"), ("Phòng Nhân sự", ApprovalTaskStatuses.Waiting, "Người có quyền duyệt (Phòng Nhân sự)"));
        w.Context.EmailMessages.Should().ContainSingle(m => m.ToAddress == "binh@shd.vn" && m.Category == "OFFBOARDING_APPROVAL_REQUEST");

        // Người nghỉ không tự duyệt; HR chưa tới lượt
        (await Offboarding(w.Context).ApproveAsync(created.Data.Id, new DecideOffboardingRequest())).ErrorCode.Should().Be("FORBIDDEN");
        _currentUserId = w.HrUser.Id;
        (await Offboarding(w.Context).ApproveAsync(created.Data.Id, new DecideOffboardingRequest())).ErrorCode.Should().Be("FORBIDDEN");

        _currentUserId = w.ManagerUser.Id;
        (await Offboarding(w.Context).GetInboxAsync()).Data.Should().ContainSingle(i => i.Id == created.Data.Id);
        var step1 = await Offboarding(w.Context).ApproveAsync(created.Data.Id, new DecideOffboardingRequest { Comment = "Đồng ý" });
        step1.Success.Should().BeTrue(step1.Message);
        step1.Data!.CurrentStepNo.Should().Be(2);
        w.Context.EmailMessages.Should().Contain(m => m.ToAddress == "hr@shd.vn" && m.Category == "OFFBOARDING_APPROVAL_REQUEST");

        _currentUserId = w.HrUser.Id;
        var noLock = await Offboarding(w.Context).ApproveAsync(created.Data.Id, new DecideOffboardingRequest());
        noLock.ErrorCode.Should().Be("ACCOUNT_LOCK_MODE_REQUIRED", "PO: HR chọn thời điểm khóa tài khoản mỗi lần");
        w.Context.ChangeTracker.Clear();

        var newLastDay = Today.AddDays(45);
        var done = await Offboarding(w.Context).ApproveAsync(created.Data.Id, new DecideOffboardingRequest
        {
            ApprovedLastDay = newLastDay, AccountLockMode = AccountLockModes.AtLastDay, RehireEligible = false,
        });
        done.Success.Should().BeTrue(done.Message);
        done.Data!.Status.Should().Be(OffboardingStatuses.Recorded);
        done.Data.ApprovedLastDay.Should().Be(newLastDay);

        w.Context.ChangeTracker.Clear();
        var employment = w.Context.Employments.AsNoTracking().Single(m => m.EmployeeId == w.EmployeeId);
        employment.EndDate.Should().Be(newLastDay);
        employment.TerminationReasonId.Should().Be(w.Voluntary.Id);
        employment.RehireEligible.Should().BeFalse();
        employment.OffboardingCaseId.Should().Be(created.Data.Id);
        employment.Status.Should().Be(EmploymentStatuses.Active, "vẫn làm việc đến hết ngày làm việc cuối");
        w.Context.Users.AsNoTracking().Single(u => u.Id == w.EmployeeUser.Id).IsActive.Should().BeTrue("khóa cuối ngày làm việc cuối");
        w.Context.EmailMessages.Should().Contain(m => m.ToAddress == "an@shd.vn" && m.Category == "OFFBOARDING_RECORDED");
        w.Context.OffboardingCases.AsNoTracking().Single().UndoJson.Should().Contain("assignments");

        // Qua ngày làm việc cuối → job: đã nghỉ + khóa tài khoản; còn exit interview nên chưa đóng
        await new HrmScheduledStatusService(w.Context).ApplyDueAsync(newLastDay.AddDays(1));
        w.Context.ChangeTracker.Clear();
        w.Context.OffboardingCases.AsNoTracking().Single().Status.Should().Be(OffboardingStatuses.Left);
        w.Context.Users.AsNoTracking().Single(u => u.Id == w.EmployeeUser.Id).IsActive.Should().BeFalse();
    }

    [Fact]
    public async Task SelfService_OnlyVoluntaryReasons_OneOpenCase_DraftThenSubmit_Withdraw()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.EmployeeUser.Id;
        var svc = Offboarding(w.Context);
        (await svc.SaveMyAsync(null, MyRequest(w))).Success.Should().BeTrue();
        var second = await Offboarding(w.Context).SaveMyAsync(null, MyRequest(w));
        second.ErrorCode.Should().Be("OPEN_CASE_EXISTS");

        var w2 = await CreateWorldAsync();
        _currentUserId = w2.EmployeeUser.Id;
        var involuntary = MyRequest(w2);
        involuntary.TerminationReasonId = w2.ContractEnd.Id;
        (await Offboarding(w2.Context).SaveMyAsync(null, involuntary)).ErrorCode.Should().Be("REASON_NOT_ALLOWED");

        var draft = await Offboarding(w2.Context).SaveMyAsync(null, MyRequest(w2, submit: false));
        draft.Data!.Status.Should().Be(OffboardingStatuses.Draft);
        draft.Data.Steps.Should().BeEmpty();
        var context = await Offboarding(w2.Context).GetMyContextAsync();
        context.Data!.OpenCase!.Id.Should().Be(draft.Data.Id);
        context.Data.Reasons.Should().OnlyContain(r => r.Nature == "Voluntary");
        context.Data.ApprovalPreview.Select(p => p.ApproverDisplay).Should().Equal("Trần Bình", "Người có quyền duyệt (Phòng Nhân sự)");

        var submitted = await Offboarding(w2.Context).SaveMyAsync(draft.Data.Id, MyRequest(w2));
        submitted.Data!.Status.Should().Be(OffboardingStatuses.InApproval);
        var withdraw = await Offboarding(w2.Context).WithdrawMyAsync(draft.Data.Id, "Đổi ý");
        withdraw.Success.Should().BeTrue(withdraw.Message);
        w2.Context.ChangeTracker.Clear();
        w2.Context.OffboardingCases.AsNoTracking().Single().Status.Should().Be(OffboardingStatuses.Withdrawn);
        w2.Context.ApprovalTasks.AsNoTracking().Should().OnlyContain(t => t.Status == ApprovalTaskStatuses.Cancelled);
        w2.Context.EmailMessages.Should().Contain(m => m.Category == "OFFBOARDING_WITHDRAWN" && m.ToAddress == "binh@shd.vn");
    }

    [Fact]
    public async Task Reject_RequiresReason_CancelsRemainingSteps_EmailsRequester()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.EmployeeUser.Id;
        var created = await Offboarding(w.Context).SaveMyAsync(null, MyRequest(w));
        _currentUserId = w.ManagerUser.Id;
        (await Offboarding(w.Context).RejectAsync(created.Data!.Id, new DecideOffboardingRequest())).ErrorCode.Should().Be("REJECT_REASON_REQUIRED");
        var rejected = await Offboarding(w.Context).RejectAsync(created.Data.Id, new DecideOffboardingRequest { Comment = "Đang giữa dự án" });
        rejected.Success.Should().BeTrue(rejected.Message);
        w.Context.ChangeTracker.Clear();
        w.Context.OffboardingCases.AsNoTracking().Single().Status.Should().Be(OffboardingStatuses.Rejected);
        w.Context.ApprovalTasks.AsNoTracking().OrderBy(t => t.StepNo).Select(t => t.Status)
            .Should().Equal(ApprovalTaskStatuses.Rejected, ApprovalTaskStatuses.Cancelled);
        w.Context.EmailMessages.Should().Contain(m => m.Category == "OFFBOARDING_REJECTED" && m.ToAddress == "an@shd.vn");
        w.Context.Employments.AsNoTracking().Single(m => m.EmployeeId == w.EmployeeId).EndDate.Should().BeNull();
    }

    [Fact]
    public async Task NoManager_StepSkipped_GoesStraightToHr()
    {
        var w = await CreateWorldAsync(withManager: false);
        _currentUserId = w.EmployeeUser.Id;
        var created = await Offboarding(w.Context).SaveMyAsync(null, MyRequest(w));
        created.Data!.Steps.Select(s => s.Status).Should().Equal(ApprovalTaskStatuses.Skipped, ApprovalTaskStatuses.Pending);
        created.Data.CurrentStepNo.Should().Be(2);
    }

    [Fact]
    public async Task HrDirect_NoApproval_RequiresLockChoice_ImmediateLock_BlocksSecondCase()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.ManagerUser.Id;
        var forbidden = await Offboarding(w.Context).CreateDirectAsync(new CreateOffboardingDirectRequest
        {
            EmployeeId = w.EmployeeId, LastDay = Today.AddDays(10), TerminationReasonId = w.ContractEnd.Id, AccountLockMode = AccountLockModes.Immediate,
        });
        forbidden.ErrorCode.Should().Be("FORBIDDEN");

        _currentUserId = w.HrUser.Id;
        var request = new CreateOffboardingDirectRequest { EmployeeId = w.EmployeeId, LastDay = Today.AddDays(10), TerminationReasonId = w.ContractEnd.Id };
        (await Offboarding(w.Context).CreateDirectAsync(request)).ErrorCode.Should().Be("ACCOUNT_LOCK_MODE_REQUIRED");
        w.Context.ChangeTracker.Clear();
        request.AccountLockMode = AccountLockModes.Immediate;
        var created = await Offboarding(w.Context).CreateDirectAsync(request);
        created.Success.Should().BeTrue(created.Message);
        created.Data!.Status.Should().Be(OffboardingStatuses.Recorded);
        created.Data.Channel.Should().Be(OffboardingChannels.HrDirect);
        created.Data.Steps.Should().BeEmpty("HR tạo trực tiếp không qua duyệt");
        w.Context.ChangeTracker.Clear();
        w.Context.Users.AsNoTracking().Single(u => u.Id == w.EmployeeUser.Id).IsActive.Should().BeFalse("HR chọn khóa ngay");
        w.Context.Employments.AsNoTracking().Single(m => m.EmployeeId == w.EmployeeId).TerminationReasonId.Should().Be(w.ContractEnd.Id);

        (await Offboarding(w.Context).CreateDirectAsync(request)).ErrorCode.Should().Be("NOT_EMPLOYED", "đã có ngày nghỉ việc");
    }

    [Fact]
    public async Task HrDirect_WaivingRequiredExitInterview_NeedsReason()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.HrUser.Id;
        var request = new CreateOffboardingDirectRequest
        {
            EmployeeId = w.EmployeeId, LastDay = Today.AddDays(10), TerminationReasonId = w.Voluntary.Id,
            AccountLockMode = AccountLockModes.AtLastDay, ExitInterviewRequired = false,
        };
        (await Offboarding(w.Context).CreateDirectAsync(request)).ErrorCode.Should().Be("WAIVER_REASON_REQUIRED");
    }

    // ================================================================== Chuỗi duyệt

    [Fact]
    public async Task ApprovalChain_RequiresOutcomeStep_AndSkipsWhenApproverIsRequester()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.HrUser.Id;
        var chains = Services(w.Context).Chains;
        var noOutcome = await chains.SaveAsync(OffboardingCase.ProcessCode, new SaveApprovalChainRequest
        {
            LegalEntityId = LegalEntityA, Name = "Riêng HCM",
            Steps = { new ApprovalChainStepDto { Name = "QL", ApproverType = ApproverTypes.DirectManager, WhenMissing = ApproverMissingBehaviors.Skip } },
        });
        noOutcome.ErrorCode.Should().Be("OUTCOME_STEP_REQUIRED");

        var saved = await chains.SaveAsync(OffboardingCase.ProcessCode, new SaveApprovalChainRequest
        {
            LegalEntityId = LegalEntityA, Name = "Riêng HCM",
            Steps =
            {
                new ApprovalChainStepDto { Name = "Người cụ thể", ApproverType = ApproverTypes.SpecificUser, ApproverRefId = w.EmployeeUser.Id,
                    WhenMissing = ApproverMissingBehaviors.Skip, SkipIfSameAsRequesterOrPrevious = true },
                new ApprovalChainStepDto { Name = "HR", ApproverType = ApproverTypes.Permission, WhenMissing = ApproverMissingBehaviors.Escalate, CanAdjustOutcome = true },
            },
        });
        saved.Success.Should().BeTrue(saved.Message);
        saved.Data!.IsOwn.Should().BeTrue();

        var preview = await chains.PreviewAsync(OffboardingCase.ProcessCode, w.EmployeeId);
        preview.Data!.Select(p => p.Skipped).Should().Equal(true, false);
        preview.Data![0].Note.Should().Contain("chính là người nghỉ");
    }

    // ================================================================== Email

    [Fact]
    public async Task EmailDispatch_SendsPending_RetriesFailures_SkipsMissingAddress()
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        context.EmailMessages.AddRange(
            new EmailMessage("ok@shd.vn", null, null, "A", "<p>a</p>", "TEST", null, null),
            new EmailMessage("fail@shd.vn", null, null, "B", "<p>b</p>", "TEST", null, null),
            new EmailMessage(null, null, null, "C", "<p>c</p>", "TEST", null, null));
        await context.SaveChangesAsync();
        var transport = new Mock<IEmailTransport>();
        transport.Setup(t => t.SendAsync(It.Is<EmailMessage>(m => m.ToAddress == "ok@shd.vn"), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        transport.Setup(t => t.SendAsync(It.Is<EmailMessage>(m => m.ToAddress == "fail@shd.vn"), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("SMTP down"));
        var sp = new Mock<IServiceProvider>();
        sp.Setup(s => s.GetService(typeof(IShdOneErpDbContext))).Returns(context);
        sp.Setup(s => s.GetService(typeof(IEmailTransport))).Returns(transport.Object);

        (await EmailDispatchHostedService.DispatchBatchAsync(sp.Object, 10, CancellationToken.None)).Should().Be(2);
        var all = context.EmailMessages.AsNoTracking().ToList();
        all.Single(m => m.Subject == "A").Status.Should().Be(EmailMessageStatuses.Dropped, "chưa cấu hình SMTP → ghi ra thư mục nhận thử");
        var failed = all.Single(m => m.Subject == "B");
        failed.Status.Should().Be(EmailMessageStatuses.Pending);
        failed.Attempts.Should().Be(1);
        failed.NextAttemptAtUtc.Should().NotBeNull();
        all.Single(m => m.Subject == "C").Status.Should().Be(EmailMessageStatuses.Skipped);
    }

    [Fact]
    public async Task ScheduledJob_AddsLinkedAccountsToAllStaff()
    {
        var w = await CreateWorldAsync();
        var group = new UserGroup("ALL_STAFF", "Toàn bộ nhân viên", null, ScopeType.Global, true);
        w.Context.UserGroups.Add(group);
        await w.Context.SaveChangesAsync();
        await new HrmScheduledStatusService(w.Context).ApplyDueAsync(Today);
        w.Context.UserGroupMembers.AsNoTracking().Where(m => m.UserGroupId == group.Id).Select(m => m.UserId)
            .Should().BeEquivalentTo(new[] { w.EmployeeUser.Id, w.ManagerUser.Id });
        (await new HrmScheduledStatusService(w.Context).ApplyDueAsync(Today)).Should().Be(0, "chạy lại không thêm trùng");
    }
}
