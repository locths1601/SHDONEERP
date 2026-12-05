using FluentAssertions;
using ShdOneErp.Domain.Entities.Ta;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>
/// T29 — điều kiện thêm cấp duyệt theo loại đơn (TA-DEC-04): một quy tắc chỉ khớp đơn đúng loại của nó, và ngưỡng là
/// "lớn hơn" (bằng ngưỡng thì không thêm cấp).
/// </summary>
public class TaApprovalLevelRuleTests
{
    private static readonly Guid Le = Guid.NewGuid();

    private static TaApprovalLevelRule Rule(string requestType, string condition, decimal? threshold = null)
        => new(Le, new TaApprovalLevelRuleValues(requestType, condition, threshold, null, 1, true, null), null);

    [Theory]
    [InlineData(3.5, true)]
    [InlineData(3.0, false)]
    [InlineData(0.5, false)]
    public void LeaveLongerThanNDays_MatchesOnlyAboveTheThreshold(decimal days, bool expected)
        => Rule("Leave", TaApprovalConditions.LeaveDaysAbove, 3m).Matches(TaApprovalFacts.ForLeave(days)).Should().Be(expected);

    [Theory]
    [InlineData("Overseas", true)]
    [InlineData("Domestic", false)]
    [InlineData("Wfh", false)]
    public void OverseasMission_MatchesOnlyOverseas(string kind, bool expected)
        => Rule("Mission", TaApprovalConditions.MissionOverseas).Matches(TaApprovalFacts.ForMission(kind)).Should().Be(expected);

    [Theory]
    [InlineData(601, true)]
    [InlineData(600, false)]
    public void OtAboveNHoursInTheMonth_ComparesTheMonthsMinutesWithTheHours(int monthMinutes, bool expected)
        => Rule("Ot", TaApprovalConditions.OtMonthHoursAbove, 10m).Matches(TaApprovalFacts.ForOt(monthMinutes)).Should().Be(expected);

    [Theory]
    [InlineData("LateEarly")]
    [InlineData("Explanation")]
    public void Always_MatchesEveryRequestOfItsType(string type)
        => Rule(type, TaApprovalConditions.Always).Matches(TaApprovalFacts.Of(type)).Should().BeTrue();

    [Fact]
    public void ARule_NeverMatchesAnotherRequestType()
    {
        Rule("Leave", TaApprovalConditions.Always).Matches(TaApprovalFacts.ForMission("Overseas")).Should().BeFalse();
        Rule("Mission", TaApprovalConditions.MissionOverseas).Matches(TaApprovalFacts.ForLeave(10m)).Should().BeFalse();
    }

    [Fact]
    public void AnInactiveRule_NeverMatches()
    {
        var rule = Rule("Leave", TaApprovalConditions.Always);
        rule.Update(new TaApprovalLevelRuleValues("Leave", TaApprovalConditions.Always, null, null, 1, false, null), null);

        rule.Matches(TaApprovalFacts.ForLeave(1m)).Should().BeFalse();
    }

    [Theory]
    [InlineData("Leave", "MissionOverseas", null, "CONDITION_NOT_FOR_TYPE")]
    [InlineData("Ot", "LeaveDaysAbove", 3, "CONDITION_NOT_FOR_TYPE")]
    [InlineData("Leave", "LeaveDaysAbove", null, "THRESHOLD_REQUIRED")]
    [InlineData("Leave", "LeaveDaysAbove", 0, "THRESHOLD_OUT_OF_RANGE")]
    [InlineData("Ot", "OtMonthHoursAbove", 10000, "THRESHOLD_OUT_OF_RANGE")]
    [InlineData("Payroll", "Always", null, "REQUEST_TYPE_INVALID")]
    [InlineData("Leave", "Sometimes", null, "CONDITION_INVALID")]
    public void Check_RefusesAConditionThatDoesNotFitTheRequestType_OrAMissingThreshold(string type, string condition, int? threshold, string code)
        => TaApprovalLevelRule.Check(new TaApprovalLevelRuleValues(type, condition, threshold, null, 1, true, null))!.Code.Should().Be(code);

    [Fact]
    public void Normalize_DropsTheThresholdOfAConditionWithoutOne()
        => TaApprovalLevelRule.Normalize(new TaApprovalLevelRuleValues(" mission ", "MissionOverseas", 5m, null, 1, true, "  "))
            .Should().Be(new TaApprovalLevelRuleValues("Mission", "MissionOverseas", null, null, 1, true, null));
}
