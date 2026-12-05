using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T30 — kỳ công ở tầng service: kiểm "ngày đã khóa" cho các khu vực khác, chuyển trạng thái (quyền theo pháp nhân, phiên bản dòng,
/// cổng khóa kỳ, mở lại có lý do + nhật ký), phía đọc và kỳ đề xuất. Thủ tục đọc được thay bằng mock; tạo kỳ (giao dịch, chồng lấn,
/// gắn ngày công) chạy trên SQL Server thật ở <c>Integration/TaPeriodsSqlIntegrationTests</c>.
/// </summary>
public class TaPeriodsServiceTests
{
    private const string Manage = "ta.period.manage";
    private const string View = "ta.timecard.view";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaPeriodReadService> _read = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private static readonly DateTime Now = new(2099, 4, 2, 3, 0, 0, DateTimeKind.Utc);

    public TaPeriodsServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _read.Setup(r => r.GetLockBlockersAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(new TaPeriodLockBlockersDto());
    }

    /// <summary>Cấp một quyền tại một pháp nhân; mọi tổ hợp khác bị từ chối (mặc định của mock = false).</summary>
    private void Grant(string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(_userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(new AuditSaveChangesInterceptor(_currentUser.Object))
            .Options);

    private TaPeriodWriteService Writer(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _read.Object, NoUnitApprovals(), NoConfirmations());

    /// <summary>Đối tượng duyệt theo đơn vị có test riêng (TaPeriodApproval*Tests); ở đây việc tạo chúng luôn thành công và không thêm gì.</summary>
    internal static ITaPeriodApprovalService NoUnitApprovals()
    {
        var approvals = new Mock<ITaPeriodApprovalService>();
        approvals.Setup(a => a.PrepareSyncAsync(It.IsAny<TaTimecardPeriod>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result<TaPeriodApprovalSyncDto>.Ok(new TaPeriodApprovalSyncDto()));
        return approvals.Object;
    }

    /// <summary>Xác nhận công có test riêng (TaPeriodConfirmationServiceTests); ở đây mở / đóng xác nhận luôn thành công và không thêm gì.</summary>
    internal static ITaPeriodConfirmationService NoConfirmations()
    {
        var confirmations = new Mock<ITaPeriodConfirmationService>();
        confirmations.Setup(a => a.PrepareOpenAsync(It.IsAny<TaTimecardPeriod>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result<TaConfirmationOpenedDto>.Ok(new TaConfirmationOpenedDto()));
        confirmations.Setup(a => a.PrepareCloseAsync(It.IsAny<TaTimecardPeriod>(), It.IsAny<CancellationToken>())).ReturnsAsync(Result.Ok());
        return confirmations.Object;
    }

    private TaPeriodViewService Viewer() => new(_read.Object, _currentUser.Object, _permissions.Object);

    private static async Task<TaTimecardPeriod> AddPeriodAsync(ShdOneErpDbContext c, Guid legalEntityId, string from, string to,
        string status = TaPeriodStatuses.Open, string? code = null)
    {
        var period = new TaTimecardPeriod(legalEntityId, code ?? from[..7], DateOnly.Parse(from), DateOnly.Parse(to), null)
        {
            RowVersion = Guid.NewGuid().ToByteArray()[..8]
        };
        foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
        {
            if (period.Status == status) break;
            period.TransitionTo(step, null, Guid.NewGuid(), Now);
        }
        c.TaTimecardPeriods.Add(period);
        await c.SaveChangesAsync();
        return period;
    }

    private static TransitionTaPeriodRequest To(TaTimecardPeriod period, string status, string? reason = null)
        => new() { ToStatus = status, Reason = reason, RowVersionBase64 = Convert.ToBase64String(period.RowVersion) };

    // ------------------------------------------------------------------ Kiểm "ngày đã khóa" (dùng chung cho T31)

    [Fact]
    public async Task LockGuard_SaysLocked_OnlyForDatesInsideALockedPeriodOfThatLegalEntity()
    {
        await using var c = CreateContext();
        await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31", TaPeriodStatuses.Locked);
        await AddPeriodAsync(c, _le, "2099-04-01", "2099-04-30", TaPeriodStatuses.ManagerApproving);
        await AddPeriodAsync(c, _otherLe, "2099-05-01", "2099-05-31", TaPeriodStatuses.Locked);
        var guard = new TaPeriodLockGuard(c);

        (await guard.IsLockedAsync(_le, new DateOnly(2099, 3, 1))).Should().BeTrue("ngày đầu kỳ đã khóa");
        (await guard.IsLockedAsync(_le, new DateOnly(2099, 3, 31))).Should().BeTrue("ngày cuối kỳ đã khóa");
        (await guard.IsLockedAsync(_le, new DateOnly(2099, 4, 1))).Should().BeFalse("kỳ đang chờ duyệt chưa khóa");
        (await guard.IsLockedAsync(_le, new DateOnly(2099, 2, 28))).Should().BeFalse("ngày không thuộc kỳ nào là chưa khóa (Q-PERIOD-1)");
        (await guard.IsLockedAsync(_otherLe, new DateOnly(2099, 3, 15))).Should().BeFalse("kỳ khóa của pháp nhân khác không tính");
        (await guard.IsLockedAsync(_le, new DateOnly(2099, 5, 15))).Should().BeFalse("kỳ khóa của pháp nhân khác không tính");
    }

    [Fact]
    public async Task LockGuard_FindsTheLockedPeriodTouchingARange()
    {
        await using var c = CreateContext();
        var march = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31", TaPeriodStatuses.Locked);
        var guard = new TaPeriodLockGuard(c);

        var hit = await guard.FindLockedAsync(_le, new DateOnly(2099, 2, 20), new DateOnly(2099, 3, 1));
        var miss = await guard.FindLockedAsync(_le, new DateOnly(2099, 4, 1), new DateOnly(2099, 4, 30));

        hit.Should().Be(new TaLockedPeriod(march.Id, march.Code, new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 31)) { LegalEntityId = _le });
        miss.Should().BeNull();
        TaPeriodLock.Error(hit!).ErrorCode.Should().Be("TA_PERIOD_LOCKED");
    }

    // ------------------------------------------------------------------ Chuyển trạng thái

    [Fact]
    public async Task Transition_AlongTheLifecycle_ThenReopenWithAReason()
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31");
        Grant(Manage, _le);

        foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
        {
            var result = await Writer(c).TransitionAsync(period.Id, To(period, step));
            result.Success.Should().BeTrue(result.Message);
            period.Status.Should().Be(step);
        }
        period.LockedByUserId.Should().Be(_userId);

        var reopened = await Writer(c).TransitionAsync(period.Id, To(period, TaPeriodStatuses.Open, "Sai công ngày 12/03"));

        reopened.Success.Should().BeTrue(reopened.Message);
        var stored = await c.TaTimecardPeriods.AsNoTracking().SingleAsync();
        stored.Status.Should().Be(TaPeriodStatuses.Open);
        stored.ReopenReason.Should().Be("Sai công ngày 12/03");
    }

    [Fact]
    public async Task Reopen_IsAudited_WithTheReasonAndTheStatusChange()
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31", TaPeriodStatuses.Locked);
        Grant(Manage, _le);

        (await Writer(c).TransitionAsync(period.Id, To(period, TaPeriodStatuses.Open, "Sai cong ngay 12/03"))).Success.Should().BeTrue();

        var audit = await c.Set<AuditLog>().Where(a => a.EntityName == nameof(TaTimecardPeriod) && a.Action == "Update").ToListAsync();
        var row = audit.Should().ContainSingle().Subject;
        row.EntityId.Should().Be(period.Id.ToString());
        row.UserId.Should().Be(_userId);
        row.LegalEntityId.Should().Be(_le);
        row.OldValues.Should().Contain("\"Status\":\"Locked\"");
        row.NewValues.Should().Contain("\"Status\":\"Open\"").And.Contain("Sai cong ngay 12/03");
    }

    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public async Task Reopen_WithoutAReason_IsRejected(string? reason)
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31", TaPeriodStatuses.Locked);
        Grant(Manage, _le);

        var result = await Writer(c).TransitionAsync(period.Id, To(period, TaPeriodStatuses.Open, reason));

        result.ErrorCode.Should().Be("TA_PERIOD_REOPEN_REASON_REQUIRED");
        (await c.TaTimecardPeriods.AsNoTracking().SingleAsync()).Status.Should().Be(TaPeriodStatuses.Locked);
    }

    [Theory]
    [InlineData(TaPeriodStatuses.Open, TaPeriodStatuses.ManagerApproving)]
    [InlineData(TaPeriodStatuses.Open, TaPeriodStatuses.Locked)]
    [InlineData(TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.Open)]
    [InlineData(TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.EmployeeConfirming)]
    [InlineData(TaPeriodStatuses.Locked, TaPeriodStatuses.ManagerApproving)]
    [InlineData(TaPeriodStatuses.Open, "Closed")]
    public async Task Transition_NotInTheLifecycle_IsRejected(string from, string to)
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31", from);
        Grant(Manage, _le);

        var result = await Writer(c).TransitionAsync(period.Id, To(period, to, "lý do"));

        result.ErrorCode.Should().Be("TA_PERIOD_INVALID_TRANSITION");
        (await c.TaTimecardPeriods.AsNoTracking().SingleAsync()).Status.Should().Be(from);
    }

    [Fact]
    public async Task Transition_WithAStaleRowVersion_IsAConflict()
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31");
        Grant(Manage, _le);

        var result = await Writer(c).TransitionAsync(period.Id,
            new TransitionTaPeriodRequest { ToStatus = TaPeriodStatuses.EmployeeConfirming, RowVersionBase64 = Convert.ToBase64String(new byte[8]) });

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task Transition_OfAnUnknownPeriod_IsNotFound()
    {
        await using var c = CreateContext();
        Grant(Manage, _le);

        var result = await Writer(c).TransitionAsync(Guid.NewGuid(), new TransitionTaPeriodRequest { ToStatus = TaPeriodStatuses.EmployeeConfirming });

        result.ErrorCode.Should().Be("NOT_FOUND");
    }

    // ------------------------------------------------------------------ Cổng khóa kỳ

    [Fact]
    public async Task Lock_WhileAUnitApprovalIsNotApproved_IsRefused()
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31", TaPeriodStatuses.ManagerApproving);
        Grant(Manage, _le);
        _read.Setup(r => r.GetLockBlockersAsync(period.Id, It.IsAny<CancellationToken>())).ReturnsAsync(new TaPeriodLockBlockersDto { PendingApprovalCount = 2 });

        var result = await Writer(c).TransitionAsync(period.Id, To(period, TaPeriodStatuses.Locked));

        result.ErrorCode.Should().Be("TA_PERIOD_UNITS_NOT_APPROVED");
        result.Message.Should().Contain("2");
        (await c.TaTimecardPeriods.AsNoTracking().SingleAsync()).Status.Should().Be(TaPeriodStatuses.ManagerApproving);
    }

    [Fact]
    public async Task Lock_WhileADisputeIsOpen_IsRefused()
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31", TaPeriodStatuses.ManagerApproving);
        Grant(Manage, _le);
        _read.Setup(r => r.GetLockBlockersAsync(period.Id, It.IsAny<CancellationToken>())).ReturnsAsync(new TaPeriodLockBlockersDto { OpenDisputeCount = 1 });

        var result = await Writer(c).TransitionAsync(period.Id, To(period, TaPeriodStatuses.Locked));

        result.ErrorCode.Should().Be("TA_PERIOD_DISPUTES_OPEN");
        (await c.TaTimecardPeriods.AsNoTracking().SingleAsync()).Status.Should().Be(TaPeriodStatuses.ManagerApproving);
    }

    [Fact]
    public async Task Lock_WhenTheBlockerCheckSeesNothing_FailsClosed()
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31", TaPeriodStatuses.ManagerApproving);
        Grant(Manage, _le);
        _read.Setup(r => r.GetLockBlockersAsync(period.Id, It.IsAny<CancellationToken>())).ReturnsAsync((TaPeriodLockBlockersDto?)null);

        var result = await Writer(c).TransitionAsync(period.Id, To(period, TaPeriodStatuses.Locked));

        result.Success.Should().BeFalse();
        (await c.TaTimecardPeriods.AsNoTracking().SingleAsync()).Status.Should().Be(TaPeriodStatuses.ManagerApproving);
    }

    [Fact]
    public async Task ForwardStepsOtherThanLock_DoNotAskForBlockers()
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31");
        Grant(Manage, _le);

        (await Writer(c).TransitionAsync(period.Id, To(period, TaPeriodStatuses.EmployeeConfirming))).Success.Should().BeTrue();

        _read.Verify(r => r.GetLockBlockersAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    // ------------------------------------------------------------------ Quyền ở tầng service (ghi)

    [Theory]
    [InlineData(View)]
    [InlineData("ta.timecard.manage")]
    public async Task Transition_WithoutPeriodManageAtThePeriodsLegalEntity_Returns403(string onlyPermission)
    {
        await using var c = CreateContext();
        var period = await AddPeriodAsync(c, _le, "2099-03-01", "2099-03-31");
        Grant(onlyPermission, _le);
        Grant(Manage, _otherLe);

        var result = await Writer(c).TransitionAsync(period.Id, To(period, TaPeriodStatuses.EmployeeConfirming));

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaTimecardPeriods.AsNoTracking().SingleAsync()).Status.Should().Be(TaPeriodStatuses.Open);
    }

    [Fact]
    public async Task Create_WithoutPeriodManageAtTheLegalEntity_Returns403_AndWritesNothing()
    {
        await using var c = CreateContext();
        Grant(View, _le);
        Grant(Manage, _otherLe);

        var result = await Writer(c).CreateAsync(new CreateTaPeriodRequest
        {
            LegalEntityId = _le, Code = "2099-03", FromDate = new DateTime(2099, 3, 1), ToDate = new DateTime(2099, 3, 31)
        });

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaTimecardPeriods.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Create_SignedOut_IsUnauthorized()
    {
        await using var c = CreateContext();
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        var result = await Writer(c).CreateAsync(new CreateTaPeriodRequest
        {
            LegalEntityId = _le, Code = "2099-03", FromDate = new DateTime(2099, 3, 1), ToDate = new DateTime(2099, 3, 31)
        });

        result.ErrorCode.Should().Be("UNAUTHORIZED");
    }

    // ------------------------------------------------------------------ Phía đọc

    [Fact]
    public async Task List_ForALegalEntity_NeedsTimecardViewThere()
    {
        Grant(View, _otherLe);
        _read.Setup(r => r.GetPagedAsync(It.IsAny<TaPeriodQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(PagedResult<TaPeriodDto>.Empty());

        (await Viewer().GetPagedAsync(new TaPeriodQuery { LegalEntityId = _le })).ErrorCode.Should().Be("FORBIDDEN");
        (await Viewer().GetPagedAsync(new TaPeriodQuery { LegalEntityId = _otherLe })).Success.Should().BeTrue();
        (await Viewer().GetPagedAsync(new TaPeriodQuery())).Success.Should().BeTrue("không chọn pháp nhân: thủ tục tự lọc theo quyền từng dòng");
    }

    [Fact]
    public async Task List_DoesNotNeedPeriodManage()
    {
        Grant(View, _le);
        _read.Setup(r => r.GetPagedAsync(It.IsAny<TaPeriodQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<TaPeriodDto>(new[] { new TaPeriodDto { Code = "2099-03" } }, 1, 25, 1));

        var result = await Viewer().GetPagedAsync(new TaPeriodQuery { LegalEntityId = _le });

        result.Success.Should().BeTrue();
        result.Data!.Items.Should().ContainSingle(p => p.Code == "2099-03");
    }

    [Fact]
    public async Task Detail_OfAPeriodInAnotherLegalEntity_Returns403()
    {
        var id = Guid.NewGuid();
        Grant(View, _le);
        _read.Setup(r => r.GetByIdAsync(id, It.IsAny<CancellationToken>())).ReturnsAsync(new TaPeriodDto { Id = id, LegalEntityId = _otherLe });

        (await Viewer().GetByIdAsync(id)).ErrorCode.Should().Be("FORBIDDEN");
        (await Viewer().GetByIdAsync(Guid.NewGuid())).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task Proposal_NeedsPeriodManage_AndIsBuiltFromTheStartDayAndTheLatestPeriod()
    {
        _read.Setup(r => r.GetCreateContextAsync(_le, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaPeriodCreateContextDto { PeriodStartDay = 26, LatestToDate = new DateTime(2099, 3, 25) });
        Grant(View, _le);

        (await Viewer().GetProposalAsync(_le)).ErrorCode.Should().Be("FORBIDDEN");

        Grant(Manage, _le);
        var proposal = await Viewer().GetProposalAsync(_le);

        proposal.Success.Should().BeTrue();
        proposal.Data.Should().BeEquivalentTo(new TaPeriodProposalDto
        {
            LegalEntityId = _le, Code = "2099-04", FromDate = new DateTime(2099, 3, 26), ToDate = new DateTime(2099, 4, 25), PeriodStartDay = 26
        });
    }

    // ------------------------------------------------------------------ Kỳ đề xuất (thuần)

    [Theory]
    [InlineData(1, null, "2099-03-15", "2099-03-01", "2099-03-31", "2099-03")]   // chưa có kỳ: kỳ chứa hôm nay
    [InlineData(26, null, "2099-03-15", "2099-02-26", "2099-03-25", "2099-03")]
    [InlineData(26, null, "2099-03-26", "2099-03-26", "2099-04-25", "2099-04")]
    [InlineData(1, "2099-03-31", "2099-06-15", "2099-04-01", "2099-04-30", "2099-04")] // nối tiếp kỳ muộn nhất
    [InlineData(1, "2099-01-31", "2099-01-20", "2099-02-01", "2099-02-28", "2099-02")]
    [InlineData(26, "2099-12-25", "2099-12-01", "2099-12-26", "2100-01-25", "2100-01")]
    [InlineData(1, "2099-03-20", "2099-03-01", "2099-03-21", "2099-03-31", "2099-03")] // kỳ trước lệch: kỳ mới về lại ngày bắt đầu
    public void Proposal_FollowsThePeriodStartDay(int startDay, string? latestTo, string today, string from, string to, string code)
    {
        var p = TaPeriodProposal.Propose(startDay, latestTo is null ? null : DateOnly.Parse(latestTo), DateOnly.Parse(today));

        p.From.Should().Be(DateOnly.Parse(from));
        p.To.Should().Be(DateOnly.Parse(to));
        p.Code.Should().Be(code);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(29)]
    public void Proposal_WithAStartDayOutsideTheSetting_FallsBackToTheFirst(int startDay)
        => TaPeriodProposal.Propose(startDay, null, new DateOnly(2099, 3, 15)).From.Should().Be(new DateOnly(2099, 3, 1));
}
