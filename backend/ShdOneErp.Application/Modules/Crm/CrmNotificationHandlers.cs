using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Modules.Privacy;
using ShdOneErp.Domain.Entities.Privacy;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>Mã sự kiện thông báo CRM (seed migration 0091; benchmark §5.B.1 + spec Phase B §6.4).</summary>
public static class CrmNotificationCodes
{
    public const string LeadAssigned = "NTF-CRM-01";
    public const string HotLeadAssigned = "NTF-CRM-02";
    public const string SlaWarning = "NTF-CRM-03";
    public const string SlaBreached = "NTF-CRM-04";
    public const string FollowUpReminder = "NTF-CRM-05";
    public const string CustomerReplied = "NTF-CRM-06";
    public const string StageChanged = "NTF-CRM-07";
    public const string Rotting = "NTF-CRM-10";
    public const string IntakeDeadline = "NTF-CRM-11";
    public const string LeadReinteracted = "NTF-CRM-13";
    public const string ConsentWithdrawn = "NTF-CRM-14";
    public const string GateOverridden = "NTF-CRM-16";
}

/// <summary>
/// FEAT-16 (B1): chuyển sự kiện CRM (outbox) thành thông báo. Người nhận luôn là người xem được bản ghi:
/// người phụ trách, hoặc người có quyền theo phạm vi bản ghi (BR-CRM-037). Không thông báo cho chính người thao tác.
/// Khóa chống trùng = EventId của sự kiện → outbox xử lý lại không nhân đôi.
/// </summary>
public class CrmNotificationEventHandler :
    IEventHandler<CrmLeadAssignedEvent>,
    IEventHandler<CrmLeadReinteractedEvent>,
    IEventHandler<CrmOpportunityStageChangedEvent>,
    IEventHandler<CrmStageGateOverriddenEvent>,
    IEventHandler<ConsentWithdrawn>
{
    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;
    private readonly IUserScopeDirectory _directory;

    public CrmNotificationEventHandler(IShdOneErpDbContext context, INotificationService notifications, IUserScopeDirectory directory)
    {
        _context = context;
        _notifications = notifications;
        _directory = directory;
    }

    public async Task HandleAsync(CrmLeadAssignedEvent e, CancellationToken ct = default)
    {
        if (e.ActorUserId == e.AssignedToUserId) return; // tự nhận lead của mình
        var lead = await _context.CrmLeads.AsNoTracking().FirstOrDefaultAsync(l => l.Id == e.LeadId, ct);
        if (lead is null) return;
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = e.PriorityTier == "Hot" ? CrmNotificationCodes.HotLeadAssigned : CrmNotificationCodes.LeadAssigned,
            RecipientUserIds = new[] { e.AssignedToUserId },
            Model = await LeadModelAsync(lead.Id, lead.LeadCode, lead.FullName, e.ActorUserId, ct),
            EntityType = "CrmLead",
            EntityId = lead.Id,
            CorrelationKey = e.EventId.ToString()
        }, ct);
    }

    public async Task HandleAsync(CrmLeadReinteractedEvent e, CancellationToken ct = default)
    {
        if (e.AssignedToUserId is not { } owner) return;
        var lead = await _context.CrmLeads.AsNoTracking().FirstOrDefaultAsync(l => l.Id == e.LeadId, ct);
        if (lead is null) return;
        var model = await LeadModelAsync(lead.Id, lead.LeadCode, lead.FullName, e.ActorUserId, ct);
        var inbound = e.Channel == "ZaloOa";
        model["channel"] = e.Channel switch { "Form" => "form / quảng cáo", "ZaloOa" => "Zalo OA", _ => e.Channel };
        model["preview"] = e.Preview;
        await _notifications.PublishAsync(new NotificationRequest
        {
            // B5: khách nhắn tin đến → NTF-CRM-06; đăng ký lại qua form → NTF-CRM-13
            EventCode = inbound ? "NTF-CRM-06" : CrmNotificationCodes.LeadReinteracted, RecipientUserIds = new[] { owner }, Model = model,
            EntityType = "CrmLead", EntityId = lead.Id, CorrelationKey = e.EventId.ToString()
        }, ct);
    }

    public async Task HandleAsync(CrmOpportunityStageChangedEvent e, CancellationToken ct = default)
    {
        if (e.ActorUserId == e.AssignedToUserId) return;
        var model = new Dictionary<string, string?>
        {
            ["opportunityId"] = e.OpportunityId.ToString(),
            ["opportunityCode"] = e.OpportunityCode,
            ["fromStage"] = await StageNameAsync(e.OpportunityId, e.FromStage, ct),
            ["toStage"] = await StageNameAsync(e.OpportunityId, e.ToStage, ct),
            ["actorName"] = await UserNameAsync(e.ActorUserId, ct)
        };
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = CrmNotificationCodes.StageChanged, RecipientUserIds = new[] { e.AssignedToUserId }, Model = model,
            EntityType = "CrmOpportunity", EntityId = e.OpportunityId, CorrelationKey = e.EventId.ToString()
        }, ct);
    }

    public async Task HandleAsync(CrmStageGateOverriddenEvent e, CancellationToken ct = default)
    {
        var managers = (await _directory.GetUsersWithPermissionAsync(CrmPermissions.LeadAssign, e.LegalEntityId, e.BusinessUnitId, e.BranchId, ct))
            .Where(u => u != e.ActorUserId).ToList();
        if (managers.Count == 0) return;
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = CrmNotificationCodes.GateOverridden,
            RecipientUserIds = managers,
            Model = new Dictionary<string, string?>
            {
                ["opportunityId"] = e.OpportunityId.ToString(),
                ["opportunityCode"] = e.OpportunityCode,
                ["toStage"] = await StageNameAsync(e.OpportunityId, e.Stage, ct),
                ["reason"] = e.Reason,
                ["actorName"] = await UserNameAsync(e.ActorUserId, ct)
            },
            EntityType = "CrmOpportunity", EntityId = e.OpportunityId, CorrelationKey = e.EventId.ToString()
        }, ct);
    }

    /// <summary>NTF-CRM-14: người phụ trách các lead có điểm liên lạc này + người quản trị đồng ý trong phạm vi lead.</summary>
    public async Task HandleAsync(ConsentWithdrawn e, CancellationToken ct = default)
    {
        var cp = await _context.PrvContactPoints.AsNoTracking().FirstOrDefaultAsync(c => c.Id == e.ContactPointId, ct);
        if (cp is null) return;
        var leadIds = await _context.CrmLeadParticipants.AsNoTracking()
            .Where(p => !p.IsDeleted && (cp.ChannelType == PrvChannels.Phone ? p.PhoneE164 == cp.NormalizedValue : p.Email == cp.NormalizedValue))
            .Select(p => p.LeadId).Distinct().ToListAsync(ct);
        var leads = await _context.CrmLeads.AsNoTracking().Where(l => leadIds.Contains(l.Id) && !l.IsDeleted).ToListAsync(ct);
        var purpose = await _context.PrvConsentPurposes.AsNoTracking().Where(p => p.Code == e.PurposeCode).Select(p => p.Name).FirstOrDefaultAsync(ct);
        foreach (var lead in leads)
        {
            var recipients = new List<Guid>();
            if (lead.AssignedToUserId is { } owner) recipients.Add(owner);
            recipients.AddRange(await _directory.GetUsersWithPermissionAsync(PrivacyPermissions.Admin, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId,
                lead.ScopeBranchId, ct));
            var model = await LeadModelAsync(lead.Id, lead.LeadCode, lead.FullName, null, ct);
            model["purpose"] = purpose ?? e.PurposeCode;
            model["channel"] = e.Channel ?? "mọi kênh";
            await _notifications.PublishAsync(new NotificationRequest
            {
                EventCode = CrmNotificationCodes.ConsentWithdrawn, RecipientUserIds = recipients, Model = model,
                EntityType = "CrmLead", EntityId = lead.Id, CorrelationKey = $"{e.EventId}:{lead.Id}"
            }, ct);
        }
    }

    // ------------------------------------------------------------------ helpers

    private async Task<Dictionary<string, string?>> LeadModelAsync(Guid leadId, string code, string name, Guid? actorId, CancellationToken ct) => new()
    {
        ["leadId"] = leadId.ToString(),
        ["leadCode"] = code,
        ["leadName"] = name,
        ["actorName"] = await UserNameAsync(actorId, ct)
    };

    private async Task<string?> UserNameAsync(Guid? userId, CancellationToken ct) =>
        userId is { } id ? await _context.Users.AsNoTracking().Where(u => u.Id == id).Select(u => u.FullName).FirstOrDefaultAsync(ct) ?? "Hệ thống" : "Hệ thống";

    private async Task<string> StageNameAsync(Guid opportunityId, string stageCode, CancellationToken ct)
    {
        var versionId = await _context.CrmOpportunities.AsNoTracking().Where(o => o.Id == opportunityId).Select(o => o.PipelineVersionId).FirstOrDefaultAsync(ct);
        return await _context.CrmPipelineStages.AsNoTracking().Where(s => s.PipelineVersionId == versionId && s.StageCode == stageCode)
            .Select(s => s.Name).FirstOrDefaultAsync(ct) ?? stageCode;
    }
}
