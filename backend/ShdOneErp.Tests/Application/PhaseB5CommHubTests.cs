using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Communication;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Privacy;
using ShdOneErp.Domain.Entities.Communication;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Privacy;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase B — B5 (FEAT-17): kiểm tra trước khi gửi, Sandbox, fallback ZNS → SMS, cửa sổ OA, quota, webhook, tin đến, hủy đăng ký.</summary>
public class PhaseB5CommHubTests : IDisposable
{
    private const string Brand = "SHD_KOREA";
    private readonly ShdOneErpDbContext _ctx;
    private readonly User _owner = new("tv", "tv@shd.vn", "x", "Tư vấn A");
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _bu = Guid.NewGuid();
    private readonly Mock<IPrivacyConsentLedger> _ledger = new();
    private readonly Mock<ICommReadService> _read = new();
    private readonly CommHubOptions _options = new() { SandboxAutoDeliver = true, SandboxWebhookSecret = "s3cret", PublicBaseUrl = "https://erp.shd.vn" };
    private readonly Dictionary<string, string> _consent = new(); // purpose → status
    private CrmLead _lead = null!;
    private CrmLeadParticipant _parent = null!;

    public PhaseB5CommHubTests()
    {
        _ctx = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"B5_{Guid.NewGuid()}").Options);
        _ctx.Add(_owner);
        _ctx.CommBrands.Add(new CommBrand(Brand, "SHD Korea", _le, "<p>footer</p>", "SHD Korea", null));
        foreach (var (ch, prov, addr) in new[]
                 {
                     (CommChannels.Email, CommProviders.SmtpQueue, "no-reply@shd.vn"), (CommChannels.Zns, CommProviders.Sandbox, "SBX-OA"),
                     (CommChannels.ZaloOa, CommProviders.Sandbox, "SBX-OA"), (CommChannels.Sms, CommProviders.Sandbox, "SHDKOREA")
                 })
            _ctx.CommSenderIdentities.Add(new CommSenderIdentity(Brand, ch, prov, addr, "SHD Korea", null, true, null));
        _lead = new CrmLead("LD-1", "Nguyễn Minh Anh", "0912345678", "+84912345678", "anh@mail.vn", _le, _bu, null, "Self", null, null, null, null, Brand,
            "Warm", _owner.Id);
        _lead.AttachWorkflow(Guid.NewGuid());
        _lead.AssignTo(_owner.Id, _owner.Id);
        _lead.ApplyStatus(CrmLeadStatuses.Assigned, _owner.Id);
        _ctx.CrmLeads.Add(_lead);
        _parent = new CrmLeadParticipant(_lead.Id, new CrmParticipantData("Nguyễn Văn Bình", "0987650000", "+84987650000", "binh@mail.vn", null, null, null,
            "Father", false, false, true, true, true), 2, null);
        _ctx.CrmLeadParticipants.Add(_parent);
        _ctx.CrmLeadParticipants.Add(new CrmLeadParticipant(_lead.Id, new CrmParticipantData("Nguyễn Minh Anh", "0912345678", "+84912345678", "anh@mail.vn",
            null, null, null, "Self", true, true, false, false, false), 1, null));
        _ctx.SaveChanges();

        _read.Setup(r => r.GetPreviewContextAsync(It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CommPreviewContextRow { LeadFullName = "Nguyễn Minh Anh", LeadCode = "LD-1", OwnerFullName = "Tư vấn A", OwnerPhone = "0900" });
        _ledger.Setup(l => l.CheckAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((string _, string _, string purpose, string? _, string? _, CancellationToken _) =>
            {
                var status = _consent.GetValueOrDefault(purpose, PrvConsentStatuses.Unknown);
                return new ConsentCheckResultDto { Status = status, Allowed = status == PrvConsentStatuses.Granted, EventId = status == "Unknown" ? null : Guid.NewGuid() };
            });
        _ledger.Setup(l => l.FindContactPointAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(Guid.NewGuid());
    }

    public void Dispose()
    {
        _ctx.Database.EnsureDeleted();
        _ctx.Dispose();
    }

    private CommSendPlanner Planner() => new(_ctx, _ledger.Object, _read.Object, _options);

    private CommHubService Hub()
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(_owner.Id);
        user.Setup(u => u.IsAdmin).Returns(true);
        return new CommHubService(_ctx, user.Object, Mock.Of<IPermissionResolver>(), _read.Object, Planner(), _options);
    }

    private CommFallback Fallback() => new(_ctx, _read.Object, Planner(), Hub);

    private CommDispatcher Dispatcher() =>
        new(_ctx, new ICommProviderAdapter[] { new SandboxCommAdapter(_options), new SmtpQueueCommAdapter(_ctx) }, _options, Fallback());

    private CommTemplate Template(string code, string channel, string cls, string body, string? subject = null, Guid? fallback = null)
    {
        var t = new CommTemplate(code, code, channel, Brand, "vi", cls, null, fallback is not null, fallback, null);
        var v = new CommTemplateVersion(t.Id, 1, subject, body, null, null);
        v.Submit();
        v.Approve(null);
        if (channel == CommChannels.Zns) v.SetExternal("SBX-" + code, "Approved");
        t.Versions.Add(v);
        t.SetCurrentVersion(v.Id);
        _ctx.CommTemplates.Add(t);
        _ctx.SaveChanges();
        return t;
    }

    [Fact]
    public async Task MarketingZns_WithoutConsent_IsBlocked_AndNeverDispatched()
    {
        var t = Template("ZNS_MKT", CommChannels.Zns, CommMessageClasses.Marketing, "Uu dai cho {{lead.fullName}}");
        var r = await Hub().SendAsync(new CommSendRequest { LeadId = _lead.Id, Channel = CommChannels.Zns, TemplateId = t.Id, ParticipantId = _parent.Id });

        r.Data!.Status.Should().Be(CommMessageStatuses.Blocked);
        r.Data.BlockReason.Should().Be(CommBlockReasons.NoConsent);
        (await Dispatcher().DispatchDueAsync(10)).Should().Be(0, "tin bị chặn không gọi adapter");
        var m = _ctx.CommMessages.AsNoTracking().Single();
        JsonDocument.Parse(m.ConsentCheckJson!).RootElement.GetProperty("consent").GetProperty("purpose").GetString().Should().Be("MARKETING_SAME_BRAND");
        _ctx.CommMessageEvents.AsNoTracking().Single().EventType.Should().Be(CommMessageEventTypes.Blocked);
    }

    [Fact]
    public async Task MarketingZns_WithConsent_IsSent_ThenDeliveredBySandbox_AndOwnerSendStopsSla()
    {
        _consent["MARKETING_SAME_BRAND"] = PrvConsentStatuses.Granted;
        var t = Template("ZNS_MKT", CommChannels.Zns, CommMessageClasses.Marketing, "Uu dai cho {{lead.fullName}}");
        (await Hub().SendAsync(new CommSendRequest { LeadId = _lead.Id, Channel = CommChannels.Zns, TemplateId = t.Id })).Data!.Status
            .Should().Be(CommMessageStatuses.Queued);

        (await Dispatcher().DispatchDueAsync(10)).Should().Be(1);
        var m = _ctx.CommMessages.AsNoTracking().Single();
        m.Status.Should().Be(CommMessageStatuses.Delivered);
        m.RenderedBody.Should().Be("Uu dai cho Nguyễn Minh Anh");
        m.ProviderMessageId.Should().StartWith("SBX-ZNS-");
        _ctx.CommMessageEvents.AsNoTracking().OrderBy(e => e.OccurredAtUtc).Select(e => e.EventType).Should().Equal(CommMessageEventTypes.Queued, CommMessageEventTypes.Sent,
            CommMessageEventTypes.Delivered);
        _ctx.CrmLeads.AsNoTracking().Single().FirstContactedAtUtc.Should().NotBeNull("AS-B-08: tin gửi thành công do người phụ trách → dừng SLA");
    }

    [Fact]
    public async Task ZnsFailure_FallsBackToSms_WithFreshConsentCheck()
    {
        _consent["CONSULT_ON_REQUEST"] = PrvConsentStatuses.Granted;
        var sms = Template("SMS_NHAC", CommChannels.Sms, CommMessageClasses.Transactional, "Nhac lich {{lead.fullName}}");
        var zns = Template("ZNS_NHAC", CommChannels.Zns, CommMessageClasses.Transactional, "Nhac lich {{lead.fullName}}", fallback: sms.Id);

        // SĐT phụ huynh kết thúc bằng 0000 → Sandbox giả lập lỗi
        await Hub().SendAsync(new CommSendRequest { LeadId = _lead.Id, Channel = CommChannels.Zns, TemplateId = zns.Id, ParticipantId = _parent.Id });
        await Dispatcher().DispatchDueAsync(10);

        var parent = _ctx.CommMessages.AsNoTracking().Single(m => m.Channel == CommChannels.Zns);
        parent.Status.Should().Be(CommMessageStatuses.Failed);
        var child = _ctx.CommMessages.AsNoTracking().Single(m => m.Channel == CommChannels.Sms);
        child.ParentMessageId.Should().Be(parent.Id);
        child.ConsentCheckJson.Should().Contain("\"channel\":\"Sms\"");
        _ctx.CommMessageEvents.AsNoTracking().Should().Contain(e => e.MessageId == parent.Id && e.EventType == CommMessageEventTypes.FallbackTriggered);
    }

    [Fact]
    public async Task ZaloOaFreeText_RespectsInteractionWindow()
    {
        _ctx.CommExternalIdentities.Add(new CommExternalIdentity(CommChannels.ZaloOa, Brand, "zalo-1", null, "+84912345678", true));
        var conv = new CommConversation(CommChannels.ZaloOa, Brand, "zalo-1", "Anh");
        conv.RecordInbound(DateTime.UtcNow.AddHours(-23), null);
        _ctx.CommConversations.Add(conv);
        _ctx.CommMessages.Add(CommMessage.Inbound(CommChannels.ZaloOa, Brand, "zalo-1", "Anh", "Cho em hỏi học phí", _lead.Id, _bu, conv.Id, "in-1"));
        await _ctx.SaveChangesAsync();
        var req = new CommSendRequest { LeadId = _lead.Id, Channel = CommChannels.ZaloOa, Body = "Chào {{lead.fullName}}, học phí là…" };

        var ok = await Hub().PreviewAsync(req);
        ok.Data!.CanSend.Should().BeTrue(string.Join("; ", ok.Data.Checks.Select(c => $"{c.Code}:{c.Result}:{c.Detail}")));
        ok.Data.Checks.Single(c => c.Code == "CONSENT").Detail.Should().Contain("Khách nhắn đến");

        conv.RecordInbound(DateTime.UtcNow.AddHours(-49), null);
        await _ctx.SaveChangesAsync();
        (await Hub().PreviewAsync(req)).Data!.BlockReason.Should().Be(CommBlockReasons.WindowClosed);
    }

    [Fact]
    public async Task Quota_BlocksWhenDailyLimitReached()
    {
        _consent["CONSULT_ON_REQUEST"] = PrvConsentStatuses.Granted;
        _ctx.CommQuotas.Add(new CommQuota(_bu, CommChannels.Sms, 1, 80, null));
        await _ctx.SaveChangesAsync();
        var t = Template("SMS_NHAC", CommChannels.Sms, CommMessageClasses.Transactional, "Nhac lich");
        var req = new CommSendRequest { LeadId = _lead.Id, Channel = CommChannels.Sms, TemplateId = t.Id };
        (await Hub().SendAsync(req)).Data!.Status.Should().Be(CommMessageStatuses.Queued);
        (await Hub().SendAsync(req)).Data!.BlockReason.Should().Be(CommBlockReasons.Quota);
    }

    [Fact]
    public async Task FreeTextSms_IsNotAllowed_AndWithdrawnBlocksTransactional()
    {
        (await Hub().PreviewAsync(new CommSendRequest { LeadId = _lead.Id, Channel = CommChannels.Sms, Body = "hi" })).Data!.BlockReason
            .Should().Be(CommBlockReasons.TemplateNotApproved);
        _consent["CONSULT_ON_REQUEST"] = PrvConsentStatuses.Withdrawn;
        var t = Template("SMS_NHAC", CommChannels.Sms, CommMessageClasses.Transactional, "Nhac lich");
        (await Hub().PreviewAsync(new CommSendRequest { LeadId = _lead.Id, Channel = CommChannels.Sms, TemplateId = t.Id })).Data!.BlockReason
            .Should().Be(CommBlockReasons.Withdrawn);
    }

    [Fact]
    public async Task Webhook_VerifiesSignature_IsIdempotent_AndInboundCreatesConversation()
    {
        _consent["CONSULT_ON_REQUEST"] = PrvConsentStatuses.Granted;
        _options.SandboxAutoDeliver = false;
        var t = Template("SMS_NHAC", CommChannels.Sms, CommMessageClasses.Transactional, "Nhac lich");
        await Hub().SendAsync(new CommSendRequest { LeadId = _lead.Id, Channel = CommChannels.Sms, TemplateId = t.Id });
        await Dispatcher().DispatchDueAsync(10);
        var pid = _ctx.CommMessages.AsNoTracking().Single().ProviderMessageId!;
        var svc = new CommWebhookService(_ctx, new ICommProviderAdapter[] { new SandboxCommAdapter(_options) }, _ledger.Object, Fallback());

        var body = JsonSerializer.Serialize(new { type = "status", providerMessageId = pid, @event = "Delivered" });
        (await svc.HandleAsync("Sandbox", body, new Dictionary<string, string> { ["X-Sandbox-Signature"] = "bad" })).ErrorCode.Should().Be("UNAUTHORIZED");
        var headers = new Dictionary<string, string> { ["X-Sandbox-Signature"] = SandboxCommAdapter.Sign(body, "s3cret") };
        (await svc.HandleAsync("Sandbox", body, headers)).Success.Should().BeTrue();
        (await svc.HandleAsync("Sandbox", body, headers)).Message.Should().Contain("trước đó");
        _ctx.CommMessages.AsNoTracking().Single().Status.Should().Be(CommMessageStatuses.Delivered);

        // Tin đến từ người lạ → hội thoại chưa gán; từ SĐT của lead → gắn lead + tương tác lại
        foreach (var (user, phone) in new[] { ("zalo-x", (string?)null), ("zalo-anh", "0912345678") })
        {
            var inbound = JsonSerializer.Serialize(new { type = "inbound", oaId = "SBX-OA", userId = user, phone, text = "Em muốn hỏi lịch học", messageId = "m-" + user });
            (await svc.HandleAsync("Sandbox", inbound, new Dictionary<string, string> { ["X-Sandbox-Signature"] = SandboxCommAdapter.Sign(inbound, "s3cret") }))
                .Success.Should().BeTrue();
        }
        _ctx.CommConversations.AsNoTracking().Single(c => c.ExternalUserId == "zalo-x").LeadId.Should().BeNull();
        _ctx.CommConversations.AsNoTracking().Single(c => c.ExternalUserId == "zalo-anh").LeadId.Should().Be(_lead.Id);
        _ctx.CrmLeads.AsNoTracking().Single().ReinteractedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public async Task MarketingEmail_CarriesUnsubscribeLink_AndUnsubscribeWithdrawsOnce()
    {
        _consent["MARKETING_SAME_BRAND"] = PrvConsentStatuses.Granted;
        var t = Template("MAIL_MKT", CommChannels.Email, CommMessageClasses.Marketing, "Ưu đãi. Hủy: {{unsubscribe.url}}", "Ưu đãi tháng 12");
        await Hub().SendAsync(new CommSendRequest { LeadId = _lead.Id, Channel = CommChannels.Email, TemplateId = t.Id, ParticipantId = _parent.Id });
        var m = _ctx.CommMessages.AsNoTracking().Single();
        m.RenderedBody.Should().StartWith("Ưu đãi. Hủy: https://erp.shd.vn/p/unsubscribe/");
        var token = m.RenderedBody[(m.RenderedBody.LastIndexOf('/') + 1)..];

        _ctx.PrvConsentPurposes.Add(new PrvConsentPurpose("MARKETING_SAME_BRAND", "Tiếp thị cùng thương hiệu", null, null, true, true, 1, null));
        await _ctx.SaveChangesAsync();
        _ledger.Setup(l => l.StageEventsAsync(It.IsAny<ConsentSubject>(), It.IsAny<IReadOnlyList<ConsentEventInput>>(), null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(ShdOneErp.Application.Common.Models.Result<IReadOnlyList<Guid>>.Ok(new List<Guid> { Guid.NewGuid() }));
        var svc = new UnsubscribeService(_ctx, _ledger.Object);

        (await svc.GetAsync(token)).State.Should().Be("Valid");
        (await svc.ConfirmAsync(token, new UnsubscribeConfirmRequest(), "1.2.3.4", "UA")).Success.Should().BeTrue();
        _ledger.Verify(l => l.StageEventsAsync(It.Is<ConsentSubject>(s => s.SubjectId == _parent.Id && s.ContactValue == "binh@mail.vn"),
            It.Is<IReadOnlyList<ConsentEventInput>>(i => i.Single().Action == PrvConsentActions.Withdraw && i.Single().CaptureMethod == PrvCaptureMethods.Unsubscribe
                                                          && i.Single().BrandCode == Brand && i.Single().IpAddress == "1.2.3.4"),
            null, It.IsAny<CancellationToken>()), Times.Once);
        (await svc.ConfirmAsync(token, new UnsubscribeConfirmRequest(), null, null)).Message.Should().Contain("trước đó");
        (await svc.GetAsync("khong-ton-tai")).State.Should().Be("NotFound");
    }
}
