using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Application.Modules.MyWork;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Bản đọc hàng đợi email bằng EF cho test — mô phỏng SP của migration 20261127_0067.</summary>
public sealed class EfEmailMessageReadService : IEmailMessageReadService
{
    private readonly ShdOneErpDbContext _c;
    public EfEmailMessageReadService(ShdOneErpDbContext context) => _c = context;

    private static EmailMessageDetailDto Map(EmailMessage m) => new()
    {
        Id = m.Id, ToAddress = m.ToAddress, ToName = m.ToName, ToUserId = m.ToUserId, Subject = m.Subject, Category = m.Category,
        RelatedEntityType = m.RelatedEntityType, RelatedEntityId = m.RelatedEntityId, Status = m.Status, Attempts = m.Attempts,
        LastError = m.LastError, SentAtUtc = m.SentAtUtc, NextAttemptAtUtc = m.NextAttemptAtUtc, CreatedAtUtc = m.CreatedAtUtc,
        UpdatedAtUtc = m.UpdatedAtUtc, BodyHtml = m.BodyHtml, RowVersion = m.RowVersion,
    };

    public async Task<PagedResult<EmailMessageListItemDto>> GetPagedAsync(EmailMessageListQuery q, Guid currentUserId, CancellationToken ct = default)
    {
        var rows = (await _c.EmailMessages.AsNoTracking().ToListAsync(ct))
            .Where(m => string.IsNullOrEmpty(q.Status) || m.Status == q.Status)
            .Where(m => string.IsNullOrEmpty(q.Category) || m.Category == q.Category)
            .Where(m => string.IsNullOrWhiteSpace(q.SearchTerm) || m.ToAddress.Contains(q.SearchTerm) || m.Subject.Contains(q.SearchTerm))
            .OrderByDescending(m => m.CreatedAtUtc).Select(m => (EmailMessageListItemDto)Map(m)).ToList();
        var size = q.PageSize <= 0 ? 25 : q.PageSize;
        var page = Math.Max(1, q.PageNumber);
        return new PagedResult<EmailMessageListItemDto>(rows.Skip((page - 1) * size).Take(size).ToList(), page, size, rows.Count);
    }

    public async Task<EmailMessageDetailDto?> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var m = await _c.EmailMessages.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        return m == null ? null : Map(m);
    }

    public async Task<EmailQueueSummaryDto> GetSummaryAsync(Guid currentUserId, CancellationToken ct = default)
    {
        var all = await _c.EmailMessages.AsNoTracking().ToListAsync(ct);
        return new EmailQueueSummaryDto
        {
            Statuses = all.GroupBy(m => m.Status).Select(g => new EmailStatusCountDto { Status = g.Key, Count = g.Count() }).ToList(),
            Categories = all.GroupBy(m => m.Category).OrderBy(g => g.Key).Select(g => new EmailCategoryCountDto { Category = g.Key, Count = g.Count() }).ToList(),
        };
    }
}

/// <summary>Phần còn lại của E5: hàng đợi email (quản trị), "Việc cần làm hôm nay", hộp "Chờ tôi duyệt" gộp.</summary>
public partial class HrmOffboardingE5Tests
{
    private EmailAdminService EmailAdmin(ShdOneErpDbContext context)
    {
        var (user, permissions) = Auth();
        return new EmailAdminService(context, user.Object, permissions.Object, new EfEmailMessageReadService(context));
    }

    private TodayTasksService TodayTasks(ShdOneErpDbContext context)
    {
        var (user, permissions) = Auth();
        var actions = new HrActionService(context, user.Object, permissions.Object, new AssignmentCatalogResolver(context), new NoRead());
        return new TodayTasksService(user.Object, permissions.Object, Offboarding(context), ExitInterviews(context), actions, EmailAdmin(context));
    }

    private static EmailMessage Mail(string to, string status, int attempts = 0)
    {
        var m = new EmailMessage(to, null, null, "Tiêu đề", "<p>Nội dung</p>", "OFFBOARDING_STATUS", null, null);
        if (status == EmailMessageStatuses.Sent) m.MarkSent(false);
        else if (status == EmailMessageStatuses.Dropped) m.MarkSent(true);
        else if (status == EmailMessageStatuses.Failed) for (var i = 0; i < EmailMessage.MaxAttempts; i++) m.MarkFailed("SMTP 550");
        return m;
    }

    private static Dictionary<string, TodayTaskDto> ByCode(TodayTasksDto dto) => dto.Items.ToDictionary(i => i.Code);

    // ================================================================== Hàng đợi email

    [Fact]
    public async Task EmailAdmin_RequiresGlobalPermission_ResendsOnlyFailedOrDropped_CancelsOnlyPending()
    {
        var w = await CreateWorldAsync();
        var c = w.Context;
        var failed = Mail("a@shd.vn", EmailMessageStatuses.Failed);
        var dropped = Mail("b@shd.vn", EmailMessageStatuses.Dropped);
        var sent = Mail("c@shd.vn", EmailMessageStatuses.Sent);
        var noAddress = Mail("", EmailMessageStatuses.Skipped);
        var pending = Mail("d@shd.vn", EmailMessageStatuses.Pending);
        c.EmailMessages.AddRange(failed, dropped, sent, noAddress, pending);
        await c.SaveChangesAsync();
        c.ChangeTracker.Clear();
        failed.Status.Should().Be(EmailMessageStatuses.Failed);
        noAddress.Status.Should().Be(EmailMessageStatuses.Skipped);

        // Người không có quyền toàn hệ thống: không xem, không gửi lại; không có dòng "email lỗi" trong việc hôm nay
        _currentUserId = w.EmployeeUser.Id;
        (await EmailAdmin(c).ListAsync(new EmailMessageListQuery())).ErrorCode.Should().Be("FORBIDDEN");
        (await EmailAdmin(c).ResendAsync(new ResendEmailsRequest { Ids = { failed.Id } })).ErrorCode.Should().Be("FORBIDDEN");
        (await EmailAdmin(c).FailedCountAsync()).Should().BeNull();

        _currentUserId = w.HrUser.Id;
        var summary = (await EmailAdmin(c).SummaryAsync()).Data!;
        summary.SmtpConfigured.Should().BeFalse();
        summary.Statuses.Single(s => s.Status == EmailMessageStatuses.Failed).Count.Should().Be(1);
        (await EmailAdmin(c).FailedCountAsync()).Should().Be(1);
        (await EmailAdmin(c).ListAsync(new EmailMessageListQuery { Status = EmailMessageStatuses.Failed })).Data!.TotalItems.Should().Be(1);

        var detail = (await EmailAdmin(c).GetAsync(failed.Id)).Data!;
        detail.BodyHtml.Should().Contain("Nội dung");
        detail.CanResend.Should().BeTrue();
        detail.CanCancel.Should().BeFalse();
        (await EmailAdmin(c).GetAsync(pending.Id)).Data!.CanCancel.Should().BeTrue();

        var resent = await EmailAdmin(c).ResendAsync(new ResendEmailsRequest { Ids = { failed.Id, dropped.Id, sent.Id, noAddress.Id, pending.Id, Guid.NewGuid() } });
        resent.Success.Should().BeTrue(resent.Message);
        resent.Data!.Requeued.Should().Be(2);
        resent.Data.Skipped.Should().Be(4);
        c.ChangeTracker.Clear();
        var f = c.EmailMessages.AsNoTracking().Single(m => m.Id == failed.Id);
        f.Status.Should().Be(EmailMessageStatuses.Pending);
        f.Attempts.Should().Be(0);
        f.LastError.Should().BeNull();
        c.EmailMessages.AsNoTracking().Single(m => m.Id == dropped.Id).Status.Should().Be(EmailMessageStatuses.Pending);
        c.EmailMessages.AsNoTracking().Single(m => m.Id == sent.Id).Status.Should().Be(EmailMessageStatuses.Sent);

        // Hủy: bắt buộc lý do; chỉ mail đang chờ
        (await EmailAdmin(c).CancelAsync(pending.Id, new CancelEmailRequest { Reason = " " })).ErrorCode.Should().Be("EMAIL_CANCEL_REASON_REQUIRED");
        (await EmailAdmin(c).CancelAsync(sent.Id, new CancelEmailRequest { Reason = "Sai người" })).ErrorCode.Should().Be("EMAIL_NOT_PENDING");
        var cancelled = await EmailAdmin(c).CancelAsync(pending.Id, new CancelEmailRequest { Reason = "Gửi nhầm người" });
        cancelled.Success.Should().BeTrue(cancelled.Message);
        cancelled.Data!.Status.Should().Be(EmailMessageStatuses.Cancelled);
        cancelled.Data.LastError.Should().Contain("Gửi nhầm người");
        cancelled.Data.CanResend.Should().BeFalse("mail đã hủy không gửi lại");
    }

    [Fact]
    public async Task EmailAdmin_ResendRejectsEmptyOrOversizedBatch()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.HrUser.Id;
        (await EmailAdmin(w.Context).ResendAsync(new ResendEmailsRequest())).ErrorCode.Should().Be("VALIDATION_ERROR");
        var many = new ResendEmailsRequest { Ids = Enumerable.Range(0, EmailAdminService.MaxBatch + 1).Select(_ => Guid.NewGuid()).ToList() };
        (await EmailAdmin(w.Context).ResendAsync(many)).ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    // ================================================================== Việc cần làm hôm nay

    [Fact]
    public async Task TodayTasks_ManagerSeesPendingApproval_EmployeeSeesOnlyOwnWork()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.EmployeeUser.Id;
        (await Offboarding(w.Context).SaveMyAsync(null, MyRequest(w))).Success.Should().BeTrue();
        w.Context.ChangeTracker.Clear();

        _currentUserId = w.ManagerUser.Id;
        var manager = ByCode((await TodayTasks(w.Context).GetAsync()).Data!);
        manager[TodayTaskCodes.OffboardingApproval].Count.Should().Be(1);
        manager[TodayTaskCodes.OffboardingApproval].UrgentCount.Should().Be(0);
        manager[TodayTaskCodes.HrActionApproval].Count.Should().Be(0);
        manager.Should().NotContainKey(TodayTaskCodes.LeavingSoon, "quản lý không có quyền xem hồ sơ nghỉ việc");
        manager.Should().NotContainKey(TodayTaskCodes.ExitInterviewOverdue);
        manager.Should().NotContainKey(TodayTaskCodes.EmailFailed);

        // Người nộp không tự duyệt đơn của mình
        _currentUserId = w.EmployeeUser.Id;
        var employee = ByCode((await TodayTasks(w.Context).GetAsync()).Data!);
        employee[TodayTaskCodes.OffboardingApproval].Count.Should().Be(0);
        employee[TodayTaskCodes.MyExitInterview].Count.Should().Be(0);
    }

    [Fact]
    public async Task TodayTasks_Hr_LeavingSoonAndLastDayToday_EmployeeHasInterviewToFill()
    {
        var w = await CreateWorldAsync();
        await SeedExitAsync(w);
        await RecordDirectAsync(w, daysAhead: 5);

        _currentUserId = w.HrUser.Id;
        var hr = ByCode((await TodayTasks(w.Context).GetAsync()).Data!);
        hr[TodayTaskCodes.LeavingSoon].Count.Should().Be(1);
        hr[TodayTaskCodes.LeavingSoon].UrgentCount.Should().Be(0, "ngày làm việc cuối chưa phải hôm nay");
        hr[TodayTaskCodes.ExitInterviewOverdue].Count.Should().Be(0);
        hr[TodayTaskCodes.EmailFailed].Count.Should().Be(0);

        // Nhân viên có phiếu phỏng vấn chờ điền; hạn = ngày làm việc cuối (5 ngày) → chưa gấp
        _currentUserId = w.EmployeeUser.Id;
        var employee = ByCode((await TodayTasks(w.Context).GetAsync()).Data!);
        employee[TodayTaskCodes.MyExitInterview].Count.Should().Be(1);
        employee[TodayTaskCodes.MyExitInterview].UrgentCount.Should().Be(0);
    }

    [Fact]
    public async Task TodayTasks_LeavingAfterWindow_NotCounted()
    {
        var w = await CreateWorldAsync();
        await RecordDirectAsync(w, daysAhead: TodayTasksService.LeavingSoonDays + 3);
        _currentUserId = w.HrUser.Id;
        ByCode((await TodayTasks(w.Context).GetAsync()).Data!)[TodayTaskCodes.LeavingSoon].Count.Should().Be(0);
    }
}
