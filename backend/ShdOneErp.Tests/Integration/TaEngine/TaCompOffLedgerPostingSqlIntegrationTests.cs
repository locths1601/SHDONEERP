using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// T26 — sổ nghỉ bù được ghi từ chính đường tính công (dịch vụ tính lại thật + engine thật + EF Core thật, transaction của
/// <see cref="TaGoldenFixture"/>). Quyết định chủ sản phẩm Q-COMP-1 / A4 (wiki): G9 = 90 phút OT nghỉ bù ở mức 150 % → +135 trong sổ,
/// KHÔNG phải +90 như spec §10 / notes 12 vẫn ghi; ngày công vẫn giữ phút làm thật (OtCompOffMinutes 90) và không ở mức trả tiền nào.
/// AP4 (notes 12 §10): tính lại không nhân đôi dòng, số đổi thì ghi đè tại chỗ, hủy đơn thì gỡ dòng (quy tắc S6 — xem
/// <see cref="TaCompOffLedgerEntry"/>).
/// </summary>
[Collection("SqlServer")]
public class TaCompOffLedgerPostingSqlIntegrationTests
{
    private sealed class LedgerRow
    {
        public Guid Id { get; set; }
        public Guid EmployeeId { get; set; }
        public Guid LegalEntityId { get; set; }
        public DateTime EntryDate { get; set; }
        public int Minutes { get; set; }
        public string SourceType { get; set; } = string.Empty;
        public Guid? SourceId { get; set; }
        public DateTime? ExpireDate { get; set; }
        public string? Note { get; set; }
        public DateTime? UpdatedAtUtc { get; set; }
    }

    private sealed class App : IAsyncDisposable
    {
        private readonly TaGoldenFixture _f;
        public ShdOneErpDbContext Context { get; }
        private readonly TaTimecardCalculationService _calculation;

        public App(TaGoldenFixture f)
        {
            _f = f;
            Context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(f.Connection).Options);
            Context.Database.UseTransaction(f.Transaction);
            var currentUser = new Mock<ICurrentUser>();
            currentUser.Setup(u => u.UserId).Returns(f.HrUserId);
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            _calculation = new TaTimecardCalculationService(Context, currentUser.Object, permissions.Object,
                new TaTimecardEngine(new TaTransactionSpExecutor(f.Connection, f.Transaction)), NullLogger<TaTimecardCalculationService>.Instance);
        }

        public async Task RecalculateAsync(Guid employeeId, DateOnly date)
        {
            Context.ChangeTracker.Clear();
            var result = await _calculation.RecalculateAsync(new RecalculateTaTimecardRequest
            {
                EmployeeIds = { employeeId },
                FromDate = date.ToDateTime(TimeOnly.MinValue),
                ToDate = date.ToDateTime(TimeOnly.MinValue)
            });
            result.Success.Should().BeTrue($"tính lại phải thành công ({result.ErrorCode}: {result.Message})");
        }

        public async Task<IReadOnlyList<LedgerRow>> LedgerAsync(Guid employeeId)
            => (await _f.Connection.QueryAsync<LedgerRow>(
                "SELECT [Id],[EmployeeId],[LegalEntityId],[EntryDate],[Minutes],[SourceType],[SourceId],[ExpireDate],[Note],[UpdatedAtUtc] FROM [dbo].[Ta_CompOffLedger] WHERE [EmployeeId] = @Emp ORDER BY [EntryDate],[SourceType]",
                new { Emp = employeeId }, _f.Transaction)).ToList();

        public ValueTask DisposeAsync() => Context.DisposeAsync();
    }

    private static Task SetExpiryMonthsAsync(TaGoldenFixture f, int months)
        => f.ExecAsync("UPDATE [dbo].[Ta_LegalEntitySettings] SET [CompOffExpiryMonths] = @Months WHERE [LegalEntityId] = @Le", new { Months = months, Le = f.LegalEntityId });

    [TaEngineFact]
    public async Task G9_AP4_CompOffOtPosts135_RecalculationKeepsOneRow_AChangeIsRewrittenInPlace_AndCancellingRemovesIt()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var request = await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30", compensation: "CompOff");
        var lastOut = await f.LogAsync(employee, D0, "19:00");
        await f.LogAsync(employee, D0, "08:00");
        await using var app = new App(f);

        // G9: 90 phút ở mức 1 (150 %) → +135; ngày công giữ phút làm thật và không có OT trả tiền.
        await app.RecalculateAsync(employee, D0);
        var first = (await app.LedgerAsync(employee)).Should().ContainSingle().Subject;
        (first.SourceType, first.SourceId, DateOnly.FromDateTime(first.EntryDate), first.Minutes, first.LegalEntityId, first.UpdatedAtUtc)
            .Should().Be(("Ot", (Guid?)request, D0, 135, f.LegalEntityId, (DateTime?)null));
        var day = await app.Context.TaTimecardDays.AsNoTracking().SingleAsync(d => d.EmployeeId == employee && d.WorkDate == D0);
        (day.OtCompOffMinutes, day.Ot1Minutes, day.OtApprovedMinutes).Should().Be((90, 0, 90));

        // AP4: tính lại cùng ngày không thêm dòng.
        await app.RecalculateAsync(employee, D0);
        (await app.LedgerAsync(employee)).Should().ContainSingle().Which.Should().BeEquivalentTo(first);

        // Số đổi (ra về 19:30 → 120 phút × 150 % = 180): cùng dòng, ghi đè tại chỗ.
        await f.ExecAsync("UPDATE [dbo].[Ta_AttendanceLogs] SET [LogTime] = @At WHERE [Id] = @Id", new { At = At(D0, "19:30"), Id = lastOut });
        await app.RecalculateAsync(employee, D0);
        var corrected = (await app.LedgerAsync(employee)).Should().ContainSingle().Subject;
        (corrected.Id, corrected.Minutes).Should().Be((first.Id, 180));
        corrected.UpdatedAtUtc.Should().NotBeNull();

        // Hủy đơn → tính lại: hiệu lực bị gỡ.
        await f.ExecAsync("UPDATE [dbo].[Ta_OtRequests] SET [Status] = N'Cancelled' WHERE [Id] = @Id", new { Id = request });
        await app.RecalculateAsync(employee, D0);
        (await app.LedgerAsync(employee)).Should().BeEmpty();
    }

    [TaEngineFact]
    public async Task TwoLevelsInOneRequest_HolidayDayAndNightMinutes_AreEachMultipliedByTheirOwnRate()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        // H6 với nghỉ bù: 270 phút mức 3 (lễ, ngày, 300 %) + 90 phút mức 6 (lễ, đêm, 390 %) = 810 + 351 = 1161.
        await f.OverrideAsync(employee, Holiday, "D_HC_LATE");
        var request = await f.OtTimeRangeAsync(employee, Holiday, "17:30", "23:30", compensation: "CompOff");
        await f.LogsAsync(employee, Holiday, "08:00", "23:30");
        await using var app = new App(f);

        await app.RecalculateAsync(employee, Holiday);

        var row = (await app.LedgerAsync(employee)).Should().ContainSingle().Subject;
        (row.SourceId, row.Minutes).Should().Be(((Guid?)request, 1161));
        var day = await app.Context.TaTimecardDays.AsNoTracking().SingleAsync(d => d.EmployeeId == employee && d.WorkDate == Holiday);
        (day.OtCompOffMinutes, day.Ot3Minutes, day.Ot6Minutes).Should().Be((360, 0, 0));
    }

    [TaEngineFact]
    public async Task ExpiryDate_FollowsTheLegalEntitySetting_AndZeroMonthsMeansNoExpiry()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(employee, D0, "17:30", "19:30", compensation: "CompOff");
        await f.LogsAsync(employee, D0, "08:00", "19:00");
        await using var app = new App(f);

        await app.RecalculateAsync(employee, D0);
        (await app.LedgerAsync(employee)).Single().ExpireDate.Should().BeNull("CompOffExpiryMonths = 0: không hết hạn");

        await SetExpiryMonthsAsync(f, 3);
        await app.RecalculateAsync(employee, D0);
        (await app.LedgerAsync(employee)).Single().ExpireDate.Should().Be(D0.AddMonths(3).ToDateTime(TimeOnly.MinValue));
    }

    [TaEngineFact]
    public async Task ApprovedCompOffLeave_DebitsTheLedgerOncePerDay_CancellingGivesItBack_AndHrAdjustmentsAreNeverTouched()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var compOffType = Guid.NewGuid();
        await f.ExecAsync(
            "INSERT INTO [dbo].[Ta_LeaveTypes] ([Id],[LegalEntityId],[Code],[Name],[PayType],[DebitsCompOff],[AllowHour]) VALUES (@Id, @Le, @Code, N'Nghỉ bù', N'Paid', 1, 1);",
            new { Id = compOffType, Le = f.LegalEntityId, Code = f.Tag + "NB" });
        var leaveId = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_LeaveRequests] ([Id],[EmployeeId],[LegalEntityId],[LeaveTypeId],[FromDate],[ToDate],[TotalMinutes],[TotalDays],[Status])
              VALUES (@Id, @Emp, @Le, @Type, @Date, @Date, 480, 1, N'Approved');
              INSERT INTO [dbo].[Ta_LeaveRequestIntervals] ([LeaveRequestId],[WorkDate],[Unit],[StartAt],[EndAt],[Minutes])
              VALUES (@Id, @Date, N'Day', @Start, @End, 480);
              INSERT INTO [dbo].[Ta_CompOffLedger] ([EmployeeId],[LegalEntityId],[EntryDate],[Minutes],[SourceType],[Note],[CreatedByUserId])
              VALUES (@Emp, @Le, @Date, 600, N'Adjust', N'Số dư đầu kỳ', @Hr);",
            new { Id = leaveId, Emp = employee, Le = f.LegalEntityId, Type = compOffType, Date = D0.ToDateTime(TimeOnly.MinValue),
                  Start = At(D0, "08:00"), End = At(D0, "17:30"), Hr = f.HrUserId });
        await using var app = new App(f);

        await app.RecalculateAsync(employee, D0);
        await app.RecalculateAsync(employee, D0);

        (await app.LedgerAsync(employee)).Select(r => (r.SourceType, r.SourceId, r.Minutes))
            .Should().BeEquivalentTo(new[] { ("Adjust", (Guid?)null, 600), ("LeaveUse", (Guid?)leaveId, -480) });

        await f.ExecAsync("UPDATE [dbo].[Ta_LeaveRequests] SET [Status] = N'Cancelled' WHERE [Id] = @Id", new { Id = leaveId });
        await app.RecalculateAsync(employee, D0);

        (await app.LedgerAsync(employee)).Select(r => (r.SourceType, r.Minutes)).Should().BeEquivalentTo(new[] { ("Adjust", 600) });
    }

    [TaEngineFact]
    public async Task RecalculatingOneEmployee_LeavesEveryOtherEmployeesLedgerAlone()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var colleague = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(colleague, D0, "17:30", "19:30", compensation: "CompOff");
        await f.LogsAsync(colleague, D0, "08:00", "19:00");
        await using var app = new App(f);
        await app.RecalculateAsync(colleague, D0);
        // Đơn của đồng nghiệp bị hủy nhưng lần tính sau chỉ cho nhân viên khác: sổ của đồng nghiệp chưa được tính lại thì giữ nguyên.
        await f.ExecAsync("UPDATE [dbo].[Ta_OtRequests] SET [Status] = N'Cancelled' WHERE [EmployeeId] = @Emp", new { Emp = colleague });

        await app.RecalculateAsync(employee, D0);

        (await app.LedgerAsync(colleague)).Should().ContainSingle().Which.Minutes.Should().Be(135);
    }
}
