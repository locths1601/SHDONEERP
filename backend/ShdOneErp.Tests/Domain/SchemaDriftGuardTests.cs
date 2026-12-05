using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using Xunit.Abstractions;

namespace ShdOneErp.Tests.Domain;

/// <summary>
/// Regression guard: đối chiếu model EF Core với schema thật trên SQL Server để phát hiện
/// entity có thuộc tính mà bảng trong DB chưa có cột tương ứng.
///
/// Loại drift này khiến mọi lệnh INSERT/UPDATE vào bảng đó ném
/// "Invalid column name '...'" -> endpoint trả 500. Đã xảy ra thật với
/// Party_Parties.DeletedAtUtc, Adm_ApplicationDocumentLinks.*, Wf_Definitions.*.
///
/// Test này cần kết nối SQL Server; nếu môi trường không có DB thì test bị skip
/// (KHÔNG tính là PASS). Database test do TestSupport/TestDatabase chọn.
/// </summary>
public class SchemaDriftGuardTests
{
    /// <summary>
    /// Fact chỉ chạy khi SQL Server thực sự truy cập được. Nếu không có DB thì test được
    /// đánh dấu Skipped (KHÔNG phải Passed) - đúng nguyên tắc "không xác minh được thì
    /// ghi NOT_VERIFIED, không nâng thành PASS".
    /// </summary>
    public sealed class DatabaseFactAttribute : FactAttribute
    {
        public DatabaseFactAttribute()
        {
            Skip = TestDatabase.SkipReason();
        }
    }

    [DatabaseFact]
    public void EfModelColumns_MatchDatabaseSchema()
    {
        var connectionString = TestDatabase.ConnectionString;

        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseSqlServer(connectionString)
            .Options;

        using var context = new ShdOneErpDbContext(options);
        var model = context.Model;

        var dbColumns = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
        using (var conn = new SqlConnection(connectionString))
        {
            conn.Open();
            using var cmd = new SqlCommand(
                "SELECT t.name, c.name FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id", conn);
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                var table = reader.GetString(0);
                var column = reader.GetString(1);
                if (!dbColumns.TryGetValue(table, out var set))
                {
                    set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    dbColumns[table] = set;
                }
                set.Add(column);
            }
        }

        var drift = new List<string>();

        foreach (var entityType in model.GetEntityTypes())
        {
            var tableName = entityType.GetTableName();
            if (string.IsNullOrEmpty(tableName))
                continue;

            if (!dbColumns.TryGetValue(tableName, out var columns))
            {
                drift.Add($"TABLE MISSING: {tableName} (entity {entityType.ClrType.Name})");
                continue;
            }

            foreach (var property in entityType.GetProperties())
            {
                var columnName = property.GetColumnName();
                if (string.IsNullOrEmpty(columnName))
                    continue;

                if (!columns.Contains(columnName))
                {
                    drift.Add($"COLUMN MISSING: {tableName}.{columnName} " +
                              $"(entity {entityType.ClrType.Name}.{property.Name})");
                }
            }
        }

        drift.Should().BeEmpty(
            because: "Mọi cột trong entity phải tồn tại trong DB, nếu không mọi lệnh ghi sẽ ném " +
                     "'Invalid column name' và trả HTTP 500.");
    }

    /// <summary>
    /// Cột kiểu rowversion/timestamp trong DB phải được EF khai báo là RowVersion (để SQL Server tự sinh).
    /// Nếu không, mọi INSERT sẽ ném "Cannot insert an explicit value into a timestamp column" → HTTP 500.
    /// Đã xảy ra thật với Wf_Instances / Wf_Definitions (phát hiện khi làm HRM-EMP-001 E2).
    /// </summary>
    [DatabaseFact]
    public void TimestampColumns_AreMappedAsRowVersion()
    {
        var connectionString = TestDatabase.ConnectionString;
        using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(connectionString).Options);

        var timestampColumns = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var conn = new SqlConnection(connectionString))
        {
            conn.Open();
            using var cmd = new SqlCommand(
                "SELECT t.name + '.' + c.name FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id " +
                "JOIN sys.types ty ON ty.user_type_id = c.user_type_id WHERE ty.name = 'timestamp'", conn);
            using var reader = cmd.ExecuteReader();
            while (reader.Read()) timestampColumns.Add(reader.GetString(0));
        }

        var wrong = new List<string>();
        foreach (var entityType in context.Model.GetEntityTypes())
        {
            var table = entityType.GetTableName();
            if (string.IsNullOrEmpty(table)) continue;
            foreach (var property in entityType.GetProperties())
            {
                var column = property.GetColumnName();
                if (string.IsNullOrEmpty(column) || !timestampColumns.Contains($"{table}.{column}")) continue;
                if (!property.IsConcurrencyToken || property.ValueGenerated != Microsoft.EntityFrameworkCore.Metadata.ValueGenerated.OnAddOrUpdate)
                    wrong.Add($"{table}.{column} (entity {entityType.ClrType.Name}.{property.Name})");
            }
        }

        wrong.Should().BeEmpty(because: "cột rowversion phải khai báo .IsRowVersion(), nếu không mọi lệnh thêm mới trả HTTP 500.");
    }
}
