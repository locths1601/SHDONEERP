using FluentAssertions;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Architecture;

/// <summary>
/// Rule 15 section 1 and rule 50 DON'T 2: the read side goes through stored procedures and <c>ISpExecutor</c>,
/// never through EF Core. Every file in <c>Persistence/StoredProcedures/ReadServices</c> must use
/// <c>ISpExecutor</c> and must not touch the EF model. Files that broke this when the guard was written are in
/// <c>Baselines/read-services-not-stored-procedure-only.txt</c>.
/// </summary>
[Trait("Category", "Guard")]
public class ReadServiceStoredProcedureGuardTests
{
    private static readonly string[] EfTokens =
    [
        "DbSet<", "Microsoft.EntityFrameworkCore", "DbContext", ".ToListAsync(", "FirstOrDefaultAsync(", "SingleOrDefaultAsync(",
        "AnyAsync(", "CountAsync(", ".AsNoTracking(", ".FromSql", ".SqlQuery",
    ];

    [Fact]
    public void EveryReadServiceFile_UsesISpExecutor_AndNoEfCore()
    {
        var folder = RepoPaths.PathTo("backend", "ShdOneErp.Infrastructure", "Persistence", "StoredProcedures", "ReadServices");
        var files = Directory.GetFiles(folder, "*.cs", SearchOption.AllDirectories);
        files.Length.Should().BeGreaterThan(40, $"the read services are expected in {folder}");

        var offenders = files
            .Where(file =>
            {
                var source = File.ReadAllText(file);
                return !source.Contains("ISpExecutor", StringComparison.Ordinal)
                    || EfTokens.Any(token => source.Contains(token, StringComparison.Ordinal));
            })
            .Select(file => Path.GetFileName(file));

        var failure = GuardBaseline.Compare(
            "read-services-not-stored-procedure-only",
            offenders,
            "Rule 15 section 1 / rule 50 DON'T 2: a read service reads through stored procedures and ISpExecutor, never through EF Core.",
            "call a stored procedure through ISpExecutor; code that needs the DbContext belongs to the write side, in another folder.");
        failure.Should().BeNull();
    }
}
