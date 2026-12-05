using FluentAssertions;
using Microsoft.Data.SqlClient;
using Xunit;

namespace ShdOneErp.Tests.TestSupport;

public class TestDatabaseTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Resolve_WithoutTheEnvironmentVariable_UsesIntegratedSecurityOnLocalhostWithNoSqlLogin(string? notSet)
    {
        var chosen = new SqlConnectionStringBuilder(TestDatabase.Resolve(notSet));

        chosen.DataSource.Should().Be("localhost");
        chosen.IntegratedSecurity.Should().BeTrue();
        chosen.UserID.Should().BeEmpty();
        chosen.Password.Should().BeEmpty();
    }

    [Fact]
    public void Resolve_WithTheEnvironmentVariable_UsesItVerbatim()
    {
        TestDatabase.Resolve("whatever-the-lane-set").Should().Be("whatever-the-lane-set");
    }

    [Fact]
    public void SkipReasonFor_AnUnreachableServer_IsAReasonNamingTheEnvironmentVariable()
    {
        var unreachable = new SqlConnectionStringBuilder
        {
            DataSource = "127.0.0.1,1",
            IntegratedSecurity = true,
            ConnectTimeout = 1,
        }.ConnectionString;

        var reason = TestDatabase.SkipReasonFor(unreachable);

        reason.Should().Contain(TestDatabase.EnvironmentVariable);
    }
}
