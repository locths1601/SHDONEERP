using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>Số liệu trang chủ trên SQL Server thật (migration 0186): đúng tổng, đủ dải, fail closed khi không có người xem.</summary>
[Collection("SqlServer")]
public class HomeOverviewSqlIntegrationTests
{
    private static ShdOneErpDbContext NewContext() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);

    private const string AdminSql = @"SELECT TOP 1 u.[Id] FROM [dbo].[Identity_Users] u
        JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
        JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
        WHERE u.[IsActive] = 1 AND g.[IsActive] = 1 AND g.[Code] = 'ADMINISTRATORS'";

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task HrHeadcount_AdminSeesAllActive_BandsAddUp_FailClosedWithoutViewer()
    {
        await using var context = NewContext();
        await using var tx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();
        var admin = await conn.ExecuteScalarAsync<Guid>(AdminSql, transaction: dbTx);

        async Task<(dynamic Summary, List<dynamic> Dept, List<dynamic> Age, List<dynamic> Trend)> Run(Guid? user)
        {
            using var grid = await conn.QueryMultipleAsync("dbo.sp_Home_HrHeadcount_GetStats", new { CurrentUserId = user }, dbTx,
                commandType: CommandType.StoredProcedure);
            return (await grid.ReadSingleAsync(), (await grid.ReadAsync()).ToList(), (await grid.ReadAsync()).ToList(), (await grid.ReadAsync()).ToList());
        }

        var expected = await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[Hrm_Employees] WHERE [IsDeleted] = 0 AND [Status] <> N'Resigned'", transaction: dbTx);
        var all = await Run(admin);
        ((int)all.Summary.Total).Should().Be(expected);
        ((int)all.Summary.MaleCount + (int)all.Summary.FemaleCount + (int)all.Summary.OtherGenderCount + (int)all.Summary.UnknownGenderCount)
            .Should().Be(expected, "giới tính chia hết tổng");
        all.Age.Should().HaveCount(6);
        all.Age.Sum(a => (int)a.Count).Should().Be(expected, "nhóm tuổi chia hết tổng");
        all.Dept.Sum(d => (int)d.Count).Should().Be(expected);
        all.Dept.Count.Should().BeLessThanOrEqualTo(9);
        all.Trend.Should().HaveCount(12);

        var none = await Run(null);
        ((int)none.Summary.Total).Should().Be(0, "không có người xem → không đếm ai");
        none.Trend.Sum(t => (int)t.HiredCount + (int)t.LeftCount).Should().Be(0);
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task CrmOverview_AdminCountsMatchLeads_FailClosedWithoutViewer()
    {
        await using var context = NewContext();
        await using var tx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();
        var admin = await conn.ExecuteScalarAsync<Guid>(AdminSql, transaction: dbTx);

        async Task<(dynamic Summary, List<dynamic> Status, List<dynamic> Trend)> Run(Guid? user)
        {
            using var grid = await conn.QueryMultipleAsync("dbo.sp_Home_CrmOverview_GetStats", new { CurrentUserId = user }, dbTx,
                commandType: CommandType.StoredProcedure);
            return (await grid.ReadSingleAsync(), (await grid.ReadAsync()).ToList(), (await grid.ReadAsync()).ToList());
        }

        var leads = await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[Crm_Leads] WHERE [IsDeleted] = 0 AND [MergedIntoLeadId] IS NULL", transaction: dbTx);
        var all = await Run(admin);
        all.Status.Should().HaveCount(8);
        all.Status.Sum(s => (int)s.Count).Should().Be(leads);
        all.Trend.Should().HaveCount(12);

        var none = await Run(null);
        ((int)none.Summary.OpenLeadCount).Should().Be(0);
        ((int)none.Summary.OpenOpportunityCount).Should().Be(0);
        none.Status.Sum(s => (int)s.Count).Should().Be(0, "không có người xem → không đếm lead nào");
        ((object?)none.Summary.WinRate90Days).Should().BeNull();
    }
}
