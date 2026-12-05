using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase B — B2 (FEAT-15): SLA phản hồi lead, cảnh báo / vi phạm / thu hồi, phân bổ vòng tròn.</summary>
public class PhaseB2SlaTests : IDisposable
{
    private readonly ShdOneErpDbContext _ctx;
    private readonly User _a = new("tva", "a@shd.vn", "x", "Tư vấn A");
    private readonly User _b = new("tvb", "b@shd.vn", "x", "Tư vấn B");
    private readonly User _c = new("tvc", "c@shd.vn", "x", "Tư vấn C");
    private readonly User _manager = new("lead", "m@shd.vn", "x", "Trưởng nhóm");
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _bu = Guid.NewGuid();
    private readonly Mock<INotificationService> _ntf = new();
    private readonly Mock<IWorkflowExecutionService> _wf = new();
    private readonly Mock<IPermissionResolver> _perm = new();
    private readonly Mock<IUserScopeDirectory> _dir = new();

    public PhaseB2SlaTests()
    {
        _ctx = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"B2_{Guid.NewGuid()}").Options);
        _ctx.AddRange(_a, _b, _c, _manager);
        _ctx.SaveChanges();
        _ntf.Setup(n => n.PublishAsync(It.IsAny<NotificationRequest>(), It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _perm.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        _dir.Setup(d => d.GetUsersWithPermissionAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<Guid> { _manager.Id });
        _wf.Setup(w => w.PrepareActionAsync(It.IsAny<Guid>(), It.IsAny<ExecuteWorkflowActionRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, ExecuteWorkflowActionRequest r, CancellationToken _) => Result<WorkflowPreparedStep>.Ok(new WorkflowPreparedStep
            {
                InstanceId = id, Action = r.Action, ToState = r.Action == CrmLeadActions.Reclaim ? CrmLeadStatuses.New : CrmLeadStatuses.Assigned
            }));
    }

    public void Dispose()
    {
        _ctx.Database.EnsureDeleted();
        _ctx.Dispose();
    }

    private CrmSlaEngine Engine() => new(_ctx, new BusinessCalendarService(_ctx), new TimerService(_ctx), _ntf.Object, _dir.Object, _wf.Object, _perm.Object);

    private CrmLead NewLead(string tier = "Warm", Guid? assignee = null)
    {
        var lead = new CrmLead($"LD-{Guid.NewGuid():N}"[..12], "Nguyễn An", "0912345678", "+84912345678", null, _le, _bu, null, "Self", null, null, null, null, null,
            tier, _manager.Id);
        lead.AttachWorkflow(Guid.NewGuid());
        if (assignee is { } a)
        {
            lead.AssignTo(a, _manager.Id);
            lead.ApplyStatus(CrmLeadStatuses.Assigned, _manager.Id);
        }
        _ctx.CrmLeads.Add(lead);
        _ctx.SaveChanges();
        return lead;
    }

    private async Task<CrmLead> AssignedWithSlaAsync(string tier = "Warm")
    {
        var lead = NewLead(tier, _a.Id);
        await Engine().HandleAsync(new CrmLeadAssignedEvent { LeadId = lead.Id, AssignedToUserId = _a.Id, PriorityTier = tier });
        return lead;
    }

    private CrmAssignmentPool Pool(int wip, params User[] members)
    {
        var pool = new CrmAssignmentPool("POOL1", "Nhóm tư vấn Hàn", _bu, null, null, wip, _manager.Id);
        pool.ReplaceMembers(members.Select(m => (m.Id, true)));
        _ctx.CrmAssignmentPools.Add(pool);
        _ctx.SaveChanges();
        return pool;
    }

    [Fact]
    public void OutboxStatus_IsStoredAsText_MatchingNvarcharColumn()
    {
        // Hồi quy: cột System_OutboxMessages.Status là NVARCHAR — map enum dạng số khiến dispatcher lỗi InvalidCastException trên SQL Server.
        var prop = _ctx.Model.FindEntityType(typeof(OutboxMessage))!.FindProperty(nameof(OutboxMessage.Status))!;
        var converter = prop.GetValueConverter()!;
        converter.ProviderClrType.Should().Be(typeof(string));
        converter.ConvertToProvider(ShdOneErp.Domain.Enums.OutboxMessageStatus.Pending).Should().Be("Pending");
        converter.ConvertFromProvider("1").Should().Be(ShdOneErp.Domain.Enums.OutboxMessageStatus.Pending, "đọc được dòng cũ dạng số");
    }

    [Fact]
    public void AcceptanceB1_HotLeadFriday1755_DueSaturday0810_AndEveningLeadStartsNextMorning()
    {
        var cal = CalendarSnapshot.VietnamDefault();
        // Thứ Sáu 06/08/2027 17:55 giờ VN = 10:55 UTC; Hot 15 phút → Thứ Bảy 07/08 08:10 VN = 01:10 UTC
        BusinessCalendarMath.AddWorkingMinutes(cal, new DateTime(2027, 8, 6, 10, 55, 0, DateTimeKind.Utc), 15)
            .Should().Be(new DateTime(2027, 8, 7, 1, 10, 0, DateTimeKind.Utc));
        // Lead tạo 19:00 thứ Sáu (12:00 UTC) → bắt đầu đếm 08:00 thứ Bảy: +15 phút = 08:15 VN
        BusinessCalendarMath.AddWorkingMinutes(cal, new DateTime(2027, 8, 6, 12, 0, 0, DateTimeKind.Utc), 15)
            .Should().Be(new DateTime(2027, 8, 7, 1, 15, 0, DateTimeKind.Utc));
    }

    [Fact]
    public void WorkingMinutes_SkipNightAndSunday()
    {
        var cal = CalendarSnapshot.VietnamDefault();
        // Thứ Bảy 07/08/2027 17:30 giờ VN (10:30 UTC) + 120 phút làm việc → 30' thứ Bảy + 90' sáng thứ Hai → 09:30 thứ Hai 09/08
        var start = new DateTime(2027, 8, 7, 10, 30, 0, DateTimeKind.Utc);
        var due = BusinessCalendarMath.AddWorkingMinutes(cal, start, 120);
        due.Should().Be(new DateTime(2027, 8, 9, 2, 30, 0, DateTimeKind.Utc));
        BusinessCalendarMath.WorkingMinutesBetween(cal, start, due).Should().BeApproximately(120, 0.01);
    }

    [Fact]
    public async Task Assigned_SetsDeadlineByPolicy_AndSchedulesWarnBreachReclaim()
    {
        _ctx.CrmSlaPolicies.Add(new CrmSlaPolicy(_bu, "Hot", 30, new[] { 50, 80 }, 60, _manager.Id));
        await _ctx.SaveChangesAsync();
        var lead = await AssignedWithSlaAsync("Hot");

        var stored = _ctx.CrmLeads.AsNoTracking().Single(l => l.Id == lead.Id);
        var cal = await new BusinessCalendarService(_ctx).ResolveAsync(_le, _bu, null);
        stored.SlaDeadlineUtc.Should().BeCloseTo(BusinessCalendarMath.AddWorkingMinutes(cal, stored.AssignedAtUtc!.Value, 30), TimeSpan.FromSeconds(1));
        stored.SlaPolicyId.Should().NotBeNull("chính sách riêng của khối được ưu tiên");

        var timers = _ctx.SysTimers.AsNoTracking().Where(t => t.EntityId == lead.Id && t.Status == SysTimer.Statuses.Pending).ToList();
        timers.Count(t => t.TimerType == CrmSlaTimers.Warn).Should().Be(2);
        timers.Should().ContainSingle(t => t.TimerType == CrmSlaTimers.Breach);
        timers.Should().ContainSingle(t => t.TimerType == CrmSlaTimers.Reclaim);
    }

    [Fact]
    public async Task Contacted_CancelsSlaTimers()
    {
        var lead = await AssignedWithSlaAsync();
        await Engine().HandleAsync(new CrmLeadContactedEvent { LeadId = lead.Id });
        _ctx.SysTimers.AsNoTracking().Count(t => t.EntityId == lead.Id && t.Status == SysTimer.Statuses.Pending).Should().Be(0);
    }

    [Fact]
    public async Task Breach_RecordsViolation_AndNotifiesOwnerAndManagers()
    {
        var lead = await AssignedWithSlaAsync();
        var breach = _ctx.SysTimers.Single(t => t.EntityId == lead.Id && t.TimerType == CrmSlaTimers.Breach);

        await Engine().OnBreachAsync(breach, default);
        await _ctx.SaveChangesAsync();

        _ctx.CrmLeads.AsNoTracking().Single(l => l.Id == lead.Id).IsSlaBreached.Should().BeTrue();
        var v = _ctx.CrmSlaViolations.AsNoTracking().Single();
        v.AssignedToUserId.Should().Be(_a.Id);
        v.ReclaimedAtUtc.Should().BeNull();
        _ntf.Verify(n => n.PublishAsync(It.Is<NotificationRequest>(r => r.EventCode == CrmNotificationCodes.SlaBreached
                                                                       && r.RecipientUserIds.Contains(_a.Id) && r.RecipientUserIds.Contains(_manager.Id)),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Breach_IsNoOp_WhenLogRecordedAfterAssignment()
    {
        var lead = await AssignedWithSlaAsync();
        _ctx.CrmConsultationLogs.Add(new CrmConsultationLog(lead.Id, _a.Id, "PhoneCall", "Connected_Interested", "Đã gọi", null, null));
        await _ctx.SaveChangesAsync();
        var breach = _ctx.SysTimers.Single(t => t.EntityId == lead.Id && t.TimerType == CrmSlaTimers.Breach);

        await Engine().OnBreachAsync(breach, default);
        await _ctx.SaveChangesAsync();

        _ctx.CrmSlaViolations.Count().Should().Be(0);
        _ctx.CrmLeads.AsNoTracking().Single(l => l.Id == lead.Id).IsSlaBreached.Should().BeFalse();
    }

    [Fact]
    public async Task Reclaim_ReleasesLead_AndRoundRobinsToAnotherMember()
    {
        Pool(50, _a, _b);
        var lead = await AssignedWithSlaAsync();
        var reclaim = _ctx.SysTimers.Single(t => t.EntityId == lead.Id && t.TimerType == CrmSlaTimers.Reclaim);

        await Engine().OnReclaimAsync(reclaim, default);
        await _ctx.SaveChangesAsync();

        var stored = _ctx.CrmLeads.AsNoTracking().Single(l => l.Id == lead.Id);
        stored.AssignedToUserId.Should().Be(_b.Id, "người bị thu hồi không được nhận lại");
        stored.Status.Should().Be(CrmLeadStatuses.Assigned);
        _ctx.CrmSlaViolations.AsNoTracking().Single().ReclaimedAtUtc.Should().NotBeNull();
        _wf.Verify(w => w.PrepareActionAsync(It.IsAny<Guid>(), It.Is<ExecuteWorkflowActionRequest>(r => r.Action == CrmLeadActions.Reclaim), It.IsAny<CancellationToken>()),
            Times.Once);
    }

    [Fact]
    public async Task RoundRobin_RotatesAndRespectsWipLimit()
    {
        var pool = Pool(1, _a, _b, _c);
        NewLead("Warm", _b.Id); // B đã có 1 lead mở = đạt giới hạn

        var l1 = NewLead();
        var l2 = NewLead();
        var engine = Engine();
        await engine.HandleAsync(new CrmLeadCreatedEvent { LeadId = l1.Id });
        await engine.HandleAsync(new CrmLeadCreatedEvent { LeadId = l2.Id });

        _ctx.CrmLeads.AsNoTracking().Single(l => l.Id == l1.Id).AssignedToUserId.Should().Be(_a.Id);
        _ctx.CrmLeads.AsNoTracking().Single(l => l.Id == l2.Id).AssignedToUserId.Should().Be(_c.Id, "B đạt giới hạn WIP");
        _ctx.CrmAssignmentPools.AsNoTracking().Single(p => p.Id == pool.Id).LastAssignedUserId.Should().Be(_c.Id);

        // Tất cả đều đạt giới hạn → không giao, báo quản lý
        var l3 = NewLead();
        await engine.HandleAsync(new CrmLeadCreatedEvent { LeadId = l3.Id });
        _ctx.CrmLeads.AsNoTracking().Single(l => l.Id == l3.Id).AssignedToUserId.Should().BeNull();
        _ntf.Verify(n => n.PublishAsync(It.Is<NotificationRequest>(r => r.RecipientUserIds.Contains(_manager.Id) && r.CorrelationKey!.StartsWith("noassignee")),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task AdminService_SavePolicy_ValidatesAndUpserts()
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.IsAdmin).Returns(true);
        user.Setup(u => u.UserId).Returns(_manager.Id);
        var svc = new CrmSlaAdminService(_ctx, user.Object, _perm.Object, Mock.Of<ICrmSlaReadService>(), new BusinessCalendarService(_ctx));

        (await svc.SavePolicyAsync(new CrmSlaPolicyDto { PriorityTier = "Warm", FirstResponseMinutes = 60, WarnAtPercents = "50,x" })).ErrorCode
            .Should().Be("VALIDATION_ERROR");
        (await svc.SavePolicyAsync(new CrmSlaPolicyDto { PriorityTier = "Warm", FirstResponseMinutes = 60, WarnAtPercents = "80" })).Success.Should().BeTrue();
        (await svc.SavePolicyAsync(new CrmSlaPolicyDto { PriorityTier = "Warm", FirstResponseMinutes = 90, WarnAtPercents = "50,80" })).Success.Should().BeTrue();

        var p = _ctx.CrmSlaPolicies.AsNoTracking().Single();
        p.FirstResponseMinutes.Should().Be(90);
        p.WarnAtPercents.Should().Be("50,80");
    }
}
