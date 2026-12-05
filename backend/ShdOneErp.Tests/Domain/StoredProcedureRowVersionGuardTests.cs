using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using FluentAssertions;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>
/// Regression guard (QA 22/11/2026 — BUG-ADM-01): mọi thao tác cần RowVersion trên hồ sơ du học lỗi 400/409 vì SP xuất
/// RowVersion bằng <c>CONVERT(VARCHAR(n), x.[RowVersion], 2)</c>. Với kiểu rowversion/timestamp SQL Server KHÔNG áp dụng
/// style 2 (hex) mà trả byte thô -> client nhận chuỗi rác. Tầng ghi luôn chờ Base64.
/// Test quét định nghĩa MỚI NHẤT của từng SP trong database/migrations và cấm mẫu này.
/// </summary>
public class StoredProcedureRowVersionGuardTests
{
    private static readonly Regex ProcHeader = new(@"CREATE\s+(?:OR\s+ALTER\s+)?PROCEDURE\s+(?:\[dbo\]\.)?\[?(\w+)\]?", RegexOptions.IgnoreCase);
    private static readonly Regex BrokenRowVersion = new(@"CONVERT\s*\(\s*N?VARCHAR\s*\(\s*\d+\s*\)\s*,\s*(?:\w+\.)?\[?RowVersion\]?\s*,\s*[12]\s*\)", RegexOptions.IgnoreCase);

    private static string MigrationsDir([CallerFilePath] string thisFile = "") =>
        Path.GetFullPath(Path.Combine(Path.GetDirectoryName(thisFile)!, "..", "..", "..", "database", "migrations"));

    /// <summary>
    /// Regression (QA 22/11/2026 — BUG-KPI-01): KPI "Top 3 Salesman" bỏ sót Sales đang Thử việc vì SP chỉ đếm Status = 'Active'.
    /// Nhân viên còn hiệu lực = Active / Probation / OnLeave (EmploymentStatuses.Effective).
    /// </summary>
    [Fact]
    public void StudentStats_TopSalesmen_CountsAllEffectiveEmployees()
    {
        var body = LatestDefinitions()["sp_Student_Directory_GetStats"].Body;

        body.Should().NotContain("e.[Status] = 'Active'");
        body.Should().Contain("e.[Status] IN ('Active', 'Probation', 'OnLeave')");
    }

    [Fact]
    public void LatestStoredProcedureDefinitions_DoNotConvertRowVersionWithHexStyle()
    {
        var latest = LatestDefinitions();

        var offenders = latest
            .Where(kv => BrokenRowVersion.IsMatch(kv.Value.Body))
            .Select(kv => $"{kv.Key} ({kv.Value.File})")
            .ToList();

        offenders.Should().BeEmpty("RowVersion phải xuất Base64 (CAST AS VARBINARY(8) ... FOR XML PATH(''), BINARY BASE64), không dùng CONVERT(..., 2)");
    }

    /// <summary>Tên SP -> (file, thân định nghĩa) của lần định nghĩa MỚI NHẤT (file sắp theo tên = thứ tự chạy).</summary>
    private static Dictionary<string, (string File, string Body)> LatestDefinitions()
    {
        var dir = MigrationsDir();
        Directory.Exists(dir).Should().BeTrue($"không tìm thấy thư mục migrations: {dir}");

        var latest = new Dictionary<string, (string File, string Body)>(StringComparer.OrdinalIgnoreCase);
        foreach (var file in Directory.GetFiles(dir, "*.sql").OrderBy(f => Path.GetFileName(f), StringComparer.Ordinal))
        {
            var text = File.ReadAllText(file);
            var batches = Regex.Split(text, @"^\s*GO\s*$", RegexOptions.Multiline);
            foreach (var batch in batches)
            {
                var m = ProcHeader.Match(batch);
                if (m.Success) latest[m.Groups[1].Value] = (Path.GetFileName(file), batch);
            }
        }
        return latest;
    }
}
