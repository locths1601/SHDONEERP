using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T20 — đơn được duyệt / đơn đã duyệt bị hủy → xếp hàng một lần tính lại hệ thống (trigger RequestApproved) cho đúng nhân viên và
/// khoảng ngày của đơn; lần chạy không có người yêu cầu nên worker chạy dưới tài khoản dịch vụ (T17, A19). Xử lý lại CÙNG một sự kiện
/// (outbox thử lại) không tạo lần chạy thứ hai.
/// </summary>
public class TaTimecardRequestRecalculationHandlerTests
{
    private readonly Guid _employee = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private static readonly DateOnly From = new(2099, 3, 2);

    private static ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static TaTimecardRequestRecalculationHandler Handler(ShdOneErpDbContext c)
    {
        var nobody = new Mock<ICurrentUser>();   // hàm xử lý outbox không có người đăng nhập
        return new TaTimecardRequestRecalculationHandler(
            new TaCalcRunService(c, nobody.Object, Mock.Of<IPermissionResolver>(), Mock.Of<ITaCalcRunReadService>()));
    }

    private TaRequestApprovedEvent Approved(DateOnly from, DateOnly to, string type = "Leave")
        => new(type, Guid.NewGuid(), _employee, _le, from, to, Guid.NewGuid());

    private static List<Guid>? EmployeeIdsOf(TaCalcRun run)
        => System.Text.Json.JsonDocument.Parse(run.ParametersJson!).RootElement.GetProperty("employeeIds").EnumerateArray().Select(e => e.GetGuid()).ToList();

    [Fact]
    public async Task ApprovedRequest_QueuesOneSystemRun_ForTheEmployeeAndTheRequestDates()
    {
        await using var c = CreateContext();

        await Handler(c).HandleAsync(Approved(From, From.AddDays(2)));

        var run = c.TaCalcRuns.Should().ContainSingle().Subject;
        run.Trigger.Should().Be(TaCalcTriggers.RequestApproved);
        run.Status.Should().Be(TaCalcRunStatuses.Queued);
        run.LegalEntityId.Should().Be(_le);
        (run.FromDate, run.ToDate).Should().Be((From, From.AddDays(2)));
        run.RequestedByUserId.Should().BeNull("lần chạy hệ thống: worker xử lý dưới tài khoản dịch vụ tính công (T17)");
        EmployeeIdsOf(run).Should().Equal(_employee);
    }

    [Fact]
    public async Task CancellingAnApprovedRequest_QueuesARecalculationToo()
    {
        await using var c = CreateContext();
        var cancelled = new TaRequestCancelledAfterApprovalEvent("Leave", Guid.NewGuid(), _employee, _le, From, From, Guid.NewGuid());

        await Handler(c).HandleAsync(cancelled);

        var run = c.TaCalcRuns.Should().ContainSingle().Subject;
        (run.Trigger, run.FromDate, run.ToDate).Should().Be((TaCalcTriggers.RequestApproved, From, From));
        EmployeeIdsOf(run).Should().Equal(_employee);
    }

    [Fact]
    public async Task ReprocessingTheSameEvent_CreatesNoSecondRun()
    {
        await using var c = CreateContext();
        var approved = Approved(From, From);

        await Handler(c).HandleAsync(approved);
        c.ChangeTracker.Clear();
        await Handler(c).HandleAsync(approved);                      // outbox thử lại sau lỗi
        // Bản sao của sự kiện đọc lại từ outbox (cùng EventId trong payload) cũng vậy.
        var replayed = System.Text.Json.JsonSerializer.Deserialize<TaRequestApprovedEvent>(System.Text.Json.JsonSerializer.Serialize(approved))!;
        await Handler(c).HandleAsync(replayed);

        c.TaCalcRuns.Should().ContainSingle();
    }

    [Fact]
    public async Task TwoDifferentEvents_QueueTwoRuns()
    {
        await using var c = CreateContext();

        await Handler(c).HandleAsync(Approved(From, From));
        await Handler(c).HandleAsync(new TaRequestCancelledAfterApprovalEvent("Leave", Guid.NewGuid(), _employee, _le, From, From, Guid.NewGuid()));

        c.TaCalcRuns.Should().HaveCount(2);
    }

    [Fact]
    public async Task ARequestLongerThanOneEngineCall_IsSplitIntoRunsOfAtMost62Days_AndReprocessingStillAddsNone()
    {
        await using var c = CreateContext();
        var to = From.AddDays(149);                                  // 150 ngày, vd. nghỉ thai sản
        var approved = Approved(From, to, type: "Leave");

        await Handler(c).HandleAsync(approved);
        c.ChangeTracker.Clear();
        await Handler(c).HandleAsync(approved);

        var runs = c.TaCalcRuns.OrderBy(r => r.FromDate).ToList();
        runs.Select(r => (r.FromDate, r.ToDate)).Should().Equal(
            (From, From.AddDays(61)), (From.AddDays(62), From.AddDays(123)), (From.AddDays(124), to));
        runs.Should().OnlyContain(r => r.ToDate.DayNumber - r.FromDate.DayNumber + 1 <= TaCalcRunService.MaxDays);
    }

    [Fact]
    public async Task EveryRequestType_TriggersTheRecalculation()
    {
        await using var c = CreateContext();

        foreach (var type in new[] { "Leave", "Mission", "Ot", "LateEarly", "Explanation" })
            await Handler(c).HandleAsync(Approved(From, From, type));

        c.TaCalcRuns.Should().HaveCount(5);
    }

    [Fact]
    public void AddInfrastructure_SubscribesTheHandler_ToBothRequestDecisionEvents()
    {
        var services = new ServiceCollection().AddInfrastructure(new ConfigurationBuilder().Build());

        services.Should().ContainSingle(d => d.ServiceType == typeof(IEventHandler<TaRequestApprovedEvent>));
        services.Should().ContainSingle(d => d.ServiceType == typeof(IEventHandler<TaRequestCancelledAfterApprovalEvent>));
        services.Should().ContainSingle(d => d.ServiceType == typeof(TaTimecardRequestRecalculationHandler))
            .Which.Lifetime.Should().Be(ServiceLifetime.Scoped);
    }
}
