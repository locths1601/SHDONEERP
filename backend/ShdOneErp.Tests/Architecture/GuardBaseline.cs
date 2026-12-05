using ShdOneErp.Tests.TestSupport;

namespace ShdOneErp.Tests.Architecture;

/// <summary>
/// The reviewed list of violations a guard already knew about when it was written:
/// <c>backend/ShdOneErp.Tests/Architecture/Baselines/&lt;name&gt;.txt</c>, one <c>key | note</c> per line
/// (<c>#</c> starts a comment). A guard passes only when what it finds equals its baseline:
/// a violation that is not listed fails (no new ones), and a listed line that no longer matches
/// anything fails too (the list is pruned as violations are fixed, so it can only shrink).
/// The number of lines in a baseline is therefore the real number of open violations;
/// <c>check.ps1</c> prints it.
/// </summary>
public static class GuardBaseline
{
    public static string PathOf(string name) =>
        RepoPaths.PathTo("backend", "ShdOneErp.Tests", "Architecture", "Baselines", name + ".txt");

    /// <summary>key -> note, in file order.</summary>
    public static IReadOnlyDictionary<string, string> Load(string name) => Parse(File.ReadAllLines(PathOf(name)), name);

    public static IReadOnlyDictionary<string, string> Parse(IEnumerable<string> lines, string name)
    {
        var entries = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var raw in lines)
        {
            var line = raw.Trim();
            if (line.Length == 0 || line.StartsWith('#')) continue;

            var bar = line.IndexOf('|');
            var key = (bar < 0 ? line : line[..bar]).Trim();
            var note = bar < 0 ? "" : line[(bar + 1)..].Trim();
            if (note.Length == 0)
                throw new InvalidOperationException($"Baseline '{name}': the line for '{key}' has no note. Format: key | note.");
            if (!entries.TryAdd(key, note))
                throw new InvalidOperationException($"Baseline '{name}': '{key}' is listed twice.");
        }
        return entries;
    }

    /// <summary>Null when <paramref name="found"/> equals the baseline file, otherwise the failure message.</summary>
    /// <param name="name">Baseline file name without extension.</param>
    /// <param name="found">Keys of the violations found now.</param>
    /// <param name="rule">What is forbidden, with the rule file it comes from.</param>
    /// <param name="fix">How to fix a new violation properly.</param>
    public static string? Compare(string name, IEnumerable<string> found, string rule, string fix) =>
        Compare(name, Load(name), found, rule, fix);

    public static string? Compare(string name, IReadOnlyDictionary<string, string> baseline, IEnumerable<string> found, string rule, string fix)
    {
        var foundSet = found.ToHashSet(StringComparer.Ordinal);
        var added = foundSet.Where(key => !baseline.ContainsKey(key)).OrderBy(key => key, StringComparer.Ordinal).ToList();
        var stale = baseline.Keys.Where(key => !foundSet.Contains(key)).OrderBy(key => key, StringComparer.Ordinal).ToList();
        if (added.Count == 0 && stale.Count == 0) return null;

        var message = new List<string> { rule };
        if (added.Count > 0)
        {
            message.Add($"{added.Count} NEW violation(s) - {fix}");
            message.AddRange(added.Select(key => "  + " + key));
        }
        if (stale.Count > 0)
        {
            message.Add($"{stale.Count} baseline line(s) no longer match anything - delete them from Baselines/{name}.txt (the list only shrinks):");
            message.AddRange(stale.Select(key => "  - " + key));
        }
        message.Add($"Known violations in Baselines/{name}.txt: {baseline.Count}. Found now: {foundSet.Count}.");
        return string.Join(Environment.NewLine, message);
    }

    /// <summary>
    /// Files of the non-test backend projects as repo-relative paths with forward slashes, build output excluded.
    /// </summary>
    public static IEnumerable<(string RelativePath, string FullPath)> BackendSourceFiles(string searchPattern = "*.cs")
    {
        var backend = RepoPaths.PathTo("backend");
        foreach (var project in Directory.EnumerateDirectories(backend, "ShdOneErp.*").OrderBy(p => p, StringComparer.Ordinal))
        {
            if (Path.GetFileName(project) == "ShdOneErp.Tests") continue;
            foreach (var file in Directory.EnumerateFiles(project, searchPattern, SearchOption.AllDirectories).OrderBy(f => f, StringComparer.Ordinal))
            {
                var relative = Path.GetRelativePath(RepoPaths.Root, file).Replace('\\', '/');
                if (relative.Contains("/bin/") || relative.Contains("/obj/")) continue;
                yield return (relative, file);
            }
        }
    }

    /// <summary>
    /// Keys for line-level violations that stay stable when lines move: <c>path#1</c>, <c>path#2</c>, ... per file.
    /// One more occurrence in a file is a new key, one fewer makes the last key stale.
    /// </summary>
    public static IEnumerable<string> OccurrenceKeys(IEnumerable<string> relativePathPerOccurrence) =>
        relativePathPerOccurrence
            .GroupBy(path => path, StringComparer.Ordinal)
            .SelectMany(group => group.Select((path, index) => $"{path}#{index + 1}"));
}
