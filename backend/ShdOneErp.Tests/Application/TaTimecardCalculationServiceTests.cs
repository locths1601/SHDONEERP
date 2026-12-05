using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T11 — dịch vụ tính lại bảng công: quyền theo pháp nhân (fail-closed), kiểm tra đầu vào và ghi nhận lần chạy.
/// Engine được thay bằng mock (engine thật: <c>Integration/TaEngine</c>).
/// </summary>
public class TaTimecardCalculationServiceTests
{
    private const string Manage = "ta.timecard.manage";
    private const string View = "ta.timecard.view";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaTimecardEngine> _engine = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private static readonly DateTime D0 = new(2099, 3, 2);

    public TaTimecardCalculationServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _engine.Setup(e => e.CalculateAsync(It.IsAny<TaTimecardEngineRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaTimecardEngineResult(Array.Empty<TaTimecardEngineDayRow>(), Array.Empty<TaTimecardEngineOtRow>()));
    }

    /// <summary>Cấp một quyền tại một pháp nhân; mọi tổ hợp khác bị từ chối (mặc định của mock = false).</summary>
    private void Grant(string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(_userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private void GrantBoth(Guid legalEntityId)
    {
        Grant(Manage, legalEntityId);
        Grant(View, legalEntityId);
    }

    private static ShdOneErpDbContext CreateContext()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private TaTimecardCalculationService Service(ShdOneErpDbContext c)
        => new(c, _currentUser.Object, _permissions.Object, _engine.Object, NullLogger<TaTimecardCalculationService>.Instance);

    private static Employee AddEmployee(ShdOneErpDbContext c, Guid legalEntityId, string code)
    {
        var e = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        c.SaveChanges();
        return e;
    }

    private static RecalculateTaTimecardRequest Request(params Guid[] employeeIds)
        => new() { EmployeeIds = employeeIds.ToList(), FromDate = D0, ToDate = D0 };

    private static TaTimecardEngineDayRow Row(Guid employeeId, Guid legalEntityId, DateTime date, int working = 480, string? status = null)
        => new()
        {
            EmployeeId = employeeId, WorkDate = date, LegalEntityId = legalEntityId, DayType = "Workday", ShiftName = "HC",
            RequiredMinutes = 480, WorkingMinutes = working, NonOtMinutes = working, AbsentMinutes = 480 - working,
            ShiftCardCount = 1m, WorkingCardCount = working / 480m, RecognizedCardCount = working / 480m, CalculationStatus = status
        };

    private void EngineReturns(params TaTimecardEngineDayRow[] rows)
        => _engine.Setup(e => e.CalculateAsync(It.IsAny<TaTimecardEngineRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaTimecardEngineResult(rows, Array.Empty<TaTimecardEngineOtRow>()));

    private void VerifyEngineNeverCalled()
        => _engine.Verify(e => e.CalculateAsync(It.IsAny<TaTimecardEngineRequest>(), It.IsAny<CancellationToken>()), Times.Never);

    // ------------------------------------------------------------------ Quyền (fail-closed theo pháp nhân)

    [Fact]
    public async Task Recalculate_WithoutSignedInUser_IsRefused()
    {
        await using var c = CreateContext();
        var employee = AddEmployee(c, _le, "E1");
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);
        GrantBoth(_le);

        var result = await Service(c).RecalculateAsync(Request(employee.Id));

        result.ErrorCode.Should().Be("UNAUTHORIZED");
        VerifyEngineNeverCalled();
        c.TaCalcRuns.Should().BeEmpty();
    }

    [Fact]
    public async Task Recalculate_WithoutManagePermissionAtTheEmployeesLegalEntity_IsForbidden_AndNothingRuns()
    {
        await using var c = CreateContext();
        var employee = AddEmployee(c, _le, "E1");
        Grant(View, _le);            // chỉ được xem ở pháp nhân này
        GrantBoth(_otherLe);         // có đủ quyền nhưng ở pháp nhân KHÁC

        var result = await Service(c).RecalculateAsync(Request(employee.Id));

        result.ErrorCode.Should().Be("FORBIDDEN");
        VerifyEngineNeverCalled();
        c.TaCalcRuns.Should().BeEmpty();
        c.TaTimecardDays.Should().BeEmpty();
    }

    [Fact]
    public async Task Recalculate_ForAnExplicitLegalEntityTheUserCannotManage_IsForbidden()
    {
        await using var c = CreateContext();
        var employee = AddEmployee(c, _le, "E1");
        GrantBoth(_le);

        var request = Request(employee.Id);
        request.LegalEntityId = _otherLe;
        var result = await Service(c).RecalculateAsync(request);

        result.ErrorCode.Should().Be("FORBIDDEN");
        VerifyEngineNeverCalled();
    }

    [Fact]
    public async Task Recalculate_WithManageButWithoutViewPermission_IsForbidden_BecauseTheEngineWouldReturnNothing()
    {
        await using var c = CreateContext();
        var employee = AddEmployee(c, _le, "E1");
        Grant(Manage, _le);

        var result = await Service(c).RecalculateAsync(Request(employee.Id));

        result.ErrorCode.Should().Be("FORBIDDEN");
        VerifyEngineNeverCalled();
    }

    [Fact]
    public async Task Recalculate_PassesTheSignedInUserAndTheResolvedLegalEntityToTheEngine()
    {
        await using var c = CreateContext();
        var employee = AddEmployee(c, _le, "E1");
        GrantBoth(_le);

        var result = await Service(c).RecalculateAsync(Request(employee.Id, employee.Id));

        result.Success.Should().BeTrue();
        _engine.Verify(e => e.CalculateAsync(
            It.Is<TaTimecardEngineRequest>(r => r.CurrentUserId == _userId && r.LegalEntityId == _le
                                                && r.EmployeeIds.Count == 1 && r.EmployeeIds.Contains(employee.Id)
                                                && r.FromDate == new DateOnly(2099, 3, 2) && r.ToDate == new DateOnly(2099, 3, 2)),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    // ------------------------------------------------------------------ Đầu vào

    [Fact]
    public async Task Recalculate_WithoutEmployees_IsRejected()
    {
        await using var c = CreateContext();
        var result = await Service(c).RecalculateAsync(Request());
        result.ErrorCode.Should().Be("TA_CALC_EMPLOYEE_REQUIRED");
    }

    [Fact]
    public async Task Recalculate_RangeOver62Days_IsRejected_And62DaysIsAllowed()
    {
        await using var c = CreateContext();
        var employee = AddEmployee(c, _le, "E1");
        GrantBoth(_le);
        var request = Request(employee.Id);

        request.ToDate = D0.AddDays(62);   // 63 ngày
        (await Service(c).RecalculateAsync(request)).ErrorCode.Should().Be("TA_CALC_RANGE_TOO_LONG");

        request.ToDate = D0.AddDays(61);   // 62 ngày
        (await Service(c).RecalculateAsync(request)).Success.Should().BeTrue();

        request.ToDate = D0.AddDays(-1);
        (await Service(c).RecalculateAsync(request)).ErrorCode.Should().Be("TA_CALC_INVALID_RANGE");
    }

    [Fact]
    public async Task Recalculate_UnknownOrDeletedEmployee_IsRejected()
    {
        await using var c = CreateContext();
        GrantBoth(_le);
        var deleted = AddEmployee(c, _le, "E1");
        deleted.SoftDelete();
        c.SaveChanges();

        (await Service(c).RecalculateAsync(Request(Guid.NewGuid()))).ErrorCode.Should().Be("TA_CALC_EMPLOYEE_NOT_FOUND");
        (await Service(c).RecalculateAsync(Request(deleted.Id))).ErrorCode.Should().Be("TA_CALC_EMPLOYEE_NOT_FOUND");
        VerifyEngineNeverCalled();
    }

    [Fact]
    public async Task Recalculate_EmployeesOfTwoLegalEntities_WithoutAnExplicitLegalEntity_IsRejected()
    {
        await using var c = CreateContext();
        var first = AddEmployee(c, _le, "E1");
        var second = AddEmployee(c, _otherLe, "E2");
        GrantBoth(_le);
        GrantBoth(_otherLe);

        var result = await Service(c).RecalculateAsync(Request(first.Id, second.Id));

        result.ErrorCode.Should().Be("TA_CALC_MULTIPLE_LEGAL_ENTITIES");
        VerifyEngineNeverCalled();
    }

    // ------------------------------------------------------------------ Lần chạy

    [Fact]
    public async Task Recalculate_RecordsAManualRun_WithCountsDurationAndRequester()
    {
        await using var c = CreateContext();
        var employee = AddEmployee(c, _le, "E1");
        GrantBoth(_le);
        EngineReturns(Row(employee.Id, _le, D0), Row(employee.Id, _le, D0.AddDays(1), working: 240));
        var request = Request(employee.Id);
        request.ToDate = D0.AddDays(1);

        var result = await Service(c).RecalculateAsync(request);

        result.Success.Should().BeTrue();
        var run = c.TaCalcRuns.Single();
        run.Id.Should().Be(result.Data!.Id);
        run.Trigger.Should().Be(TaCalcTriggers.Manual);
        run.Status.Should().Be(TaCalcRunStatuses.Succeeded);
        run.LegalEntityId.Should().Be(_le);
        run.FromDate.Should().Be(new DateOnly(2099, 3, 2));
        run.ToDate.Should().Be(new DateOnly(2099, 3, 3));
        run.EmployeeCount.Should().Be(1);
        run.DayRowCount.Should().Be(2);
        run.RequestedByUserId.Should().Be(_userId);
        run.StartedAtUtc.Should().NotBeNull();
        run.FinishedAtUtc.Should().NotBeNull();
        run.DurationMs.Should().BeGreaterThanOrEqualTo(0);
        run.ErrorJson.Should().BeNull();
        result.Data.DayRowCount.Should().Be(2);
        result.Data.Status.Should().Be("Succeeded");

        c.TaTimecardDays.Should().HaveCount(2).And.OnlyContain(d => d.CalcRunId == run.Id && d.CalculatedAtUtc != null && !d.IsDeleted);
    }

    [Fact]
    public async Task Recalculate_WhenTheEngineFails_RecordsTheRunAsFailedWithTheError_AndSavesNoDay()
    {
        await using var c = CreateContext();
        var employee = AddEmployee(c, _le, "E1");
        GrantBoth(_le);
        _engine.Setup(e => e.CalculateAsync(It.IsAny<TaTimecardEngineRequest>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("engine nổ"));

        var result = await Service(c).RecalculateAsync(Request(employee.Id));

        result.ErrorCode.Should().Be("TA_CALC_FAILED");
        result.Message.Should().NotContain("engine nổ", "thông báo cho người dùng không lộ chi tiết lỗi nội bộ");
        var run = c.TaCalcRuns.AsNoTracking().Single();
        run.Status.Should().Be(TaCalcRunStatuses.Failed);
        run.ErrorJson.Should().Contain("engine nổ").And.Contain("InvalidOperationException");
        run.FinishedAtUtc.Should().NotBeNull();
        run.DurationMs.Should().NotBeNull();
        result.Message.Should().Contain(run.Id.ToString());
        c.TaTimecardDays.Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Lưu kết quả (đường ghi thật: Integration/TaEngine)

    [Fact]
    public async Task Recalculate_NotEffectiveDay_IsNotInserted_AndAnExistingRowIsSoftDeleted()
    {
        await using var c = CreateContext();
        var employee = AddEmployee(c, _le, "E1");
        GrantBoth(_le);
        var request = Request(employee.Id);
        request.ToDate = D0.AddDays(1);

        EngineReturns(Row(employee.Id, _le, D0), Row(employee.Id, _le, D0.AddDays(1), status: TaCalculationStatuses.BeforeJoinedDate));
        (await Service(c).RecalculateAsync(request)).Data!.DayRowCount.Should().Be(1);
        c.TaTimecardDays.Should().ContainSingle().Which.WorkDate.Should().Be(new DateOnly(2099, 3, 2));

        // Ngày đã có dòng nay thành "sau khi nghỉ việc" → xoá mềm, giữ giá trị cũ.
        EngineReturns(Row(employee.Id, _le, D0, working: 0, status: TaCalculationStatuses.AfterStoppedDate));
        (await Service(c).RecalculateAsync(request)).Data!.DayRowCount.Should().Be(0);
        var day = c.TaTimecardDays.Single();
        day.IsDeleted.Should().BeTrue();
        day.WorkingMinutes.Should().Be(480);
        day.CalculationStatus.Should().BeNull();
    }
}
