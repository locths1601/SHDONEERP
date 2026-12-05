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
/// T23 trên SQL Server thật: đơn công tác dùng ĐÚNG handler tính lại của T20 (không có handler riêng). Sự kiện duyệt / hủy
/// đơn công tác → lần chạy hệ thống RequestApproved → worker T17 chạy engine thật dưới tài khoản dịch vụ → ngày công lưu có
/// (rồi không còn) phút công tác; xử lý lại cùng sự kiện không thêm lần chạy. Mọi thứ trong transaction của fixture.
/// </summary>
[Collection("SqlServer")]
public class TaMissionRecalculationSqlIntegrationTests
{
    private static ShdOneErpDbContext ContextOn(SqlConnection connection, SqlTransaction transaction)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(connection).Options);
        context.Database.UseTransaction(transaction);
        return context;
    }

    [TaEngineFact]
    public async Task ApprovingThenCancellingAMission_RecalculatesTheDay_AndReprocessingAddsNoRun()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var missionId = await f.MissionAsync(employee, D0, "Day", "08:00", "17:30");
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

        async Task<TaTimecardDay> ProcessAndReadDayAsync()
        {
            c.ChangeTracker.Clear();
            (await processor.ProcessNextAsync()).Should().BeTrue();
            c.ChangeTracker.Clear();
            return await c.TaTimecardDays.AsNoTracking().SingleAsync(d => d.EmployeeId == employee && d.WorkDate == D0);
        }

        // Duyệt → tính lại: cả ngày là công tác.
        var approved = new TaRequestApprovedEvent("Mission", missionId, employee, f.LegalEntityId, D0, D0, f.HrUserId);
        await handler.HandleAsync(approved);
        var afterApproval = await ProcessAndReadDayAsync();
        (afterApproval.MissionMinutes, afterApproval.AbsentMinutes, afterApproval.MissionCardCount, afterApproval.RecognizedCardCount)
            .Should().Be((480, 0, 1.000m, 1.000m));

        // Outbox xử lý lại cùng sự kiện: không thêm lần chạy.
        c.ChangeTracker.Clear();
        await handler.HandleAsync(approved);
        (await c.TaCalcRuns.CountAsync(r => r.LegalEntityId == f.LegalEntityId)).Should().Be(1);

        // Hủy đơn đã duyệt → tính lại: hiệu lực bị gỡ, ngày thành vắng.
        await f.ExecAsync("UPDATE [dbo].[Ta_MissionRequests] SET [Status] = N'Cancelled' WHERE [Id] = @Id", new { Id = missionId });
        await handler.HandleAsync(new TaRequestCancelledAfterApprovalEvent("Mission", missionId, employee, f.LegalEntityId, D0, D0, f.HrUserId));
        var afterCancel = await ProcessAndReadDayAsync();
        (afterCancel.MissionMinutes, afterCancel.AbsentMinutes, afterCancel.MissionCardCount, afterCancel.RecognizedCardCount)
            .Should().Be((0, 480, 0m, 0m));

        var runs = await c.TaCalcRuns.AsNoTracking().Where(r => r.LegalEntityId == f.LegalEntityId).ToListAsync();
        runs.Should().HaveCount(2).And.OnlyContain(r => r.Trigger == TaCalcTriggers.RequestApproved
                                                        && r.Status == TaCalcRunStatuses.Succeeded
                                                        && r.RequestedByUserId == null);
    }
}
