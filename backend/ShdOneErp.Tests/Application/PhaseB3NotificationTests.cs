using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase B — B3 (FEAT-16 hoàn thiện): bản tin hằng ngày, giờ yên lặng, leo thang, NTF-CRM-10/11.</summary>
public class PhaseB3NotificationTests : IDisposable
{
    private readonly ShdOneErpDbContext _ctx;
    private readonly User _owner = new("owner", "owner@shd.vn", "x", "Tư vấn viên A");
    private readonly User _manager = new("manager", "manager@shd.vn", "x", "Trưởng nhóm");
    private readonly Mock<IUserScopeDirectory> _dir = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _bu = Guid.NewGuid();

    // 08:30 giờ VN ngày 02/12/2026
    private static readonly DateTime After8 = new(2026, 12, 2, 1, 30, 0, DateTimeKind.Utc);
    private static readonly DateTime Before8 = new(2026, 12, 2, 0, 30, 0, DateTimeKind.Utc);

    public PhaseB3NotificationTests()
    {
        _ctx = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"B3_{Guid.NewGuid()}").Options);
        _ctx.AddRange(_owner, _manager);
        _ctx.NtfEventDefinitions.AddRange(
            new NtfEventDefinition("NTF-CRM-04", "CRM", "Vi phạm SLA", "Critical", true, "InApp,Email", "Lead {{leadCode}} quá hạn", "{{detail}}",
                "/crm/leads/{{leadId}}", 60),
            new NtfEventDefinition("NTF-CRM-07", "CRM", "Đổi giai đoạn", "Info", false, "InApp", "{{opportunityCode}}", "x", null, null),
            new NtfEventDefinition("NTF-CRM-10", "CRM", "Rotting", "Info", false, "Digest", "Cơ hội {{opportunityCode}} nằm ở {{toStage}} {{days}} ngày",
                "Cần cập nhật.", "/crm/opportunities/{{opportunityId}}", null),
            new NtfEventDefinition("NTF-CRM-11", "CRM", "Hạn kỳ", "Warning", false, "InApp,Digest", "Kỳ {{intakeName}} còn {{days}} ngày nộp đơn",
                "Cơ hội {{opportunityCode}} chưa tới Báo giá.", "/crm/opportunities/{{opportunityId}}", null));
        _ctx.SaveChanges();
        _dir.Setup(d => d.GetUsersWithPermissionAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<Guid> { _manager.Id });
    }

    public void Dispose()
    {
        _ctx.Database.EnsureDeleted();
        _ctx.Dispose();
    }

    private NotificationService Ntf() => new(_ctx, new EmailQueue(_ctx), new NotificationOptions { FrontendBaseUrl = "https://erp.shd.vn" }, new TimerService(_ctx));

    private NotificationDigestService Digest(params IDailyNotificationJob[] jobs) =>
        new(_ctx, new EmailQueue(_ctx), jobs, new NotificationOptions { FrontendBaseUrl = "https://erp.shd.vn" });

    [Fact]
    public async Task Digest_At8LocalTime_SendsOneEmail_WithDigestAndUnreadItems_AndOnlyOncePerDay()
    {
        await Ntf().PublishAsync(new NotificationRequest
        {
            EventCode = "NTF-CRM-10", RecipientUserIds = new[] { _owner.Id }, CorrelationKey = "r1",
            Model = new Dictionary<string, string?> { ["opportunityCode"] = "OP-1", ["toStage"] = "Khảo sát", ["days"] = "9", ["opportunityId"] = "x" }
        });
        await Ntf().PublishAsync(new NotificationRequest { EventCode = "NTF-CRM-07", RecipientUserIds = new[] { _owner.Id }, CorrelationKey = "s1",
            Model = new Dictionary<string, string?> { ["opportunityCode"] = "OP-2" } });
        _ctx.NtfNotifications.AsNoTracking().Single(n => n.EventCode == "NTF-CRM-10").IsRead.Should().BeTrue("chỉ kênh Bản tin → không làm phiền hộp thư");

        (await Digest().RunDueAsync(Before8)).Should().Be(0, "chưa tới giờ bản tin");
        (await Digest().RunDueAsync(After8)).Should().Be(1);
        (await Digest().RunDueAsync(After8.AddMinutes(5))).Should().Be(0, "một bản tin mỗi ngày");

        var mail = _ctx.EmailMessages.AsNoTracking().Single();
        mail.Subject.Should().Contain("Bản tin SHD OneERP 02/12/2026").And.Contain("2 mục");
        mail.BodyHtml.Should().Contain("OP-1").And.Contain("https://erp.shd.vn/crm/opportunities/x");
        _ctx.NtfDeliveries.AsNoTracking().Where(d => d.Channel == NtfChannels.Digest).Should().OnlyContain(d => d.Status == NtfDelivery.Statuses.Sent);
    }

    [Fact]
    public async Task Digest_IncludesEmailDeferredByQuietHours_AndRespectsOptOut()
    {
        var quiet = new NtfUserSetting(_owner.Id);
        quiet.Update(TimeSpan.Zero, new TimeSpan(23, 59, 0), true, TimeSpan.FromHours(8), "SE Asia Standard Time");
        var optOut = new NtfUserSetting(_manager.Id);
        optOut.Update(null, null, false, TimeSpan.FromHours(8), null);
        _ctx.NtfUserSettings.AddRange(quiet, optOut);
        await _ctx.SaveChangesAsync();

        await Ntf().PublishAsync(new NotificationRequest { EventCode = "NTF-CRM-04", RecipientUserIds = new[] { _owner.Id, _manager.Id }, CorrelationKey = "b",
            Model = new Dictionary<string, string?> { ["leadCode"] = "LD-1", ["detail"] = "quá hạn" } });
        var manualMailCount = _ctx.EmailMessages.Count(); // email ngay cho manager (không giờ yên lặng)

        (await Digest().RunDueAsync(After8)).Should().Be(1, "manager tắt bản tin");
        var deferred = _ctx.NtfDeliveries.AsNoTracking().Single(d => d.Channel == NtfChannels.Email && d.SkipReason!.StartsWith("QuietHours"));
        deferred.Status.Should().Be(NtfDelivery.Statuses.Sent);
        _ctx.EmailMessages.Count().Should().Be(manualMailCount + 1);
    }

    [Fact]
    public async Task Escalation_UnreadAfterTimeout_SendsLevel1ToScopeManagers_Once()
    {
        await Ntf().PublishAsync(new NotificationRequest
        {
            EventCode = "NTF-CRM-04", RecipientUserIds = new[] { _owner.Id }, CorrelationKey = "breach-1",
            Model = new Dictionary<string, string?> { ["leadCode"] = "LD-9", ["detail"] = "quá hạn", ["leadId"] = "abc" },
            Escalation = new NotificationEscalationScope(CrmPermissions.LeadAssign, _le, _bu, null)
        });
        var timer = _ctx.SysTimers.Single(t => t.TimerType == NotificationEscalation.TimerType);
        timer.DueAtUtc.Should().BeCloseTo(DateTime.UtcNow.AddMinutes(60), TimeSpan.FromMinutes(1));

        var handler = new NotificationEscalation(_ctx, Ntf(), _dir.Object);
        await handler.HandleAsync(timer, default);
        await handler.HandleAsync(timer, default);

        var esc = _ctx.NtfNotifications.AsNoTracking().Single(n => n.RecipientUserId == _manager.Id);
        esc.EscalationLevel.Should().Be(1);
        esc.Title.Should().Be("Leo thang: Lead LD-9 quá hạn");
        esc.Body.Should().StartWith("Tư vấn viên A chưa xem sau 60 phút.");
        esc.DeepLink.Should().Be("/crm/leads/abc");
        _ctx.SysTimers.Count(t => t.TimerType == NotificationEscalation.TimerType).Should().Be(1, "cấp 1 không leo thang tiếp");
    }

    [Fact]
    public async Task Escalation_SkippedWhenRead()
    {
        await Ntf().PublishAsync(new NotificationRequest
        {
            EventCode = "NTF-CRM-04", RecipientUserIds = new[] { _owner.Id }, CorrelationKey = "breach-2",
            Escalation = new NotificationEscalationScope(CrmPermissions.LeadAssign, _le, _bu, null)
        });
        var n = _ctx.NtfNotifications.Single();
        n.MarkRead();
        await _ctx.SaveChangesAsync();

        await new NotificationEscalation(_ctx, Ntf(), _dir.Object).HandleAsync(_ctx.SysTimers.Single(), default);
        _ctx.NtfNotifications.Count().Should().Be(1);
    }

    [Fact]
    public async Task OpportunityAlertJob_RottingAndIntakeDeadline_RunsOncePerDayViaDigestService()
    {
        var version = Guid.NewGuid();
        _ctx.CrmPipelineStages.AddRange(
            new CrmPipelineStage(version, "SURVEY", "Khảo sát nhu cầu", null, 1, "Open", 10, null, null, null, 5, true),
            new CrmPipelineStage(version, "QUOTE", "Báo giá", null, 4, "Open", 50, null, null, null, null, false));
        var intake = new CrmIntake(Guid.NewGuid(), Guid.NewGuid(), "K2027-03", "Kỳ tháng 3/2027", new DateTime(2027, 3, 2),
            new DateTime(2026, 12, 12), null, null, null, _manager.Id);
        _ctx.CrmIntakes.Add(intake);
        var opp = new CrmOpportunity("OP-77", Guid.NewGuid(), _le, _bu, null, _owner.Id, Guid.NewGuid(), version, null, intake.Id, 0, null, null, _manager.Id);
        opp.EnterStage("SURVEY", "Open", 10, _manager.Id);
        _ctx.CrmOpportunities.Add(opp);
        await _ctx.SaveChangesAsync();

        var job = new CrmOpportunityAlertJob(_ctx, Ntf(), _dir.Object);
        var now = DateTime.UtcNow.AddDays(6); // nằm ở SURVEY 6 ngày > RottingDays 5
        var created = await job.RunAsync(now, default);
        created.Should().Be(2 + (IntakeDaysLeft(now) is >= 0 and <= 14 ? 2 : 0));
        (await job.RunAsync(now, default)).Should().Be(0, "chống trùng theo khóa");

        var rot = _ctx.NtfNotifications.AsNoTracking().Where(n => n.EventCode == "NTF-CRM-10").ToList();
        rot.Select(n => n.RecipientUserId).Should().BeEquivalentTo(new[] { _owner.Id, _manager.Id });
        rot[0].Title.Should().Be("Cơ hội OP-77 nằm ở Khảo sát nhu cầu 6 ngày");
    }

    [Fact]
    public async Task OpportunityAlertJob_IntakeWithin14Days_BeforeQuote()
    {
        var version = Guid.NewGuid();
        _ctx.CrmPipelineStages.AddRange(
            new CrmPipelineStage(version, "SURVEY", "Khảo sát nhu cầu", null, 1, "Open", 10, null, null, null, null, true),
            new CrmPipelineStage(version, "QUOTE", "Báo giá", null, 4, "Open", 50, null, null, null, null, false));
        var deadline = DateTime.UtcNow.Date.AddDays(10);
        var intake = new CrmIntake(Guid.NewGuid(), Guid.NewGuid(), "K1", "Kỳ tháng 3/2027", deadline.AddMonths(2), deadline, null, null, null, _manager.Id);
        _ctx.CrmIntakes.Add(intake);
        var before = new CrmOpportunity("OP-A", Guid.NewGuid(), _le, _bu, null, _owner.Id, Guid.NewGuid(), version, null, intake.Id, 0, null, null, null);
        before.EnterStage("SURVEY", "Open", 10, null);
        var atQuote = new CrmOpportunity("OP-B", Guid.NewGuid(), _le, _bu, null, _owner.Id, Guid.NewGuid(), version, null, intake.Id, 0, null, null, null);
        atQuote.EnterStage("QUOTE", "Open", 50, null);
        _ctx.CrmOpportunities.AddRange(before, atQuote);
        await _ctx.SaveChangesAsync();

        await Digest(new CrmOpportunityAlertJob(_ctx, Ntf(), _dir.Object)).RunDueAsync(DateTime.UtcNow.Date.AddHours(1)); // 08:00 VN

        var n = _ctx.NtfNotifications.AsNoTracking().Where(x => x.EventCode == "NTF-CRM-11").ToList();
        n.Should().HaveCount(2).And.OnlyContain(x => x.EntityId == before.Id);
        n[0].Title.Should().Be("Kỳ Kỳ tháng 3/2027 còn 10 ngày nộp đơn");
        _ctx.NtfRuns.AsNoTracking().Should().Contain(r => r.RunKey == "JOB:CRM_OPPORTUNITY_ALERTS");
    }

    private static int IntakeDaysLeft(DateTime nowUtc) => (new DateTime(2026, 12, 12) - nowUtc.AddHours(7).Date).Days;
}
