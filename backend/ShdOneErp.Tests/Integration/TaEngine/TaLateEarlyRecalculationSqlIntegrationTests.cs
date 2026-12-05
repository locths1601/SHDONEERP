using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// T27 trên SQL Server thật: đơn vào trễ / ra sớm dùng ĐÚNG handler tính lại của T20 (không có handler riêng). Sự kiện duyệt /
/// hủy đơn → lần chạy hệ thống RequestApproved phủ MỌI ngày của đơn → worker T17 chạy engine thật dưới tài khoản dịch vụ →
/// trễ sau miễn của các ngày lưu thay đổi (rồi trở lại); xử lý lại cùng sự kiện không thêm lần chạy.
/// </summary>
[Collection("SqlServer")]
public class TaLateEarlyRecalculationSqlIntegrationTests
{
    private static ShdOneErpDbContext ContextOn(SqlConnection connection, SqlTransaction transaction)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(connection).Options);
        context.Database.UseTransaction(transaction);
        return context;
    }

    [TaEngineFact]
    public async Task ApprovingThenCancellingALateEarlyRequest_RecalculatesEveryCoveredDay_AndReprocessingAddsNoRun()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var days = new[] { D0, D0.AddDays(1) };
        foreach (var day in days) await f.LogsAsync(employee, day, "08:12", "17:30");
        var requestId = await f.LateEarlyRequestAsync(employee, D0, D0.AddDays(1), lateInMinutes: 30, earlyOutMinutes: 0);
        await using var c = ContextOn(f.Connection, f.Transaction);
        var sp = new TaTransactionSpExecutor(f.Connection, f.Transaction);
        var nobody = new Mock<ICurrentUser>();
        var read = new TaTimecardRunReadService(sp, nobody.Object);
        var handler = new TaTimecardRequestRecalculationHandler(new TaCalcRunService(c, nobody.Object, Mock.Of<IPermissionResolver>(), read));
        var serviceUser = await new TaTimecardServiceUser(c).GetUserIdAsync();
        serviceUser.Should().NotBeNull("migration 20261205_0136 tạo tài khoản dịch vụ tính công");
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(serviceUser!.Value, It.IsIn(ViewPermission, ManagePermission), f.LegalEntityId,
            It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var processor = new TaCalcRunProcessor(c, permissions.Object, new TaTimecardEngine(sp), read, new TaTimecardServiceUser(c),
            NullLogger<TaCalcRunProcessor>.Instance);

        async Task<List<(int RealLate, int CalcLate)>> ProcessAndReadDaysAsync()
        {
            c.ChangeTracker.Clear();
            (await processor.ProcessNextAsync()).Should().BeTrue();
            c.ChangeTracker.Clear();
            return (await c.TaTimecardDays.AsNoTracking()
                    .Where(d => d.EmployeeId == employee && d.WorkDate >= D0 && d.WorkDate <= D0.AddDays(1))
                    .OrderBy(d => d.WorkDate).ToListAsync())
                .Select(d => (d.RealLateMinutes, d.CalculatedLateMinutes)).ToList();
        }

        // Duyệt → tính lại cả hai ngày của đơn: trễ 12 nằm trong ngưỡng 10 + 30.
        var approved = new TaRequestApprovedEvent("LateEarly", requestId, employee, f.LegalEntityId, D0, D0.AddDays(1), f.HrUserId);
        await handler.HandleAsync(approved);
        (await ProcessAndReadDaysAsync()).Should().Equal((12, 0), (12, 0));

        // Outbox xử lý lại cùng sự kiện: không thêm lần chạy.
        c.ChangeTracker.Clear();
        await handler.HandleAsync(approved);
        (await c.TaCalcRuns.CountAsync(r => r.LegalEntityId == f.LegalEntityId)).Should().Be(1);

        // Hủy đơn đã duyệt → tính lại: chỉ còn ngưỡng của quy tắc (10).
        await f.ExecAsync("UPDATE [dbo].[Ta_LateEarlyRequests] SET [Status] = N'Cancelled' WHERE [Id] = @Id", new { Id = requestId });
        await handler.HandleAsync(new TaRequestCancelledAfterApprovalEvent("LateEarly", requestId, employee, f.LegalEntityId, D0, D0.AddDays(1), f.HrUserId));
        (await ProcessAndReadDaysAsync()).Should().Equal((12, 2), (12, 2));

        var runs = await c.TaCalcRuns.AsNoTracking().Where(r => r.LegalEntityId == f.LegalEntityId).ToListAsync();
        runs.Should().HaveCount(2).And.OnlyContain(r => r.Trigger == TaCalcTriggers.RequestApproved
                                                        && r.Status == TaCalcRunStatuses.Succeeded
                                                        && r.FromDate == D0 && r.ToDate == D0.AddDays(1));
    }
}
