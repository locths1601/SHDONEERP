using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T17 — HR xếp hàng tính lại nền và xem danh sách lần chạy: quyền theo pháp nhân Ở TẦNG SERVICE (độc lập với policy của endpoint),
/// kiểm tra phạm vi, trả về ngay một lần chạy Queued mà không gọi engine. Lần chạy hệ thống không có người yêu cầu.
/// </summary>
public class TaCalcRunServiceTests
{
    private const string Manage = "ta.timecard.manage";
    private const string View = "ta.timecard.view";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaCalcRunReadService> _read = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private static readonly DateTime D0 = new(2099, 3, 1);

    public TaCalcRunServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _read.Setup(r => r.GetPagedAsync(It.IsAny<TaCalcRunQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<TaCalcRunListItemDto>(Array.Empty<TaCalcRunListItemDto>(), 1, 25, 0));
    }

    private void Grant(string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(_userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private static ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaCalcRunService Service(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _read.Object);

    private static Employee AddEmployee(ShdOneErpDbContext c, Guid legalEntityId, string code)
    {
        var e = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        c.SaveChanges();
        return e;
    }

    private StartTaCalcRunRequest Request(Guid? legalEntityId = null, int days = 31)
        => new() { LegalEntityId = legalEntityId ?? _le, FromDate = D0, ToDate = D0.AddDays(days - 1) };

    // ------------------------------------------------------------------ Xếp hàng

    [Fact]
    public async Task Start_ReturnsAQueuedRunImmediately_ForTheWholeLegalEntity()
    {
        await using var c = CreateContext();
        Grant(Manage, _le);
        Grant(View, _le);

        var result = await Service(c).StartAsync(Request());

        result.Success.Should().BeTrue();
        result.Data!.Status.Should().Be(TaCalcRunStatuses.Queued);
        var run = c.TaCalcRuns.Single();
        run.Id.Should().Be(result.Data.Id);
        run.Status.Should().Be(TaCalcRunStatuses.Queued);
        run.Trigger.Should().Be(TaCalcTriggers.Manual);
        run.RequestedByUserId.Should().Be(_userId);
        run.LegalEntityId.Should().Be(_le);
        run.FromDate.Should().Be(new DateOnly(2099, 3, 1));
        run.ToDate.Should().Be(new DateOnly(2099, 3, 31));
        run.StartedAtUtc.Should().BeNull("chưa worker nào nhận");
        c.TaTimecardDays.Should().BeEmpty("yêu cầu không tự tính");
    }

    [Fact]
    public async Task Start_WithoutSignedInUser_IsRefused()
    {
        await using var c = CreateContext();
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        (await Service(c).StartAsync(Request())).ErrorCode.Should().Be("UNAUTHORIZED");
        c.TaCalcRuns.Should().BeEmpty();
    }

    [Fact]
    public async Task Start_WithoutManagePermissionAtTheLegalEntity_IsForbidden_EvenWithItElsewhere()
    {
        await using var c = CreateContext();
        Grant(View, _le);
        Grant(Manage, _otherLe);
        Grant(View, _otherLe);

        (await Service(c).StartAsync(Request())).ErrorCode.Should().Be("FORBIDDEN");
        c.TaCalcRuns.Should().BeEmpty();
    }

    [Fact]
    public async Task Start_WithManageButWithoutView_IsForbidden_BecauseTheEngineWouldReturnNothing()
    {
        await using var c = CreateContext();
        Grant(Manage, _le);

        (await Service(c).StartAsync(Request())).ErrorCode.Should().Be("FORBIDDEN");
        c.TaCalcRuns.Should().BeEmpty();
    }

    [Fact]
    public async Task Start_RangeOver62Days_IsRejected_And62DaysIsAllowed()
    {
        await using var c = CreateContext();
        Grant(Manage, _le);
        Grant(View, _le);

        (await Service(c).StartAsync(Request(days: 63))).ErrorCode.Should().Be("TA_CALC_RANGE_TOO_LONG");
        var inverted = Request();
        inverted.ToDate = D0.AddDays(-1);
        (await Service(c).StartAsync(inverted)).ErrorCode.Should().Be("TA_CALC_INVALID_RANGE");
        (await Service(c).StartAsync(Request(days: 62))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task Start_WithEmployeesOfAnotherLegalEntity_IsRejected()
    {
        await using var c = CreateContext();
        Grant(Manage, _le);
        Grant(View, _le);
        var mine = AddEmployee(c, _le, "E1");
        var foreign = AddEmployee(c, _otherLe, "E2");
        var request = Request();
        request.EmployeeIds = new List<Guid> { mine.Id, foreign.Id };

        (await Service(c).StartAsync(request)).ErrorCode.Should().Be("TA_CALC_EMPLOYEE_NOT_FOUND");
        c.TaCalcRuns.Should().BeEmpty();

        request.EmployeeIds = new List<Guid> { mine.Id };
        (await Service(c).StartAsync(request)).Success.Should().BeTrue();
    }

    [Fact]
    public async Task Start_WithAnOrgUnitOfAnotherLegalEntity_IsRejected()
    {
        await using var c = CreateContext();
        Grant(Manage, _le);
        Grant(View, _le);
        var foreignUnit = new OrgUnit(_otherLe, null, "OU2", "Phòng khác", null, "Department");
        var unit = new OrgUnit(_le, null, "OU1", "Phòng thử", null, "Department");
        c.OrgUnits.AddRange(foreignUnit, unit);
        c.SaveChanges();
        var request = Request();

        request.OrgUnitId = foreignUnit.Id;
        (await Service(c).StartAsync(request)).ErrorCode.Should().Be("TA_CALC_ORG_UNIT_NOT_FOUND");
        request.OrgUnitId = unit.Id;
        (await Service(c).StartAsync(request)).Success.Should().BeTrue();
    }

    [Fact]
    public async Task Start_WithBothEmployeesAndAnOrgUnit_IsRejectedAsAmbiguous()
    {
        await using var c = CreateContext();
        Grant(Manage, _le);
        Grant(View, _le);
        var employee = AddEmployee(c, _le, "E1");
        var request = Request();
        request.EmployeeIds = new List<Guid> { employee.Id };
        request.OrgUnitId = Guid.NewGuid();

        (await Service(c).StartAsync(request)).ErrorCode.Should().Be("TA_CALC_SCOPE_AMBIGUOUS");
    }

    // ------------------------------------------------------------------ Lần chạy hệ thống

    [Fact]
    public async Task EnqueueSystemRun_QueuesARunWithoutRequester_AndRefusesTheManualTrigger()
    {
        await using var c = CreateContext();
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);   // không có người đăng nhập

        var id = await Service(c).EnqueueSystemRunAsync(TaCalcTriggers.Nightly, _le, null, new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 3));

        var run = c.TaCalcRuns.Single();
        run.Id.Should().Be(id);
        run.Status.Should().Be(TaCalcRunStatuses.Queued);
        run.Trigger.Should().Be(TaCalcTriggers.Nightly);
        run.RequestedByUserId.Should().BeNull();
        await FluentActions.Invoking(() => Service(c).EnqueueSystemRunAsync(TaCalcTriggers.Manual, _le, null, new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 1)))
            .Should().ThrowAsync<ArgumentException>();
    }

    // ------------------------------------------------------------------ Danh sách lần chạy

    [Fact]
    public async Task GetRuns_FilteredByALegalEntityTheUserCannotManage_IsForbidden_AndNothingIsRead()
    {
        await using var c = CreateContext();
        Grant(View, _le);

        var result = await Service(c).GetRunsAsync(new TaCalcRunQuery { LegalEntityId = _le });

        result.ErrorCode.Should().Be("FORBIDDEN");
        _read.Verify(r => r.GetPagedAsync(It.IsAny<TaCalcRunQuery>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task GetRuns_WithoutALegalEntityFilter_LeavesTheRowFilterToTheProcedure()
    {
        await using var c = CreateContext();

        var result = await Service(c).GetRunsAsync(new TaCalcRunQuery());

        result.Success.Should().BeTrue();
        _read.Verify(r => r.GetPagedAsync(It.IsAny<TaCalcRunQuery>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task GetRuns_WithoutSignedInUser_IsRefused()
    {
        await using var c = CreateContext();
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        (await Service(c).GetRunsAsync(new TaCalcRunQuery())).ErrorCode.Should().Be("UNAUTHORIZED");
    }
}
