using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.Crm;

public static class CrmSlaTimers
{
    public const string Warn = "CRM_LEAD_SLA_WARN";
    public const string Breach = "CRM_LEAD_SLA_BREACH";
    public const string Reclaim = "CRM_LEAD_RECLAIM";
    public const string FollowUp = "CRM_FOLLOWUP_REMIND";

    public static readonly IReadOnlyCollection<string> SlaTypes = new[] { Warn, Breach, Reclaim };
}

public static class CrmSlaPermissions
{
    public const string View = "crm.sla.view";
    public const string Manage = "crm.sla.manage";
}

/// <summary>Chính sách mặc định trong code (BR-CRM-004 / 006) — dùng khi DB chưa có chính sách nào.</summary>
public static class CrmSlaDefaults
{
    public static int MinutesFor(string tier) => tier switch { "Hot" => 15, "Cold" => 1440, _ => 120 };
    public static readonly IReadOnlyList<int> WarnPercents = new[] { 50, 80 };
    public const int ReclaimAfterMinutes = 120;
}

public sealed record CrmSlaTimerPayload(Guid AssigneeId, DateTime AssignedAtUtc, int Percent);

/// <summary>
/// FEAT-15 (B2): SLA phản hồi lead theo lịch làm việc, cảnh báo, vi phạm, thu hồi, phân bổ vòng tròn.
/// Chạy từ outbox (CrmLeadAssigned / Contacted / Created) và hẹn giờ (Sys_Timers) dưới danh tính hệ thống (AS-B-14).
/// Mọi hẹn giờ kiểm tra lại trạng thái khi đến hạn: lead còn Assigned, cùng người + cùng lần giao, chưa có nhật ký kể từ lần giao.
/// </summary>
public class CrmSlaEngine :
    IEventHandler<CrmLeadAssignedEvent>,
    IEventHandler<CrmLeadContactedEvent>,
    IEventHandler<CrmLeadCreatedEvent>
{
    private readonly IShdOneErpDbContext _context;
    private readonly IBusinessCalendarService _calendars;
    private readonly ITimerService _timers;
    private readonly INotificationService _notifications;
    private readonly IUserScopeDirectory _directory;
    private readonly IWorkflowExecutionService _workflow;
    private readonly IPermissionResolver _permissions;

    public CrmSlaEngine(IShdOneErpDbContext context, IBusinessCalendarService calendars, ITimerService timers, INotificationService notifications,
        IUserScopeDirectory directory, IWorkflowExecutionService workflow, IPermissionResolver permissions)
    {
        _context = context;
        _calendars = calendars;
        _timers = timers;
        _notifications = notifications;
        _directory = directory;
        _workflow = workflow;
        _permissions = permissions;
    }

    // =================================================================== sự kiện

    public async Task HandleAsync(CrmLeadAssignedEvent e, CancellationToken ct = default)
    {
        var lead = await _context.CrmLeads.FirstOrDefaultAsync(l => l.Id == e.LeadId && !l.IsDeleted, ct);
        if (lead is null || lead.AssignedToUserId != e.AssignedToUserId || lead.Status != CrmLeadStatuses.Assigned) return;
        await StartSlaAsync(lead, ct);
        await _context.SaveChangesAsync(ct);
    }

    public async Task HandleAsync(CrmLeadContactedEvent e, CancellationToken ct = default)
    {
        await _timers.CancelAsync(e.LeadId, CrmSlaTimers.SlaTypes, ct);
        await _context.SaveChangesAsync(ct);
    }

    /// <summary>Lead mới chưa giao → phân bổ vòng tròn nếu khối có nhóm phân bổ.</summary>
    public async Task HandleAsync(CrmLeadCreatedEvent e, CancellationToken ct = default)
    {
        if (e.AssignedToUserId is not null) return;
        var lead = await _context.CrmLeads.FirstOrDefaultAsync(l => l.Id == e.LeadId && !l.IsDeleted, ct);
        if (lead is null || lead.AssignedToUserId is not null || lead.Status != CrmLeadStatuses.New) return;
        await TryAutoAssignAsync(lead, excludeUserId: null, ct);
        await _context.SaveChangesAsync(ct);
    }

    /// <summary>Tính hạn + đặt hẹn giờ cho lần giao hiện tại (không lưu).</summary>
    public async Task StartSlaAsync(CrmLead lead, CancellationToken ct)
    {
        var assignedAt = lead.AssignedAtUtc ?? DateTime.UtcNow;
        var policy = await ResolvePolicyAsync(lead.ScopeBusinessUnitId, lead.PriorityTier, ct);
        var cal = await _calendars.ResolveAsync(lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct);
        var minutes = policy?.FirstResponseMinutes ?? CrmSlaDefaults.MinutesFor(lead.PriorityTier);
        var deadline = BusinessCalendarMath.AddWorkingMinutes(cal, assignedAt, minutes);
        lead.SetSla(deadline, policy?.Id);

        await _timers.CancelAsync(lead.Id, CrmSlaTimers.SlaTypes, ct);
        var assignee = lead.AssignedToUserId!.Value;
        var keyBase = assignedAt.ToString("O");
        foreach (var p in policy?.WarnPercents ?? CrmSlaDefaults.WarnPercents)
            await _timers.ScheduleAsync(CrmSlaTimers.Warn, "CrmLead", lead.Id, BusinessCalendarMath.AddWorkingMinutes(cal, assignedAt, minutes * p / 100.0),
                new CrmSlaTimerPayload(assignee, assignedAt, p), $"{keyBase}:{p}", ct);
        await _timers.ScheduleAsync(CrmSlaTimers.Breach, "CrmLead", lead.Id, deadline, new CrmSlaTimerPayload(assignee, assignedAt, 100), keyBase, ct);
        var reclaimAfter = policy is null ? CrmSlaDefaults.ReclaimAfterMinutes : policy.ReclaimAfterMinutes;
        if (reclaimAfter is { } ra)
            await _timers.ScheduleAsync(CrmSlaTimers.Reclaim, "CrmLead", lead.Id, BusinessCalendarMath.AddWorkingMinutes(cal, deadline, ra),
                new CrmSlaTimerPayload(assignee, assignedAt, 100), keyBase, ct);
    }

    // =================================================================== hẹn giờ

    public async Task OnWarnAsync(SysTimer timer, CancellationToken ct)
    {
        var (lead, payload) = await LoadValidAsync(timer, ct);
        if (lead is null || payload is null) return;
        var cal = await _calendars.ResolveAsync(lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct);
        var remaining = BusinessCalendarMath.WorkingMinutesBetween(cal, DateTime.UtcNow, lead.SlaDeadlineUtc!.Value);
        var model = Model(lead, cal);
        model["remaining"] = FormatMinutes(remaining);
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = CrmNotificationCodes.SlaWarning, RecipientUserIds = new[] { payload.AssigneeId }, Model = model,
            EntityType = "CrmLead", EntityId = lead.Id, CorrelationKey = timer.Id.ToString()
        }, ct);

        if (lead.PriorityTier == "Hot" && payload.Percent >= 50)
        {
            model["slaText"] = $"Chưa liên hệ sau {payload.Percent}% thời hạn — còn {FormatMinutes(remaining)}.";
            await _notifications.PublishAsync(new NotificationRequest
            {
                EventCode = CrmNotificationCodes.HotLeadAssigned, RecipientUserIds = await ManagersAsync(lead, payload.AssigneeId, ct), Model = model,
                EntityType = "CrmLead", EntityId = lead.Id, CorrelationKey = timer.Id.ToString()
            }, ct);
        }
    }

    public async Task OnBreachAsync(SysTimer timer, CancellationToken ct)
    {
        var (lead, payload) = await LoadValidAsync(timer, ct);
        if (lead is null || payload is null) return;
        lead.MarkSlaBreached();
        _context.CrmSlaViolations.Add(new CrmSlaViolation(lead.Id, payload.AssigneeId, payload.AssignedAtUtc, lead.SlaDeadlineUtc!.Value, lead.SlaPolicyId,
            lead.PriorityTier, lead.ScopeBusinessUnitId));
        var cal = await _calendars.ResolveAsync(lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct);
        var model = Model(lead, cal);
        model["detail"] = $"đã quá hạn phản hồi ({model["dueText"]}) mà chưa có nhật ký tư vấn.";
        var recipients = new List<Guid> { payload.AssigneeId };
        recipients.AddRange(await ManagersAsync(lead, payload.AssigneeId, ct));
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = CrmNotificationCodes.SlaBreached, RecipientUserIds = recipients, Model = model,
            EntityType = "CrmLead", EntityId = lead.Id, CorrelationKey = timer.Id.ToString(),
            Escalation = new NotificationEscalationScope(CrmPermissions.LeadAssign, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, null)
        }, ct);
    }

    public async Task OnReclaimAsync(SysTimer timer, CancellationToken ct)
    {
        var (lead, payload) = await LoadValidAsync(timer, ct);
        if (lead is null || payload is null || lead.WfInstanceId is not { } wf) return;
        var cal = await _calendars.ResolveAsync(lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct);
        var deadline = lead.SlaDeadlineUtc!.Value;
        var overdue = (int)Math.Round(BusinessCalendarMath.WorkingMinutesBetween(cal, deadline, DateTime.UtcNow));

        var step = await _workflow.PrepareActionAsync(wf, new ExecuteWorkflowActionRequest
        {
            Action = CrmLeadActions.Reclaim,
            Comments = $"Tự thu hồi: quá hạn phản hồi SLA {overdue} phút làm việc (BR-CRM-006)."
        }, ct);
        if (!step.Success) throw new InvalidOperationException($"Không thu hồi được lead {lead.LeadCode}: {step.Message}");

        var violation = await _context.CrmSlaViolations
                            .Where(v => v.LeadId == lead.Id && v.AssignedAtUtc == payload.AssignedAtUtc).OrderByDescending(v => v.BreachedAtUtc).FirstOrDefaultAsync(ct)
                        ?? _context.CrmSlaViolations.Local.FirstOrDefault(v => v.LeadId == lead.Id && v.AssignedAtUtc == payload.AssignedAtUtc);
        if (violation is null)
        {
            violation = new CrmSlaViolation(lead.Id, payload.AssigneeId, payload.AssignedAtUtc, deadline, lead.SlaPolicyId, lead.PriorityTier, lead.ScopeBusinessUnitId);
            _context.CrmSlaViolations.Add(violation);
        }
        violation.MarkReclaimed(overdue);

        var dueText = FormatLocal(deadline, cal);
        lead.ApplyStatus(step.Data!.ToState, null);
        lead.ReleaseAssignment(null);
        await _timers.CancelAsync(lead.Id, CrmSlaTimers.SlaTypes, ct);
        lead.AddDomainEvent(new CrmLeadReclaimedEvent
        {
            LeadId = lead.Id, LeadCode = lead.LeadCode, FromUserId = payload.AssigneeId, MinutesOverdue = overdue, ViolationId = violation.Id,
            LegalEntityId = lead.ScopeLegalEntityId, BusinessUnitId = lead.ScopeBusinessUnitId, BranchId = lead.ScopeBranchId
        });

        var newOwner = await TryAutoAssignAsync(lead, excludeUserId: payload.AssigneeId, ct);
        var newOwnerName = newOwner is { } no ? await _context.Users.AsNoTracking().Where(u => u.Id == no).Select(u => u.FullName).FirstOrDefaultAsync(ct) : null;

        var model = Model(lead, cal);
        model["dueText"] = dueText;
        model["detail"] = newOwnerName is null
            ? $"đã bị thu hồi sau {overdue} phút quá hạn; lead nằm ở danh sách Chưa giao."
            : $"đã bị thu hồi sau {overdue} phút quá hạn và giao cho {newOwnerName}.";
        var recipients = new List<Guid> { payload.AssigneeId };
        recipients.AddRange(await ManagersAsync(lead, payload.AssigneeId, ct));
        if (newOwner is { } n) recipients.Add(n);
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = CrmNotificationCodes.SlaBreached, RecipientUserIds = recipients, Model = model,
            EntityType = "CrmLead", EntityId = lead.Id, CorrelationKey = $"reclaim:{timer.Id}"
        }, ct);
    }

    public async Task OnFollowUpAsync(SysTimer timer, CancellationToken ct)
    {
        var log = await _context.CrmConsultationLogs.AsNoTracking().FirstOrDefaultAsync(c => c.Id == timer.EntityId && !c.IsDeleted, ct);
        if (log?.FollowUpDateUtc is not { } due) return;
        var lead = await _context.CrmLeads.AsNoTracking().FirstOrDefaultAsync(l => l.Id == log.LeadId && !l.IsDeleted, ct);
        if (lead is null || lead.Status is CrmLeadStatuses.Lost or CrmLeadStatuses.Disqualified) return;
        // Đã có nhật ký mới sau khi hẹn → không nhắc
        if (await _context.CrmConsultationLogs.AnyAsync(c => c.LeadId == lead.Id && !c.IsDeleted && c.CreatedAtUtc > log.CreatedAtUtc, ct)) return;
        var cal = await _calendars.ResolveAsync(lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct);
        var model = Model(lead, cal);
        model["dueText"] = FormatLocal(due, cal);
        model["note"] = log.Notes.Length > 120 ? log.Notes[..120] + "…" : log.Notes;
        var recipient = lead.AssignedToUserId ?? log.CounselorUserId;
        await _notifications.PublishAsync(new NotificationRequest
        {
            EventCode = CrmNotificationCodes.FollowUpReminder, RecipientUserIds = new[] { recipient }, Model = model,
            EntityType = "CrmLead", EntityId = lead.Id, CorrelationKey = timer.Id.ToString()
        }, ct);
    }

    // =================================================================== phân bổ vòng tròn

    /// <summary>Giao lead theo nhóm phân bổ (không lưu). Trả người nhận hoặc null.</summary>
    public async Task<Guid?> TryAutoAssignAsync(CrmLead lead, Guid? excludeUserId, CancellationToken ct)
    {
        if (lead.WfInstanceId is not { } wf) return null;
        var pools = await _context.CrmAssignmentPools.Include(p => p.Members)
            .Where(p => p.IsActive && p.BusinessUnitId == lead.ScopeBusinessUnitId).ToListAsync(ct);
        var pool = pools.Where(p => (p.BranchId == null || p.BranchId == lead.ScopeBranchId) && (p.ProgramId == null || p.ProgramId == lead.ProgramId))
            .OrderByDescending(p => (p.BranchId != null ? 2 : 0) + (p.ProgramId != null ? 1 : 0)).FirstOrDefault();
        if (pool is null) return null;

        var memberIds = pool.Members.Where(m => m.IsActive).Select(m => m.UserId).ToList();
        var openStatuses = new List<string> { CrmLeadStatuses.Assigned, CrmLeadStatuses.Contacted, CrmLeadStatuses.Qualified };
        var wip = await _context.CrmLeads.AsNoTracking()
            .Where(l => l.AssignedToUserId != null && memberIds.Contains(l.AssignedToUserId.Value) && openStatuses.Contains(l.Status) && !l.IsDeleted)
            .GroupBy(l => l.AssignedToUserId!.Value).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        var activeUsers = await _context.Users.AsNoTracking().Where(u => memberIds.Contains(u.Id) && u.IsActive).Select(u => u.Id).ToListAsync(ct);
        var eligible = new HashSet<Guid>();
        foreach (var uid in activeUsers)
        {
            if (uid == excludeUserId || wip.GetValueOrDefault(uid) >= pool.WipLimit) continue;
            if (await _permissions.HasPermissionAsync(uid, CrmPermissions.LeadOwn, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct)
                || await _permissions.HasPermissionAsync(uid, CrmPermissions.LeadEdit, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct))
                eligible.Add(uid);
        }
        var chosen = pool.NextMember(eligible.Contains);
        if (chosen is null)
        {
            var model = Model(lead, null);
            model["detail"] = "không có thành viên nào của nhóm phân bổ đủ điều kiện (đạt giới hạn lead hoặc ngừng hoạt động) — cần giao tay.";
            await _notifications.PublishAsync(new NotificationRequest
            {
                EventCode = CrmNotificationCodes.SlaBreached, RecipientUserIds = await ManagersAsync(lead, null, ct), Model = model,
                EntityType = "CrmLead", EntityId = lead.Id, CorrelationKey = $"noassignee:{lead.Id}:{DateTime.UtcNow:yyyyMMddHH}"
            }, ct);
            return null;
        }

        var step = await _workflow.PrepareActionAsync(wf, new ExecuteWorkflowActionRequest
        {
            Action = CrmLeadActions.Assign, Comments = $"Phân bổ vòng tròn — nhóm {pool.Name}"
        }, ct);
        if (!step.Success) return null;
        lead.ApplyStatus(step.Data!.ToState, null);
        lead.AssignTo(chosen.Value, null);
        pool.RecordAssigned(chosen.Value);
        lead.AddDomainEvent(new CrmLeadAssignedEvent
        {
            LeadId = lead.Id, LeadCode = lead.LeadCode, AssignedToUserId = chosen.Value, AssignedAtUtc = lead.AssignedAtUtc ?? DateTime.UtcNow,
            PriorityTier = lead.PriorityTier, Source = "RoundRobin", LegalEntityId = lead.ScopeLegalEntityId, BusinessUnitId = lead.ScopeBusinessUnitId,
            BranchId = lead.ScopeBranchId
        });
        return chosen;
    }

    // =================================================================== helpers

    public async Task<CrmSlaPolicy?> ResolvePolicyAsync(Guid businessUnitId, string tier, CancellationToken ct)
    {
        var candidates = await _context.CrmSlaPolicies.AsNoTracking()
            .Where(p => p.IsActive && p.PriorityTier == tier && (p.BusinessUnitId == businessUnitId || p.BusinessUnitId == null)).ToListAsync(ct);
        return candidates.FirstOrDefault(p => p.BusinessUnitId == businessUnitId) ?? candidates.FirstOrDefault(p => p.BusinessUnitId == null);
    }

    private async Task<(CrmLead? Lead, CrmSlaTimerPayload? Payload)> LoadValidAsync(SysTimer timer, CancellationToken ct)
    {
        var payload = timer.PayloadJson is null ? null : JsonSerializer.Deserialize<CrmSlaTimerPayload>(timer.PayloadJson);
        if (payload is null) return (null, null);
        var lead = await _context.CrmLeads.FirstOrDefaultAsync(l => l.Id == timer.EntityId && !l.IsDeleted && l.MergedIntoLeadId == null, ct);
        if (lead is null || lead.Status != CrmLeadStatuses.Assigned || lead.AssignedToUserId != payload.AssigneeId || lead.SlaDeadlineUtc is null
            || lead.AssignedAtUtc is not { } at || Math.Abs((at - payload.AssignedAtUtc).TotalSeconds) > 1)
            return (null, null);
        var contacted = await _context.CrmConsultationLogs.AnyAsync(c => c.LeadId == lead.Id && !c.IsDeleted && c.Channel != CrmConsultationLog.NoteChannel
                                                                     && c.CreatedAtUtc >= at, ct);
        return contacted ? (null, null) : (lead, payload);
    }

    private async Task<List<Guid>> ManagersAsync(CrmLead lead, Guid? exclude, CancellationToken ct) =>
        (await _directory.GetUsersWithPermissionAsync(CrmPermissions.LeadAssign, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct))
        .Where(u => u != exclude).ToList();

    private static Dictionary<string, string?> Model(CrmLead lead, CalendarSnapshot? cal) => new()
    {
        ["leadId"] = lead.Id.ToString(),
        ["leadCode"] = lead.LeadCode,
        ["leadName"] = lead.FullName,
        ["dueText"] = lead.SlaDeadlineUtc is { } d && cal is not null ? FormatLocal(d, cal) : null,
        ["slaText"] = null
    };

    public static string FormatLocal(DateTime utc, CalendarSnapshot cal) =>
        TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), cal.TimeZone).ToString("HH:mm dd/MM/yyyy");

    public static string FormatMinutes(double minutes)
    {
        var m = (int)Math.Max(0, Math.Round(minutes));
        if (m < 60) return $"{m} phút";
        var h = m / 60;
        var r = m % 60;
        return r == 0 ? $"{h} giờ" : $"{h} giờ {r} phút";
    }
}

/// <summary>Bộ chuyển hẹn giờ → engine (mỗi loại một handler).</summary>
public sealed class CrmSlaWarnTimerHandler : ITimerHandler
{
    private readonly CrmSlaEngine _engine;
    public CrmSlaWarnTimerHandler(CrmSlaEngine engine) => _engine = engine;
    public string TimerType => CrmSlaTimers.Warn;
    public Task HandleAsync(SysTimer timer, CancellationToken ct) => _engine.OnWarnAsync(timer, ct);
}

public sealed class CrmSlaBreachTimerHandler : ITimerHandler
{
    private readonly CrmSlaEngine _engine;
    public CrmSlaBreachTimerHandler(CrmSlaEngine engine) => _engine = engine;
    public string TimerType => CrmSlaTimers.Breach;
    public Task HandleAsync(SysTimer timer, CancellationToken ct) => _engine.OnBreachAsync(timer, ct);
}

public sealed class CrmSlaReclaimTimerHandler : ITimerHandler
{
    private readonly CrmSlaEngine _engine;
    public CrmSlaReclaimTimerHandler(CrmSlaEngine engine) => _engine = engine;
    public string TimerType => CrmSlaTimers.Reclaim;
    public Task HandleAsync(SysTimer timer, CancellationToken ct) => _engine.OnReclaimAsync(timer, ct);
}

public sealed class CrmFollowUpTimerHandler : ITimerHandler
{
    private readonly CrmSlaEngine _engine;
    public CrmFollowUpTimerHandler(CrmSlaEngine engine) => _engine = engine;
    public string TimerType => CrmSlaTimers.FollowUp;
    public Task HandleAsync(SysTimer timer, CancellationToken ct) => _engine.OnFollowUpAsync(timer, ct);
}
