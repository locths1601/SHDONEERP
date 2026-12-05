using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T26 — dịch vụ sổ nghỉ bù của HR: quyền xem (<c>ta.leave_balance.view</c>) và quyền điều chỉnh (<c>ta.leave_balance.edit</c>) độc lập,
/// mỗi quyền kiểm lại tại pháp nhân của nhân viên ở tầng service (sau policy của endpoint). Điều chỉnh bắt buộc ghi chú.
/// </summary>
public class TaBalanceCompOffLedgerServiceTests
{
    private const string View = "ta.leave_balance.view";
    private const string Edit = "ta.leave_balance.edit";

    private readonly ShdOneErpDbContext _c;
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaCompOffLedgerReadService> _read = new();
    private readonly Guid _user = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Employee _employee;

    public TaBalanceCompOffLedgerServiceTests()
    {
        _c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _employee = new Employee("NV001", Guid.NewGuid(), null, _le, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        _c.Employees.Add(_employee);
        _c.TaLegalEntitySettings.Add(new TaLegalEntitySetting(_le, new TaLegalEntitySettingValues(1320, 360, 1, true, 6, 3, 0, false, null), null));
        _c.SaveChanges();
        _currentUser.Setup(u => u.UserId).Returns(_user);
        _read.Setup(r => r.GetLedgerAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaCompOffLedgerDto { Summary = new TaCompOffBalanceRowDto { EmployeeId = _employee.Id } });
        _read.Setup(r => r.GetPagedAsync(It.IsAny<TaCompOffBalanceQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<TaCompOffBalanceRowDto>(new List<TaCompOffBalanceRowDto>(), 1, 25, 0));
    }

    private void Grant(string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(_user, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private TaCompOffLedgerService Service() => new(_c, _currentUser.Object, _permissions.Object, _read.Object);

    private static CreateTaCompOffAdjustmentRequest Adjust(Guid employeeId, int minutes, string? note = "Số dư đầu kỳ chuyển từ hệ thống cũ", DateTime? date = null)
        => new() { EmployeeId = employeeId, Minutes = minutes, Note = note, EntryDate = date };

    // ------------------------------------------------------------------ Xem

    [Fact]
    public async Task ViewingAnEmployeesLedger_NeedsTheViewPermission_AtThatEmployeesLegalEntity()
    {
        Grant(View, _otherLe);
        Grant(Edit, _le); // quyền điều chỉnh không suy ra quyền xem

        var denied = await Service().GetLedgerAsync(_employee.Id);

        denied.ErrorCode.Should().Be("FORBIDDEN");
        _read.Verify(r => r.GetLedgerAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);

        Grant(View, _le);
        var allowed = await Service().GetLedgerAsync(_employee.Id);
        allowed.Success.Should().BeTrue();
        allowed.Data!.Summary.EmployeeId.Should().Be(_employee.Id);
    }

    [Fact]
    public async Task AnUnknownEmployee_IsAnsweredLikeAForbiddenOne()
    {
        Grant(View, _le);

        (await Service().GetLedgerAsync(Guid.NewGuid())).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task TheList_FilteredByALegalEntityWithoutViewThere_IsForbidden_AndUnfilteredItIsLeftToTheProcedure()
    {
        Grant(View, _le);

        (await Service().GetPagedAsync(new TaCompOffBalanceQuery { LegalEntityId = _otherLe })).ErrorCode.Should().Be("FORBIDDEN");
        (await Service().GetPagedAsync(new TaCompOffBalanceQuery { LegalEntityId = _le })).Success.Should().BeTrue();
        (await Service().GetPagedAsync(new TaCompOffBalanceQuery())).Success.Should().BeTrue();
        _read.Verify(r => r.GetPagedAsync(It.IsAny<TaCompOffBalanceQuery>(), It.IsAny<CancellationToken>()), Times.Exactly(2));
    }

    [Fact]
    public async Task WithoutSignIn_NothingIsReadOrWritten()
    {
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        (await Service().GetLedgerAsync(_employee.Id)).ErrorCode.Should().Be("FORBIDDEN");
        (await Service().AdjustAsync(Adjust(_employee.Id, 60))).ErrorCode.Should().Be("FORBIDDEN");
        _c.TaCompOffLedger.Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Điều chỉnh

    [Fact]
    public async Task Adjusting_NeedsTheEditPermission_AtTheEmployeesLegalEntity_ViewAloneIsNotEnough()
    {
        Grant(View, _le);
        Grant(Edit, _otherLe);

        var result = await Service().AdjustAsync(Adjust(_employee.Id, 120));

        result.ErrorCode.Should().Be("FORBIDDEN");
        _c.TaCompOffLedger.Should().BeEmpty();
    }

    [Fact]
    public async Task APositiveAdjustment_IsAppended_WithTheNote_AndTheLegalEntitysExpiry()
    {
        Grant(Edit, _le);
        var date = new DateTime(2099, 1, 15);

        var result = await Service().AdjustAsync(Adjust(_employee.Id, 135, "  Bù OT tháng 12 nhập tay  ", date));

        result.Success.Should().BeTrue(result.Message);
        var row = _c.TaCompOffLedger.Should().ContainSingle().Subject;
        (row.Id, row.EmployeeId, row.LegalEntityId, row.SourceType, row.SourceId, row.Minutes, row.Note, row.CreatedByUserId)
            .Should().Be((result.Data, _employee.Id, _le, "Adjust", (Guid?)null, 135, "Bù OT tháng 12 nhập tay", (Guid?)_user));
        row.EntryDate.Should().Be(new DateOnly(2099, 1, 15));
        row.ExpireDate.Should().Be(new DateOnly(2099, 7, 15), "pháp nhân đặt hạn 6 tháng");
    }

    [Fact]
    public async Task ANegativeAdjustment_HasNoExpiry_AndMayTakeTheBalanceBelowZero_AndDefaultsToToday()
    {
        Grant(Edit, _le);

        var result = await Service().AdjustAsync(Adjust(_employee.Id, -90));

        result.Success.Should().BeTrue(result.Message);
        var row = _c.TaCompOffLedger.Single();
        (row.Minutes, row.ExpireDate, row.EntryDate).Should().Be((-90, (DateOnly?)null, TaClock.Today()));
    }

    [Theory]
    [InlineData(0, "Lý do", "INVALID_MINUTES")]
    [InlineData(60_001, "Lý do", "INVALID_MINUTES")]
    [InlineData(60, null, "NOTE_REQUIRED")]
    [InlineData(60, "   ", "NOTE_REQUIRED")]
    public async Task AnAdjustment_WithoutAValidAmountOrANote_IsRejected(int minutes, string? note, string code)
    {
        Grant(Edit, _le);

        (await Service().AdjustAsync(Adjust(_employee.Id, minutes, note))).ErrorCode.Should().Be(code);
        _c.TaCompOffLedger.Should().BeEmpty();
    }

    [Fact]
    public async Task RecalculationRows_AreNeverRewrittenByHand_AndAdjustmentsNeverByRecalculation()
    {
        var posted = TaCompOffLedgerEntry.Posted(TaCompOffSourceTypes.Ot, Guid.NewGuid(), _employee.Id, _le, new DateOnly(2099, 1, 5), 135, null, null, DateTime.UtcNow);
        var adjustment = TaCompOffLedgerEntry.Adjustment(_employee.Id, _le, new DateOnly(2099, 1, 5), 60, "Lý do", null, null, DateTime.UtcNow);

        posted.Repost(180, null, DateTime.UtcNow);
        posted.Minutes.Should().Be(180);
        adjustment.Invoking(a => a.Repost(90, null, DateTime.UtcNow)).Should().Throw<ShdOneErp.Domain.Common.BusinessRuleViolationException>();
        posted.Invoking(p => p.Repost(0, null, DateTime.UtcNow)).Should().Throw<ShdOneErp.Domain.Common.BusinessRuleViolationException>();
    }

    [Fact]
    public void ALeaveTypeThatDebitsCompOff_MustBePaid_AndMustNotAlsoDeductTheLeaveBalance()
    {
        var values = new TaLeaveTypeValues(TaLeavePayTypes.Paid, false, true, true, true, false, null, 0, DebitsCompOff: true);

        new TaLeaveType(null, "NB", "Nghỉ bù", values, null).DebitsCompOff.Should().BeTrue();
        FluentActions.Invoking(() => new TaLeaveType(null, "NB", "Nghỉ bù", values with { DeductBalance = true }, null))
            .Should().Throw<ShdOneErp.Domain.Common.BusinessRuleViolationException>();
        FluentActions.Invoking(() => new TaLeaveType(null, "NB", "Nghỉ bù", values with { PayType = TaLeavePayTypes.Unpaid }, null))
            .Should().Throw<ShdOneErp.Domain.Common.BusinessRuleViolationException>();
    }
}
