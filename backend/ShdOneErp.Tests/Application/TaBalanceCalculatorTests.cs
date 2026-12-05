using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T21 — số học quỹ phép (hàm thuần): quỹ = Σ khai báo − Σ ngày nghỉ đã duyệt, đơn chờ duyệt giữ chỗ (Q-BAL-1),
/// dòng khai báo theo tháng chỉ dùng được từ tháng đó trở đi (Q-BAL-3).
/// </summary>
public class TaBalanceCalculatorTests
{
    private const int Year = 2099;

    private static TaLeaveEntitlementSlice Whole(decimal days) => new(null, days);
    private static TaLeaveEntitlementSlice Monthly(int month, decimal days) => new(month, days);
    private static TaLeaveUsageSlice Approved(int month, int day, decimal days) => new(new DateOnly(Year, month, day), days, false);
    private static TaLeaveUsageSlice Pending(int month, int day, decimal days) => new(new DateOnly(Year, month, day), days, true);

    [Fact]
    public void Balance_IsEntitlementsMinusApprovedLeave_AndPendingRequestsReserveIt()
    {
        var snapshot = TaLeaveBalanceCalculator.Compute(new[] { Whole(12m) },
            new[] { Approved(1, 5, 2m), Approved(2, 3, 0.5m), Pending(3, 2, 1.125m) }, asOfMonth: 6);

        snapshot.EntitledDays.Should().Be(12m);
        snapshot.AvailableDays.Should().Be(12m);
        snapshot.UsedDays.Should().Be(2.5m);
        snapshot.PendingDays.Should().Be(1.125m);
        snapshot.RemainingDays.Should().Be(8.375m);
    }

    [Fact]
    public void NoEntitlement_MeansZeroBalance()
    {
        var snapshot = TaLeaveBalanceCalculator.Compute(Array.Empty<TaLeaveEntitlementSlice>(), Array.Empty<TaLeaveUsageSlice>(), asOfMonth: 1);

        snapshot.EntitledDays.Should().Be(0m);
        snapshot.RemainingDays.Should().Be(0m);
    }

    [Fact]
    public void MonthlyEntitlement_IsAvailableOnlyFromItsMonthOn()
    {
        var entitlements = new[] { Monthly(1, 1m), Monthly(2, 1m), Monthly(3, 1m), Monthly(4, 1m) };

        var inFebruary = TaLeaveBalanceCalculator.Compute(entitlements, Array.Empty<TaLeaveUsageSlice>(), asOfMonth: 2);
        var inDecember = TaLeaveBalanceCalculator.Compute(entitlements, Array.Empty<TaLeaveUsageSlice>(), asOfMonth: 12);

        inFebruary.EntitledDays.Should().Be(4m);
        inFebruary.AvailableDays.Should().Be(2m);
        inFebruary.RemainingDays.Should().Be(2m);
        inDecember.AvailableDays.Should().Be(4m);
        inDecember.RemainingDays.Should().Be(4m);
    }

    [Fact]
    public void Remaining_IsNotInflatedByLeaveAlreadyBookedAgainstLaterMonths()
    {
        // Tháng 1–3 mỗi tháng 1 ngày. Đã có 3 ngày nghỉ tháng 3 → hôm nay (tháng 1) không còn ngày nào để xin thêm:
        // xin 1 ngày tháng 1 thì đến tháng 3 tổng nghỉ 4 > 3.
        var entitlements = new[] { Monthly(1, 1m), Monthly(2, 1m), Monthly(3, 1m) };

        var snapshot = TaLeaveBalanceCalculator.Compute(entitlements, new[] { Approved(3, 10, 3m) }, asOfMonth: 1);

        snapshot.AvailableDays.Should().Be(1m);
        snapshot.RemainingDays.Should().Be(0m);
    }

    [Theory]
    [InlineData("3.000", true)]   // đúng bằng số còn lại → được
    [InlineData("3.001", false)]  // vượt 0,001 ngày → chặn
    [InlineData("2.999", true)]
    public void Shortfall_IsDecidedAtTheExactBoundary(string requested, bool allowed)
    {
        var days = decimal.Parse(requested, System.Globalization.CultureInfo.InvariantCulture);
        // Quỹ 12; đã duyệt 5; chờ duyệt 4 → còn 3.
        var shortfall = TaLeaveBalanceCalculator.FindShortfall(new[] { Whole(12m) }, new[] { Approved(1, 5, 5m), Pending(2, 5, 4m) },
            new[] { new TaLeaveUsageSlice(new DateOnly(Year, 6, 1), days, true) });

        (shortfall == null).Should().Be(allowed);
        if (!allowed)
        {
            shortfall!.RemainingDays.Should().Be(3m);
            shortfall.RequestedDays.Should().Be(3.001m);
            shortfall.Month.Should().Be(6);
        }
    }

    [Fact]
    public void Shortfall_UsesOnlyEntitlementsUsableInTheMonthOfTheLeave()
    {
        var entitlements = new[] { Monthly(1, 1m), Monthly(2, 1m), Monthly(3, 1m) };

        TaLeaveBalanceCalculator.FindShortfall(entitlements, Array.Empty<TaLeaveUsageSlice>(),
            new[] { new TaLeaveUsageSlice(new DateOnly(Year, 2, 10), 2m, true) }).Should().BeNull();

        var early = TaLeaveBalanceCalculator.FindShortfall(entitlements, Array.Empty<TaLeaveUsageSlice>(),
            new[] { new TaLeaveUsageSlice(new DateOnly(Year, 1, 10), 2m, true) });
        early.Should().NotBeNull();
        early!.Month.Should().Be(1);
        early.RemainingDays.Should().Be(1m);
        early.RequestedDays.Should().Be(2m);
    }

    [Fact]
    public void Shortfall_CountsLeaveAlreadyBookedInLaterMonths()
    {
        var entitlements = new[] { Monthly(1, 1m), Monthly(2, 1m), Monthly(3, 1m) };

        // Tháng 1 riêng lẻ thì đủ (1 ≤ 1) nhưng cộng 3 ngày chờ duyệt của tháng 3 thì đến tháng 3 là 4 > 3.
        var shortfall = TaLeaveBalanceCalculator.FindShortfall(entitlements, new[] { Pending(3, 10, 3m) },
            new[] { new TaLeaveUsageSlice(new DateOnly(Year, 1, 10), 1m, true) });

        shortfall.Should().NotBeNull();
        shortfall!.Month.Should().Be(3);
        shortfall.RemainingDays.Should().Be(0m);
    }
}
