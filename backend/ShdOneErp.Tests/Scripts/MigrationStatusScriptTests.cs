using System.Diagnostics;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Scripts;

/// <summary>
/// database/scripts/migration-status.ps1 is what makes <c>check.ps1</c> stop in seconds when the test database is
/// behind the migration files (E04), instead of running ~8 minutes and failing dozens of unrelated tests.
/// Each case writes its own <c>__DbMigrationHistory</c> into a throw-away database on the test server.
/// </summary>
public class MigrationStatusScriptTests : IClassFixture<MigrationStatusScriptTests.ProbeDatabase>
{
    private readonly ProbeDatabase _probe;

    public MigrationStatusScriptTests(ProbeDatabase probe) => _probe = probe;

    private static string[] MigrationIds() => Directory.GetFiles(RepoPaths.Migrations, "*.sql")
        .Select(Path.GetFileNameWithoutExtension)
        .Select(id => id!)
        .OrderBy(id => id, StringComparer.Ordinal)
        .ToArray();

    [ProbeFact]
    public void DatabaseMissingOneMigration_FailsNamingTheFileAndTheLaneDbCommand()
    {
        var ids = MigrationIds();
        _probe.SetAppliedMigrations(ids[..^1]);

        var (exitCode, output) = RunScript("-Server", _probe.Server, "-Database", _probe.Name);

        exitCode.Should().Be(1, "1 means the database is behind the files. Output: {0}", output);
        output.Should().Contain(ids[^1] + ".sql");
        output.Should().Contain($"lane-db.ps1 -Name {_probe.Name}");
        output.Should().NotContain(ids[^2] + ".sql", "only the missing file is named");
    }

    [ProbeFact]
    public void AppliedMigrationWithoutAFile_IsAWarningNotAFailure()
    {
        const string otherBranch = "20991231_9999_FromAnotherBranch";
        _probe.SetAppliedMigrations([.. MigrationIds(), otherBranch]);

        var (exitCode, output) = RunScript("-Server", _probe.Server, "-Database", _probe.Name);

        exitCode.Should().Be(0, "a migration of another branch must not fail the check. Output: {0}", output);
        output.Should().Contain("up to date");
        output.Should().Contain("warning").And.Contain(otherBranch);
    }

    [ProbeFact]
    public void DatabaseWithEveryFileApplied_IsUpToDate()
    {
        _probe.SetAppliedMigrations(MigrationIds());

        var (exitCode, output) = RunScript("-Server", _probe.Server, "-Database", _probe.Name);

        exitCode.Should().Be(0, "Output: {0}", output);
        output.Should().Contain("up to date");
        output.Should().NotContain("warning");
    }

    [WindowsFact]
    public void UnreachableServer_IsNotCompared_RatherThanFailed()
    {
        // Port 1 on loopback is never a SQL Server.
        var (exitCode, output) = RunScript("-Server", "127.0.0.1,1", "-Database", "ShdOneErp_Lane_Unreachable");

        exitCode.Should().Be(3, "3 means 'could not compare'; check.ps1 then runs as before. Output: {0}", output);
        output.Should().Contain("not compared");
    }

    private static (int ExitCode, string Output) RunScript(params string[] arguments)
    {
        var start = new ProcessStartInfo("powershell.exe")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        foreach (var argument in new[] { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
                     RepoPaths.PathTo("database", "scripts", "migration-status.ps1") }.Concat(arguments))
        {
            start.ArgumentList.Add(argument);
        }

        using var process = Process.Start(start)!;
        var stdout = process.StandardOutput.ReadToEndAsync();
        var stderr = process.StandardError.ReadToEndAsync();
        if (!process.WaitForExit(60_000))
        {
            process.Kill(entireProcessTree: true);
            throw new TimeoutException("migration-status.ps1 did not exit within 60 seconds.");
        }

        return (process.ExitCode, stdout.Result + stderr.Result);
    }

    private sealed class WindowsFactAttribute : FactAttribute
    {
        public WindowsFactAttribute()
        {
            if (!OperatingSystem.IsWindows()) Skip = "migration-status.ps1 chạy bằng Windows PowerShell 5.1.";
        }
    }

    private sealed class ProbeFactAttribute : FactAttribute
    {
        public ProbeFactAttribute()
        {
            if (!OperatingSystem.IsWindows()) Skip = "migration-status.ps1 chạy bằng Windows PowerShell 5.1.";
            else Skip = TestDatabase.SkipReason() ?? ProbeDatabase.NotIntegratedSecurity();
        }
    }

    /// <summary>
    /// An empty database next to the test database, named like a lane database, dropped after the class.
    /// The script reads it with integrated security, so only an integrated-security test server is used.
    /// </summary>
    public sealed class ProbeDatabase : IDisposable
    {
        private readonly SqlConnectionStringBuilder _master;
        private bool _created;

        public ProbeDatabase()
        {
            _master = new SqlConnectionStringBuilder(TestDatabase.ConnectionString) { InitialCatalog = "master" };
            Server = _master.DataSource;
            Name = "ShdOneErp_Lane_MigStatusProbe_" + Guid.NewGuid().ToString("N")[..8];
        }

        public string Server { get; }

        public string Name { get; }

        public static string? NotIntegratedSecurity() =>
            new SqlConnectionStringBuilder(TestDatabase.ConnectionString).IntegratedSecurity
                ? null
                : "migration-status.ps1 được kiểm bằng integrated security; database test không dùng integrated security.";

        /// <summary>Replaces the history table's rows with exactly <paramref name="migrationIds"/>.</summary>
        public void SetAppliedMigrations(IEnumerable<string> migrationIds)
        {
            EnsureCreated();
            var probe = new SqlConnectionStringBuilder(_master.ConnectionString) { InitialCatalog = Name };
            using var connection = new SqlConnection(probe.ConnectionString);
            connection.Open();
            using var transaction = connection.BeginTransaction();
            Execute(connection, transaction,
                "IF OBJECT_ID(N'dbo.__DbMigrationHistory', N'U') IS NULL " +
                "CREATE TABLE dbo.__DbMigrationHistory (MigrationId NVARCHAR(150) NOT NULL PRIMARY KEY, " +
                "MigrationName NVARCHAR(250) NOT NULL, Checksum NVARCHAR(64) NOT NULL, ExecutionTimeMs INT NOT NULL); " +
                "DELETE FROM dbo.__DbMigrationHistory;");
            foreach (var id in migrationIds)
            {
                using var insert = new SqlCommand(
                    "INSERT INTO dbo.__DbMigrationHistory (MigrationId, MigrationName, Checksum, ExecutionTimeMs) VALUES (@id, @name, N'-', 0);",
                    connection, transaction);
                insert.Parameters.AddWithValue("@id", id);
                insert.Parameters.AddWithValue("@name", id + ".sql");
                insert.ExecuteNonQuery();
            }

            transaction.Commit();
        }

        public void Dispose()
        {
            if (!_created) return;
            SqlConnection.ClearAllPools();
            // Name holds only letters, digits and underscore.
            ExecuteOnMaster($"IF DB_ID(N'{Name}') IS NOT NULL BEGIN ALTER DATABASE [{Name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{Name}]; END");
        }

        private void EnsureCreated()
        {
            if (_created) return;
            ExecuteOnMaster($"CREATE DATABASE [{Name}];");
            _created = true;
        }

        private void ExecuteOnMaster(string sql)
        {
            using var connection = new SqlConnection(_master.ConnectionString);
            connection.Open();
            Execute(connection, null, sql);
        }

        private static void Execute(SqlConnection connection, SqlTransaction? transaction, string sql)
        {
            using var command = new SqlCommand(sql, connection, transaction) { CommandTimeout = 120 };
            command.ExecuteNonQuery();
        }
    }
}
