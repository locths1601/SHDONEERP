using System.Text.RegularExpressions;
using FluentAssertions;
using Xunit;

namespace ShdOneErp.Tests.TestSupport;

/// <summary>
/// Guard: the database the SQL integration tests use is decided in <see cref="TestDatabase"/> and nowhere else,
/// and no password ever sits in a test file (rule 30: no real connection string in the repository).
/// </summary>
[Trait("Category", "Guard")]
public class TestSourceGuardTests
{
    private static readonly Regex ConnectionStringOrDatabaseChoice = new(
        @"\b(Server|Data Source|User Id|Uid|Password|Pwd)=[^;""]*;|" + TestDatabase.EnvironmentVariable,
        RegexOptions.IgnoreCase);

    [Fact]
    public void OnlyTestDatabase_HoldsAConnectionStringOrReadsTheDatabaseVariable()
    {
        var testProject = RepoPaths.PathTo("backend", "ShdOneErp.Tests");
        var theOnePlace = Path.Combine(testProject, "TestSupport", "TestDatabase.cs");
        var buildOutput = new[] { "bin", "obj" }.Select(d => Path.Combine(testProject, d) + Path.DirectorySeparatorChar).ToArray();

        // File and line only: the offending text may be a secret and must not reach the test log.
        var offenders = Directory.EnumerateFiles(testProject, "*.cs", SearchOption.AllDirectories)
            .Where(file => file != theOnePlace && !buildOutput.Any(file.StartsWith))
            .SelectMany(file => File.ReadLines(file)
                .Select((line, index) => (line, number: index + 1))
                .Where(x => ConnectionStringOrDatabaseChoice.IsMatch(x.line))
                .Select(x => $"{Path.GetRelativePath(testProject, file)}:{x.number}"))
            .ToList();

        offenders.Should().BeEmpty(
            "tests take the connection string from TestDatabase.ConnectionString (wiring tests: TestDatabase.NeverOpenedConnectionString)");
    }
}
