using FluentAssertions;
using Xunit;

namespace ShdOneErp.Tests.TestSupport;

public class RepoPathsTests
{
    [Fact]
    public void Root_IsTheCheckoutHoldingBackendDatabaseAndFrontend()
    {
        File.Exists(RepoPaths.PathTo("backend", "ShdOneErp.sln")).Should().BeTrue();
        File.Exists(RepoPaths.PathTo("frontend", "package.json")).Should().BeTrue();
        Directory.GetFiles(RepoPaths.Migrations, "*.sql").Should().NotBeEmpty();
    }

    [Fact]
    public void FindRoot_OutsideAnyCheckout_SaysWhichFileItLookedFor()
    {
        var outside = Directory.CreateTempSubdirectory("shd-repopaths-").FullName;
        try
        {
            var act = () => RepoPaths.FindRoot(outside);

            act.Should().Throw<InvalidOperationException>().WithMessage("*ShdOneErp.sln*");
        }
        finally
        {
            Directory.Delete(outside);
        }
    }
}
