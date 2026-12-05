using System.Reflection;

namespace ShdOneErp.Tests.TestSupport;

/// <summary>
/// The one way for a test to find files of the checkout it was built from (source files, migrations,
/// scripts). Never build such a path from <see cref="AppContext.BaseDirectory"/> or a caller file path:
/// the build output can live anywhere (<c>dotnet test --artifacts-path &lt;dir&gt;</c>).
///
/// The root is found by walking up to <c>backend/ShdOneErp.sln</c>, starting from the test project
/// directory stamped into the assembly at build time (see ShdOneErp.Tests.csproj), then from the
/// build output directory.
/// </summary>
public static class RepoPaths
{
    /// <summary>Key of the assembly metadata written by ShdOneErp.Tests.csproj.</summary>
    private const string ProjectDirectoryKey = "ShdOneErp.Tests.ProjectDirectory";

    private static readonly Lazy<string> LazyRoot = new(() => FindRoot(StampedProjectDirectory(), AppContext.BaseDirectory));

    /// <summary>The checkout root: the directory that holds <c>backend/</c>, <c>database/</c> and <c>frontend/</c>.</summary>
    public static string Root => LazyRoot.Value;

    public static string Migrations => PathTo("database", "migrations");

    /// <summary>Absolute path of a file or directory given relative to <see cref="Root"/>.</summary>
    public static string PathTo(params string[] segments) => Path.Combine([Root, .. segments]);

    /// <summary>Walks up from each start directory in turn and returns the first checkout root found.</summary>
    public static string FindRoot(params string?[] startDirectories)
    {
        foreach (var start in startDirectories)
        {
            if (string.IsNullOrWhiteSpace(start)) continue;
            for (var dir = new DirectoryInfo(start); dir is not null; dir = dir.Parent)
            {
                if (File.Exists(Path.Combine(dir.FullName, "backend", "ShdOneErp.sln"))) return dir.FullName;
            }
        }

        throw new InvalidOperationException(
            "Repo root not found: no parent directory holds backend/ShdOneErp.sln. Looked upwards from: "
            + string.Join(" | ", startDirectories.Where(s => !string.IsNullOrWhiteSpace(s))));
    }

    private static string? StampedProjectDirectory() =>
        typeof(RepoPaths).Assembly
            .GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(a => a.Key == ProjectDirectoryKey)?.Value;
}
