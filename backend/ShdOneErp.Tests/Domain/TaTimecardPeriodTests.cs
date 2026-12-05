using FluentAssertions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Ta;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>
/// T30 — vòng đời kỳ công (TA_CORE_SPEC_V1 §5.1): khoảng ngày hợp lệ và ma trận chuyển trạng thái
/// Open → EmployeeConfirming → ManagerApproving → Locked → (mở lại, có lý do) → Open.
/// </summary>
public class TaTimecardPeriodTests
{
    private static readonly Guid Le = Guid.NewGuid();
    private static readonly Guid User = Guid.NewGuid();
    private static readonly DateTime Now = new(2099, 4, 2, 3, 0, 0, DateTimeKind.Utc);

    private static TaTimecardPeriod NewPeriod(string from = "2099-03-01", string to = "2099-03-31")
        => new(Le, "2099-03", DateOnly.Parse(from), DateOnly.Parse(to), User);

    /// <summary>Đưa kỳ mới tạo tới trạng thái <paramref name="status"/> theo đúng đường đi hợp lệ.</summary>
    private static TaTimecardPeriod PeriodIn(string status)
    {
        var period = NewPeriod();
        foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
        {
            if (period.Status == status) break;
            period.TransitionTo(step, null, User, Now);
        }
        period.Status.Should().Be(status);
        return period;
    }

    // ------------------------------------------------------------------ Khoảng ngày

    [Fact]
    public void New_StartsOpen_WithTrimmedCodeAndNoLockStamp()
    {
        var period = new TaTimecardPeriod(Le, "  2099-03 ", new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 31), User);

        period.Status.Should().Be(TaPeriodStatuses.Open);
        period.Code.Should().Be("2099-03");
        period.LockedAtUtc.Should().BeNull();
        period.LockedByUserId.Should().BeNull();
        period.CreatedByUserId.Should().Be(User);
    }

    [Fact]
    public void New_With62DaysInclusive_IsAccepted()
        => NewPeriod("2099-01-01", "2099-03-03").ToDate.Should().Be(new DateOnly(2099, 3, 3)); // 31 + 28 + 3 = 62 ngày

    [Fact]
    public void New_With63DaysInclusive_IsRejected()
    {
        var act = () => NewPeriod("2099-01-01", "2099-03-04");

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_PERIOD_RANGE_TOO_LONG");
    }

    [Fact]
    public void New_EndingBeforeItStarts_IsRejected()
    {
        var act = () => NewPeriod("2099-03-02", "2099-03-01");

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_PERIOD_INVALID_RANGE");
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("KY-QUA-DAI-HON-20-KYTU")]
    public void New_WithoutAUsableCode_IsRejected(string code)
    {
        var act = () => new TaTimecardPeriod(Le, code, new DateOnly(2099, 3, 1), new DateOnly(2099, 3, 31), User);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_PERIOD_CODE_INVALID");
    }

    [Theory]
    [InlineData("2099-03-31", "2099-04-30", true)]   // chạm ngày cuối
    [InlineData("2099-02-01", "2099-03-01", true)]   // chạm ngày đầu
    [InlineData("2099-03-10", "2099-03-20", true)]   // nằm trong
    [InlineData("2099-02-01", "2099-04-01", true)]   // bao trùm
    [InlineData("2099-04-01", "2099-04-30", false)]  // liền kề sau
    [InlineData("2099-02-01", "2099-02-28", false)]  // liền kề trước
    public void Overlaps_IsInclusiveOnBothEnds(string from, string to, bool expected)
        => NewPeriod().Overlaps(DateOnly.Parse(from), DateOnly.Parse(to)).Should().Be(expected);

    // ------------------------------------------------------------------ Ma trận chuyển trạng thái

    public static TheoryData<string, string, bool> Matrix()
    {
        var allowed = new HashSet<(string, string)>
        {
            (TaPeriodStatuses.Open, TaPeriodStatuses.EmployeeConfirming),
            (TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving),
            (TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked),
            (TaPeriodStatuses.Locked, TaPeriodStatuses.Open),
        };
        var data = new TheoryData<string, string, bool>();
        foreach (var from in TaPeriodStatuses.All)
            foreach (var to in TaPeriodStatuses.All)
                data.Add(from, to, allowed.Contains((from, to)));
        return data;
    }

    [Theory]
    [MemberData(nameof(Matrix))]
    public void OnlyTheFourTransitionsOfTheLifecycle_AreAllowed(string from, string to, bool allowed)
    {
        var period = PeriodIn(from);
        var act = () => period.TransitionTo(to, "Sai số công tháng 3", User, Now);

        if (allowed)
        {
            act.Should().NotThrow();
            period.Status.Should().Be(to);
            TaTimecardPeriod.CanTransition(from, to).Should().BeTrue();
        }
        else
        {
            act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_PERIOD_INVALID_TRANSITION");
            period.Status.Should().Be(from);
            TaTimecardPeriod.CanTransition(from, to).Should().BeFalse();
        }
    }

    [Fact]
    public void Lock_StampsWhoAndWhen()
    {
        var period = PeriodIn(TaPeriodStatuses.ManagerApproving);

        period.TransitionTo(TaPeriodStatuses.Locked, null, User, Now);

        period.LockedAtUtc.Should().Be(Now);
        period.LockedByUserId.Should().Be(User);
        period.UpdatedByUserId.Should().Be(User);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Reopen_WithoutAReason_IsRejected_AndTheLockStays(string? reason)
    {
        var period = PeriodIn(TaPeriodStatuses.Locked);

        var act = () => period.TransitionTo(TaPeriodStatuses.Open, reason, User, Now);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_PERIOD_REOPEN_REASON_REQUIRED");
        period.Status.Should().Be(TaPeriodStatuses.Locked);
    }

    [Fact]
    public void Reopen_WithAReasonLongerThanTheColumn_IsRejected()
    {
        var period = PeriodIn(TaPeriodStatuses.Locked);

        var act = () => period.TransitionTo(TaPeriodStatuses.Open, new string('x', TaTimecardPeriod.ReopenReasonMaxLength + 1), User, Now);

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_PERIOD_REOPEN_REASON_TOO_LONG");
    }

    [Fact]
    public void Reopen_WithAReason_OpensThePeriod_KeepsTheReason_AndClearsTheLockStamp()
    {
        var period = PeriodIn(TaPeriodStatuses.Locked);
        var other = Guid.NewGuid();

        period.TransitionTo(TaPeriodStatuses.Open, "  Sai số công tháng 3  ", other, Now.AddDays(1));

        period.Status.Should().Be(TaPeriodStatuses.Open);
        period.ReopenReason.Should().Be("Sai số công tháng 3");
        period.LockedAtUtc.Should().BeNull();
        period.LockedByUserId.Should().BeNull();
        period.UpdatedByUserId.Should().Be(other);
    }

    [Fact]
    public void IsLocked_FollowsTheStatus()
    {
        PeriodIn(TaPeriodStatuses.ManagerApproving).IsLocked.Should().BeFalse();
        PeriodIn(TaPeriodStatuses.Locked).IsLocked.Should().BeTrue();
    }
}
