using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// T18 trên SQL Server thật (migration 0145 <c>Ta_CalcLogChanges</c>): ghi nhận thay đổi log idempotent, gộp thành lần chạy
/// (FK tới <c>Ta_CalcRuns</c> trong cùng lần lưu), và hai worker gộp cùng lúc không xếp một thay đổi vào hai lần chạy (RowVersion).
/// </summary>
[Collection("SqlServer")]
public class TaLogChangeRecalcSqlIntegrationTests
{
    private static readonly DateOnly LogDate = new(2099, 3, 10);

    private static ShdOneErpDbContext ContextOn(SqlConnection connection, SqlTransaction? transaction = null)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(connection).Options);
        if (transaction != null) context.Database.UseTransaction(transaction);
        return context;
    }

    private static TaLogChangeRecalcService Recalc(ShdOneErpDbContext c) => new(c, NullLogger<TaLogChangeRecalcService>.Instance);

    private static TaAttendanceLogChangedEvent Changed(Guid legalEntityId, Guid employeeId, DateOnly logDate) => new()
    {
        LogId = Guid.NewGuid(), EmployeeId = employeeId, LegalEntityId = legalEntityId, LogDate = logDate,
        LogTime = logDate.ToDateTime(new TimeOnly(8, 0)), Change = TaAttendanceLogChangedEvent.Added,
    };

    [TaEngineFact]
    public async Task RecordingTwiceAndGrouping_OnSqlServer_QueuesOneRunAndLinksEveryChangeToIt()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var a = await f.NewEmployeeAsync();
        var b = await f.NewEmployeeAsync();
        var first = Changed(f.LegalEntityId, a, LogDate);

        await using (var c = ContextOn(f.Connection, f.Transaction))
        {
            await Recalc(c).HandleAsync(first);
            await Recalc(c).HandleAsync(first with { });
            await Recalc(c).HandleAsync(Changed(f.LegalEntityId, b, LogDate.AddDays(3)));
        }
        await using (var c = ContextOn(f.Connection, f.Transaction))
            (await Recalc(c).QueuePendingRunsAsync()).Should().Be(1);

        var runs = (await f.Connection.QueryAsync<(Guid Id, string Trigger, DateTime FromDate, DateTime ToDate, Guid? RequestedByUserId)>(
            "SELECT [Id],[Trigger],[FromDate],[ToDate],[RequestedByUserId] FROM [dbo].[Ta_CalcRuns] WHERE [LegalEntityId] = @Le",
            new { Le = f.LegalEntityId }, f.Transaction)).ToList();
        runs.Should().ContainSingle();
        runs[0].Trigger.Should().Be(TaCalcTriggers.LogChanged);
        (DateOnly.FromDateTime(runs[0].FromDate), DateOnly.FromDateTime(runs[0].ToDate)).Should().Be((LogDate.AddDays(-1), LogDate.AddDays(3)));
        runs[0].RequestedByUserId.Should().BeNull();
        var changes = (await f.Connection.QueryAsync<Guid?>(
            "SELECT [RunId] FROM [dbo].[Ta_CalcLogChanges] WHERE [LegalEntityId] = @Le", new { Le = f.LegalEntityId }, f.Transaction)).ToList();
        changes.Should().HaveCount(2).And.OnlyContain(id => id == runs[0].Id);
    }

    [TaEngineFact]
    public async Task TwoWorkersGroupingAtTheSameTime_NeverQueueAChangeTwice()
    {
        const int employees = 300;
        var le = Guid.NewGuid();
        var tag = $"L{Guid.NewGuid():N}"[..9].ToUpperInvariant();
        await using var setup = new SqlConnection(TestDatabase.ConnectionString);
        await setup.OpenAsync();
        try
        {
            // Dữ liệu phải được commit để hai kết nối khác nhau cùng thấy.
            await setup.ExecuteAsync("INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN log thay đổi ' + @Tag);",
                new { Le = le, Tag = tag });
            await using (var c = ContextOn(setup))
                for (var i = 0; i < employees; i++)
                    await Recalc(c).HandleAsync(Changed(le, Guid.NewGuid(), LogDate.AddDays(i % 20)));

            async Task<int> WorkerAsync()
            {
                await using var connection = new SqlConnection(TestDatabase.ConnectionString);
                await using var context = ContextOn(connection);
                return await Recalc(context).QueuePendingRunsAsync();
            }
            var queued = await Task.WhenAll(WorkerAsync(), WorkerAsync());

            queued.Sum().Should().Be(1, "300 thay đổi trong 20 ngày của một pháp nhân gộp thành một lần chạy, chỉ một worker xếp được");
            (await setup.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_CalcRuns] WHERE [LegalEntityId] = @Le", new { Le = le }))
                .Should().Be(1);
            (await setup.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_CalcLogChanges] WHERE [LegalEntityId] = @Le AND [RunId] IS NULL",
                new { Le = le })).Should().Be(0);
        }
        finally
        {
            await setup.ExecuteAsync(
                @"DELETE FROM [dbo].[Ta_CalcLogChanges] WHERE [LegalEntityId] = @Le;
                  DELETE FROM [dbo].[Ta_CalcRuns] WHERE [LegalEntityId] = @Le;
                  DELETE FROM [dbo].[Org_LegalEntities] WHERE [Id] = @Le;", new { Le = le });
        }
    }
}
