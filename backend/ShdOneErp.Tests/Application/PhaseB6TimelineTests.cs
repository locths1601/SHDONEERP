using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase B — B6 (FEAT-27): dòng thời gian (che PII, phân trang con trỏ) + nhật ký "Ghi chú" không dừng SLA.</summary>
public class PhaseB6TimelineTests
{
    private static readonly CrmTimelineScopeRow Scope = new()
    {
        LeadId = Guid.NewGuid(), AssignedToUserId = Guid.NewGuid(), LegalEntityId = Guid.NewGuid(), BusinessUnitId = Guid.NewGuid()
    };

    private static CrmTimelineService Service(IReadOnlyList<CrmTimelineItemDto> rows, Guid userId, bool pii)
    {
        var read = new Mock<ICrmTimelineReadService>();
        read.Setup(r => r.GetAsync(It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<string?>(), It.IsAny<DateTime?>(), It.IsAny<int>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid? _, Guid? _, string? _, DateTime? _, int take, CancellationToken _) =>
                ((CrmTimelineScopeRow, IReadOnlyList<CrmTimelineItemDto>)?)(Scope, rows.Take(take).ToList()));
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(userId);
        var perm = new Mock<IPermissionResolver>();
        perm.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), CrmPermissions.PiiView, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(pii);
        return new CrmTimelineService(read.Object, user.Object, perm.Object);
    }

    private static List<CrmTimelineItemDto> Rows() => Enumerable.Range(0, 5).Select(i => new CrmTimelineItemDto
    {
        Type = i % 2 == 0 ? CrmTimelineTypes.MessageOut : CrmTimelineTypes.Call, OccurredAtUtc = DateTime.UtcNow.AddMinutes(-i), Title = $"#{i}",
        Detail = "Chào anh Bình, học phí là 120 triệu", Address = i % 2 == 0 ? "+84912345678" : null
    }).ToList();

    [Fact]
    public async Task NonOwnerWithoutPii_SeesMaskedAddressAndMessageBody_ButCallNotesStay()
    {
        var page = (await Service(Rows(), Guid.NewGuid(), pii: false).GetAsync(new CrmTimelineQuery { LeadId = Scope.LeadId, PageSize = 10 })).Data!;
        page.PiiMasked.Should().BeTrue();
        var msg = page.Items.First(i => i.Type == CrmTimelineTypes.MessageOut);
        msg.Address.Should().Be("••••••••5678");
        msg.Detail.Should().StartWith("Nội dung đã ẩn");
        page.Items.First(i => i.Type == CrmTimelineTypes.Call).Detail.Should().Be("Chào anh Bình, học phí là 120 triệu");
    }

    [Fact]
    public async Task Owner_SeesEverything_AndCursorPaging()
    {
        var page = (await Service(Rows(), Scope.AssignedToUserId!.Value, pii: false).GetAsync(new CrmTimelineQuery { LeadId = Scope.LeadId, PageSize = 3 })).Data!;
        page.PiiMasked.Should().BeFalse();
        page.Items.Should().HaveCount(3);
        page.HasMore.Should().BeTrue();
        page.NextBefore.Should().Be(page.Items[^1].OccurredAtUtc);
        page.Items[0].Address.Should().Be("+84912345678");
    }

    [Fact]
    public void Page_TiedTimestampsAtBoundary_MoveToNextPage()
    {
        var t0 = new DateTime(2026, 12, 1, 10, 0, 0, DateTimeKind.Utc);
        var rows = new[] { t0, t0.AddMinutes(-1), t0.AddMinutes(-2), t0.AddMinutes(-2) }
            .Select((t, i) => new CrmTimelineItemDto { OccurredAtUtc = t, Title = $"#{i}" }).ToList();
        var (items, hasMore, next) = CrmTimelineService.Page(rows, 3);
        items.Select(i => i.Title).Should().Equal("#0", "#1");
        hasMore.Should().BeTrue();
        next.Should().Be(t0.AddMinutes(-2).AddTicks(1), "trang sau (< con trỏ) lấy đủ 2 mục trùng thời điểm");
    }

    [Fact]
    public async Task UnknownTypesAreIgnored_AndMissingTargetFails()
    {
        var svc = Service(Rows(), Guid.NewGuid(), true);
        (await svc.GetAsync(new CrmTimelineQuery())).ErrorCode.Should().Be("VALIDATION_ERROR");
        (await svc.GetAsync(new CrmTimelineQuery { LeadId = Scope.LeadId, Types = "Call,Hack;DROP" })).Success.Should().BeTrue();
    }

    [Fact]
    public void NoteLog_IsNotAContact_AndForcesNoteOutcome()
    {
        var note = new CrmConsultationLog(Guid.NewGuid(), Guid.NewGuid(), CrmConsultationLog.NoteChannel, "Connected_Interested", "Hẹn gọi lại sau Tết",
            DateTime.UtcNow.AddDays(3), null);
        note.IsNote.Should().BeTrue();
        note.IsConnected.Should().BeFalse();
        note.CallOutcome.Should().Be(CrmConsultationLog.NoteOutcome);
        FluentActions.Invoking(() => new CrmConsultationLog(Guid.NewGuid(), Guid.NewGuid(), "Fax", "NoAnswer", "x", null, null))
            .Should().Throw<BusinessRuleViolationException>();
    }

    [Fact]
    public async Task NoteLog_DoesNotStopSlaBreach()
    {
        var ctx = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"B6_{Guid.NewGuid()}").Options);
        var owner = new User("tv", "tv@shd.vn", "x", "Tư vấn A");
        ctx.Add(owner);
        var lead = new CrmLead("LD-1", "An", "0912345678", "+84912345678", null, Guid.NewGuid(), Guid.NewGuid(), null, "Self", null, null, null, null, null,
            "Warm", owner.Id);
        lead.AttachWorkflow(Guid.NewGuid());
        lead.AssignTo(owner.Id, owner.Id);
        lead.ApplyStatus(CrmLeadStatuses.Assigned, owner.Id);
        ctx.CrmLeads.Add(lead);
        await ctx.SaveChangesAsync();

        var ntf = new Mock<INotificationService>();
        var dir = new Mock<IUserScopeDirectory>();
        dir.Setup(d => d.GetUsersWithPermissionAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<Guid>());
        var engine = new CrmSlaEngine(ctx, new BusinessCalendarService(ctx), new TimerService(ctx), ntf.Object, dir.Object,
            Mock.Of<IWorkflowExecutionService>(), Mock.Of<IPermissionResolver>());
        await engine.HandleAsync(new CrmLeadAssignedEvent { LeadId = lead.Id, AssignedToUserId = owner.Id });
        ctx.CrmConsultationLogs.Add(new CrmConsultationLog(lead.Id, owner.Id, CrmConsultationLog.NoteChannel, "", "Ghi chú nội bộ", null, null));
        await ctx.SaveChangesAsync();

        await engine.OnBreachAsync(ctx.SysTimers.Single(t => t.TimerType == CrmSlaTimers.Breach), default);
        await ctx.SaveChangesAsync();
        ctx.CrmSlaViolations.Count().Should().Be(1, "ghi chú không phải liên hệ khách — SLA vẫn tính");
    }
}
