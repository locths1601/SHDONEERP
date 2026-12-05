using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T26 — quy đổi OT nghỉ bù thành phút sổ nghỉ bù (hàm thuần). Quyết định chủ sản phẩm Q-COMP-1 / A4 (wiki ta-business-decisions):
/// mỗi phút nhân với hệ số của mức OT mà nó đáng ra rơi vào (90 phút ở 150 % = +135); OT trả tiền không vào sổ.
/// Làm tròn (chủ sản phẩm chưa nói — TBD, mặc định): cộng tích chính xác của một (đơn, ngày) rồi làm tròn nửa lên một lần.
/// </summary>
public class TaBalanceCompOffConversionTests
{
    private static readonly Guid Employee = Guid.NewGuid();
    private static readonly DateTime Day = new(2099, 1, 5);

    private static TaTimecardEngineOtRow Row(Guid? request, string compensation, int otIndex, decimal? rate, int approved, int periodSeq = 4,
        Guid? employee = null, DateTime? day = null) => new()
    {
        EmployeeId = employee ?? Employee,
        WorkDate = day ?? Day,
        OtRequestId = request,
        Compensation = compensation,
        PeriodSeq = periodSeq,
        OtIndex = otIndex,
        RatePercent = rate,
        RawMinutes = approved,
        RealMinutes = approved,
        ApprovedMinutes = approved,
    };

    [Fact]
    public void G9_NinetyMinutesAtTheLevel150Rate_Earn135()
    {
        var request = Guid.NewGuid();

        var earned = TaCompOffConversion.Earnings(new[] { Row(request, "CompOff", 1, 150m, 90) });

        earned.Should().ContainSingle().Which.Should().Be(new TaCompOffEarning(Employee, DateOnly.FromDateTime(Day), request, 135));
    }

    [Fact]
    public void TwoLevelsInOneRequest_EachMinuteIsMultipliedByTheRateOfItsOwnLevel()
    {
        var request = Guid.NewGuid();

        // 60 phút ở mức thường 150 % + 30 phút ở mức đêm 210 % = 90 + 63 = 153.
        var earned = TaCompOffConversion.Earnings(new[]
        {
            Row(request, "CompOff", 1, 150m, 60, periodSeq: 4),
            Row(request, "CompOff", 3, 210m, 30, periodSeq: 5),
        });

        earned.Should().ContainSingle().Which.Minutes.Should().Be(153);
    }

    [Fact]
    public void HolidayLevel_UsesTheHolidayRate()
    {
        var request = Guid.NewGuid();

        var earned = TaCompOffConversion.Earnings(new[] { Row(request, "CompOff", 7, 300m, 120) });

        earned.Single().Minutes.Should().Be(360);
    }

    [Fact]
    public void AFractionalResult_IsRoundedHalfUp_OnceForTheWholeRequestDay()
    {
        var halfUp = Guid.NewGuid();
        var below = Guid.NewGuid();
        var summed = Guid.NewGuid();

        var earned = TaCompOffConversion.Earnings(new[]
        {
            Row(halfUp, "CompOff", 1, 150m, 45),                       // 67,5 → 68
            Row(below, "CompOff", 1, 130m, 1),                         // 1,3 → 1
            Row(summed, "CompOff", 1, 150m, 1, periodSeq: 4),           // 1,5 + 1,5 = 3 (không phải 2 + 2)
            Row(summed, "CompOff", 1, 150m, 1, periodSeq: 5),
        });

        earned.Should().BeEquivalentTo(new[]
        {
            new TaCompOffEarning(Employee, DateOnly.FromDateTime(Day), halfUp, 68),
            new TaCompOffEarning(Employee, DateOnly.FromDateTime(Day), below, 1),
            new TaCompOffEarning(Employee, DateOnly.FromDateTime(Day), summed, 3),
        });
    }

    [Fact]
    public void PaidOt_AutoApprovedPeriods_AndUnapprovedMinutes_EarnNothing()
    {
        var earned = TaCompOffConversion.Earnings(new[]
        {
            Row(Guid.NewGuid(), "Pay", 1, 150m, 90),
            Row(null, "Pay", 1, 150m, 60),
            Row(Guid.NewGuid(), "CompOff", 1, 150m, 0),
        });

        earned.Should().BeEmpty();
    }

    [Fact]
    public void RowsAreGroupedPerEmployeeDayAndRequest()
    {
        var request = Guid.NewGuid();
        var other = Guid.NewGuid();
        var nextDay = Day.AddDays(1);

        var earned = TaCompOffConversion.Earnings(new[]
        {
            Row(request, "CompOff", 1, 150m, 60),
            Row(request, "CompOff", 1, 150m, 40, day: nextDay),
            Row(Guid.NewGuid(), "CompOff", 1, 200m, 30, employee: other),
        });

        earned.Select(e => (e.EmployeeId, e.WorkDate, e.Minutes)).Should().BeEquivalentTo(new[]
        {
            (Employee, DateOnly.FromDateTime(Day), 90),
            (Employee, DateOnly.FromDateTime(nextDay), 60),
            (other, DateOnly.FromDateTime(Day), 60),
        });
    }
}
