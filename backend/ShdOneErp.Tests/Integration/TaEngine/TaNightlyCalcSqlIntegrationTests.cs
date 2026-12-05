using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// T33 trên SQL Server thật: job hằng đêm xếp hàng → worker T17 chạy engine thật dưới tài khoản dịch vụ → ngày công D-3 … hôm qua
/// được tính, ngày của nhân viên đã nghỉ bị xoá mềm, ngày thuộc kỳ đã khóa không bị đụng, chạy lại trong đêm không thêm lần chạy.
/// Mọi thứ trong transaction của <see cref="TaGoldenFixture"/>.
/// </summary>
[Collection("SqlServer")]
public class TaNightlyCalcSqlIntegrationTests
{
    /// <summary>Đêm 05/3/2099 → tính 02/3 (D0, thứ 2) … 04/3.</summary>
    private static readonly DateOnly Night = D0.AddDays(3);

    private static ShdOneErpDbContext ContextOn(SqlConnection connection, SqlTransaction transaction)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(connection).Options);
        context.Database.UseTransaction(transaction);
        return context;
    }

    [TaEngineFact]
    public async Task TheNightlyRun_CalculatesUnlockedDays_AsTheServiceUser_SoftDeletesDaysOfLeavers_AndRunsOncePerNight()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var worker = await f.NewEmployeeAsync();
        await f.LogsAsync(worker, D0, "07:55", "17:35");
        var leaver = await f.NewEmployeeAsync();
        await using var c = ContextOn(f.Connection, f.Transaction);
        var sp = new TaTransactionSpExecutor(f.Connection, f.Transaction);
        var nobody = new Mock<ICurrentUser>();
        var read = new TaTimecardRunReadService(sp, nobody.Object);
        var queue = new TaCalcRunService(c, nobody.Object, Mock.Of<IPermissionResolver>(), read);
        var serviceUser = await new TaTimecardServiceUser(c).GetUserIdAsync();
        serviceUser.Should().NotBeNull("migration 20261205_0136 tạo tài khoản dịch vụ tính công");
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(serviceUser!.Value, It.IsIn(ViewPermission, ManagePermission), f.LegalEntityId,
            It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var processor = new TaCalcRunProcessor(c, permissions.Object, new TaTimecardEngine(sp), read, new TaTimecardServiceUser(c),
            NullLogger<TaCalcRunProcessor>.Instance);

        async Task ProcessAllAsync()
        {
            // Job xếp cho MỌI pháp nhân trong DB; lần chạy của pháp nhân khác thất bại ở kiểm quyền (mock) — không ảnh hưởng phép thử.
            c.ChangeTracker.Clear();
            while (await processor.ProcessNextAsync()) c.ChangeTracker.Clear();
        }

        // Người nghỉ việc đã có ngày công 02/3 … 04/3 từ một lần tính trước, rồi hợp đồng kết thúc 02/3.
        await queue.EnqueueSystemRunAsync(TaCalcTriggers.LogChanged, f.LegalEntityId, new[] { leaver }, D0, D0.AddDays(2));
        await ProcessAllAsync();
        (await c.TaTimecardDays.CountAsync(d => d.EmployeeId == leaver && !d.IsDeleted)).Should().Be(3);
        await f.SetEmploymentEndAsync(leaver, "2099-03-02");

        // 04/3 thuộc kỳ đã khóa; 02/3 … 03/3 không thuộc kỳ nào (Q-PERIOD-1: coi như chưa khóa).
        var locked = new TaTimecardPeriod(f.LegalEntityId, "K0304", D0.AddDays(2), D0.AddDays(2), f.HrUserId);
        foreach (var status in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
            locked.TransitionTo(status, null, f.HrUserId, DateTime.UtcNow);
        c.TaTimecardPeriods.Add(locked);
        await c.SaveChangesAsync();
        c.ChangeTracker.Clear();

        var job = new TaNightlyCalcJob(c, queue);
        var result = await job.RunAsync(Night);
        await ProcessAllAsync();
        var again = await job.RunAsync(Night);

        var nightly = await c.TaCalcRuns.AsNoTracking()
            .Where(r => r.LegalEntityId == f.LegalEntityId && r.Trigger == TaCalcTriggers.Nightly).ToListAsync();
        nightly.Should().HaveCount(2, "chạy lại trong cùng đêm không tạo thêm lần chạy; đoạn chưa khóa và đoạn đã khóa mỗi đoạn một lần (T31)");
        result.RunIds.Should().Contain(nightly.Select(r => r.Id), "job xếp cho mọi pháp nhân trong DB");
        again.RunIds.Should().BeEquivalentTo(result.RunIds);
        var run = nightly.Single(r => r.FromDate == D0);
        (run.Status, run.RequestedByUserId, run.FromDate, run.ToDate).Should().Be((TaCalcRunStatuses.Succeeded, (Guid?)null, D0, D0.AddDays(1)),
            run.ErrorJson);
        var skipped = nightly.Single(r => r.FromDate == D0.AddDays(2));
        (skipped.Status, skipped.ToDate, skipped.DayRowCount).Should().Be((TaCalcRunStatuses.Skipped, D0.AddDays(2), 0),
            "đoạn thuộc kỳ đã khóa được ghi nhận là bỏ qua, không lỗi (T31)");
        skipped.ErrorJson.Should().Contain("TA_PERIOD_LOCKED");

        var days = await c.TaTimecardDays.AsNoTracking().Where(d => d.EmployeeId == worker || d.EmployeeId == leaver).ToListAsync();
        days.Where(d => d.EmployeeId == worker).Select(d => (d.WorkDate, d.CalcRunId)).Should()
            .BeEquivalentTo(new[] { (D0, (Guid?)run.Id), (D0.AddDays(1), (Guid?)run.Id) }, "04/3 thuộc kỳ đã khóa nên không được tính");
        days.Single(d => d.EmployeeId == worker && d.WorkDate == D0).WorkingMinutes.Should().Be(480);
        days.Where(d => d.EmployeeId == leaver).OrderBy(d => d.WorkDate).Select(d => (d.WorkDate, d.IsDeleted)).Should().Equal(
            (D0, false),                // còn hiệu lực ngày cuối hợp đồng
            (D0.AddDays(1), true),      // sau ngày nghỉ việc → xoá mềm
            (D0.AddDays(2), false));    // kỳ đã khóa → giữ nguyên
    }
}
