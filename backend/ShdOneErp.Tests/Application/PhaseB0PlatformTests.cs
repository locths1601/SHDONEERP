using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using ShdOneErp.Infrastructure.Services.Platform;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase B — B0: lịch làm việc (FND-CAL), hẹn giờ (FND-TMR), sự kiện CRM qua outbox (AS-A-26).</summary>
public class PhaseB0PlatformTests
{
    private static readonly TimeSpan Vn = TimeSpan.FromHours(7);

    private static DateTime VnToUtc(int y, int mo, int d, int h, int mi) => new DateTime(y, mo, d, h, mi, 0, DateTimeKind.Utc) - Vn;

    private static CalendarSnapshot VnWithHolidays(params (DateOnly Day, bool Working)[] special) => new(
        "VN_TEST", CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time"),
        Enumerable.Range(1, 6).ToDictionary(d => d,
            _ => (IReadOnlyList<(TimeSpan, TimeSpan)>)new List<(TimeSpan, TimeSpan)> { (TimeSpan.FromHours(8), TimeSpan.FromHours(18)) }),
        special.ToDictionary(s => s.Day, s => s.Working));

    // ------------------------------------------------------------------ FND-CAL (BR-CRM-005 / 034)

    [Theory]
    // Thứ Sáu 04/12/2026 17:55 + 15 phút → Thứ Bảy 08:10 (tiêu chí B-1)
    [InlineData(2026, 12, 4, 17, 55, 15, 2026, 12, 5, 8, 10)]
    // Ngoài giờ 19:00 → bắt đầu 08:00 hôm sau
    [InlineData(2026, 12, 3, 19, 0, 0, 2026, 12, 4, 8, 0)]
    // Thứ Bảy 17:00 + 120 phút → Thứ Hai 09:00 (Chủ nhật nghỉ)
    [InlineData(2026, 12, 5, 17, 0, 120, 2026, 12, 7, 9, 0)]
    // Trong giờ, cùng ngày
    [InlineData(2026, 12, 3, 10, 0, 120, 2026, 12, 3, 12, 0)]
    // Kết thúc đúng 18:00
    [InlineData(2026, 12, 3, 17, 0, 60, 2026, 12, 3, 18, 0)]
    // Cold 1440 phút: T5 10:00 → T5 còn 8h, T6 10h, T7 6h → T7 14:00
    [InlineData(2026, 12, 3, 10, 0, 1440, 2026, 12, 5, 14, 0)]
    public void AddWorkingMinutes_DecisionTable(int y, int mo, int d, int h, int mi, int minutes, int ey, int emo, int ed, int eh, int emi)
    {
        var due = BusinessCalendarMath.AddWorkingMinutes(CalendarSnapshot.VietnamDefault(), VnToUtc(y, mo, d, h, mi), minutes);
        due.Should().Be(VnToUtc(ey, emo, ed, eh, emi));
    }

    [Fact]
    public void Holiday_IsSkipped_AndMakeUpWorkingDay_UsesMondayHours()
    {
        // 30/4/2027 (T6) và 1/5/2027 (T7) nghỉ; Chủ nhật 2/5/2027 làm bù
        var cal = VnWithHolidays((new DateOnly(2027, 4, 30), false), (new DateOnly(2027, 5, 1), false), (new DateOnly(2027, 5, 2), true));
        var due = BusinessCalendarMath.AddWorkingMinutes(cal, VnToUtc(2027, 4, 29, 17, 30), 60);
        due.Should().Be(VnToUtc(2027, 5, 2, 8, 30));
    }

    [Fact]
    public void WorkingMinutesBetween_CountsOnlyWorkingTime()
    {
        var cal = CalendarSnapshot.VietnamDefault();
        BusinessCalendarMath.WorkingMinutesBetween(cal, VnToUtc(2026, 12, 4, 17, 0), VnToUtc(2026, 12, 5, 9, 0)).Should().Be(120);
        BusinessCalendarMath.WorkingMinutesBetween(cal, VnToUtc(2026, 12, 6, 9, 0), VnToUtc(2026, 12, 6, 17, 0)).Should().Be(0); // Chủ nhật
    }

    [Fact]
    public void SeoulCalendar_UsesItsOwnTimeZone()
    {
        var seoul = new CalendarSnapshot("KR", CalendarSnapshot.ResolveTimeZone("Korea Standard Time"),
            Enumerable.Range(1, 5).ToDictionary(d => d,
                _ => (IReadOnlyList<(TimeSpan, TimeSpan)>)new List<(TimeSpan, TimeSpan)> { (TimeSpan.FromHours(9), TimeSpan.FromHours(18)) }),
            new Dictionary<DateOnly, bool>());
        // 08:00 giờ VN Thứ Năm = 10:00 Seoul → +60 phút = 11:00 Seoul = 02:00 UTC
        BusinessCalendarMath.AddWorkingMinutes(seoul, VnToUtc(2026, 12, 3, 8, 0), 60).Should().Be(new DateTime(2026, 12, 3, 2, 0, 0, DateTimeKind.Utc));
    }

    [Fact]
    public async Task CalendarResolution_BranchThenBusinessUnitThenDefault()
    {
        using var ctx = NewContext();
        var def = new BusinessCalendar("VN_DEFAULT", "Mặc định", "SE Asia Standard Time", null, null);
        def.ReplaceHours(Enumerable.Range(1, 6).Select(d => (d, TimeSpan.FromHours(8), TimeSpan.FromHours(18))));
        def.SetDefault(true);
        var kr = new BusinessCalendar("KR_SEOUL", "Seoul", "Korea Standard Time", null, null);
        kr.ReplaceHours(Enumerable.Range(1, 5).Select(d => (d, TimeSpan.FromHours(9), TimeSpan.FromHours(18))));
        var branch = Guid.NewGuid();
        ctx.BusinessCalendars.AddRange(def, kr);
        ctx.BusinessCalendarAssignments.Add(new BusinessCalendarAssignment(kr.Id, BusinessCalendarAssignment.ScopeTypes.Branch, branch));
        await ctx.SaveChangesAsync();

        var svc = new BusinessCalendarService(ctx);
        (await svc.ResolveAsync(Guid.NewGuid(), Guid.NewGuid(), branch)).Code.Should().Be("KR_SEOUL");
        (await svc.ResolveAsync(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid())).Code.Should().Be("VN_DEFAULT");
    }

    [Fact]
    public void ReplaceHours_RejectsOverlap()
    {
        var cal = new BusinessCalendar("X1", "X", "SE Asia Standard Time", null, null);
        var act = () => cal.ReplaceHours(new[] { (1, TimeSpan.FromHours(8), TimeSpan.FromHours(12)), (1, TimeSpan.FromHours(11), TimeSpan.FromHours(17)) });
        act.Should().Throw<ShdOneErp.Domain.Common.BusinessRuleViolationException>().Which.Code.Should().Be("CAL_OVERLAP_HOURS");
    }

    // ------------------------------------------------------------------ FND-TMR

    [Fact]
    public async Task Timer_RescheduleSameKey_CancelsPrevious_AndCancelByEntity()
    {
        using var ctx = NewContext();
        var timers = new TimerService(ctx);
        var entity = Guid.NewGuid();
        await timers.ScheduleAsync("T_A", "X", entity, DateTime.UtcNow.AddMinutes(5), null, "k1");
        await ctx.SaveChangesAsync();
        await timers.ScheduleAsync("T_A", "X", entity, DateTime.UtcNow.AddMinutes(10), null, "k1");
        await timers.ScheduleAsync("T_B", "X", entity, DateTime.UtcNow.AddMinutes(10), null, "k1");
        await ctx.SaveChangesAsync();
        ctx.SysTimers.Count(t => t.Status == SysTimer.Statuses.Pending).Should().Be(2);

        (await timers.CancelAsync(entity, new[] { "T_A" })).Should().Be(1);
        await ctx.SaveChangesAsync();
        ctx.SysTimers.Single(t => t.Status == SysTimer.Statuses.Pending).TimerType.Should().Be("T_B");
    }

    [Fact]
    public async Task TimerDispatcher_FiresDueTimers_RetriesFailures()
    {
        var dbName = $"B0_{Guid.NewGuid()}";
        var handler = new RecordingTimerHandler();
        var services = new ServiceCollection();
        services.AddScoped(_ => new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(dbName).Options));
        services.AddSingleton<ITimerHandler>(handler);
        var provider = services.BuildServiceProvider();
        using (var scope = provider.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ShdOneErpDbContext>();
            db.SysTimers.Add(new SysTimer("TEST", "X", Guid.NewGuid(), DateTime.UtcNow.AddMinutes(-1), null, "ok"));
            db.SysTimers.Add(new SysTimer("TEST", "X", Guid.NewGuid(), DateTime.UtcNow.AddMinutes(-1), "\"fail\"", "bad"));
            db.SysTimers.Add(new SysTimer("TEST", "X", Guid.NewGuid(), DateTime.UtcNow.AddHours(1), null, "future"));
            await db.SaveChangesAsync();
        }

        var fired = await TimerDispatcher.RunDueAsync(provider.GetRequiredService<IServiceScopeFactory>(), NullLogger.Instance, DateTime.UtcNow, 10, default);

        fired.Should().Be(1);
        using var check = provider.CreateScope();
        var all = check.ServiceProvider.GetRequiredService<ShdOneErpDbContext>().SysTimers.AsNoTracking().ToList();
        all.Single(t => t.CorrelationKey == "ok").Status.Should().Be(SysTimer.Statuses.Fired);
        var bad = all.Single(t => t.CorrelationKey == "bad");
        bad.Status.Should().Be(SysTimer.Statuses.Pending);
        bad.Attempts.Should().Be(1);
        bad.DueAtUtc.Should().BeAfter(DateTime.UtcNow);
        all.Single(t => t.CorrelationKey == "future").Status.Should().Be(SysTimer.Statuses.Pending);
    }

    private sealed class RecordingTimerHandler : ITimerHandler
    {
        public string TimerType => "TEST";
        public Task HandleAsync(SysTimer timer, CancellationToken ct) =>
            timer.PayloadJson == "\"fail\"" ? throw new InvalidOperationException("boom") : Task.CompletedTask;
    }

    // ------------------------------------------------------------------ sự kiện CRM qua outbox

    [Fact]
    public async Task AssigningLead_WritesCrmLeadAssignedEvent_ToOutbox()
    {
        var manager = new User("manager", "m@shd.vn", "x", "Trưởng nhóm");
        var counselor = new User("counselor", "c@shd.vn", "x", "Tư vấn viên");
        var current = new Mock<ICurrentUser>();
        current.Setup(c => c.UserId).Returns(manager.Id);
        current.Setup(c => c.Username).Returns("manager");
        using var ctx = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase($"B0Evt_{Guid.NewGuid()}").AddInterceptors(new AuditSaveChangesInterceptor(current.Object)).Options);
        var le = Guid.NewGuid();
        var bu = new BusinessUnit(le, "BU_KR", "Du học Hàn");
        ctx.AddRange(bu, manager, counselor);
        ctx.WorkflowDefinitions.Add(new WorkflowDefinition("CRM_LEAD_LIFECYCLE", "Vòng đời lead", "CrmLead", "New", @"{
            ""initialState"": ""New"",
            ""states"": [ { ""code"": ""New"", ""name"": ""Mới"", ""stateType"": 1 }, { ""code"": ""Assigned"", ""name"": ""Đã giao"", ""stateType"": 2 }, { ""code"": ""Converted"", ""name"": ""Xong"", ""stateType"": 3 } ],
            ""transitions"": [ { ""fromState"": ""New"", ""toState"": ""Assigned"", ""action"": ""ASSIGN"", ""targetStatus"": 1 },
                                { ""fromState"": ""Assigned"", ""toState"": ""Converted"", ""action"": ""CONVERT"", ""targetStatus"": 2 } ] }"));
        ctx.SaveChanges();

        var grants = new HashSet<string> { CrmPermissions.LeadCreate, CrmPermissions.LeadAssign, CrmPermissions.LeadEdit, CrmPermissions.LeadView };
        var perms = new Mock<IPermissionResolver>();
        perms.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid u, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => u == counselor.Id ? code == CrmPermissions.LeadEdit : grants.Contains(code));
        perms.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid u, string code, CancellationToken _) => grants.Contains(code));
        var codes = new Mock<ICrmLeadCodeGenerator>();
        codes.Setup(c => c.NextAsync(It.IsAny<CancellationToken>())).ReturnsAsync("LD-B0-00001");
        var read = new Mock<ICrmLeadReadService>();
        read.Setup(r => r.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync((Guid id, CancellationToken _) => new CrmLeadDetailDto { Id = id });
        var svc = new CrmLeadService(ctx, current.Object, perms.Object, new WorkflowExecutionService(ctx, current.Object, perms.Object), codes.Object, read.Object,
            new CrmDuplicateService(ctx, current.Object, perms.Object));

        var r = await svc.CreateAsync(new CreateCrmLeadRequest
        {
            FullName = "Nguyễn An", PhoneNumber = "0912345678", LegalEntityId = le, BusinessUnitId = bu.Id, PriorityTier = "Hot",
            AssignToUserId = counselor.Id
        });
        r.Success.Should().BeTrue(r.Message);

        var events = ctx.OutboxMessages.AsNoTracking().Where(m => m.EventType.EndsWith("CrmLeadAssignedEvent")).ToList();
        events.Should().ContainSingle();
        events[0].PayloadJson.Should().Contain(counselor.Id.ToString()).And.Contain("\"Source\":\"OnCreate\"").And.Contain("\"PriorityTier\":\"Hot\"");
    }

    private static ShdOneErpDbContext NewContext() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"B0_{Guid.NewGuid()}").Options);
}
