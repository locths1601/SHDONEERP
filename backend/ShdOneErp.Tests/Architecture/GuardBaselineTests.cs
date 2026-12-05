using FluentAssertions;
using Xunit;

namespace ShdOneErp.Tests.Architecture;

/// <summary>The contract every guard with a baseline relies on: no new violation, and the list only shrinks.</summary>
[Trait("Category", "Guard")]
public class GuardBaselineTests
{
    private static readonly IReadOnlyDictionary<string, string> Baseline =
        GuardBaseline.Parse(["# comment", "", "Old.Thing | known since the guard was written"], "demo");

    [Fact]
    public void Passes_WhenWhatIsFoundEqualsTheBaseline() =>
        GuardBaseline.Compare("demo", Baseline, ["Old.Thing"], "rule", "fix").Should().BeNull();

    [Fact]
    public void Fails_OnAViolationThatIsNotListed()
    {
        var failure = GuardBaseline.Compare("demo", Baseline, ["Old.Thing", "New.Thing"], "rule", "fix it properly");

        failure.Should().Contain("1 NEW violation(s) - fix it properly").And.Contain("+ New.Thing");
    }

    [Fact]
    public void Fails_OnAListedLineThatNoLongerMatchesAnything_SoTheListIsPruned()
    {
        var failure = GuardBaseline.Compare("demo", Baseline, [], "rule", "fix");

        failure.Should().Contain("- Old.Thing").And.Contain("the list only shrinks");
    }

    [Fact]
    public void RejectsALineWithoutANote() =>
        FluentActions.Invoking(() => GuardBaseline.Parse(["Some.Thing"], "demo")).Should().Throw<InvalidOperationException>().WithMessage("*has no note*");

    [Fact]
    public void RejectsADuplicateKey() =>
        FluentActions.Invoking(() => GuardBaseline.Parse(["A | x", "A | y"], "demo")).Should().Throw<InvalidOperationException>().WithMessage("*listed twice*");

    [Fact]
    public void OccurrenceKeys_NumberTheOccurrencesPerFile() =>
        GuardBaseline.OccurrenceKeys(["a.cs", "b.cs", "a.cs"]).Should().BeEquivalentTo("a.cs#1", "a.cs#2", "b.cs#1");
}
