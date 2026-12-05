using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase B — B1: nền tảng thông báo (FND-NTF) + sự kiện CRM → thông báo.</summary>
public class PhaseB1NotificationTests : IDisposable
{
    private readonly ShdOneErpDbContext _ctx;
    private readonly User _owner = new("owner", "owner@shd.vn", "x", "Tư vấn viên A");
    private readonly User _manager = new("manager", "manager@shd.vn", "x", "Trưởng nhóm");

    public PhaseB1NotificationTests()
    {
        _ctx = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"B1_{Guid.NewGuid()}").Options);
        _ctx.AddRange(_owner, _manager);
        _ctx.NtfEventDefinitions.AddRange(
            new NtfEventDefinition("NTF-CRM-01", "CRM", "Lead mới được giao", "Info", true, "InApp", "Bạn được giao lead {{leadCode}}",
                "{{actorName}} giao lead {{leadName}}", "/crm/leads/{{leadId}}", null),
            new NtfEventDefinition("NTF-CRM-02", "CRM", "Lead Hot", "Warning", true, "InApp,Email", "Lead Hot {{leadCode}}", "{{leadName}}",
                "/crm/leads/{{leadId}}", null),
            new NtfEventDefinition("NTF-CRM-07", "CRM", "Đổi giai đoạn", "Info", false, "InApp,Email", "{{opportunityCode}}", "x", null, null));
        _ctx.SaveChanges();
    }

    public void Dispose()
    {
        _ctx.Database.EnsureDeleted();
        _ctx.Dispose();
    }

    private NotificationService Service() => new(_ctx, new EmailQueue(_ctx), new NotificationOptions { FrontendBaseUrl = "https://erp.shd.vn" });

    private ICurrentUser As(User u)
    {
        var m = new Mock<ICurrentUser>();
        m.Setup(x => x.UserId).Returns(u.Id);
        return m.Object;
    }

    [Fact]
    public async Task Publish_RendersTemplate_AndDeduplicatesByCorrelationKey()
    {
        var req = new NotificationRequest
        {
            EventCode = "NTF-CRM-01", RecipientUserIds = new[] { _owner.Id, _owner.Id },
            Model = new Dictionary<string, string?> { ["leadCode"] = "LD-1", ["leadName"] = "Nguyễn An", ["actorName"] = "Trưởng nhóm", ["leadId"] = "abc" },
            CorrelationKey = "evt-1"
        };
        (await Service().PublishAsync(req)).Should().Be(1);
        (await Service().PublishAsync(req)).Should().Be(0, "outbox xử lý lại không nhân đôi");

        var n = _ctx.NtfNotifications.AsNoTracking().Single();
        n.Title.Should().Be("Bạn được giao lead LD-1");
        n.Body.Should().Be("Trưởng nhóm giao lead Nguyễn An");
        n.DeepLink.Should().Be("/crm/leads/abc");
        _ctx.NtfDeliveries.AsNoTracking().Single().Channel.Should().Be(NtfChannels.InApp);
    }

    [Fact]
    public async Task EmailChannel_FollowsPreference_AndMandatoryCannotBeTurnedOff()
    {
        _ctx.NtfUserPreferences.Add(new NtfUserPreference(_owner.Id, "NTF-CRM-07", NtfChannels.Email, false));
        await _ctx.SaveChangesAsync();

        await Service().PublishAsync(new NotificationRequest { EventCode = "NTF-CRM-07", RecipientUserIds = new[] { _owner.Id }, CorrelationKey = "a" });
        _ctx.NtfDeliveries.AsNoTracking().Single(d => d.Channel == NtfChannels.Email).SkipReason.Should().Be("PreferenceOff");
        _ctx.EmailMessages.Count().Should().Be(0);

        await Service().PublishAsync(new NotificationRequest { EventCode = "NTF-CRM-02", RecipientUserIds = new[] { _owner.Id }, CorrelationKey = "b" });
        _ctx.EmailMessages.Count().Should().Be(1);

        var inbox = new NotificationInboxService(_ctx, As(_owner), Mock.Of<IPermissionResolver>());
        var r = await inbox.SavePreferencesAsync(new SaveNotificationPreferencesRequest
        {
            Events = { new NotificationPreferenceRowDto { EventCode = "NTF-CRM-02", InApp = true, Email = false } }
        });
        r.ErrorCode.Should().Be("NTF_MANDATORY");
    }

    [Fact]
    public async Task QuietHours_DeferEmail_ButInAppStillDelivered()
    {
        var setting = new NtfUserSetting(_owner.Id);
        setting.Update(TimeSpan.Zero, new TimeSpan(23, 59, 0), true, TimeSpan.FromHours(8), "SE Asia Standard Time");
        _ctx.NtfUserSettings.Add(setting);
        await _ctx.SaveChangesAsync();

        await Service().PublishAsync(new NotificationRequest { EventCode = "NTF-CRM-02", RecipientUserIds = new[] { _owner.Id }, CorrelationKey = "q" });

        _ctx.EmailMessages.Count().Should().Be(0);
        _ctx.NtfDeliveries.AsNoTracking().Single(d => d.Channel == NtfChannels.Email).SkipReason.Should().Be("QuietHours");
        _ctx.NtfNotifications.AsNoTracking().Single().IsRead.Should().BeFalse();
    }

    [Fact]
    public void QuietHours_OvernightWindow()
    {
        var s = new NtfUserSetting(Guid.NewGuid());
        s.Update(new TimeSpan(21, 0, 0), new TimeSpan(7, 0, 0), true, TimeSpan.FromHours(8), null);
        s.IsQuiet(new TimeSpan(22, 30, 0)).Should().BeTrue();
        s.IsQuiet(new TimeSpan(6, 59, 0)).Should().BeTrue();
        s.IsQuiet(new TimeSpan(7, 0, 0)).Should().BeFalse();
        s.IsQuiet(new TimeSpan(12, 0, 0)).Should().BeFalse();
    }

    [Fact]
    public async Task InboxActions_OnlyOwnNotifications()
    {
        await Service().PublishAsync(new NotificationRequest { EventCode = "NTF-CRM-01", RecipientUserIds = new[] { _owner.Id }, CorrelationKey = "x" });
        var id = _ctx.NtfNotifications.AsNoTracking().Single().Id;

        (await new NotificationInboxService(_ctx, As(_manager), Mock.Of<IPermissionResolver>()).MarkReadAsync(id)).ErrorCode.Should().Be("NOT_FOUND");
        (await new NotificationInboxService(_ctx, As(_owner), Mock.Of<IPermissionResolver>()).MarkAllReadAsync("CRM")).Data.Should().Be(1);
        _ctx.NtfNotifications.AsNoTracking().Single().IsRead.Should().BeTrue();
    }

    [Fact]
    public async Task LeadAssignedEvent_NotifiesAssignee_HotUsesNtf02_SelfAssignIsSilent()
    {
        var lead = new ShdOneErp.Domain.Entities.Crm.CrmLead("LD-9", "Nguyễn An", "0912345678", "+84912345678", null, Guid.NewGuid(), Guid.NewGuid(), null,
            "Self", null, null, null, null, null, "Hot", _manager.Id);
        _ctx.CrmLeads.Add(lead);
        await _ctx.SaveChangesAsync();
        var handler = new CrmNotificationEventHandler(_ctx, Service(), Mock.Of<IUserScopeDirectory>());

        await handler.HandleAsync(new CrmLeadAssignedEvent { LeadId = lead.Id, AssignedToUserId = _owner.Id, PriorityTier = "Hot", ActorUserId = _manager.Id });
        await handler.HandleAsync(new CrmLeadAssignedEvent { LeadId = lead.Id, AssignedToUserId = _manager.Id, PriorityTier = "Warm", ActorUserId = _manager.Id });

        var n = _ctx.NtfNotifications.AsNoTracking().Single();
        n.EventCode.Should().Be("NTF-CRM-02");
        n.RecipientUserId.Should().Be(_owner.Id);
        n.Title.Should().Be("Lead Hot LD-9");
    }
}
