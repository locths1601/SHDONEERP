using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T16 — kiểm tra quyền Ở TẦNG SERVICE của màn bảng công (fail-closed theo pháp nhân): xem cần <c>ta.timecard.view</c>,
/// phần debug của một ngày cần thêm <c>ta.timecard.manage</c>. Thủ tục đọc được thay bằng mock
/// (thủ tục thật: <c>Integration/TaTimecardGridSqlIntegrationTests</c>).
/// </summary>
public class TaTimecardViewServiceTests
{
    private const string View = "ta.timecard.view";
    private const string Manage = "ta.timecard.manage";
    private static readonly DateOnly D0 = new(2099, 3, 2);

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaTimecardReadService> _read = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Guid _employee = Guid.NewGuid();

    public TaTimecardViewServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        _read.Setup(r => r.GetGridAsync(It.IsAny<TaTimecardGridQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<TaTimecardGridRowDto>(new[] { new TaTimecardGridRowDto { EmployeeCode = "E1" } }, 1, 25, 1));
    }

    /// <summary>Cấp một quyền tại một pháp nhân; mọi tổ hợp khác bị từ chối (mặc định của mock = false).</summary>
    private void Grant(string permission, Guid legalEntityId)
        => _permissions.Setup(p => p.HasPermissionAsync(_userId, permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    /// <summary>Thủ tục đọc trả một ngày công thuộc <paramref name="legalEntityId"/> có ghi chú debug và lần tính.</summary>
    private void DayExists(Guid legalEntityId)
        => _read.Setup(r => r.GetDayDetailAsync(_employee, D0, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaTimecardDayDetailData(
                new TaTimecardDayDetailRow { Id = Guid.NewGuid(), EmployeeId = _employee, LegalEntityId = legalEntityId, EmployeeCode = "E1", DebugNote = "DefaultLogRule", WorkingMinutes = 480 },
                new TaTimecardEffectiveValuesDto { WorkingMinutes = 480, WorkingCardCount = 1m },
                new[] { new TaTimecardDayOverrideDto { FieldName = "WorkingCardCount", OverrideValue = 1m } },
                new TaTimecardDayRunDto { Trigger = "Manual", Status = "Succeeded" }));

    private TaTimecardViewService Service() => new(_read.Object, _currentUser.Object, _permissions.Object);

    private static TaTimecardGridQuery GridQuery(Guid? legalEntityId = null)
        => new() { LegalEntityId = legalEntityId, FromDate = new DateTime(2099, 3, 1), ToDate = new DateTime(2099, 3, 31) };

    // ------------------------------------------------------------------ Lưới

    [Fact]
    public async Task Grid_WithoutAUser_IsUnauthorized_AndReadsNothing()
    {
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        var result = await Service().GetGridAsync(GridQuery());

        result.ErrorCode.Should().Be("UNAUTHORIZED");
        _read.Verify(r => r.GetGridAsync(It.IsAny<TaTimecardGridQuery>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Grid_FilteredByALegalEntityTheUserCannotView_IsForbidden_AndReadsNothing()
    {
        Grant(View, _otherLe);
        Grant(Manage, _le); // có quyền khác tại pháp nhân đó cũng không thay được quyền xem

        var result = await Service().GetGridAsync(GridQuery(_le));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
        _read.Verify(r => r.GetGridAsync(It.IsAny<TaTimecardGridQuery>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Grid_FilteredByALegalEntityTheUserCanView_ReturnsThePage()
    {
        Grant(View, _le);

        var result = await Service().GetGridAsync(GridQuery(_le));

        result.Success.Should().BeTrue();
        result.Data!.Items.Should().ContainSingle().Which.EmployeeCode.Should().Be("E1");
    }

    [Fact]
    public async Task Grid_WithoutALegalEntityFilter_LeavesTheScopeToTheReadProcedure()
    {
        var query = GridQuery();

        var result = await Service().GetGridAsync(query);

        result.Success.Should().BeTrue();
        _read.Verify(r => r.GetGridAsync(query, It.IsAny<CancellationToken>()), Times.Once);
    }

    // ------------------------------------------------------------------ Chi tiết ngày

    [Fact]
    public async Task Day_WithoutAUser_IsUnauthorized()
    {
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);
        DayExists(_le);

        (await Service().GetDayAsync(_employee, D0, debug: false)).ErrorCode.Should().Be("UNAUTHORIZED");
    }

    [Fact]
    public async Task Day_TheReadProcedureDoesNotReturn_IsNotFound()
    {
        Grant(View, _le);

        (await Service().GetDayAsync(_employee, D0, debug: false)).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task Day_AtALegalEntityTheUserCannotView_IsForbidden_EvenIfTheReadProcedureReturnedIt()
    {
        Grant(View, _otherLe);
        DayExists(_le);

        var result = await Service().GetDayAsync(_employee, D0, debug: false);

        result.ErrorCode.Should().Be("FORBIDDEN");
        result.Data.Should().BeNull();
    }

    [Fact]
    public async Task Day_WithViewOnly_ReturnsEngineAndEffectiveValues_WithoutAnyDebugInformation()
    {
        Grant(View, _le);
        DayExists(_le);

        var result = await Service().GetDayAsync(_employee, D0, debug: false);

        result.Success.Should().BeTrue();
        var detail = result.Data!;
        detail.Day.WorkingMinutes.Should().Be(480);
        detail.Day.DebugNote.Should().BeNull("ghi chú debug của engine chỉ đi theo phần Debug");
        detail.Effective.WorkingCardCount.Should().Be(1m);
        detail.Overrides.Should().ContainSingle().Which.FieldName.Should().Be("WorkingCardCount");
        detail.Debug.Should().BeNull();
    }

    [Fact]
    public async Task DayDebug_WithViewButWithoutManage_IsRefused()
    {
        Grant(View, _le);
        Grant(Manage, _otherLe); // quyền manage ở pháp nhân khác không tính
        DayExists(_le);

        var result = await Service().GetDayAsync(_employee, D0, debug: true);

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");
        result.Data.Should().BeNull();
    }

    [Fact]
    public async Task DayDebug_WithManageButWithoutView_IsRefused()
    {
        Grant(Manage, _le);
        DayExists(_le);

        (await Service().GetDayAsync(_employee, D0, debug: true)).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task DayDebug_WithViewAndManage_ReturnsTheDebugNoteAndTheCalculationRun()
    {
        Grant(View, _le);
        Grant(Manage, _le);
        DayExists(_le);

        var result = await Service().GetDayAsync(_employee, D0, debug: true);

        result.Success.Should().BeTrue();
        result.Data!.Debug.Should().NotBeNull();
        result.Data.Debug!.DebugNote.Should().Be("DefaultLogRule");
        result.Data.Debug.Run!.Trigger.Should().Be("Manual");
        result.Data.Day.DebugNote.Should().BeNull();
    }
}
