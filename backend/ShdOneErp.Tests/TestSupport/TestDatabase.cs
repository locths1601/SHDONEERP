using Microsoft.Data.SqlClient;

namespace ShdOneErp.Tests.TestSupport;

/// <summary>
/// The ONE place that decides which database the SQL integration tests use. No other test file may
/// hold a connection string (enforced by <c>TestSourceGuardTests</c>).
///
/// Set <see cref="EnvironmentVariable"/> to point a run at a lane database
/// (<c>database/scripts/lane-db.ps1 -Name ShdOneErp_Lane_&lt;ticket&gt;</c> creates one and prints the line to set;
/// <c>check.ps1 -Database &lt;name&gt;</c> sets it for one run). Without it the tests use
/// <see cref="DefaultConnectionString"/>: integrated security on localhost, no SQL login, no password.
/// </summary>
public static class TestDatabase
{
    public const string EnvironmentVariable = "SHD_TEST_DB_CONNECTION_STRING";

    public const string DefaultConnectionString =
        "Server=localhost;Database=ShdOneErpDb;Integrated Security=True;TrustServerCertificate=True;";

    /// <summary>
    /// For wiring tests that must hand the DI container a well-formed value and never open it.
    /// It names a database that does not exist, so a test that does open it fails instead of touching real data.
    /// </summary>
    public const string NeverOpenedConnectionString =
        "Server=.;Database=WiringOnly;Integrated Security=True;TrustServerCertificate=True;";

    /// <summary>The connection string every SQL integration test must use.</summary>
    public static string ConnectionString => Resolve(Environment.GetEnvironmentVariable(EnvironmentVariable));

    /// <summary>The choice itself: the value of the environment variable when set, otherwise the default.</summary>
    public static string Resolve(string? environmentValue) =>
        string.IsNullOrWhiteSpace(environmentValue) ? DefaultConnectionString : environmentValue;

    /// <summary>
    /// For the <c>Skip</c> of a "database fact" attribute: null when the test database can be used, otherwise why not.
    /// A test that cannot reach SQL Server is SKIPPED, never passed.
    /// </summary>
    /// <param name="requirementSql">Optional scalar query returning 0 when a migration the test needs is missing.</param>
    /// <param name="requirementMissing">The skip reason when <paramref name="requirementSql"/> returns 0.</param>
    public static string? SkipReason(string? requirementSql = null, string? requirementMissing = null) =>
        SkipReasonFor(ConnectionString, requirementSql, requirementMissing);

    /// <summary><see cref="SkipReason"/> for an explicit connection string.</summary>
    public static string? SkipReasonFor(string connectionString, string? requirementSql = null, string? requirementMissing = null)
    {
        try
        {
            using var probe = new SqlConnection(connectionString);
            probe.Open();
            if (requirementSql is null) return null;

            using var requirement = new SqlCommand(requirementSql, probe);
            return Convert.ToInt32(requirement.ExecuteScalar()) == 0
                ? requirementMissing ?? "Database test thiếu migration mà test này cần."
                : null;
        }
        catch (Exception ex)
        {
            return $"Không kết nối được SQL Server (database test chọn qua biến môi trường {EnvironmentVariable}): {ex.Message}";
        }
    }
}
