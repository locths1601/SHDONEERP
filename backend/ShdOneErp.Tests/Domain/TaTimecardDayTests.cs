using System.Reflection;
using FluentAssertions;
using ShdOneErp.Domain.Entities.Ta;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>T11 — ngày công: ghi kết quả engine tại chỗ, không ghi khi không đổi, xoá mềm và hồi sinh; lần chạy tính công.</summary>
public class TaTimecardDayTests
{
    private static readonly Guid Employee = Guid.NewGuid();
    private static readonly Guid LegalEntity = Guid.NewGuid();
    private static readonly DateOnly D0 = new(2099, 3, 2);
    private static readonly DateTime T1 = new(2099, 3, 3, 1, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime T2 = new(2099, 3, 4, 1, 0, 0, DateTimeKind.Utc);

    private static TaTimecardDayValues Values(int working = 480) => new()
    {
        LegalEntityId = LegalEntity, DayType = "Workday", ShiftName = "HC", RequiredMinutes = 480, WorkingMinutes = working,
        NonOtMinutes = working, AbsentMinutes = 480 - working, ShiftCardCount = 1m, WorkingCardCount = working / 480m,
        FirstIn = new DateTime(2099, 3, 2, 7, 55, 0), Ot9Minutes = 9,
    };

    [Fact]
    public void Entity_HasEveryEngineValue_WithTheSameNameAndType()
    {
        var values = typeof(TaTimecardDayValues).GetProperties(BindingFlags.Public | BindingFlags.Instance);

        values.Should().HaveCountGreaterThan(50);
        foreach (var value in values)
            typeof(TaTimecardDay).GetProperty(value.Name)?.PropertyType.Should().Be(value.PropertyType, $"TaTimecardDay phải có cột engine '{value.Name}'");
        typeof(TaTimecardDay).GetProperties().Select(p => p.Name).Should().Contain(values.Select(v => v.Name));
    }

    [Fact]
    public void NewDay_CarriesTheEngineValues_AndTheRun()
    {
        var run = Guid.NewGuid();

        var day = new TaTimecardDay(Employee, D0, Values(), run, T1);

        day.EmployeeId.Should().Be(Employee);
        day.WorkDate.Should().Be(D0);
        day.LegalEntityId.Should().Be(LegalEntity);
        day.WorkingMinutes.Should().Be(480);
        day.WorkingCardCount.Should().Be(1m);
        day.Ot9Minutes.Should().Be(9);
        day.FirstIn.Should().Be(new DateTime(2099, 3, 2, 7, 55, 0));
        day.CalcRunId.Should().Be(run);
        day.CalculatedAtUtc.Should().Be(T1);
        day.IsDeleted.Should().BeFalse();
        day.HasOverride.Should().BeFalse();
    }

    [Fact]
    public void ApplyCalculation_WithIdenticalValues_ChangesNothing()
    {
        var firstRun = Guid.NewGuid();
        var day = new TaTimecardDay(Employee, D0, Values(), firstRun, T1);

        var changed = day.ApplyCalculation(Values(), Guid.NewGuid(), T2);

        changed.Should().BeFalse();
        day.CalcRunId.Should().Be(firstRun);
        day.CalculatedAtUtc.Should().Be(T1);
        day.UpdatedAtUtc.Should().BeNull();
    }

    [Fact]
    public void ApplyCalculation_WithDifferentValues_UpdatesInPlace()
    {
        var day = new TaTimecardDay(Employee, D0, Values(), Guid.NewGuid(), T1);
        var id = day.Id;
        var secondRun = Guid.NewGuid();

        var changed = day.ApplyCalculation(Values(working: 240), secondRun, T2);

        changed.Should().BeTrue();
        day.Id.Should().Be(id);
        day.WorkingMinutes.Should().Be(240);
        day.AbsentMinutes.Should().Be(240);
        day.WorkingCardCount.Should().Be(0.5m);
        day.CalcRunId.Should().Be(secondRun);
        day.CalculatedAtUtc.Should().Be(T2);
        day.UpdatedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public void SoftDelete_KeepsTheValues_AndApplyCalculationRevives()
    {
        var day = new TaTimecardDay(Employee, D0, Values(), Guid.NewGuid(), T1);

        day.SoftDelete(Guid.NewGuid(), T2).Should().BeTrue();
        day.IsDeleted.Should().BeTrue();
        day.WorkingMinutes.Should().Be(480);
        day.SoftDelete(Guid.NewGuid(), T2).Should().BeFalse("đã xoá mềm rồi");

        // Cùng giá trị nhưng dòng đang bị xoá mềm → vẫn là thay đổi (hồi sinh).
        day.ApplyCalculation(Values(), Guid.NewGuid(), T2).Should().BeTrue();
        day.IsDeleted.Should().BeFalse();
    }

    [Fact]
    public void CalcRun_StartsRunning_ThenSucceedsOrFails_Once()
    {
        var user = Guid.NewGuid();
        var run = TaCalcRun.Start(TaCalcTriggers.Manual, LegalEntity, D0, D0.AddDays(1), user, "{}", T1);

        run.Status.Should().Be(TaCalcRunStatuses.Running);
        run.StartedAtUtc.Should().Be(T1);
        run.RequestedByUserId.Should().Be(user);

        run.Succeed(1, 2, T2, 37);

        run.Status.Should().Be(TaCalcRunStatuses.Succeeded);
        run.EmployeeCount.Should().Be(1);
        run.DayRowCount.Should().Be(2);
        run.DurationMs.Should().Be(37);
        run.FinishedAtUtc.Should().Be(T2);
        var again = () => run.Fail("{}", T2, 1);
        again.Should().Throw<ShdOneErp.Domain.Common.BusinessRuleViolationException>();
    }

    [Theory]
    [InlineData("Whenever")]
    [InlineData("")]
    public void CalcRun_RejectsAnUnknownTrigger(string trigger)
    {
        var act = () => TaCalcRun.Start(trigger, LegalEntity, D0, D0, null, null, T1);
        act.Should().Throw<ShdOneErp.Domain.Common.BusinessRuleViolationException>();
    }

    [Theory]
    [InlineData("BeforeJoinedDate", true)]
    [InlineData("AfterStoppedDate", true)]
    [InlineData("NoSchedule", false)]
    [InlineData("MissingOut", false)]
    [InlineData(null, false)]
    public void OnlyBeforeJoiningAndAfterLeaving_AreNotEffectiveDays(string? status, bool notEffective)
        => TaCalculationStatuses.IsNotEffective(status).Should().Be(notEffective);
}
