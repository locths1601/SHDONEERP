using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using FluentAssertions;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Architecture;

/// <summary>
/// Rule 10: migrations are hand-written SQL files named <c>YYYYMMDD_NNNN_PascalCase.sql</c>, never edited once
/// applied to a shared database, and EF Core never creates or migrates the schema.
///
/// "Applied to a shared database" is recorded in <c>database/migrations.lock</c> (file name + canonical checksum,
/// written by <c>database/scripts/lock-migrations.ps1</c>). A locked file that changes or disappears fails here.
/// A file that is not locked yet (a lane's new migration) may still change, but must be numbered after every
/// locked one.
/// </summary>
[Trait("Category", "Guard")]
public class MigrationGuardTests
{
    private static readonly Regex FileName = new(@"^(?<date>\d{8})_(?<number>\d{4})_[A-Z][A-Za-z0-9]*\.sql$", RegexOptions.CultureInvariant);

    /// <summary>Applied long ago and immutable, so the name stays. Do not add to this list: rename a new file instead.</summary>
    private static readonly IReadOnlyDictionary<string, string> NamesKeptAsApplied = new Dictionary<string, string>
    {
        ["20261025_0005_StoredProcedures_Organization.sql"] = "underscore inside the description; applied 2026-10-25",
    };

    /// <summary>Numbers that were handed out twice before the migration ledger existed. Do not add to this list.</summary>
    private static readonly IReadOnlyDictionary<string, string> NumbersUsedTwiceAsApplied = new Dictionary<string, string>
    {
        ["0044"] = "20261116_0044_HrmSetupFoundationCatalogs.sql and 20261118_0044_TaskAttentionReminders.sql, both applied",
    };

    private static string LockPath => RepoPaths.PathTo("database", "migrations.lock");

    private static List<string> MigrationFiles() =>
        Directory.GetFiles(RepoPaths.Migrations).Select(f => Path.GetFileName(f)!).OrderBy(f => f, StringComparer.Ordinal).ToList();

    [Fact]
    public void MigrationFileNames_FollowTheConvention()
    {
        var offenders = MigrationFiles()
            .Where(name => !NamesKeptAsApplied.ContainsKey(name))
            .Where(name =>
            {
                var match = FileName.Match(name);
                return !match.Success
                    || !DateTime.TryParseExact(match.Groups["date"].Value, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _);
            })
            .ToList();

        offenders.Should().BeEmpty("rule 10 section 2: database/migrations/YYYYMMDD_NNNN_PascalCaseDescription.sql (a real date, a four-digit number)");
    }

    [Fact]
    public void MigrationNumbers_AreUsedOnce()
    {
        var duplicates = MigrationFiles()
            .Where(name => NumberOf(name) is not null)
            .GroupBy(name => NumberOf(name)!)
            .Where(g => g.Count() > 1 && !NumbersUsedTwiceAsApplied.ContainsKey(g.Key))
            .Select(g => $"{g.Key}: {string.Join(", ", g)}")
            .ToList();

        duplicates.Should().BeEmpty("a migration number is handed to one ticket only (docs/wiki/migration-ledger.md)");
    }

    [Fact]
    public void LockedMigrations_AreUnchanged()
    {
        var changed = new List<string>();
        foreach (var (name, checksum) in ReadLock())
        {
            var path = Path.Combine(RepoPaths.Migrations, name);
            if (!File.Exists(path)) changed.Add($"{name}: the file is gone");
            else if (!string.Equals(CanonicalChecksum(path), checksum, StringComparison.OrdinalIgnoreCase)) changed.Add($"{name}: the content changed");
        }

        changed.Should().BeEmpty(
            "rule 10 section 3: a migration listed in database/migrations.lock was applied to a shared database and is immutable - "
            + "restore it and write a new migration for the change");
    }

    [Fact]
    public void MigrationsNotYetLocked_ComeAfterEveryLockedOne()
    {
        var locked = ReadLock().Select(entry => entry.Name).ToHashSet(StringComparer.Ordinal);
        locked.Should().NotBeEmpty("database/migrations.lock lists the applied migrations");
        var lastLockedNumber = locked.Max(NumberOf)!;

        var insertedBefore = MigrationFiles()
            .Where(name => !locked.Contains(name) && NumberOf(name) is { } number && string.CompareOrdinal(number, lastLockedNumber) <= 0)
            .ToList();

        insertedBefore.Should().BeEmpty(
            $"a new migration takes a number above {lastLockedNumber}, the highest one in database/migrations.lock: "
            + "the runner applies files in name order and databases that already ran the locked ones would skip or misorder it");
    }

    [Fact]
    public void NoEfCoreMigration_AndNoSchemaCreationAtRuntime()
    {
        // Rule 10 section 1 / rule 50 DON'T 3. Matches code, not the Vietnamese comments that describe the ban.
        var forbidden = new Regex(
            @"\.Database\s*\.\s*(Migrate|MigrateAsync|EnsureCreated|EnsureCreatedAsync)\s*\(|:\s*Migration\b|\[Migration\(|\bModelSnapshot\b|\bMigrationBuilder\b",
            RegexOptions.CultureInvariant);

        var offenders = GuardBaseline.BackendSourceFiles()
            .SelectMany(file => File.ReadLines(file.FullPath)
                .Select((line, index) => (line, number: index + 1))
                .Where(x => !x.line.TrimStart().StartsWith("//", StringComparison.Ordinal) && forbidden.IsMatch(x.line))
                .Select(x => $"{file.RelativePath}:{x.number}"))
            .ToList();
        offenders.Should().BeEmpty("the schema changes only through database/migrations/*.sql and the migration runner");

        var efMigrationFolders = Directory.EnumerateDirectories(RepoPaths.PathTo("backend"), "Migrations", SearchOption.AllDirectories)
            .Select(dir => Path.GetRelativePath(RepoPaths.Root, dir).Replace('\\', '/'))
            .Where(dir => !dir.Contains("/bin/") && !dir.Contains("/obj/"))
            .ToList();
        efMigrationFolders.Should().BeEmpty("there is no EF Core Migrations folder in this repository");

        var designPackages = Directory.EnumerateFiles(RepoPaths.PathTo("backend"), "*.csproj", SearchOption.AllDirectories)
            .Where(csproj => Regex.IsMatch(File.ReadAllText(csproj), @"Microsoft\.EntityFrameworkCore\.(Design|Tools)\b"))
            .Select(csproj => Path.GetFileName(csproj))
            .ToList();
        designPackages.Should().BeEmpty("the EF Core design-time packages exist only to run 'dotnet ef migrations'");
    }

    [Fact]
    public void CanonicalChecksum_IgnoresLineEndingsAndBom()
    {
        var dir = Directory.CreateTempSubdirectory("shd-migration-checksum-");
        try
        {
            var lf = Path.Combine(dir.FullName, "lf.sql");
            var crlfWithBom = Path.Combine(dir.FullName, "crlf.sql");
            File.WriteAllBytes(lf, Encoding.UTF8.GetBytes("SELECT N'Chấm công';\nGO\n"));
            File.WriteAllBytes(crlfWithBom, [0xEF, 0xBB, 0xBF, .. Encoding.UTF8.GetBytes("SELECT N'Chấm công';\r\nGO\r\n")]);

            CanonicalChecksum(crlfWithBom).Should().Be(CanonicalChecksum(lf));
            CanonicalChecksum(lf).Should().Be(Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("SELECT N'Chấm công';\nGO\n"))).ToLowerInvariant());
        }
        finally
        {
            dir.Delete(recursive: true);
        }
    }

    /// <summary>The NNNN of <c>YYYYMMDD_NNNN_Name.sql</c>; null when the name does not have that shape.</summary>
    private static string? NumberOf(string fileName) =>
        Regex.Match(fileName, @"^\d{8}_(\d{4})_") is { Success: true } match ? match.Groups[1].Value : null;

    /// <summary>
    /// Same value as <c>Get-MigrationCanonicalChecksum</c> in <c>database/scripts/migration-checksum.ps1</c>:
    /// SHA-256 of the UTF-8 text without BOM and with LF line endings, so a CRLF checkout hashes the same.
    /// </summary>
    public static string CanonicalChecksum(string path)
    {
        var bytes = File.ReadAllBytes(path);
        var offset = bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF ? 3 : 0;
        var text = Encoding.UTF8.GetString(bytes, offset, bytes.Length - offset).Replace("\r\n", "\n").Replace('\r', '\n');
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant();
    }

    /// <summary>Lines <c>&lt;sha256&gt;  &lt;file name&gt;</c>; <c>#</c> starts a comment.</summary>
    private static List<(string Name, string Checksum)> ReadLock()
    {
        var entries = new List<(string Name, string Checksum)>();
        foreach (var raw in File.ReadAllLines(LockPath))
        {
            var line = raw.Trim();
            if (line.Length == 0 || line.StartsWith('#')) continue;
            var parts = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length != 2 || parts[0].Length != 64)
                throw new InvalidOperationException($"database/migrations.lock: unreadable line '{line}'. Format: <sha256>  <file name>.");
            entries.Add((parts[1], parts[0]));
        }
        return entries;
    }
}
