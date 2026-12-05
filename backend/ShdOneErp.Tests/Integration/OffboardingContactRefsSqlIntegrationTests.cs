using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// Migration 0073: hồ sơ nghỉ việc / "Đơn nghỉ việc của tôi" trả mã định danh quản lý trực tiếp, bước duyệt trả tài khoản người duyệt
/// — để giao diện gắn tên + mã NV + nút liên hệ nhanh. Chỉ đọc, không ghi.
/// </summary>
[Collection("SqlServer")]
public class OffboardingContactRefsSqlIntegrationTests
{
    private static OffboardingReadService Read() =>
        new(new SpExecutor(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DefaultConnection"] = TestDatabase.ConnectionString,
        }).Build(), NullLogger<SpExecutor>.Instance));

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task CaseAndMyContext_CarryManagerIdAndCode_StepsCarryApproverUser()
    {
        await using var conn = new SqlConnection(TestDatabase.ConnectionString);
        // Hồ sơ nghỉ việc có quản lý trực tiếp (theo phân công chính, không có thì theo hồ sơ nhân viên)
        var sample = await conn.QueryFirstOrDefaultAsync<(Guid CaseId, Guid? UserId, Guid ManagerId, string ManagerCode)?>(
            @"SELECT TOP 1 c.[Id], e.[UserId], me.[Id], me.[EmployeeCode]
              FROM [dbo].[Hrm_OffboardingCases] c
              JOIN [dbo].[Hrm_Employees] e ON e.[Id] = c.[EmployeeId]
              OUTER APPLY (SELECT TOP 1 w.[ReportingManagerEmployeeId] FROM [dbo].[Hrm_WorkAssignments] w
                           WHERE w.[EmploymentId] = c.[EmploymentId] AND w.[EffectiveFrom] <= CAST(SYSUTCDATETIME() AS DATE)
                           ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC) wa
              JOIN [dbo].[Hrm_Employees] me ON me.[Id] = COALESCE(wa.[ReportingManagerEmployeeId], e.[DirectManagerEmployeeId])
              ORDER BY c.[CreatedAtUtc] DESC");
        if (sample is null) return; // DB chưa có hồ sơ nghỉ việc nào có quản lý — không có gì để kiểm

        var row = await Read().GetByIdAsync(sample.Value.CaseId);
        row.Should().NotBeNull();
        row!.ManagerEmployeeId.Should().Be(sample.Value.ManagerId);
        row.ManagerEmployeeCode.Should().Be(sample.Value.ManagerCode);

        var assigned = await conn.ExecuteScalarAsync<Guid?>(
            "SELECT TOP 1 [ApproverUserId] FROM [dbo].[Hrm_ApprovalTasks] WHERE [ProcessCode] = N'OFFBOARDING' AND [EntityId] = @Id AND [ApproverUserId] IS NOT NULL",
            new { Id = sample.Value.CaseId });
        if (assigned.HasValue)
            row.Steps.Select(s => s.ApproverUserId).Should().Contain(assigned);

        if (sample.Value.UserId is { } userId)
        {
            var me = await Read().GetMyContextAsync(userId);
            if (me?.Employment is { } employment)
                employment.ManagerEmployeeCode.Should().NotBeNullOrEmpty();
        }
    }
}
