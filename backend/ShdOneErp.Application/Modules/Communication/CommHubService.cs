using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Privacy;
using ShdOneErp.Domain.Entities.Communication;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Privacy;

namespace ShdOneErp.Application.Modules.Communication;

/// <summary>Kế hoạch gửi một tin: người nhận, nội dung đã trộn, kết quả kiểm tra (§6.6). Dùng chung cho xem trước, gửi và fallback.</summary>
public sealed class CommSendPlan
{
    public CrmLead Lead { get; init; } = null!;
    public CrmLeadParticipant? Participant { get; init; }
    public string Channel { get; init; } = string.Empty;
    public string MessageClass { get; set; } = CommMessageClasses.CustomerCare;
    public string? BrandCode { get; set; }
    public CommTemplate? Template { get; set; }
    public CommTemplateVersion? Version { get; set; }
    public CommSenderIdentity? Sender { get; set; }
    public CommConversation? Conversation { get; set; }
    public string? ToAddress { get; set; }
    public string? ToName { get; set; }
    public Guid? ContactPointId { get; set; }
    public string? SubjectTemplate { get; set; }
    public string BodyTemplate { get; set; } = string.Empty;
    public Dictionary<string, string?> Values { get; } = new();
    public List<CommCheckStepDto> Checks { get; } = new();
    public Dictionary<string, object?> ConsentEvidence { get; } = new();
    public string? BlockReason { get; set; }
    public string? BlockMessage { get; set; }
    public (Guid? BusinessUnitId, int Used, int Limit, int WarnPercent)? Quota { get; set; }

    public bool Blocked => BlockReason is not null;
    public bool NeedsUnsubscribe => Channel == CommChannels.Email && MessageClass == CommMessageClasses.Marketing;
}

/// <summary>Lập kế hoạch + kiểm tra trước khi gửi — dừng ở lỗi đầu tiên (BR-CRM-038).</summary>
public class CommSendPlanner
{
    public const string PurposeConsult = "CONSULT_ON_REQUEST";
    public const string PurposeMarketingSameBrand = "MARKETING_SAME_BRAND";
    public const string PurposeMarketingGroup = "MARKETING_GROUP_BRANDS";

    private readonly IShdOneErpDbContext _context;
    private readonly IPrivacyConsentLedger _ledger;
    private readonly ICommReadService _read;
    private readonly CommHubOptions _options;

    public CommSendPlanner(IShdOneErpDbContext context, IPrivacyConsentLedger ledger, ICommReadService read, CommHubOptions options)
    {
        _context = context;
        _ledger = ledger;
        _read = read;
        _options = options;
    }

    public static (string ContactType, string PrvChannel) ConsentChannel(string channel) => channel switch
    {
        CommChannels.Email => (PrvChannels.Email, PrvChannels.Email),
        CommChannels.Sms => (PrvChannels.Phone, PrvChannels.Sms),
        _ => (PrvChannels.Phone, PrvChannels.Zalo) // ZNS / Zalo OA
    };

    /// <summary>Lập kế hoạch. <paramref name="previewContext"/> đã lọc phạm vi xem (null = không được xem).</summary>
    public async Task<CommSendPlan> PlanAsync(CrmLead lead, CommPreviewContextRow previewContext, CommSendRequest r, CancellationToken ct)
    {
        var participants = await _context.CrmLeadParticipants.AsNoTracking().Where(p => p.LeadId == lead.Id && !p.IsDeleted).ToListAsync(ct);
        var participant = r.ParticipantId is { } pid
            ? participants.FirstOrDefault(p => p.Id == pid)
            : participants.OrderByDescending(p => p.IsPrimaryContact).ThenBy(p => p.DisplayOrder).FirstOrDefault();

        var plan = new CommSendPlan { Lead = lead, Participant = participant, Channel = r.Channel };
        foreach (var (k, v) in Values(previewContext)) plan.Values[k] = v;
        plan.Values["contact.fullName"] = participant?.FullName ?? lead.FullName;

        // Mẫu / soạn tự do
        if (r.TemplateId is { } tid)
        {
            plan.Template = await _context.CommTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tid, ct);
            plan.Version = plan.Template?.CurrentVersionId is { } vid
                ? await _context.CommTemplateVersions.AsNoTracking().FirstOrDefaultAsync(v => v.Id == vid, ct)
                : null;
            if (plan.Template is not null) plan.MessageClass = plan.Template.MessageClass;
            plan.SubjectTemplate = plan.Version?.Subject;
            plan.BodyTemplate = plan.Version?.Body ?? string.Empty;
        }
        else
        {
            plan.MessageClass = CommMessageClasses.CustomerCare;
            plan.SubjectTemplate = r.Subject;
            plan.BodyTemplate = r.Body ?? string.Empty;
        }

        plan.BrandCode = plan.Template?.BrandCode ?? lead.BrandCode
                         ?? await _context.CommBrands.AsNoTracking().Where(b => b.IsActive && b.LegalEntityId == lead.ScopeLegalEntityId)
                             .OrderBy(b => b.Code).Select(b => b.Code).FirstOrDefaultAsync(ct);
        if (plan.BrandCode is not null)
            plan.Values["brand.name"] = await _context.CommBrands.AsNoTracking().Where(b => b.Code == plan.BrandCode).Select(b => b.Name).FirstOrDefaultAsync(ct);

        // 1. Địa chỉ đích
        var phone = participant?.PhoneE164 ?? lead.PhoneE164;
        var email = participant?.Email ?? lead.Email;
        plan.ToName = participant?.FullName ?? lead.FullName;
        switch (r.Channel)
        {
            case CommChannels.Email:
                plan.ToAddress = email;
                break;
            case CommChannels.Sms:
            case CommChannels.Zns:
                plan.ToAddress = phone;
                break;
            case CommChannels.ZaloOa:
                var zaloPhone = participant?.ZaloPhoneE164 ?? phone;
                if (plan.BrandCode is not null && zaloPhone is not null)
                {
                    var identity = await _context.CommExternalIdentities.AsNoTracking()
                        .FirstOrDefaultAsync(x => x.Channel == CommChannels.ZaloOa && x.BrandCode == plan.BrandCode && x.PhoneE164 == zaloPhone, ct);
                    if (identity is not null)
                    {
                        plan.ToAddress = identity.ExternalUserId;
                        plan.Conversation = await _context.CommConversations.FirstOrDefaultAsync(c => c.Channel == CommChannels.ZaloOa
                            && c.BrandCode == plan.BrandCode && c.ExternalUserId == identity.ExternalUserId, ct);
                    }
                }
                break;
        }
        var (contactType, prvChannel) = ConsentChannel(r.Channel);
        var contactValue = contactType == PrvChannels.Email ? email : (r.Channel == CommChannels.ZaloOa ? participant?.ZaloPhoneE164 ?? phone : phone);
        if (contactValue is not null) plan.ContactPointId = await _ledger.FindContactPointAsync(contactType, contactValue, ct);

        if (!Step(plan, 1, "ADDRESS", "Địa chỉ người nhận", !string.IsNullOrWhiteSpace(plan.ToAddress),
                plan.ToAddress is null ? NoAddressDetail(r.Channel) : $"{plan.ToName} · {Mask(plan.ToAddress, r.Channel)}", CommBlockReasons.NoAddress))
            return plan;

        // 2. Mẫu đã duyệt
        string? templateProblem = null;
        if (r.TemplateId is not null)
        {
            if (plan.Template is null) templateProblem = "Không tìm thấy mẫu tin.";
            else if (plan.Template.Status != CommTemplate.Statuses.Active) templateProblem = "Mẫu đã lưu trữ.";
            else if (plan.Template.Channel != r.Channel) templateProblem = $"Mẫu dành cho kênh {plan.Template.Channel}.";
            else if (plan.Version is not { Status: CommTemplateVersion.Statuses.Approved }) templateProblem = "Mẫu chưa có phiên bản được duyệt.";
            else if (r.Channel == CommChannels.Zns && plan.Version.ExternalStatus != "Approved")
                templateProblem = $"Mẫu ZNS chưa được nhà cung cấp duyệt ({plan.Version.ExternalStatus ?? "chưa gửi"}).";
            else if (plan.Template.BrandCode is not null && lead.BrandCode is not null && plan.Template.BrandCode != lead.BrandCode)
                templateProblem = $"Mẫu thuộc thương hiệu {plan.Template.BrandCode}, lead thuộc {lead.BrandCode}.";
        }
        else if (r.Channel is not (CommChannels.ZaloOa or CommChannels.Email))
            templateProblem = "Kênh này chỉ gửi theo mẫu đã duyệt (soạn tự do chỉ cho Zalo OA trong cửa sổ hoặc Email chăm sóc khách).";
        else if (string.IsNullOrWhiteSpace(plan.BodyTemplate))
            templateProblem = "Nhập nội dung tin.";
        else if (r.Channel == CommChannels.Email && string.IsNullOrWhiteSpace(plan.SubjectTemplate))
            templateProblem = "Nhập tiêu đề email.";
        else
        {
            var check = CommMergeFields.Validate(r.Channel, plan.MessageClass, plan.SubjectTemplate, plan.BodyTemplate);
            if (!check.IsValid) templateProblem = string.Join(" ", check.Errors);
        }
        if (!Step(plan, 2, "TEMPLATE", "Mẫu / nội dung", templateProblem is null,
                templateProblem ?? (plan.Template is null ? "Soạn tự do (chăm sóc khách)" : $"{plan.Template.Code} v{plan.Version!.VersionNo} · {ClassLabel(plan.MessageClass)}"),
                CommBlockReasons.TemplateNotApproved))
            return plan;

        // 3. Đồng ý (AS-B-13)
        var consentOk = await CheckConsentAsync(plan, contactType, contactValue, prvChannel, ct);
        if (!consentOk) return plan;

        // 4. Cửa sổ OA (AS-B-12)
        if (r.Channel == CommChannels.ZaloOa)
        {
            var window = TimeSpan.FromHours(_options.OaWindowHours);
            var open = plan.Conversation?.IsWindowOpen(DateTime.UtcNow, window) == true;
            if (!Step(plan, 4, "WINDOW", "Cửa sổ Zalo OA", open,
                    plan.Conversation?.LastInboundAtUtc is { } last
                        ? $"Tin cuối của khách: {FormatLocal(last)} (cửa sổ {_options.OaWindowHours} giờ)"
                        : "Khách chưa nhắn OA — chưa mở cửa sổ tư vấn.", CommBlockReasons.WindowClosed))
                return plan;
        }
        else Skip(plan, 4, "WINDOW", "Cửa sổ Zalo OA", "Không áp dụng cho kênh này");

        // 5. Quota khối × kênh × ngày
        var quota = await _context.CommQuotas.AsNoTracking().Where(q => q.Channel == r.Channel && (q.BusinessUnitId == lead.ScopeBusinessUnitId || q.BusinessUnitId == null))
            .OrderByDescending(q => q.BusinessUnitId != null).FirstOrDefaultAsync(ct);
        if (quota is { DailyLimit: > 0 })
        {
            var dayStart = TodayStartUtc();
            var used = await _context.CommMessages.CountAsync(m => m.Direction == "Out" && m.Channel == r.Channel && m.Status != CommMessageStatuses.Blocked
                                                                && m.BusinessUnitId == lead.ScopeBusinessUnitId && m.CreatedAtUtc >= dayStart, ct);
            plan.Quota = (lead.ScopeBusinessUnitId, used, quota.DailyLimit, quota.WarnPercent);
            if (!Step(plan, 5, "QUOTA", "Hạn mức gửi hôm nay", used < quota.DailyLimit, $"Đã dùng {used}/{quota.DailyLimit} tin {r.Channel} hôm nay",
                    CommBlockReasons.Quota))
                return plan;
        }
        else Skip(plan, 5, "QUOTA", "Hạn mức gửi hôm nay", "Chưa cấu hình hạn mức");

        // 6. Danh tính gửi
        plan.Sender = plan.BrandCode is null
            ? null
            : await _context.CommSenderIdentities.AsNoTracking().Where(s => s.BrandCode == plan.BrandCode && s.Channel == r.Channel && s.IsActive)
                .OrderByDescending(s => s.IsDefault).FirstOrDefaultAsync(ct);
        Step(plan, 6, "SENDER", "Danh tính gửi", plan.Sender is not null,
            plan.Sender is null ? $"Thương hiệu {plan.BrandCode ?? "(chưa có)"} chưa có danh tính gửi kênh {r.Channel}."
                : $"{plan.Sender.DisplayName} · {plan.Sender.SenderAddress} ({plan.Sender.ProviderCode})", CommBlockReasons.NoSender);
        return plan;
    }

    private async Task<bool> CheckConsentAsync(CommSendPlan plan, string contactType, string? contactValue, string prvChannel, CancellationToken ct)
    {
        var configured = plan.Template?.ConsentPurposeCode;
        plan.ConsentEvidence["channel"] = prvChannel;
        plan.ConsentEvidence["brand"] = plan.BrandCode;
        plan.ConsentEvidence["class"] = plan.MessageClass;
        if (contactValue is null)
            return Step(plan, 3, "CONSENT", "Đồng ý của khách", false, "Không xác định được điểm liên lạc.", CommBlockReasons.NoConsent);

        switch (plan.MessageClass)
        {
            case CommMessageClasses.Marketing:
            {
                var purpose = configured ?? PurposeMarketingSameBrand;
                var c = await _ledger.CheckAsync(contactType, contactValue, purpose, prvChannel, plan.BrandCode, ct);
                Evidence(plan, purpose, c);
                var reason = c.Status is PrvConsentStatuses.Withdrawn or PrvConsentStatuses.Denied ? CommBlockReasons.Withdrawn : CommBlockReasons.NoConsent;
                return Step(plan, 3, "CONSENT", "Đồng ý của khách", c.Allowed,
                    $"{purpose} · {prvChannel} · {plan.BrandCode ?? "mọi thương hiệu"}: {StatusLabel(c.Status)}", reason);
            }
            case CommMessageClasses.CustomerCare:
            {
                var purpose = configured ?? PurposeConsult;
                var c = await _ledger.CheckAsync(contactType, contactValue, purpose, prvChannel, plan.BrandCode, ct);
                Evidence(plan, purpose, c);
                if (c.Allowed)
                    return Step(plan, 3, "CONSENT", "Đồng ý của khách", true, $"{purpose}: {StatusLabel(c.Status)}", null);
                var since = DateTime.UtcNow.AddDays(-_options.CustomerCareInboundDays);
                var lastInbound = await _context.CommMessages.AsNoTracking()
                    .Where(m => m.Direction == "In" && m.LeadId == plan.Lead.Id && m.CreatedAtUtc >= since)
                    .OrderByDescending(m => m.CreatedAtUtc).Select(m => (DateTime?)m.CreatedAtUtc).FirstOrDefaultAsync(ct);
                plan.ConsentEvidence["lastInboundAtUtc"] = lastInbound;
                var withdrawn = c.Status is PrvConsentStatuses.Withdrawn or PrvConsentStatuses.Denied;
                var ok = lastInbound is not null && !withdrawn;
                return Step(plan, 3, "CONSENT", "Đồng ý của khách", ok,
                    ok ? $"Khách nhắn đến lúc {FormatLocal(lastInbound!.Value)} (trong {_options.CustomerCareInboundDays} ngày)"
                       : $"{purpose}: {StatusLabel(c.Status)}; không có tin khách nhắn đến trong {_options.CustomerCareInboundDays} ngày",
                    withdrawn ? CommBlockReasons.Withdrawn : CommBlockReasons.NoConsent);
            }
            default: // Transactional: không cần đồng ý tiếp thị, chỉ chặn khi khách đã từ chối / rút đồng ý liên lạc
            {
                var purpose = configured ?? PurposeConsult;
                var c = await _ledger.CheckAsync(contactType, contactValue, purpose, prvChannel, plan.BrandCode, ct);
                Evidence(plan, purpose, c);
                var refused = c.Status is PrvConsentStatuses.Withdrawn or PrvConsentStatuses.Denied;
                return Step(plan, 3, "CONSENT", "Đồng ý của khách", !refused,
                    refused ? $"Khách đã {StatusLabel(c.Status).ToLowerInvariant()} liên lạc ({purpose})" : $"Tin giao dịch — khách chưa từ chối liên lạc ({StatusLabel(c.Status)})",
                    CommBlockReasons.Withdrawn);
            }
        }
    }

    public static (string? Subject, string Body) Render(CommSendPlan plan) =>
        (plan.Channel == CommChannels.Email ? CommMergeFields.Render(plan.SubjectTemplate, plan.Values) : null,
            CommMergeFields.Render(plan.BodyTemplate, plan.Values));

    public string ConsentJson(CommSendPlan plan) => JsonSerializer.Serialize(new
    {
        checkedAtUtc = DateTime.UtcNow,
        result = plan.Blocked ? "Blocked" : "Passed",
        blockReason = plan.BlockReason,
        consent = plan.ConsentEvidence,
        steps = plan.Checks.Select(c => new { c.Step, c.Code, c.Result, c.Detail })
    });

    public static DateTime TodayStartUtc()
    {
        var tz = CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time");
        var localToday = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz).Date;
        return TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(localToday, DateTimeKind.Unspecified), tz);
    }

    public static string Mask(string? value, string channel)
    {
        if (string.IsNullOrEmpty(value)) return string.Empty;
        if (channel == CommChannels.Email)
        {
            var at = value.IndexOf('@');
            return at <= 1 ? value : value[0] + new string('•', Math.Max(1, at - 2)) + value[(at - 1)..];
        }
        return value.Length <= 4 ? value : new string('•', value.Length - 4) + value[^4..];
    }

    private static void Evidence(CommSendPlan plan, string purpose, ConsentCheckResultDto c)
    {
        plan.ConsentEvidence["purpose"] = purpose;
        plan.ConsentEvidence["status"] = c.Status;
        plan.ConsentEvidence["eventId"] = c.EventId;
        plan.ConsentEvidence["decidedAtUtc"] = c.DecidedAtUtc;
    }

    private static bool Step(CommSendPlan plan, int step, string code, string label, bool pass, string? detail, string? reason)
    {
        plan.Checks.Add(new CommCheckStepDto { Step = step, Code = code, Label = label, Result = pass ? "Pass" : "Fail", Detail = detail });
        if (!pass && plan.BlockReason is null)
        {
            plan.BlockReason = reason;
            plan.BlockMessage = $"{label}: {detail}";
        }
        return pass;
    }

    private static void Skip(CommSendPlan plan, int step, string code, string label, string detail) =>
        plan.Checks.Add(new CommCheckStepDto { Step = step, Code = code, Label = label, Result = "Skip", Detail = detail });

    private static string NoAddressDetail(string channel) => channel switch
    {
        CommChannels.Email => "Người nhận chưa có email.",
        CommChannels.ZaloOa => "Người nhận chưa liên kết Zalo OA của thương hiệu (khách cần nhắn OA trước).",
        _ => "Người nhận chưa có số điện thoại."
    };

    private static string StatusLabel(string status) => status switch
    {
        PrvConsentStatuses.Granted => "Đồng ý",
        PrvConsentStatuses.Withdrawn => "Đã rút đồng ý",
        PrvConsentStatuses.Denied => "Từ chối",
        _ => "Chưa có đồng ý"
    };

    private static string ClassLabel(string cls) => cls switch
    {
        CommMessageClasses.Marketing => "Tiếp thị",
        CommMessageClasses.Transactional => "Giao dịch",
        _ => "Chăm sóc khách"
    };

    public static string FormatLocal(DateTime utc) =>
        TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time")).ToString("HH:mm dd/MM/yyyy");

    private static Dictionary<string, string?> Values(CommPreviewContextRow r) => new()
    {
        ["lead.fullName"] = r.LeadFullName,
        ["lead.code"] = r.LeadCode,
        ["student.fullName"] = r.StudentFullName,
        ["contact.fullName"] = r.ContactFullName,
        ["owner.fullName"] = r.OwnerFullName,
        ["owner.phone"] = r.OwnerPhone,
        ["branch.name"] = r.BranchName,
        ["branch.address"] = r.BranchAddress,
        ["program.name"] = r.ProgramName,
        ["intake.name"] = r.IntakeName,
        ["intake.startDate"] = r.IntakeStartDate?.ToString("dd/MM/yyyy"),
        ["opportunity.code"] = r.OpportunityCode,
        ["followUp.dateTime"] = r.FollowUpAtUtc is { } f ? FormatLocal(f) : null
    };

    public static (string Token, string Hash) NewUnsubscribeToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(32);
        var token = Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        return (token, HashToken(token));
    }

    public static string HashToken(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token ?? string.Empty)));
}

/// <summary>Gửi 1-1 từ lead / cơ hội: xem trước (không lưu) và gửi (lưu Queued / Blocked + nhật ký trong cùng transaction).</summary>
public class CommHubService : ICommHubService
{
    public const string QuotaWarningEvent = "NTF-COMM-01";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly ICommReadService _read;
    private readonly CommSendPlanner _planner;
    private readonly CommHubOptions _options;
    private readonly INotificationService? _notifications;
    private readonly IUserScopeDirectory? _directory;

    public CommHubService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, ICommReadService read,
        CommSendPlanner planner, CommHubOptions options, INotificationService? notifications = null, IUserScopeDirectory? directory = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
        _planner = planner;
        _options = options;
        _notifications = notifications;
        _directory = directory;
    }

    public async Task<Result<CommSendOptionsDto>> GetSendOptionsAsync(Guid? leadId, Guid? opportunityId, string? channel, CancellationToken ct = default)
    {
        var (lead, _, error) = await LoadAsync(leadId, opportunityId, ct);
        if (lead is null) return Result<CommSendOptionsDto>.Fail(error!.Value.Code, error.Value.Message);
        var participants = await _context.CrmLeadParticipants.AsNoTracking().Where(p => p.LeadId == lead.Id && !p.IsDeleted)
            .OrderByDescending(p => p.IsPrimaryContact).ThenBy(p => p.DisplayOrder).ToListAsync(ct);
        var brand = lead.BrandCode ?? await _context.CommBrands.AsNoTracking().Where(b => b.IsActive && b.LegalEntityId == lead.ScopeLegalEntityId)
            .OrderBy(b => b.Code).Select(b => b.Code).FirstOrDefaultAsync(ct);
        var phones = participants.Select(p => p.ZaloPhoneE164 ?? p.PhoneE164).Where(p => p != null).Append(lead.PhoneE164).ToList();
        var externalIds = await _context.CommExternalIdentities.AsNoTracking()
            .Where(x => x.Channel == CommChannels.ZaloOa && x.BrandCode == brand && phones.Contains(x.PhoneE164)).ToListAsync(ct);
        var extUserIds = externalIds.Select(x => x.ExternalUserId).ToList();
        var lastInbound = await _context.CommConversations.AsNoTracking()
            .Where(c => c.BrandCode == brand && extUserIds.Contains(c.ExternalUserId)).MaxAsync(c => c.LastInboundAtUtc, ct);

        var templates = await _read.GetTemplatesAsync(new CommTemplateQuery { Channel = channel, Status = CommTemplate.Statuses.Active, PageSize = 200 }, ct);
        return Result<CommSendOptionsDto>.Ok(new CommSendOptionsDto
        {
            LeadId = lead.Id,
            BrandCode = brand,
            BrandName = brand is null ? null : await _context.CommBrands.AsNoTracking().Where(b => b.Code == brand).Select(b => b.Name).FirstOrDefaultAsync(ct),
            Recipients = participants.Select(p => new CommRecipientDto
            {
                ParticipantId = p.Id, FullName = p.FullName ?? lead.FullName, Relation = p.RelationToStudent, IsPrimaryContact = p.IsPrimaryContact,
                IsStudent = p.IsStudent, Phone = CommSendPlanner.Mask(p.PhoneE164, CommChannels.Sms), Email = CommSendPlanner.Mask(p.Email, CommChannels.Email),
                HasZalo = externalIds.Any(x => x.PhoneE164 == (p.ZaloPhoneE164 ?? p.PhoneE164))
            }).ToList(),
            Templates = templates.Items.Where(t => t.CurrentVersionNo != null && (t.BrandCode == null || brand == null || t.BrandCode == brand)).ToList(),
            LastInboundAtUtc = lastInbound,
            OaWindowOpen = lastInbound is { } li && DateTime.UtcNow - li <= TimeSpan.FromHours(_options.OaWindowHours)
        });
    }

    public async Task<Result<CommSendPreviewDto>> PreviewAsync(CommSendRequest r, CancellationToken ct = default)
    {
        var (lead, context, error) = await LoadAsync(r.LeadId, r.OpportunityId, ct);
        if (lead is null) return Result<CommSendPreviewDto>.Fail(error!.Value.Code, error.Value.Message);
        if (!CommChannels.All.Contains(r.Channel)) return Result<CommSendPreviewDto>.Fail("VALIDATION_ERROR", "Kênh không hợp lệ.");
        var plan = await _planner.PlanAsync(lead, context!, r, ct);
        if (plan.NeedsUnsubscribe) plan.Values[CommMergeFields.UnsubscribeUrl] = UnsubscribeUrl("XEM-TRUOC");
        return Result<CommSendPreviewDto>.Ok(ToPreview(plan));
    }

    public async Task<Result<CommSendResultDto>> SendAsync(CommSendRequest r, CancellationToken ct = default)
    {
        var (lead, context, error) = await LoadAsync(r.LeadId, r.OpportunityId, ct);
        if (lead is null) return Result<CommSendResultDto>.Fail(error!.Value.Code, error.Value.Message);
        if (!CommChannels.All.Contains(r.Channel)) return Result<CommSendResultDto>.Fail("VALIDATION_ERROR", "Kênh không hợp lệ.");
        if (!await CanSendAsync(lead, ct)) return Result<CommSendResultDto>.Fail("FORBIDDEN", "Cần quyền comm.message.send trong phạm vi lead (hoặc lead do bạn phụ trách).");

        // Kiểm tra lại ở server — không tin kết quả xem trước (§6.6 bước 3)
        var plan = await _planner.PlanAsync(lead, context!, r, ct);
        var message = await PersistAsync(plan, r.OpportunityId, _currentUser.UserId, null, ct);
        await _context.SaveChangesAsync(ct);
        await WarnQuotaAsync(plan, ct);

        var preview = ToPreview(plan);
        return Result<CommSendResultDto>.Ok(new CommSendResultDto { MessageId = message.Id, Status = message.Status, BlockReason = message.BlockReason, Preview = preview },
            plan.Blocked ? $"Tin bị chặn: {plan.BlockMessage}" : "Đã xếp tin vào hàng gửi.");
    }

    /// <summary>Lưu tin Queued / Blocked + sự kiện (không SaveChanges). Dùng cho gửi tay và fallback.</summary>
    public async Task<CommMessage> PersistAsync(CommSendPlan plan, Guid? opportunityId, Guid? senderUserId, Guid? parentMessageId, CancellationToken ct)
    {
        string? token = null, tokenHash = null;
        if (plan.NeedsUnsubscribe && !plan.Blocked)
        {
            (token, tokenHash) = CommSendPlanner.NewUnsubscribeToken();
            plan.Values[CommMergeFields.UnsubscribeUrl] = UnsubscribeUrl(token);
        }
        var (subject, body) = CommSendPlanner.Render(plan);
        var message = CommMessage.Outbound(plan.Channel, plan.BrandCode, plan.MessageClass, plan.Template?.Id, plan.Version?.Id, plan.Sender?.Id,
            plan.ContactPointId, plan.Participant?.Id, plan.ToAddress ?? string.Empty, plan.ToName, subject, body,
            opportunityId is null ? "CrmLead" : "CrmOpportunity", opportunityId ?? plan.Lead.Id, plan.Lead.Id, plan.Lead.ScopeBusinessUnitId,
            senderUserId, parentMessageId, plan.Conversation?.Id);
        message.SetConsentCheck(_planner.ConsentJson(plan));
        _context.CommMessages.Add(message);
        if (plan.Blocked)
        {
            message.Block(plan.BlockReason!);
            _context.CommMessageEvents.Add(new CommMessageEvent(message.Id, CommMessageEventTypes.Blocked,
                JsonSerializer.Serialize(new { reason = plan.BlockReason, detail = plan.BlockMessage })));
        }
        else
        {
            _context.CommMessageEvents.Add(new CommMessageEvent(message.Id, CommMessageEventTypes.Queued,
                JsonSerializer.Serialize(new { sender = plan.Sender?.SenderAddress, provider = plan.Sender?.ProviderCode })));
            if (tokenHash is not null && plan.Participant is not null)
            {
                var purposes = new List<string> { plan.Template?.ConsentPurposeCode ?? CommSendPlanner.PurposeMarketingSameBrand };
                _context.CommUnsubscribeTokens.Add(new CommUnsubscribeToken(tokenHash, message.Id, plan.Lead.Id, plan.Participant.Id, PrvChannels.Email,
                    plan.ToAddress!, plan.BrandCode, purposes, CommChannels.Email));
            }
        }
        await Task.CompletedTask;
        return message;
    }

    private async Task WarnQuotaAsync(CommSendPlan plan, CancellationToken ct)
    {
        if (plan.Blocked || plan.Quota is not { } q || _notifications is null || _directory is null) return;
        var usedAfter = q.Used + 1;
        if (usedAfter * 100 < q.Limit * q.WarnPercent) return;
        var recipients = await _directory.GetUsersWithPermissionAsync(CommHubPermissions.QuotaManage, plan.Lead.ScopeLegalEntityId, q.BusinessUnitId, null, ct);
        var day = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time")).ToString("yyyyMMdd");
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = QuotaWarningEvent, RecipientUserIds = recipients,
            Model = new Dictionary<string, string?>
            {
                ["channel"] = plan.Channel, ["used"] = usedAfter.ToString(), ["limit"] = q.Limit.ToString(), ["percent"] = (usedAfter * 100 / q.Limit).ToString()
            },
            CorrelationKey = $"quota:{q.BusinessUnitId}:{plan.Channel}:{day}:{(usedAfter >= q.Limit ? "full" : "warn")}"
        }, ct);
    }

    private string UnsubscribeUrl(string token) => $"{(_options.PublicBaseUrl ?? "http://localhost:3116").TrimEnd('/')}/p/unsubscribe/{token}";

    private static CommSendPreviewDto ToPreview(CommSendPlan plan)
    {
        var (subject, body) = CommSendPlanner.Render(plan);
        var missing = CommMergeFields.MissingFields(plan.SubjectTemplate, plan.Values).Concat(CommMergeFields.MissingFields(plan.BodyTemplate, plan.Values))
            .Distinct().ToList();
        return new CommSendPreviewDto
        {
            CanSend = !plan.Blocked, BlockReason = plan.BlockReason, BlockMessage = plan.BlockMessage, Channel = plan.Channel,
            MessageClass = plan.MessageClass, BrandCode = plan.BrandCode, ToAddress = CommSendPlanner.Mask(plan.ToAddress, plan.Channel), ToName = plan.ToName,
            SenderDisplay = plan.Sender is null ? null : $"{plan.Sender.DisplayName} <{plan.Sender.SenderAddress}>",
            Subject = subject, Body = body, MissingFields = missing, Checks = plan.Checks,
            SmsSegments = plan.Channel == CommChannels.Sms ? CommMergeFields.SmsMeasure(body).Segments : null
        };
    }

    private async Task<bool> CanSendAsync(CrmLead lead, CancellationToken ct)
    {
        if (_currentUser.IsAdmin) return true;
        if (_currentUser.UserId is not { } uid) return false;
        if (await _permissions.HasPermissionAsync(uid, CommHubPermissions.Send, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct))
            return true;
        return lead.AssignedToUserId == uid && await _permissions.HasAnyScopePermissionAsync(uid, CommHubPermissions.Send, ct);
    }

    private async Task<(CrmLead? Lead, CommPreviewContextRow? Context, (string Code, string Message)? Error)> LoadAsync(Guid? leadId, Guid? opportunityId,
        CancellationToken ct)
    {
        if (leadId is null && opportunityId is null) return (null, null, ("VALIDATION_ERROR", "Chọn lead hoặc cơ hội."));
        var context = await _read.GetPreviewContextAsync(opportunityId is null ? leadId : null, opportunityId, ct);
        if (context is null) return (null, null, ("NOT_FOUND", "Không tìm thấy lead / cơ hội hoặc bạn không có quyền xem."));
        var id = leadId;
        if (opportunityId is { } oid)
            id = await _context.CrmOpportunities.AsNoTracking().Where(o => o.Id == oid).Select(o => (Guid?)o.LeadId).FirstOrDefaultAsync(ct);
        var lead = id is null ? null : await _context.CrmLeads.AsNoTracking().FirstOrDefaultAsync(l => l.Id == id && !l.IsDeleted, ct);
        return lead is null ? (null, null, ("NOT_FOUND", "Không tìm thấy lead.")) : (lead, context, null);
    }
}
