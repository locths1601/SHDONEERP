using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using ShdOneErp.Tests.TestSupport;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Ranh giới nguồn dữ liệu của bộ tính công (migration 20261206_0177): sáu phase lấy vào chỉ đọc bảng tạm NGUỒN
/// (#DaySrc, #LateEarlySrc, #LeaveSrc, #MissionSrc, #LogSrc, #OtSrc) + cấu hình; mọi lần đọc dữ liệu nhân viên thật nằm ở
/// thủ tục nguồn sp_Ta_Timecard_Src_*. Nhờ vậy thủ tục giả lập điền bảng nguồn từ đầu vào và dùng chung đúng phần biến đổi.
/// </summary>
public sealed class TaEngineSourceBoundaryTests
{
    private static readonly string[] InputPhases =
    [
        "sp_Ta_Timecard_Calc_Context", "sp_Ta_Timecard_Calc_Allowance", "sp_Ta_Timecard_Calc_Leave",
        "sp_Ta_Timecard_Calc_Mission", "sp_Ta_Timecard_Calc_Logs", "sp_Ta_Timecard_Calc_OtIntervals",
    ];

    private static readonly string[] SourceProcedures =
    [
        "sp_Ta_Timecard_Src_Context", "sp_Ta_Timecard_Src_Allowance", "sp_Ta_Timecard_Src_Leave",
        "sp_Ta_Timecard_Src_Mission", "sp_Ta_Timecard_Src_Logs", "sp_Ta_Timecard_Src_OtIntervals",
    ];

    private static readonly string[] EmployeeDataObjects =
    [
        "Hrm_Employees", "Hrm_Employments", "fn_Ta_ResolveSchedule", "Ta_DailyOverrides", "Ta_EmployeeTimeProfiles",
        "Ta_TimecardPeriods", "Ta_LateEarlyRequests", "Ta_LeaveRequests", "Ta_LeaveRequestIntervals", "Ta_MissionRequests",
        "Ta_MissionRequestIntervals", "Ta_AttendanceLogs", "Ta_OtRequests",
    ];

    [TaEngineFact]
    public async Task InputPhases_ReadNoEmployeeTables()
    {
        await using var connection = new SqlConnection(TestDatabase.ConnectionString);
        var violations = new List<string>();
        foreach (var phase in InputPhases)
        {
            var definition = await connection.ExecuteScalarAsync<string?>(
                "SELECT OBJECT_DEFINITION(OBJECT_ID(@Name))", new { Name = "dbo." + phase });
            definition.Should().NotBeNull($"{phase} phải tồn tại");
            violations.AddRange(EmployeeDataObjects
                .Where(o => definition!.Contains(o, StringComparison.OrdinalIgnoreCase))
                .Select(o => $"{phase} → {o}"));
        }

        violations.Should().BeEmpty("phase lấy vào chỉ được đọc bảng nguồn + cấu hình; dữ liệu nhân viên đọc ở sp_Ta_Timecard_Src_*");
    }

    [TaEngineFact]
    public async Task SourceProcedures_Exist()
    {
        await using var connection = new SqlConnection(TestDatabase.ConnectionString);
        var missing = new List<string>();
        foreach (var name in SourceProcedures)
        {
            var exists = await connection.ExecuteScalarAsync<int>(
                "SELECT CASE WHEN OBJECT_ID(@Name, N'P') IS NULL THEN 0 ELSE 1 END", new { Name = "dbo." + name });
            if (exists == 0) missing.Add(name);
        }

        missing.Should().BeEmpty();
    }
}
