using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Common.Scheduling;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>
/// FEAT-16 (B3) — quét hằng ngày 07:30 (giờ VN), trước bản tin 08:00:
/// <list type="bullet">
/// <item>NTF-CRM-10: cơ hội mở nằm quá <c>RottingDays</c> của giai đoạn (kênh Bản tin) — một lần cho mỗi lần vào giai đoạn.</item>
/// <item>NTF-CRM-11: hạn nộp đơn của kỳ nhập học (ApplicationDeadline, không có thì ngày khai giảng) còn ≤ 14 ngày mà cơ hội chưa tới giai đoạn
/// Báo giá (<c>QUOTE</c>) — một lần cho mỗi (cơ hội, kỳ).</item>
/// </list>
/// Người nhận: người phụ trách + người có crm.lead.assign trong phạm vi cơ hội (trưởng nhóm) — đều xem được cơ hội.
/// </summary>
public class CrmOpportunityAlertJob : IDailyNotificationJob
{
    public const int IntakeWarningDays = 14;
    public const string QuoteStageCode = "QUOTE";

    private readonly IShdOneErpDbContext _context;
    private readonly INotificationService _notifications;
    private readonly IUserScopeDirectory _directory;

    public CrmOpportunityAlertJob(IShdOneErpDbContext context, INotificationService notifications, IUserScopeDirectory directory)
    {
        _context = context;
        _notifications = notifications;
        _directory = directory;
    }

    public string Code => "CRM_OPPORTUNITY_ALERTS";
    public TimeSpan LocalRunTime => new(7, 30, 0);

    public async Task<int> RunAsync(DateTime nowUtc, CancellationToken ct)
    {
        var tz = CalendarSnapshot.ResolveTimeZone(NotificationDigestService.DefaultTimeZone);
        var today = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc), tz).Date;

        var open = await _context.CrmOpportunities.AsNoTracking()
            .Where(o => !o.IsDeleted && o.StageCategory == "Open")
            .Select(o => new
            {
                o.Id, o.OpportunityCode, o.AssignedToUserId, o.OwningLegalEntityId, o.OwningBusinessUnitId, o.OwningBranchId,
                o.PipelineVersionId, o.StageCode, o.Stage, o.StageEnteredAtUtc, o.IntakeId
            }).ToListAsync(ct);
        if (open.Count == 0) return 0;

        var versionIds = open.Select(o => o.PipelineVersionId).Distinct().ToList();
        var stages = await _context.CrmPipelineStages.AsNoTracking().Where(s => versionIds.Contains(s.PipelineVersionId))
            .Select(s => new { s.PipelineVersionId, s.StageCode, s.Name, s.DisplayOrder, s.RottingDays }).ToListAsync(ct);
        var intakeIds = open.Where(o => o.IntakeId != null).Select(o => o.IntakeId!.Value).Distinct().ToList();
        var intakes = await _context.CrmIntakes.AsNoTracking().Where(i => intakeIds.Contains(i.Id))
            .Select(i => new { i.Id, i.Name, Deadline = i.ApplicationDeadline ?? i.StartDate }).ToDictionaryAsync(i => i.Id, ct);

        var managers = new Dictionary<(Guid, Guid, Guid?), IReadOnlyList<Guid>>();
        async Task<List<Guid>> RecipientsAsync(Guid owner, Guid le, Guid bu, Guid? br)
        {
            if (!managers.TryGetValue((le, bu, br), out var list))
                managers[(le, bu, br)] = list = await _directory.GetUsersWithPermissionAsync(CrmPermissions.LeadAssign, le, bu, br, ct);
            return list.Append(owner).Distinct().ToList();
        }

        var created = 0;
        foreach (var o in open)
        {
            var stage = stages.FirstOrDefault(s => s.PipelineVersionId == o.PipelineVersionId && s.StageCode == o.StageCode);
            var model = new Dictionary<string, string?>
            {
                ["opportunityId"] = o.Id.ToString(), ["opportunityCode"] = o.OpportunityCode, ["toStage"] = stage?.Name ?? o.Stage
            };

            if (stage?.RottingDays is { } rot && o.StageEnteredAtUtc is { } entered && (nowUtc - entered).TotalDays >= rot)
            {
                model["days"] = ((int)(nowUtc - entered).TotalDays).ToString();
                created += await _notifications.PublishAsync(new NotificationRequest
                {
                    EventCode = CrmNotificationCodes.Rotting,
                    RecipientUserIds = await RecipientsAsync(o.AssignedToUserId, o.OwningLegalEntityId, o.OwningBusinessUnitId, o.OwningBranchId),
                    Model = new Dictionary<string, string?>(model), EntityType = "CrmOpportunity", EntityId = o.Id,
                    CorrelationKey = $"{o.Id:N}:{o.StageCode}:{entered:yyyyMMddHHmm}"
                }, ct);
            }

            if (o.IntakeId is { } intakeId && intakes.TryGetValue(intakeId, out var intake))
            {
                var daysLeft = (intake.Deadline.Date - today).Days;
                var quote = stages.FirstOrDefault(s => s.PipelineVersionId == o.PipelineVersionId && s.StageCode == QuoteStageCode);
                if (daysLeft is >= 0 and <= IntakeWarningDays && quote is not null && stage is not null && stage.DisplayOrder < quote.DisplayOrder)
                {
                    model["days"] = daysLeft.ToString();
                    model["intakeName"] = intake.Name;
                    created += await _notifications.PublishAsync(new NotificationRequest
                    {
                        EventCode = CrmNotificationCodes.IntakeDeadline,
                        RecipientUserIds = await RecipientsAsync(o.AssignedToUserId, o.OwningLegalEntityId, o.OwningBusinessUnitId, o.OwningBranchId),
                        Model = new Dictionary<string, string?>(model), EntityType = "CrmOpportunity", EntityId = o.Id,
                        CorrelationKey = $"{o.Id:N}:{intakeId:N}"
                    }, ct);
                }
            }
        }
        return created;
    }
}
