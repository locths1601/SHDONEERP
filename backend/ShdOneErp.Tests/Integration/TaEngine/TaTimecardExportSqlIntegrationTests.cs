using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>Fact chạy trên SQL Server thật có thủ tục tổng hợp công (migration 20261205_0171); không có thì SKIP, không PASS.</summary>
public sealed class TaTimecardExportFactAttribute : FactAttribute
{
    public TaTimecardExportFactAttribute()
    {
        Skip = TestDatabase.SkipReason(
            "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Timecard_PeriodSummary_Get') IS NULL THEN 0 ELSE 1 END",
            "DB chưa chạy migration 20261205_0171 (sp_Ta_Timecard_PeriodSummary_Get).");
    }
}

/// <summary>
/// T36 trên SQL Server thật: engine thật tính rồi lưu ngày công (dịch vụ tính lại thật, EF Core thật), kỳ công tháng 3/2099 được khóa,
/// rồi tổng hợp công đọc qua <c>sp_Ta_Timecard_PeriodSummary_Get</c>. Chứng minh các quyết định của chủ sản phẩm hiện ra trong con số:
/// đi làm ngày lễ không thành giờ thường được trả mà chỉ là OT mức lễ, công lễ nguyên vẹn và nằm trong công được hưởng, OT nghỉ bù
/// không nằm ở cột OT trả lương; giá trị sửa tay thắng; quyền xem không đủ để xuất; Excel = payroll-feed.
/// </summary>
[Collection("SqlServer")]
public class TaTimecardExportSqlIntegrationTests
{
    private sealed class App : IAsyncDisposable
    {
        private readonly ShdOneErpDbContext _context;
        private readonly TaTimecardCalculationService _calculation;
        private readonly TaTransactionSpExecutor _sp;

        public App(TaGoldenFixture f)
        {
            _context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(f.Connection).Options);
            _context.Database.UseTransaction(f.Transaction);
            _sp = new TaTransactionSpExecutor(f.Connection, f.Transaction);
            _calculation = new TaTimecardCalculationService(_context, UserMock(f.HrUserId), AllowAll(), new TaTimecardEngine(_sp),
                NullLogger<TaTimecardCalculationService>.Instance);
        }

        public async Task RecalculateAsync(Guid employeeId, DateOnly date)
        {
            _context.ChangeTracker.Clear();
            var result = await _calculation.RecalculateAsync(new RecalculateTaTimecardRequest
            {
                EmployeeIds = { employeeId },
                FromDate = date.ToDateTime(TimeOnly.MinValue),
                ToDate = date.ToDateTime(TimeOnly.MinValue),
            });
            result.Success.Should().BeTrue($"tính lại phải thành công ({result.ErrorCode}: {result.Message})");
        }

        /// <summary>
        /// Dịch vụ xuất cho <paramref name="userId"/>: bộ đọc thật (thủ tục kiểm quyền thật); bộ phân giải quyền ở tầng service cho qua
        /// (tầng đó được thử ở <c>TaTimecardExportServiceTests</c>) để thấy thủ tục tự chặn.
        /// </summary>
        public TaTimecardExportService ExportAs(Guid userId)
            => new(new TaTimecardExportReadService(_sp, UserMock(userId)), UserMock(userId), AllowAll());

        public TaTimecardExportReadService ReaderAs(Guid userId) => new(_sp, UserMock(userId));

        private static ICurrentUser UserMock(Guid userId)
        {
            var user = new Mock<ICurrentUser>();
            user.Setup(u => u.UserId).Returns(userId);
            return user.Object;
        }

        private static IPermissionResolver AllowAll()
        {
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            return permissions.Object;
        }

        public ValueTask DisposeAsync() => _context.DisposeAsync();
    }

    /// <summary>Kỳ 2099-03 (Open) của pháp nhân fixture + một người dùng chỉ có <c>ta.timecard.export</c> tại pháp nhân đó.</summary>
    private static async Task<(Guid PeriodId, Guid ExporterId)> PeriodAndExporterAsync(TaGoldenFixture f)
    {
        var periodId = Guid.NewGuid();
        var exporterId = Guid.NewGuid();
        var group = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardPeriods] ([Id],[LegalEntityId],[Code],[FromDate],[ToDate],[Status])
              VALUES (@Period, @Le, N'2099-03', '2099-03-01', '2099-03-31', N'Open');
              INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive])
              VALUES (@User, @Tag + '_exp', @Tag + '_exp@golden.test', N'x', N'Kế toán lương', 1);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@Group, @Tag + '_EXP', N'Xuất bảng công', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @Group, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'ta.timecard.export';
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@User, @Group, @Le);",
            new { Period = periodId, Le = f.LegalEntityId, User = exporterId, Group = group, f.Tag });
        return (periodId, exporterId);
    }

    private static Task LockAsync(TaGoldenFixture f, Guid periodId)
        => f.ExecAsync("UPDATE [dbo].[Ta_TimecardPeriods] SET [Status] = N'Locked', [LockedAtUtc] = SYSUTCDATETIME(), [LockedByUserId] = @User WHERE [Id] = @Id;",
            new { Id = periodId, User = f.HrUserId });

    private static Task OverrideAsync(TaGoldenFixture f, Guid employeeId, DateOnly date, string field, decimal value)
        => f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDayOverrides] ([TimecardDayId],[FieldName],[OverrideValue],[Reason],[IsActive],[CreatedByUserId])
              SELECT d.[Id], @Field, @Value, N'HR xác nhận', 1, @User FROM [dbo].[Ta_TimecardDays] d WHERE d.[EmployeeId] = @Emp AND d.[WorkDate] = @Date;",
            new { Field = field, Value = value, User = f.HrUserId, Emp = employeeId, Date = date.ToDateTime(TimeOnly.MinValue) });

    /// <summary>
    /// Ba nhân viên: (1) đi làm ngày thường D0 (G1) và đi làm cả ngày lễ có OT đã duyệt (G10-ot); (2) OT trả lương ngày thường;
    /// (3) OT nghỉ bù ngày thường. Cả ba được tính bằng engine thật trong kỳ đang mở.
    /// </summary>
    private static async Task<(Guid HolidayWorker, Guid OtWorker, Guid CompOffWorker)> CalculatedMonthAsync(TaGoldenFixture f, App app)
    {
        var holidayWorker = await f.NewEmployeeAsync();
        await f.LogsAsync(holidayWorker, D0, "07:55", "17:35");
        await f.OtTimeRangeAsync(holidayWorker, Holiday, "08:00", "19:30");
        await f.LogsAsync(holidayWorker, Holiday, "07:55", "19:35");

        var otWorker = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(otWorker, D0, "17:30", "19:30");
        await f.LogsAsync(otWorker, D0, "08:00", "19:00");

        var compOffWorker = await f.NewEmployeeAsync();
        await f.OtTimeRangeAsync(compOffWorker, D0, "17:30", "19:30", compensation: "CompOff");
        await f.LogsAsync(compOffWorker, D0, "08:00", "19:00");

        await app.RecalculateAsync(holidayWorker, D0);
        await app.RecalculateAsync(holidayWorker, Holiday);
        await app.RecalculateAsync(otWorker, D0);
        await app.RecalculateAsync(compOffWorker, D0);
        return (holidayWorker, otWorker, compOffWorker);
    }

    [TaTimecardExportFact]
    public async Task HolidayWork_IsPaidOnlyAsHolidayOt_TheHolidayCardStaysWhole_AndCompOffStaysOutOfPayableOt()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var (periodId, exporterId) = await PeriodAndExporterAsync(f);
        await using var app = new App(f);
        var (holidayWorker, otWorker, compOffWorker) = await CalculatedMonthAsync(f, app);
        await LockAsync(f, periodId);

        var result = await app.ExportAs(exporterId).GetPayrollFeedAsync(periodId);

        result.Success.Should().BeTrue($"{result.ErrorCode}: {result.Message}");
        var feed = result.Data!;
        feed.Employees.Select(e => e.EmployeeId).Should().BeEquivalentTo(new[] { holidayWorker, otWorker, compOffWorker });

        // G1 (480 phút giờ thường, công 1) + G10-ot (ngày lễ: 480 phút trong giờ ca nhưng KHÔNG là giờ thường được trả; 600 phút OT mức 3 / 300 %).
        var h = feed.Employees.Single(e => e.EmployeeId == holidayWorker);
        (h.DayCount, h.WorkingCardCount, h.NormalWorkingMinutes, h.HolidayCardCount, h.RecognizedCardCount).Should().Be((2, 1m, 480, 1m, 2m));
        h.Ot.Select(o => (o.OtIndex, o.RatePercent, o.Minutes)).Should().Equal((3, (decimal?)300m, 600));
        (h.PayableOtMinutes, h.OtCompOffMinutes).Should().Be((600, 0));

        var ot = feed.Employees.Single(e => e.EmployeeId == otWorker);
        ot.Ot.Select(o => (o.OtIndex, o.RatePercent, o.Minutes)).Should().Equal((1, (decimal?)150m, 90));
        (ot.PayableOtMinutes, ot.OtCompOffMinutes, ot.NormalWorkingMinutes).Should().Be((90, 0, 480));

        var compOff = feed.Employees.Single(e => e.EmployeeId == compOffWorker);
        compOff.Ot.Should().BeEmpty("OT nghỉ bù không nằm ở cột OT trả lương nào (Q-COMP-1 / A4)");
        (compOff.PayableOtMinutes, compOff.OtCompOffMinutes).Should().Be((0, 90));

        feed.OtColumns.Select(c => (c.OtIndex, c.RatePercent)).Should().Equal((1, (decimal?)150m), (3, (decimal?)300m));
    }

    [TaTimecardExportFact]
    public async Task ActiveOverrides_Win_OverEngineValues()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var (periodId, exporterId) = await PeriodAndExporterAsync(f);
        await using var app = new App(f);
        var (holidayWorker, otWorker, _) = await CalculatedMonthAsync(f, app);
        await OverrideAsync(f, otWorker, D0, "Ot1Minutes", 120);
        await OverrideAsync(f, holidayWorker, D0, "CalculatedLateMinutes", 7);
        await LockAsync(f, periodId);

        var feed = (await app.ExportAs(exporterId).GetPayrollFeedAsync(periodId)).Data!;

        var ot = feed.Employees.Single(e => e.EmployeeId == otWorker);
        ot.Ot.Select(o => (o.OtIndex, o.RatePercent, o.Minutes)).Should().Equal((1, (decimal?)150m, 120));
        ot.PayableOtMinutes.Should().Be(120);
        feed.Employees.Single(e => e.EmployeeId == holidayWorker).LateMinutes.Should().Be(7);
    }

    [TaTimecardExportFact]
    public async Task PayrollFeed_BeforeTheLock_IsRefused_AndExcelStillDownloads()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var (periodId, exporterId) = await PeriodAndExporterAsync(f);
        await using var app = new App(f);
        await CalculatedMonthAsync(f, app);

        (await app.ExportAs(exporterId).GetPayrollFeedAsync(periodId)).ErrorCode.Should().Be("TA_PERIOD_NOT_LOCKED");
        (await app.ExportAs(exporterId).ExportExcelAsync(periodId)).Success.Should().BeTrue();
    }

    [TaTimecardExportFact]
    public async Task ViewAndManageWithoutExport_GetNoRows_FromTheProcedure()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var (periodId, _) = await PeriodAndExporterAsync(f);
        await using var app = new App(f);
        await CalculatedMonthAsync(f, app);
        await LockAsync(f, periodId);

        // HR của fixture có ta.timecard.view + ta.timecard.manage tại pháp nhân, không có ta.timecard.export.
        var data = await app.ReaderAs(f.HrUserId).ReadAsync(periodId, TaTimecardExportService.MaxRows);
        var feed = await app.ExportAs(f.HrUserId).GetPayrollFeedAsync(periodId);

        data!.Header.CanExport.Should().BeFalse();
        data.Employees.Should().BeEmpty();
        data.Ot.Should().BeEmpty();
        feed.ErrorCode.Should().Be("FORBIDDEN");
    }

    [TaTimecardExportFact]
    public async Task OverTheRowCap_TheProcedureReturnsTheCountOnly()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var (periodId, exporterId) = await PeriodAndExporterAsync(f);
        await using var app = new App(f);
        await CalculatedMonthAsync(f, app);

        var data = await app.ReaderAs(exporterId).ReadAsync(periodId, maxRows: 2);

        data!.Header.EmployeeCount.Should().Be(3);
        data.Employees.Should().BeEmpty();
        data.Ot.Should().BeEmpty();
    }

    [TaTimecardExportFact]
    public async Task ExcelTotals_EqualPayrollFeedTotals_OnTheSameLockedPeriod()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var (periodId, exporterId) = await PeriodAndExporterAsync(f);
        await using var app = new App(f);
        await CalculatedMonthAsync(f, app);
        await LockAsync(f, periodId);
        var service = app.ExportAs(exporterId);

        var feed = (await service.GetPayrollFeedAsync(periodId)).Data!;
        var excel = (await service.ExportExcelAsync(periodId)).Data!;
        excel.Content.Position = 0;
        var sheet = StudentExcelPackageHelper.ParseFile(excel.Content, excel.FileName);
        var total = sheet.Rows.Single(r => r[sheet.Headers[0]] == "Tổng cộng");

        int Minutes(string header) => int.Parse(total[header], System.Globalization.CultureInfo.InvariantCulture);
        decimal Card(string header) => decimal.Parse(total[header], System.Globalization.CultureInfo.InvariantCulture);

        sheet.Rows.Should().HaveCount(feed.Employees.Count + 1);
        (Card("Công làm việc"), Card("Công lễ (công)"), Card("Công được hưởng")).Should()
            .Be((feed.Totals.WorkingCardCount, feed.Totals.HolidayCardCount, feed.Totals.RecognizedCardCount));
        (Minutes("Giờ làm việc thường (phút)"), Minutes("Tổng OT trả lương (phút)"), Minutes("OT nghỉ bù (phút)")).Should()
            .Be((feed.Totals.NormalWorkingMinutes, feed.Totals.PayableOtMinutes, feed.Totals.OtCompOffMinutes));
        (Minutes("OT1 – 150% (phút)"), Minutes("OT3 – 300% (phút)")).Should().Be((90, 600));
        (feed.Totals.WorkingCardCount, feed.Totals.HolidayCardCount, feed.Totals.NormalWorkingMinutes, feed.Totals.PayableOtMinutes, feed.Totals.OtCompOffMinutes)
            .Should().Be((3m, 1m, 1440, 690, 90));
    }
}
