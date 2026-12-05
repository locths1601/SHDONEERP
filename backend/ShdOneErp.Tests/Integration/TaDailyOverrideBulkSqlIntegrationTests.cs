using System.Diagnostics;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using Xunit.Abstractions;
using TaDatabaseFact = ShdOneErp.Tests.Integration.TaScheduleResolveSqlIntegrationTests.TaDatabaseFactAttribute;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// T37 — đổi ca hàng loạt ở kích thước tối đa (200 nhân viên × 62 ngày = 12.400 ngày) trên SQL Server thật, DbContext
/// gắn interceptor nhật ký như production: ghi xong trong giới hạn, mỗi lô tối đa 1.000 ngày và có kết quả riêng.
/// Dữ liệu thử tự tạo (pháp nhân riêng, năm 2099) trong MỘT transaction và rollback cuối test.
/// </summary>
[Collection("SqlServer")]
public class TaDailyOverrideBulkSqlIntegrationTests
{
    /// <summary>Thời gian tối đa chấp nhận cho cả thao tác; mỗi lệnh SQL riêng lẻ còn bị chặn bởi command timeout 30 giây.</summary>
    private static readonly TimeSpan WholeOperationLimit = TimeSpan.FromSeconds(120);

    private readonly ITestOutputHelper _output;

    public TaDailyOverrideBulkSqlIntegrationTests(ITestOutputHelper output) => _output = output;

    [TaDatabaseFact]
    public async Task BulkOfTheMaximumSize_CompletesWithinTheLimits_AndReportsEveryChunk()
    {
        var userId = Guid.NewGuid();
        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(userId);
        currentUser.Setup(u => u.Username).Returns("t37-bulk");
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), TaScheduleWriteService.EditPermission, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseSqlServer(TestDatabase.ConnectionString).AddInterceptors(new AuditSaveChangesInterceptor(currentUser.Object)).Options);
        await using var efTx = await context.Database.BeginTransactionAsync();
        var conn = context.Database.GetDbConnection();
        var tx = efTx.GetDbTransaction();

        var tag = $"TB{Guid.NewGuid():N}"[..8].ToUpperInvariant();
        var le = Guid.NewGuid();
        var pattern = Guid.NewGuid();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN đổi ca lớn ' + @Tag);
              INSERT INTO [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift]) VALUES (@Pattern, @Le, @Tag + 'F', N'Nghỉ', NULL, 0);",
            new { Le = le, Tag = tag, Pattern = pattern }, tx);
        var employees = Enumerable.Range(1, TaScheduleWriteService.MaxBulkEmployees)
            .Select(i => new { Id = Guid.NewGuid(), Party = Guid.NewGuid(), Code = $"{tag}{i:000}", Le = le }).ToList();
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Party_Parties] ([Id],[PartyType],[Code]) VALUES (@Party, 'Person', @Code);
              INSERT INTO [dbo].[Hrm_Employees] ([Id],[EmployeeCode],[PartyId],[LegalEntityId],[Department],[JobTitle],[Status])
              VALUES (@Id, @Code, @Party, @Le, N'Thử', N'NV', 'Active');", employees, tx);
        // Một ngày đã được đổi ca từ trước → lần đổi ca hàng loạt ghi đè nó.
        await conn.ExecuteAsync(
            @"INSERT INTO [dbo].[Ta_DailyOverrides] ([Id],[EmployeeId],[LegalEntityId],[WorkDate],[DailyPatternId],[Source],[Reason])
              VALUES (NEWID(), @Emp, @Le, '2099-01-01', @Pattern, N'Import', N'Có sẵn');", new { Emp = employees[0].Id, Le = le, Pattern = pattern }, tx);

        var service = new TaScheduleWriteService(context, currentUser.Object, permissions.Object);
        var clock = Stopwatch.StartNew();
        var result = await service.BulkUpsertDailyOverridesAsync(new BulkUpsertTaDailyOverridesRequest
        {
            EmployeeIds = employees.Select(e => e.Id).ToList(), DailyPatternId = pattern, Reason = "Đổi ca tối đa",
            FromDate = new DateTime(2099, 1, 1), ToDate = new DateTime(2099, 1, 1).AddDays(TaScheduleWriteService.MaxBulkDays - 1)
        });
        clock.Stop();
        _output.WriteLine($"12.400 ngày đổi ca trong {result.Data?.Chunks.Count} lô: {clock.Elapsed.TotalSeconds:F1} giây.");

        result.Success.Should().BeTrue(result.Message);
        var data = result.Data!;
        data.Created.Should().Be(12_399);
        data.Updated.Should().Be(1);
        data.Failed.Should().Be(0);
        // 16 nhân viên × 62 ngày = 992 ngày là lô đầy; 200 nhân viên = 12 lô đầy + 1 lô 8 nhân viên.
        data.Chunks.Should().HaveCount(13).And.OnlyContain(k => k.Saved && k.Days <= 1000);
        data.Chunks.Select(k => k.Index).Should().Equal(Enumerable.Range(1, 13));
        data.Chunks.Sum(k => k.Days).Should().Be(12_400);
        data.Chunks.SelectMany(k => k.EmployeeIds).Should().Equal(employees.Select(e => e.Id));
        clock.Elapsed.Should().BeLessThan(WholeOperationLimit);

        var saved = await conn.QuerySingleAsync<(int Rows, int Manual)>(
            @"SELECT COUNT(1), SUM(CASE WHEN [Source] = N'Manual' AND [Reason] = N'Đổi ca tối đa' THEN 1 ELSE 0 END)
              FROM [dbo].[Ta_DailyOverrides] WHERE [LegalEntityId] = @Le", new { Le = le }, tx);
        saved.Should().Be((12_400, 12_400));
        var auditRows = await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[Audit_SystemLogs] WHERE [EntityName] = N'TaDailyOverride' AND [UserId] = @User", new { User = userId }, tx);
        auditRows.Should().Be(12_400, "mỗi ngày đổi ca vẫn có đúng một dòng nhật ký");
        context.ChangeTracker.Entries().Should().BeEmpty("mỗi lô nhả những gì nó đưa vào change tracker");

        await efTx.RollbackAsync();
    }
}
