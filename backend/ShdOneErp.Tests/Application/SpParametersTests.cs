using FluentAssertions;
using ShdOneErp.Application.Common.Interfaces;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>T03 — <see cref="SpParameters"/>: phần không cần SQL Server (phần còn lại ở SpExecutorTableParameterSqlIntegrationTests).</summary>
public class SpParametersTests
{
    [Fact]
    public void WithTimeout_RejectsZeroAndNegative()
    {
        FluentActions.Invoking(() => new SpParameters().WithTimeout(TimeSpan.Zero))
            .Should().Throw<ArgumentOutOfRangeException>();
        FluentActions.Invoking(() => new SpParameters().WithTimeout(TimeSpan.FromSeconds(-1)))
            .Should().Throw<ArgumentOutOfRangeException>();
    }

    [Fact]
    public void WithoutTimeout_LeavesTheDriverDefault()
    {
        new SpParameters(new { Any = 1 }).CommandTimeout.Should().BeNull();
    }

    [Fact]
    public void AddGuidList_ExposesWhatWillBeSent_ForFakesToInspect()
    {
        var a = Guid.NewGuid();
        var b = Guid.NewGuid();
        var values = new { LegalEntityId = Guid.NewGuid() };

        var call = new SpParameters(values)
            .AddGuidList("@EmployeeIds", new[] { b, a, b })
            .WithTimeout(TimeSpan.FromSeconds(120));

        call.Values.Should().BeSameAs(values);
        call.GuidLists.Should().ContainKey("EmployeeIds").WhoseValue.Should().Equal(b, a);
        call.CommandTimeout.Should().Be(TimeSpan.FromMinutes(2));
    }

    [Fact]
    public void AddGuidList_RejectsABlankName()
    {
        FluentActions.Invoking(() => new SpParameters().AddGuidList(" ", Array.Empty<Guid>()))
            .Should().Throw<ArgumentException>();
    }
}
