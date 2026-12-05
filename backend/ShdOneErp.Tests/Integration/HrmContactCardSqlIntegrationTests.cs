using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>Thẻ liên hệ nhanh trên SQL Server thật (migration 0072) — mọi thay đổi rollback.</summary>
[Collection("SqlServer")]
public class HrmContactCardSqlIntegrationTests
{
    private static string Resolve() => HrActionSqlIntegrationTests.Resolve();

    private static ShdOneErpDbContext NewContext() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);

    private static readonly string[] AllowedColumns =
    {
        "EmployeeId", "EmployeeCode", "FullName", "PositionName", "DepartmentName", "LegalEntityName",
        "WorkEmail", "WorkPhone", "EmployeeStatus", "IsAccountOnly",
    };

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task ContactCard_ReturnsOnlyWorkFields_ByEmployeeOrUser_FailClosedWithoutViewer()
    {
        await using var context = NewContext();
        await using var tx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();

        var viewer = await conn.ExecuteScalarAsync<Guid>("SELECT TOP 1 [Id] FROM [dbo].[Identity_Users] WHERE [IsActive] = 1", transaction: dbTx);
        var employee = await conn.QuerySingleAsync<(Guid Id, string Code, Guid? UserId)>(
            @"SELECT TOP 1 [Id], [EmployeeCode], [UserId] FROM [dbo].[Hrm_Employees]
              WHERE [IsDeleted] = 0 AND [UserId] IS NOT NULL ORDER BY [EmployeeCode] DESC", transaction: dbTx);
        await conn.ExecuteAsync("UPDATE [dbo].[Hrm_Employees] SET [WorkPhone] = N'0909000111' WHERE [Id] = @Id", new { employee.Id }, dbTx);

        async Task<List<IDictionary<string, object>>> Card(Guid? employeeId, Guid? userId, Guid? current) =>
            (await conn.QueryAsync("dbo.sp_Hrm_Employee_GetContactCard",
                new { EmployeeId = employeeId, UserId = userId, CurrentUserId = current }, dbTx, commandType: CommandType.StoredProcedure))
            .Select(r => (IDictionary<string, object>)r).ToList();

        var byEmployee = await Card(employee.Id, null, viewer);
        byEmployee.Should().ContainSingle();
        byEmployee[0].Keys.Should().BeSubsetOf(AllowedColumns, "thẻ liên hệ chỉ có thông tin công việc");
        byEmployee[0]["EmployeeCode"].Should().Be(employee.Code);
        byEmployee[0]["WorkPhone"].Should().Be("0909000111");

        var byUser = await Card(null, employee.UserId, viewer);
        byUser.Should().ContainSingle().Which["EmployeeId"].Should().Be(employee.Id);

        (await Card(employee.Id, null, null)).Should().BeEmpty("không có người xem → không trả gì");

        var tag = $"cc{Guid.NewGuid():N}"[..12];
        var inactive = new User(tag, tag + "@test.local", string.Empty, "Thử " + tag);
        inactive.Lock("thử", "Manual", DateTime.UtcNow);
        var accountOnly = new User(tag + "b", tag + "b@test.local", string.Empty, "Tài khoản " + tag);
        context.Users.AddRange(inactive, accountOnly);
        await context.SaveChangesAsync();

        (await Card(employee.Id, null, inactive.Id)).Should().BeEmpty("tài khoản đã khoá không xem được");
        var account = await Card(null, accountOnly.Id, viewer);
        account.Should().ContainSingle();
        account[0]["IsAccountOnly"].Should().Be(true);
        account[0]["WorkEmail"].Should().Be(tag + "b@test.local");
        account[0]["EmployeeCode"].Should().BeNull();
    }
}
