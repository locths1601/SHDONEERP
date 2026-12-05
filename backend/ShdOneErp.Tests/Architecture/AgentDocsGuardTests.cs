using System.Text.RegularExpressions;
using FluentAssertions;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Architecture;

/// <summary>
/// Keeps the documents an agent starts from honest: the root pointer files stay short and point at files
/// that exist, the rule files are in the format Claude Code loads, nothing on the agent surface points at
/// the old rules location, and every "enforced by" line of CODING_STANDARDS.md names a test that exists.
/// </summary>
[Trait("Category", "Guard")]
public class AgentDocsGuardTests
{
    private const int PointerFileMaxLines = 100;

    private static readonly Regex Backticked = new("`([^`\n]+)`", RegexOptions.CultureInvariant);

    /// <summary>A backticked token that names a file or folder of this repository.</summary>
    private static readonly Regex RepoPath = new(
        @"^(\.claude|\.agents|\.scratch|backend|database|docs|frontend|scripts)/[\w./-]+$|^[\w-]+\.(md|ps1)$", RegexOptions.CultureInvariant);

    private static string Read(params string[] segments) => File.ReadAllText(RepoPaths.PathTo(segments));

    [Fact]
    public void AgentPointerFiles_AreShort_AndPointAtExistingFiles()
    {
        var agents = Read("AGENTS.md");
        var claude = Read("CLAUDE.md");

        agents.Split('\n').Length.Should().BeLessThanOrEqualTo(PointerFileMaxLines, "AGENTS.md points, it does not explain: move text to the wiki or a rule file");
        claude.Split('\n').Length.Should().BeLessThanOrEqualTo(PointerFileMaxLines);
        claude.Should().Contain("@AGENTS.md", "CLAUDE.md imports AGENTS.md so both kinds of agent read the same pointers");

        foreach (var mustPointAt in new[] { ".claude/rules/", "CODING_STANDARDS.md", "docs/wiki/index.md", "docs/wiki/agent-playbook.md", ".scratch/ta-core/IMPLEMENTER.md", "check.ps1" })
            agents.Should().Contain(mustPointAt);

        MissingPaths(agents).Should().BeEmpty("every path AGENTS.md names must exist");
        MissingPaths(Read("CODING_STANDARDS.md")).Should().BeEmpty("every path CODING_STANDARDS.md names must exist");
    }

    [Fact]
    public void RuleFiles_AreInTheFormatClaudeCodeLoads()
    {
        // Claude Code loads .claude/rules/*.md: always when there is no `paths:` frontmatter, else when a matching file is read.
        // Cursor's .mdc extension and `globs:` key are ignored, which is how the rules once stayed out of every agent's context.
        var files = Directory.GetFiles(RepoPaths.PathTo(".claude", "rules"));
        files.Should().NotBeEmpty();

        var offenders = new List<string>();
        foreach (var file in files)
        {
            var name = Path.GetFileName(file);
            var text = File.ReadAllText(file).Replace("\r\n", "\n");
            var frontmatter = Regex.Match(text, @"\A---\n(.*?)\n---\n", RegexOptions.Singleline);

            if (!Regex.IsMatch(name, @"^\d{2}-[a-z0-9-]+\.md$")) offenders.Add($"{name}: name must be NN-kebab-case.md");
            else if (!frontmatter.Success) offenders.Add($"{name}: no frontmatter");
            else if (!Regex.IsMatch(frontmatter.Groups[1].Value, @"^description:\s*\S", RegexOptions.Multiline)) offenders.Add($"{name}: frontmatter has no description");
            else if (Regex.IsMatch(frontmatter.Groups[1].Value, @"^(globs|alwaysApply):", RegexOptions.Multiline)) offenders.Add($"{name}: use `paths:` (a YAML list), not Cursor's globs / alwaysApply");
        }

        offenders.Should().BeEmpty();
    }

    [Fact]
    public void AgentSurface_PointsAtRuleFilesThatExist()
    {
        var ruleFiles = Directory.GetFiles(RepoPaths.PathTo(".claude", "rules")).Select(f => Path.GetFileName(f)!).ToHashSet(StringComparer.Ordinal);
        var ruleFileMention = new Regex(@"\b\d{2}-[a-z0-9-]+\.mdc?\b", RegexOptions.CultureInvariant);

        var surface = new[] { RepoPaths.PathTo("AGENTS.md"), RepoPaths.PathTo("CLAUDE.md"), RepoPaths.PathTo("CODING_STANDARDS.md"), RepoPaths.PathTo("scripts", "README.md") }
            .Concat(Directory.GetFiles(RepoPaths.PathTo(".claude", "rules"), "*.md"))
            .Concat(Directory.GetFiles(RepoPaths.PathTo(".agents"), "*.md", SearchOption.AllDirectories));

        var offenders = new List<string>();
        foreach (var file in surface)
        {
            var relative = Path.GetRelativePath(RepoPaths.Root, file).Replace('\\', '/');
            var lines = File.ReadAllLines(file);
            for (var i = 0; i < lines.Length; i++)
            {
                if (lines[i].Contains(".cursor/rules", StringComparison.Ordinal)) offenders.Add($"{relative}:{i + 1}: .cursor/rules no longer exists - the rules are in .claude/rules");
                offenders.AddRange(ruleFileMention.Matches(lines[i])
                    .Select(m => m.Value)
                    .Where(mention => !ruleFiles.Contains(mention))
                    .Select(mention => $"{relative}:{i + 1}: {mention} is not a file in .claude/rules"));
            }
        }

        offenders.Should().BeEmpty();
    }

    [Fact]
    public void CodingStandards_EveryLineIsMarked_AndEveryNamedTestExists()
    {
        var numbered = File.ReadAllLines(RepoPaths.PathTo("CODING_STANDARDS.md")).Where(line => Regex.IsMatch(line, @"^\d+\. ")).ToList();
        numbered.Count.Should().BeGreaterThan(10);
        numbered.Select(line => int.Parse(line[..line.IndexOf('.')])).Should().Equal(Enumerable.Range(1, numbered.Count), "one flat list, numbered 1..n");

        var testMethods = typeof(AgentDocsGuardTests).Assembly.GetTypes()
            .SelectMany(type => type.GetMethods().Where(m => m.DeclaringType == type).Select(m => $"{type.Name}.{m.Name}"))
            .ToHashSet(StringComparer.Ordinal);

        var offenders = new List<string>();
        foreach (var line in numbered)
        {
            var number = line[..line.IndexOf('.')];
            var enforced = line.IndexOf("enforced by", StringComparison.Ordinal);
            var byReading = line.Contains("review by reading", StringComparison.Ordinal);

            if (enforced < 0 && !byReading) offenders.Add($"line {number}: not marked \"enforced by\" or \"review by reading\"");
            if (enforced < 0) continue;
            if (byReading) offenders.Add($"line {number}: marked both ways - split it");

            var named = Backticked.Matches(line[enforced..]).Select(m => m.Groups[1].Value).ToList();
            if (named.Count == 0) offenders.Add($"line {number}: \"enforced by\" names no test");
            offenders.AddRange(named
                .Where(name => !testMethods.Contains(name) && !(RepoPath.IsMatch(name) && name.Contains(".test.", StringComparison.Ordinal) && Exists(name)))
                .Select(name => $"line {number}: `{name}` is neither a test method of ShdOneErp.Tests (Class.Method) nor an existing *.test.ts file"));
        }

        offenders.Should().BeEmpty();
    }

    private static bool Exists(string repoPath)
    {
        var full = RepoPaths.PathTo(repoPath.TrimEnd('/').Split('/'));
        return File.Exists(full) || Directory.Exists(full);
    }

    /// <summary>Backticked repo paths in <paramref name="markdown"/> that do not exist (placeholders such as &lt;ticket&gt; are not paths).</summary>
    private static List<string> MissingPaths(string markdown) =>
        Backticked.Matches(markdown)
            .Select(m => m.Groups[1].Value)
            .Where(token => RepoPath.IsMatch(token) && !Exists(token))
            .Distinct()
            .ToList();
}
