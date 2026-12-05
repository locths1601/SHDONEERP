using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Privacy;
using ShdOneErp.Domain.Entities.Communication;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Privacy;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.Communication;

// ================================================================ adapter

/// <summary>
/// Sandbox (AS-B-05): không gửi thật — ghi nhật ký, trả mã tin giả. Địa chỉ kết thúc bằng <see cref="CommHubOptions.SandboxFailSuffix"/> → lỗi
/// vĩnh viễn (để thử fallback ZNS → SMS). Webhook ký HMAC-SHA256 bằng khóa cấu hình.
/// </summary>
public class SandboxCommAdapter : ICommProviderAdapter
{
    private readonly CommHubOptions _options;

    public SandboxCommAdapter(CommHubOptions options) => _options = options;

    public string ProviderCode => CommProviders.Sandbox;

    public Task<CommAdapterResult> SendAsync(CommMessage message, CommSenderIdentity identity, CancellationToken ct)
    {
        if (!string.IsNullOrEmpty(_options.SandboxFailSuffix) && message.ToAddress.EndsWith(_options.SandboxFailSuffix, StringComparison.Ordinal))
            return Task.FromResult(new CommAdapterResult(false, null, "SBX_REJECTED", "Sandbox giả lập lỗi người nhận không hợp lệ.", false));
        return Task.FromResult(new CommAdapterResult(true, $"SBX-{message.Channel.ToUpperInvariant()}-{message.Id:N}", null, null, false));
    }

    public bool VerifyWebhook(string body, IReadOnlyDictionary<string, string> headers)
    {
        if (!headers.TryGetValue("X-Sandbox-Signature", out var signature) || string.IsNullOrWhiteSpace(signature)) return false;
        var expected = Sign(body, _options.SandboxWebhookSecret);
        return CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(signature.Trim().ToLowerInvariant()));
    }

    public static string Sign(string body, string secret) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(body ?? string.Empty))).ToLowerInvariant();
}

/// <summary>Email qua hàng đợi Sys_EmailMessages (dev: file .eml) — nội dung theo thương hiệu, không dùng khung email nội bộ.</summary>
public class SmtpQueueCommAdapter : ICommProviderAdapter
{
    private readonly IShdOneErpDbContext _context;

    public SmtpQueueCommAdapter(IShdOneErpDbContext context) => _context = context;

    public string ProviderCode => CommProviders.SmtpQueue;

    public async Task<CommAdapterResult> SendAsync(CommMessage message, CommSenderIdentity identity, CancellationToken ct)
    {
        var brand = await _context.CommBrands.AsNoTracking().FirstOrDefaultAsync(b => b.Code == message.BrandCode, ct);
        var html = $"""
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1e293b;max-width:640px">
              <div style="padding:16px">{Linkify(WebUtility.HtmlEncode(message.RenderedBody)).Replace("\n", "<br/>")}</div>
              {brand?.EmailFooterHtml}
            </div>
            """;
        var email = new EmailMessage(message.ToAddress, message.ToName, null, message.RenderedSubject ?? "(không tiêu đề)", html, "CommMessage",
            "CommMessage", message.Id);
        _context.EmailMessages.Add(email);
        return new CommAdapterResult(true, $"EMAIL-{email.Id:N}", null, null, false);
    }

    public bool VerifyWebhook(string body, IReadOnlyDictionary<string, string> headers) => false;

    private static string Linkify(string encoded) =>
        System.Text.RegularExpressions.Regex.Replace(encoded, @"https?://[^\s<]+", m => $"<a href=\"{m.Value}\">{m.Value}</a>");
}

// ================================================================ dispatcher

public class CommDispatcher : ICommDispatcher
{
    private readonly IShdOneErpDbContext _context;
    private readonly IEnumerable<ICommProviderAdapter> _adapters;
    private readonly CommHubOptions _options;
    private readonly CommFallback _fallback;

    public CommDispatcher(IShdOneErpDbContext context, IEnumerable<ICommProviderAdapter> adapters, CommHubOptions options, CommFallback fallback)
    {
        _context = context;
        _adapters = adapters;
        _options = options;
        _fallback = fallback;
    }

    public async Task<int> DispatchDueAsync(int batchSize, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var due = await _context.CommMessages
            .Where(m => m.Direction == "Out" && m.Status == CommMessageStatuses.Queued && (m.NextAttemptAtUtc == null || m.NextAttemptAtUtc <= now))
            .OrderBy(m => m.QueuedAtUtc).Take(batchSize).ToListAsync(ct);
        foreach (var m in due)
        {
            await DispatchOneAsync(m, ct);
            await _context.SaveChangesAsync(ct);
        }
        return due.Count;
    }

    private async Task DispatchOneAsync(CommMessage m, CancellationToken ct)
    {
        var identity = m.SenderIdentityId is { } sid ? await _context.CommSenderIdentities.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sid, ct) : null;
        var adapter = identity is null ? null : _adapters.FirstOrDefault(a => a.ProviderCode == identity.ProviderCode);
        m.MarkSending();
        if (identity is null || adapter is null)
        {
            m.MarkAttemptFailed("NO_ADAPTER", $"Không có adapter cho nhà cung cấp {identity?.ProviderCode ?? "(không có danh tính gửi)"}.", false);
            _context.CommMessageEvents.Add(new CommMessageEvent(m.Id, CommMessageEventTypes.Failed, JsonSerializer.Serialize(new { m.ErrorCode, m.ErrorMessage })));
            return;
        }

        CommAdapterResult result;
        try
        {
            result = await adapter.SendAsync(m, identity, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            result = new CommAdapterResult(false, null, "ADAPTER_ERROR", ex.Message, true);
        }

        if (result.Success)
        {
            m.MarkSent(result.ProviderMessageId);
            _context.CommMessageEvents.Add(new CommMessageEvent(m.Id, CommMessageEventTypes.Sent,
                JsonSerializer.Serialize(new { provider = identity.ProviderCode, providerMessageId = result.ProviderMessageId })));
            await AfterSentAsync(m, ct);
            if (identity.ProviderCode == CommProviders.Sandbox && _options.SandboxAutoDeliver)
            {
                m.ApplyProviderStatus(CommMessageEventTypes.Delivered, null, null, DateTime.UtcNow);
                _context.CommMessageEvents.Add(new CommMessageEvent(m.Id, CommMessageEventTypes.Delivered, "{\"simulated\":true}", DateTime.UtcNow.AddMilliseconds(5)));
            }
            return;
        }

        var final = m.MarkAttemptFailed(result.ErrorCode, result.ErrorMessage, result.Transient);
        _context.CommMessageEvents.Add(new CommMessageEvent(m.Id, final ? CommMessageEventTypes.Failed : CommMessageEventTypes.Retry,
            JsonSerializer.Serialize(new { result.ErrorCode, result.ErrorMessage, m.Attempts })));
        if (final) await _fallback.TryFallbackAsync(m, ct);
    }

    /// <summary>AS-B-08: tin gửi thành công do chính người phụ trách gửi → dừng SLA (như nhật ký liên hệ đầu tiên). Zalo OA: cập nhật hội thoại.</summary>
    private async Task AfterSentAsync(CommMessage m, CancellationToken ct)
    {
        if (m.ConversationId is { } cid && await _context.CommConversations.FirstOrDefaultAsync(c => c.Id == cid, ct) is { } conv)
            conv.RecordOutbound(DateTime.UtcNow);
        if (m.LeadId is not { } leadId || m.SenderUserId is not { } sender) return;
        var lead = await _context.CrmLeads.FirstOrDefaultAsync(l => l.Id == leadId, ct);
        if (lead is null || lead.AssignedToUserId != sender || lead.Status != CrmLeadStatuses.Assigned) return;
        var firstSinceAssign = lead.FirstContactedAtUtc is null || lead.AssignedAtUtc is { } at && lead.FirstContactedAtUtc < at;
        lead.RecordContact(DateTime.UtcNow);
        if (firstSinceAssign)
            lead.AddDomainEvent(new CrmLeadContactedEvent { LeadId = lead.Id, UserId = sender, ContactedAtUtc = DateTime.UtcNow, ActorUserId = sender });
    }
}

/// <summary>BR-CRM-041: ZNS thất bại + mẫu cho phép → tạo SMS con theo mẫu dự phòng, kiểm tra lại đồng ý cho kênh SMS. Không fallback tin Marketing.</summary>
public class CommFallback
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICommReadService _read;
    private readonly CommSendPlanner _planner;
    private readonly Func<CommHubService> _hub;

    public CommFallback(IShdOneErpDbContext context, ICommReadService read, CommSendPlanner planner, Func<CommHubService> hub)
    {
        _context = context;
        _read = read;
        _planner = planner;
        _hub = hub;
    }

    public async Task<CommMessage?> TryFallbackAsync(CommMessage failed, CancellationToken ct)
    {
        if (failed.Channel != CommChannels.Zns || failed.MessageClass == CommMessageClasses.Marketing || failed.TemplateId is not { } tid
            || failed.LeadId is not { } leadId || failed.ParentMessageId is not null)
            return null;
        var template = await _context.CommTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tid, ct);
        if (template is not { AllowSmsFallback: true, FallbackTemplateId: { } fbId }) return null;
        if (await _context.CommMessages.AnyAsync(m => m.ParentMessageId == failed.Id, ct)) return null; // đã fallback

        var lead = await _context.CrmLeads.AsNoTracking().FirstOrDefaultAsync(l => l.Id == leadId, ct);
        var context = await _read.GetPreviewContextAsync(leadId, null, ct);
        if (lead is null || context is null) return null;
        var plan = await _planner.PlanAsync(lead, context, new CommSendRequest
        {
            LeadId = leadId, Channel = CommChannels.Sms, TemplateId = fbId, ParticipantId = failed.ParticipantId
        }, ct);
        var child = await _hub().PersistAsync(plan, failed.RelatedEntityType == "CrmOpportunity" ? failed.RelatedEntityId : null, failed.SenderUserId,
            failed.Id, ct);
        _context.CommMessageEvents.Add(new CommMessageEvent(failed.Id, CommMessageEventTypes.FallbackTriggered,
            JsonSerializer.Serialize(new { childMessageId = child.Id, childStatus = child.Status, child.BlockReason })));
        return child;
    }
}

// ================================================================ webhook

public class CommWebhookService : ICommWebhookService
{
    private readonly IShdOneErpDbContext _context;
    private readonly IEnumerable<ICommProviderAdapter> _adapters;
    private readonly IPrivacyConsentLedger _ledger;
    private readonly CommFallback _fallback;

    public CommWebhookService(IShdOneErpDbContext context, IEnumerable<ICommProviderAdapter> adapters, IPrivacyConsentLedger ledger, CommFallback fallback)
    {
        _context = context;
        _adapters = adapters;
        _ledger = ledger;
        _fallback = fallback;
    }

    private sealed class Payload
    {
        public string? Type { get; set; }
        public string? ProviderMessageId { get; set; }
        public string? Event { get; set; }
        public string? ErrorCode { get; set; }
        public string? ErrorMessage { get; set; }
        public string? OaId { get; set; }
        public string? UserId { get; set; }
        public string? DisplayName { get; set; }
        public string? Phone { get; set; }
        public string? Text { get; set; }
        public string? MessageId { get; set; }
        public DateTime? OccurredAtUtc { get; set; }
    }

    public async Task<Result> HandleAsync(string providerCode, string body, IReadOnlyDictionary<string, string> headers, CancellationToken ct = default)
    {
        var adapter = _adapters.FirstOrDefault(a => string.Equals(a.ProviderCode, providerCode, StringComparison.OrdinalIgnoreCase));
        if (adapter is null) return Result.Fail("NOT_FOUND", "Nhà cung cấp không hỗ trợ webhook.");
        if (!adapter.VerifyWebhook(body, headers)) return Result.Fail("UNAUTHORIZED", "Chữ ký webhook không hợp lệ.");
        Payload? p;
        try
        {
            p = JsonSerializer.Deserialize<Payload>(body, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        }
        catch (JsonException)
        {
            return Result.Fail("VALIDATION_ERROR", "Payload không phải JSON hợp lệ.");
        }
        if (p is null) return Result.Fail("VALIDATION_ERROR", "Payload rỗng.");
        var result = p.Type?.ToLowerInvariant() switch
        {
            "status" => await StatusAsync(p, ct),
            "inbound" => await InboundAsync(p, ct),
            _ => Result.Fail("VALIDATION_ERROR", "type phải là status hoặc inbound.")
        };
        if (result.Success) await _context.SaveChangesAsync(ct);
        return result;
    }

    private async Task<Result> StatusAsync(Payload p, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(p.ProviderMessageId) || p.Event is not (CommMessageEventTypes.Delivered or CommMessageEventTypes.Read or CommMessageEventTypes.Failed))
            return Result.Fail("VALIDATION_ERROR", "Cần providerMessageId và event Delivered | Read | Failed.");
        var m = await _context.CommMessages.FirstOrDefaultAsync(x => x.ProviderMessageId == p.ProviderMessageId, ct);
        if (m is null) return Result.Fail("NOT_FOUND", "Không tìm thấy tin theo providerMessageId.");
        // Idempotent theo (ProviderMessageId, EventType)
        if (await _context.CommMessageEvents.AnyAsync(e => e.MessageId == m.Id && e.EventType == p.Event, ct)) return Result.Ok("Đã xử lý trước đó.");
        var at = p.OccurredAtUtc ?? DateTime.UtcNow;
        var changed = m.ApplyProviderStatus(p.Event, p.ErrorCode, p.ErrorMessage, at);
        _context.CommMessageEvents.Add(new CommMessageEvent(m.Id, p.Event, JsonSerializer.Serialize(new { p.ErrorCode, p.ErrorMessage, applied = changed }), at));
        if (changed && p.Event == CommMessageEventTypes.Failed) await _fallback.TryFallbackAsync(m, ct);
        return Result.Ok();
    }

    /// <summary>Tin đến Zalo OA: OA → thương hiệu; ZaloUserId → định danh ngoài → SĐT → lead; không khớp → "Tin chưa gán".</summary>
    private async Task<Result> InboundAsync(Payload p, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(p.OaId) || string.IsNullOrWhiteSpace(p.UserId) || string.IsNullOrWhiteSpace(p.Text))
            return Result.Fail("VALIDATION_ERROR", "Cần oaId, userId, text.");
        if (!string.IsNullOrWhiteSpace(p.MessageId) && await _context.CommMessages.AnyAsync(m => m.Direction == "In" && m.ProviderMessageId == p.MessageId, ct))
            return Result.Ok("Đã xử lý trước đó.");
        var oa = await _context.CommSenderIdentities.AsNoTracking().FirstOrDefaultAsync(s => s.Channel == CommChannels.ZaloOa && s.SenderAddress == p.OaId, ct);
        if (oa is null) return Result.Fail("NOT_FOUND", "OA chưa khai báo danh tính gửi.");

        var identity = await _context.CommExternalIdentities.FirstOrDefaultAsync(x => x.Channel == CommChannels.ZaloOa && x.BrandCode == oa.BrandCode
                                                                                     && x.ExternalUserId == p.UserId, ct);
        var phone = PrivacyConsentLedger.NormalizeContact(PrvChannels.Phone, p.Phone);
        if (identity is null)
        {
            var cp = phone is null ? null : await _ledger.FindContactPointAsync(PrvChannels.Phone, phone, ct);
            identity = new CommExternalIdentity(CommChannels.ZaloOa, oa.BrandCode, p.UserId!, cp, phone, phone is not null);
            _context.CommExternalIdentities.Add(identity);
        }
        else if (identity.PhoneE164 is null && phone is not null)
        {
            identity.LinkPhone(await _ledger.FindContactPointAsync(PrvChannels.Phone, phone, ct), phone);
        }

        var conversation = await _context.CommConversations.FirstOrDefaultAsync(c => c.Channel == CommChannels.ZaloOa && c.BrandCode == oa.BrandCode
                                                                                     && c.ExternalUserId == p.UserId, ct);
        if (conversation is null)
        {
            conversation = new CommConversation(CommChannels.ZaloOa, oa.BrandCode, p.UserId!, p.DisplayName);
            _context.CommConversations.Add(conversation);
        }
        var at = p.OccurredAtUtc ?? DateTime.UtcNow;
        conversation.RecordInbound(at, p.DisplayName);

        CrmLead? lead = conversation.LeadId is { } linked ? await _context.CrmLeads.FirstOrDefaultAsync(l => l.Id == linked && !l.IsDeleted, ct) : null;
        if (lead is null && identity.PhoneE164 is { } ph)
        {
            var leadIds = await _context.CrmLeadParticipants.AsNoTracking()
                .Where(x => !x.IsDeleted && (x.PhoneE164 == ph || x.ZaloPhoneE164 == ph)).Select(x => x.LeadId).ToListAsync(ct);
            lead = await _context.CrmLeads.Where(l => !l.IsDeleted && l.MergedIntoLeadId == null && (leadIds.Contains(l.Id) || l.PhoneE164 == ph))
                .OrderByDescending(l => l.LastInteractedAtUtc ?? l.CreatedAtUtc).FirstOrDefaultAsync(ct);
            if (lead is not null) conversation.Link(identity.ContactPointId, lead.Id, lead.ScopeBusinessUnitId, lead.AssignedToUserId);
        }

        var message = CommMessage.Inbound(CommChannels.ZaloOa, oa.BrandCode, p.UserId!, p.DisplayName, p.Text!, lead?.Id, lead?.ScopeBusinessUnitId,
            conversation.Id, p.MessageId);
        _context.CommMessages.Add(message);
        _context.CommMessageEvents.Add(new CommMessageEvent(message.Id, CommMessageEventTypes.Received, null, at));
        if (lead is not null) RaiseReinteracted(lead, p.Text!);
        return Result.Ok();
    }

    public static void RaiseReinteracted(CrmLead lead, string text)
    {
        lead.MarkReinteracted(DateTime.UtcNow);
        lead.AddDomainEvent(new CrmLeadReinteractedEvent
        {
            LeadId = lead.Id, LeadCode = lead.LeadCode, Channel = "ZaloOa", AssignedToUserId = lead.AssignedToUserId,
            Preview = text.Length > 140 ? text[..140] + "…" : text
        });
    }
}

// ================================================================ hộp thư / quota

public class CommInboxService : ICommInboxService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly ICommReadService _read;
    private readonly IPrivacyConsentLedger _ledger;

    public CommInboxService(IShdOneErpDbContext context, ICurrentUser currentUser, ICommReadService read, IPrivacyConsentLedger ledger)
    {
        _context = context;
        _currentUser = currentUser;
        _read = read;
        _ledger = ledger;
    }

    /// <summary>Gán hội thoại "chưa gán" vào lead (người có comm.inbox.manage, lead trong phạm vi xem) + lưu ánh xạ ZaloUserId ↔ SĐT của lead.</summary>
    public async Task<Result> AssignConversationAsync(Guid conversationId, Guid leadId, CancellationToken ct = default)
    {
        var conversation = await _context.CommConversations.FirstOrDefaultAsync(c => c.Id == conversationId, ct);
        if (conversation is null) return Result.Fail("NOT_FOUND", "Không tìm thấy hội thoại.");
        if (await _read.GetPreviewContextAsync(leadId, null, ct) is null) return Result.Fail("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");
        var lead = await _context.CrmLeads.FirstAsync(l => l.Id == leadId, ct);
        var cp = await _ledger.FindContactPointAsync(PrvChannels.Phone, lead.PhoneE164, ct);
        conversation.Link(cp, lead.Id, lead.ScopeBusinessUnitId, lead.AssignedToUserId);

        var identity = await _context.CommExternalIdentities.FirstOrDefaultAsync(x => x.Channel == conversation.Channel && x.BrandCode == conversation.BrandCode
                                                                                     && x.ExternalUserId == conversation.ExternalUserId, ct);
        if (identity is null)
            _context.CommExternalIdentities.Add(new CommExternalIdentity(conversation.Channel, conversation.BrandCode, conversation.ExternalUserId, cp, lead.PhoneE164, true));
        else identity.LinkPhone(cp, lead.PhoneE164);

        foreach (var m in await _context.CommMessages.Where(m => m.ConversationId == conversation.Id && m.LeadId == null).ToListAsync(ct))
            m.AssignLead(lead.Id, lead.ScopeBusinessUnitId);
        var lastText = await _context.CommMessages.Where(m => m.ConversationId == conversation.Id && m.Direction == "In")
            .OrderByDescending(m => m.CreatedAtUtc).Select(m => m.RenderedBody).FirstOrDefaultAsync(ct);
        if (lastText is not null) CommWebhookService.RaiseReinteracted(lead, lastText);
        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã gán hội thoại vào lead {lead.LeadCode}.");
    }

    public async Task<Result> MarkConversationReadAsync(Guid conversationId, CancellationToken ct = default)
    {
        var conversation = await _context.CommConversations.FirstOrDefaultAsync(c => c.Id == conversationId, ct);
        if (conversation is null) return Result.Fail("NOT_FOUND", "Không tìm thấy hội thoại.");
        conversation.MarkRead();
        await _context.SaveChangesAsync(ct);
        return Result.Ok();
    }

    public async Task<Result<Guid>> SaveQuotaAsync(CommQuotaDto r, CancellationToken ct = default)
    {
        if (r.BusinessUnitId is { } bu && !await _context.BusinessUnits.AnyAsync(b => b.Id == bu, ct))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Khối không tồn tại.");
        var quota = await _context.CommQuotas.FirstOrDefaultAsync(q => q.BusinessUnitId == r.BusinessUnitId && q.Channel == r.Channel, ct);
        try
        {
            if (quota is null)
            {
                quota = new CommQuota(r.BusinessUnitId, r.Channel, r.DailyLimit, r.WarnPercent, _currentUser.UserId);
                _context.CommQuotas.Add(quota);
            }
            else quota.Update(r.DailyLimit, r.WarnPercent, _currentUser.UserId);
        }
        catch (ShdOneErp.Domain.Common.BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(quota.Id, "Đã lưu hạn mức.");
    }
}

// ================================================================ hủy đăng ký (công khai)

public class UnsubscribeService : IUnsubscribeService
{
    private readonly IShdOneErpDbContext _context;
    private readonly IPrivacyConsentLedger _ledger;

    public UnsubscribeService(IShdOneErpDbContext context, IPrivacyConsentLedger ledger)
    {
        _context = context;
        _ledger = ledger;
    }

    public async Task<UnsubscribeInfoDto> GetAsync(string token, CancellationToken ct = default)
    {
        var t = await FindAsync(token, ct);
        if (t is null) return new UnsubscribeInfoDto { State = "NotFound" };
        var brand = t.BrandCode is null ? null : await _context.CommBrands.AsNoTracking().Where(b => b.Code == t.BrandCode).Select(b => b.Name).FirstOrDefaultAsync(ct);
        var dto = new UnsubscribeInfoDto
        {
            State = t.UsedAtUtc is not null ? "Used" : t.ExpiresAtUtc < DateTime.UtcNow ? "Expired" : "Valid",
            BrandName = brand, MaskedContact = CommSendPlanner.Mask(t.ContactValue, t.Channel), UsedAtUtc = t.UsedAtUtc
        };
        var codes = t.Purposes.Concat(new[] { CommSendPlanner.PurposeMarketingSameBrand, CommSendPlanner.PurposeMarketingGroup }).Distinct().ToList();
        var names = await _context.PrvConsentPurposes.AsNoTracking().Where(p => codes.Contains(p.Code)).ToDictionaryAsync(p => p.Code, p => p.Name, ct);
        dto.Purposes = codes.Where(names.ContainsKey).Select(c => new UnsubscribePurposeDto { Code = c, Name = names[c], Default = t.Purposes.Contains(c) }).ToList();
        return dto;
    }

    public async Task<Result<UnsubscribeInfoDto>> ConfirmAsync(string token, UnsubscribeConfirmRequest r, string? ipAddress, string? userAgent, CancellationToken ct = default)
    {
        var t = await FindAsync(token, ct);
        if (t is null) return Result<UnsubscribeInfoDto>.Fail("NOT_FOUND", "Liên kết hủy đăng ký không hợp lệ.");
        if (t.UsedAtUtc is not null) return Result<UnsubscribeInfoDto>.Ok(await GetAsync(token, ct), "Bạn đã hủy đăng ký trước đó.");
        if (t.ExpiresAtUtc < DateTime.UtcNow) return Result<UnsubscribeInfoDto>.Fail("EXPIRED", "Liên kết đã hết hạn. Vui lòng liên hệ trung tâm để hủy nhận tin.");
        var info = await GetAsync(token, ct);
        var allowed = info.Purposes.Select(p => p.Code).ToHashSet();
        var purposes = (r.PurposeCodes.Count == 0 ? t.Purposes.ToList() : r.PurposeCodes).Where(allowed.Contains).Distinct().ToList();
        if (purposes.Count == 0) return Result<UnsubscribeInfoDto>.Fail("VALIDATION_ERROR", "Chọn ít nhất một loại tin muốn dừng nhận.");
        if (t.LeadId is not { } leadId || t.ParticipantId is not { } participantId)
            return Result<UnsubscribeInfoDto>.Fail("VALIDATION_ERROR", "Không xác định được người nhận.");
        var lead = await _context.CrmLeads.AsNoTracking().FirstOrDefaultAsync(l => l.Id == leadId, ct);
        if (lead is null) return Result<UnsubscribeInfoDto>.Fail("NOT_FOUND", "Không xác định được người nhận.");

        var subject = new ConsentSubject(PrvSubjectTypes.CrmLeadParticipant, participantId, lead.ScopeLegalEntityId, t.ContactPointType, t.ContactValue,
            false, new HashSet<Guid>(), t.BrandCode);
        var inputs = purposes.Select(code => new ConsentEventInput
        {
            PurposeCode = code, Action = PrvConsentActions.Withdraw, Channel = PrvChannels.Email,
            BrandCode = code == CommSendPlanner.PurposeMarketingSameBrand ? t.BrandCode : null, CaptureMethod = PrvCaptureMethods.Unsubscribe,
            Note = $"Khách hủy đăng ký từ email (tin {t.MessageId})", IpAddress = ipAddress, UserAgent = userAgent
        }).ToList();
        var staged = await _ledger.StageEventsAsync(subject, inputs, null, ct);
        if (!staged.Success) return Result<UnsubscribeInfoDto>.Fail(staged.ErrorCode ?? "VALIDATION_ERROR", staged.Message ?? "Không ghi được yêu cầu.");
        var tracked = await _context.CommUnsubscribeTokens.FirstAsync(x => x.Id == t.Id, ct);
        tracked.MarkUsed();
        _context.CommMessageEvents.Add(new CommMessageEvent(t.MessageId, "Unsubscribed", JsonSerializer.Serialize(new { purposes })));
        await _context.SaveChangesAsync(ct);
        var done = await GetAsync(token, ct);
        return Result<UnsubscribeInfoDto>.Ok(done, "Bạn sẽ không nhận các loại tin đã chọn nữa.");
    }

    private Task<CommUnsubscribeToken?> FindAsync(string token, CancellationToken ct)
    {
        var hash = CommSendPlanner.HashToken(token);
        return _context.CommUnsubscribeTokens.AsNoTracking().FirstOrDefaultAsync(x => x.TokenHash == hash, ct);
    }
}
