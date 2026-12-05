using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// Các ca mức Application của notes 12 §10 (AP1–AP3) trên SQL Server thật: dịch vụ tính lại thật + engine thật + EF Core thật,
/// và thủ tục đọc ngày công. Mọi thứ chạy trên kết nối + transaction của <see cref="TaGoldenFixture"/> rồi rollback:
/// EF Core dùng chung transaction, còn stored procedure được gọi qua <see cref="TransactionSpExecutor"/> (executor thật tự mở
/// kết nối riêng nên không thấy dữ liệu chưa commit — nó được thử riêng ở cuối file).
/// </summary>
[Collection("SqlServer")]
public class TaTimecardCalculationSqlIntegrationTests
{
    /// <summary><see cref="ISpExecutor"/> chạy trên một kết nối + transaction có sẵn; nhận <see cref="SpParameters"/> như executor thật.</summary>
    private sealed class TransactionSpExecutor : ISpExecutor
    {
        private readonly SqlConnection _connection;
        private readonly SqlTransaction _transaction;

        public TransactionSpExecutor(SqlConnection connection, SqlTransaction transaction)
        {
            _connection = connection;
            _transaction = transaction;
        }

        private static object? Parameters(object? parameters)
        {
            if (parameters is not SpParameters call) return parameters;
            var dynamicParameters = new DynamicParameters(call.Values);
            foreach (var (name, ids) in call.GuidLists)
            {
                var table = new DataTable();
                table.Columns.Add("Id", typeof(Guid));
                foreach (var id in ids) table.Rows.Add(id);
                dynamicParameters.Add(name, table.AsTableValuedParameter("dbo.GuidList"));
            }
            return dynamicParameters;
        }

        public async Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => (await _connection.QueryAsync<T>(procedureName, Parameters(parameters), _transaction, commandType: CommandType.StoredProcedure)).ToList();

        public async Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(string procedureName, Func<IMultipleResultReader, Task<TResult>> mapFunc,
            object? parameters = null, CancellationToken cancellationToken = default)
        {
            using var grid = await _connection.QueryMultipleAsync(procedureName, Parameters(parameters), _transaction, commandType: CommandType.StoredProcedure);
            return await mapFunc(new Reader(grid));
        }

        public Task<PagedResult<T>> ExecuteStoredProcedurePagedAsync<T>(string procedureName, object? parameters = null, string totalCountParamName = "TotalCount", CancellationToken cancellationToken = default)
            => throw new NotSupportedException();

        public Task<T?> ExecuteStoredProcedureSingleAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => throw new NotSupportedException();

        private sealed class Reader : IMultipleResultReader
        {
            private readonly SqlMapper.GridReader _grid;
            public Reader(SqlMapper.GridReader grid) => _grid = grid;
            public async Task<T?> ReadFirstOrDefaultAsync<T>() => await _grid.ReadFirstOrDefaultAsync<T>();
            public async Task<IReadOnlyList<T>> ReadListAsync<T>() => (await _grid.ReadAsync<T>()).ToList();
        }
    }

    /// <summary>Hệ thống dưới kiểm thử cho một người dùng: dịch vụ tính lại + dịch vụ đọc, cùng transaction với fixture.</summary>
    private sealed class App : IAsyncDisposable
    {
        public ShdOneErpDbContext Context { get; }
        public TaTimecardCalculationService Calculation { get; }
        public TaTimecardReadService Read { get; }
        private readonly TaGoldenFixture _fixture;

        public App(TaGoldenFixture fixture, Guid? userId)
        {
            _fixture = fixture;
            Context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(fixture.Connection).Options);
            Context.Database.UseTransaction(fixture.Transaction);

            var currentUser = new Mock<ICurrentUser>();
            currentUser.Setup(u => u.UserId).Returns(userId);
            // Quyền ở tầng service được thử ở TaTimecardCalculationServiceTests; ở đây cho qua để tới engine và bước lưu thật.
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);

            var sp = new TransactionSpExecutor(fixture.Connection, fixture.Transaction);
            Calculation = new TaTimecardCalculationService(Context, currentUser.Object, permissions.Object, new TaTimecardEngine(sp),
                NullLogger<TaTimecardCalculationService>.Instance);
            Read = new TaTimecardReadService(sp, currentUser.Object);
        }

        public async Task<TaCalcRunDto> RecalculateAsync(Guid employeeId, DateOnly from, DateOnly? to = null)
        {
            // Mỗi request thật có một DbContext mới: không mang entity đã theo dõi từ lần gọi trước sang lần này.
            Context.ChangeTracker.Clear();
            var result = await Calculation.RecalculateAsync(new RecalculateTaTimecardRequest
            {
                EmployeeIds = { employeeId },
                FromDate = from.ToDateTime(TimeOnly.MinValue),
                ToDate = (to ?? from).ToDateTime(TimeOnly.MinValue)
            });
            result.Success.Should().BeTrue($"tính lại phải thành công ({result.ErrorCode}: {result.Message})");
            return result.Data!;
        }

        public Task<IReadOnlyList<TaTimecardDayDto>> DaysAsync(Guid employeeId, DateOnly from, DateOnly? to = null)
            => Read.GetDaysAsync(new TaTimecardDayQuery { EmployeeId = employeeId, FromDate = from.ToDateTime(TimeOnly.MinValue), ToDate = (to ?? from).ToDateTime(TimeOnly.MinValue) });

        public async Task<TaTimecardDayDto> DayAsync(Guid employeeId, DateOnly date) => (await DaysAsync(employeeId, date)).Should().ContainSingle().Subject;

        public ValueTask DisposeAsync() => Context.DisposeAsync();
    }

    private sealed class RunRow
    {
        public Guid Id { get; set; }
        public string Trigger { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public Guid LegalEntityId { get; set; }
        public int EmployeeCount { get; set; }
        public int DayRowCount { get; set; }
        public int? DurationMs { get; set; }
        public string? ErrorJson { get; set; }
        public Guid? RequestedByUserId { get; set; }
    }

    private static async Task<List<RunRow>> RunsAsync(TaGoldenFixture f)
        => (await f.Connection.QueryAsync<RunRow>(
            "SELECT * FROM [dbo].[Ta_CalcRuns] WHERE [LegalEntityId] = @Le ORDER BY [CreatedAtUtc], [Id]", new { Le = f.LegalEntityId }, f.Transaction)).ToList();

    // ------------------------------------------------------------------ AP1

    [TaEngineFact]
    public async Task AP1_RunningTwice_IsIdempotent_AndRecordsTwoSucceededManualRuns()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");
        await using var app = new App(f, f.HrUserId);

        var firstRun = await app.RecalculateAsync(employee, D0);
        var first = await app.DayAsync(employee, D0);
        var secondRun = await app.RecalculateAsync(employee, D0);
        var second = await app.DayAsync(employee, D0);

        // Giá trị lưu = G1 (A1: 480 phút làm, công 1)
        first.WorkingMinutes.Should().Be(480);
        first.RawLogMinutes.Should().Be(575);
        first.WorkingCardCount.Should().Be(1m);
        first.RecognizedCardCount.Should().Be(1m);
        first.FirstIn.Should().Be(At(D0, "07:55"));
        first.LastOut.Should().Be(At(D0, "17:35"));
        first.ShiftName.Should().Be("HC");
        first.LegalEntityId.Should().Be(f.LegalEntityId);
        first.CalculationStatus.Should().BeNull();
        first.CalculatedAtUtc.Should().NotBeNull();

        // Lần hai không đổi gì: cùng dòng, cùng RowVersion
        second.Id.Should().Be(first.Id);
        second.RowVersionBase64.Should().Be(first.RowVersionBase64);
        (await f.Connection.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_TimecardDays] WHERE [EmployeeId] = @Emp", new { Emp = employee }, f.Transaction))
            .Should().Be(1);

        var runs = await RunsAsync(f);
        runs.Select(r => r.Id).Should().BeEquivalentTo(new[] { firstRun.Id, secondRun.Id });
        runs.Should().OnlyContain(r => r.Trigger == "Manual" && r.Status == "Succeeded" && r.EmployeeCount == 1 && r.DayRowCount == 1
                                       && r.DurationMs != null && r.ErrorJson == null && r.RequestedByUserId == f.HrUserId);
    }

    // ------------------------------------------------------------------ AP2

    [TaEngineFact]
    public async Task AP2_Recalculating_UpdatesTheSameRowInPlace()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogAsync(employee, D0, "08:00");
        await using var app = new App(f, f.HrUserId);

        await app.RecalculateAsync(employee, D0);
        var before = await app.DayAsync(employee, D0);
        await f.LogAsync(employee, D0, "17:30");
        await app.RecalculateAsync(employee, D0);
        var after = await app.DayAsync(employee, D0);

        // Trước: G4 — thiếu log ra, vắng cả ngày
        before.CalculationStatus.Should().Be("MissingOut");
        before.AbsentMinutes.Should().Be(480);
        before.WorkingMinutes.Should().Be(0);
        before.AbsentCardCount.Should().Be(1m);
        before.LastOut.Should().BeNull();

        // Sau: 08:00 / 17:30 — đủ công, cùng dòng
        after.Id.Should().Be(before.Id);
        after.RowVersionBase64.Should().NotBe(before.RowVersionBase64);
        after.CalculationStatus.Should().BeNull();
        after.WorkingMinutes.Should().Be(480);
        after.AbsentMinutes.Should().Be(0);
        after.WorkingCardCount.Should().Be(1.00m);
        after.AbsentCardCount.Should().Be(0m);
        after.LastOut.Should().Be(At(D0, "17:30"));
    }

    // ------------------------------------------------------------------ AP3 (+ xoá mềm của E1 / E2 ở mức Application)

    [TaEngineFact]
    public async Task AP3_DayOfANoLongerEffectiveEmployee_IsSoftDeleted_ThenRevivedWithRecalculatedValues()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");
        await using var app = new App(f, f.HrUserId);

        await app.RecalculateAsync(employee, D0);
        var original = await app.DayAsync(employee, D0);

        // Hợp đồng kết thúc trước D0 → ngày D0 thành "sau khi nghỉ việc": dòng bị xoá mềm, giá trị giữ nguyên.
        await f.SetEmploymentEndAsync(employee, "2099-02-28");
        (await app.RecalculateAsync(employee, D0)).DayRowCount.Should().Be(0);
        (await app.DaysAsync(employee, D0)).Should().BeEmpty("dòng đã xoá mềm không được đọc ra");
        var deleted = await f.Connection.QuerySingleAsync<(Guid Id, bool IsDeleted, int WorkingMinutes, string? CalculationStatus)>(
            "SELECT [Id], [IsDeleted], [WorkingMinutes], [CalculationStatus] FROM [dbo].[Ta_TimecardDays] WHERE [EmployeeId] = @Emp", new { Emp = employee }, f.Transaction);
        deleted.Should().Be((original.Id, true, 480, (string?)null));

        // Bỏ ngày kết thúc hợp đồng, thêm log ra muộn hơn → hồi sinh đúng dòng cũ với giá trị tính lại.
        await f.SetEmploymentEndAsync(employee, null);
        await f.LogAsync(employee, D0, "17:40");
        (await app.RecalculateAsync(employee, D0)).DayRowCount.Should().Be(1);
        var revived = await app.DayAsync(employee, D0);
        revived.Id.Should().Be(original.Id);
        revived.LastOut.Should().Be(At(D0, "17:40"));
        revived.RawLogMinutes.Should().Be(580);
        revived.WorkingMinutes.Should().Be(480);
    }

    [TaEngineFact]
    public async Task NotEffectiveDay_WithoutAnExistingRow_InsertsNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync(employmentStart: "2099-03-04");
        await using var app = new App(f, f.HrUserId);

        // 02/03 và 03/03 trước ngày vào làm; 04/03 là ngày làm việc đầu tiên (vắng, không log).
        var run = await app.RecalculateAsync(employee, D0, D0.AddDays(2));

        run.DayRowCount.Should().Be(1);
        (await app.DaysAsync(employee, D0, D0.AddDays(2))).Should().ContainSingle().Which.WorkDate.Should().Be(new DateTime(2099, 3, 4));
        (await f.Connection.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_TimecardDays] WHERE [EmployeeId] = @Emp", new { Emp = employee }, f.Transaction))
            .Should().Be(1);
    }

    // ------------------------------------------------------------------ Công lễ (T15): lưu ở cột riêng, đã gồm trong công hưởng

    [TaEngineFact]
    public async Task HolidayCard_IsStoredInItsOwnColumn_AndIncludedInTheRecognisedTotal()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await using var app = new App(f, f.HrUserId);

        await app.RecalculateAsync(employee, Holiday);

        // Thủ tục đọc ngày công (0109, lane timecard) chưa trả cột mới — đọc thẳng bảng lưu.
        var stored = await f.Connection.QuerySingleAsync<(string DayType, decimal HolidayCardCount, decimal WorkingCardCount, decimal RecognizedCardCount)>(
            "SELECT [DayType], [HolidayCardCount], [WorkingCardCount], [RecognizedCardCount] FROM [dbo].[Ta_TimecardDays] WHERE [EmployeeId] = @Emp AND [WorkDate] = @Date",
            new { Emp = employee, Date = Holiday.ToDateTime(TimeOnly.MinValue) }, f.Transaction);
        stored.Should().Be(("Holiday", 1.000m, 0m, 1.000m));
    }

    // ------------------------------------------------------------------ Dữ liệu sửa tay

    [TaEngineFact]
    public async Task Recalculating_NeverTouchesManualOverrides()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogAsync(employee, D0, "08:00");
        await using var app = new App(f, f.HrUserId);
        await app.RecalculateAsync(employee, D0);
        var day = await app.DayAsync(employee, D0);

        // Tính năng sửa tay (T32) ghi một override và bật cờ HasOverride.
        var overrideId = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDayOverrides] ([Id],[TimecardDayId],[FieldName],[OverrideValue],[Reason],[CreatedByUserId])
              VALUES (@Id, @Day, N'WorkingCardCount', 1, N'HR xác nhận đi làm đủ', @User);
              UPDATE [dbo].[Ta_TimecardDays] SET [HasOverride] = 1 WHERE [Id] = @Day;",
            new { Id = overrideId, Day = day.Id, User = f.HrUserId });
        const string overrideSql =
            "SELECT [TimecardDayId], [FieldName], [OverrideValue], [IsActive], CONVERT(BIGINT, [RowVersion]) AS [Version] FROM [dbo].[Ta_TimecardDayOverrides] WHERE [Id] = @Id";
        var overrideBefore = await f.Connection.QuerySingleAsync<(Guid DayId, string Field, decimal Value, bool IsActive, long Version)>(
            overrideSql, new { Id = overrideId }, f.Transaction);

        // Dữ liệu đổi → tính lại ghi đè giá trị engine của CÙNG dòng.
        await f.LogAsync(employee, D0, "12:00");
        await app.RecalculateAsync(employee, D0);
        var after = await app.DayAsync(employee, D0);

        after.Id.Should().Be(day.Id);
        after.HasOverride.Should().BeTrue("cờ sửa tay không thuộc về việc tính lại");
        // 08:00 / 12:00 = kịch bản Sc của notes 12: 240 phút làm + 10 phút về sớm được châm chước (LE_10) trên 480 → 0,52.
        after.WorkingCardCount.Should().Be(0.52m, "cột engine luôn giữ giá trị engine, không phải giá trị sửa tay");
        after.WorkingMinutes.Should().Be(240);
        (await f.Connection.QuerySingleAsync<(Guid DayId, string Field, decimal Value, bool IsActive, long Version)>(overrideSql, new { Id = overrideId }, f.Transaction))
            .Should().Be(overrideBefore, "dòng override không bị sửa, không bị vô hiệu");
    }

    // ------------------------------------------------------------------ Đọc ngày công: quyền xem theo pháp nhân (fail-closed)

    [TaEngineFact]
    public async Task ReadingDays_NeedsTheViewPermissionAtTheLegalEntityOfTheRow()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");
        await using (var hr = new App(f, f.HrUserId))
        {
            await hr.RecalculateAsync(employee, D0, D0.AddDays(1));
            (await hr.DaysAsync(employee, D0, D0.AddDays(1))).Select(d => d.WorkDate).Should().Equal(new DateTime(2099, 3, 2), new DateTime(2099, 3, 3));
            // Quá 62 ngày → không có dòng nào
            (await hr.DaysAsync(employee, D0, D0.AddDays(62))).Should().BeEmpty();
            (await hr.DaysAsync(employee, D0, D0.AddDays(61))).Should().HaveCount(2);
        }

        // Người dùng có quyền xem nhưng ở pháp nhân khác; người dùng không tồn tại; không có người dùng.
        foreach (var userId in new Guid?[] { f.OtherEntityHrUserId, Guid.NewGuid(), null })
        {
            await using var other = new App(f, userId);
            (await other.DaysAsync(employee, D0, D0.AddDays(1))).Should().BeEmpty();
        }

        // Người dùng bị khoá.
        await f.ExecAsync("UPDATE [dbo].[Identity_Users] SET [IsActive] = 0 WHERE [Id] = @Id", new { Id = f.HrUserId });
        await using var locked = new App(f, f.HrUserId);
        (await locked.DaysAsync(employee, D0, D0.AddDays(1))).Should().BeEmpty();
    }

    [TaEngineFact]
    public async Task Recalculating_AsAUserTheEngineDoesNotLetIn_WritesNothing()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");
        // Tầng service bị "mở" (mock cho qua) nhưng engine vẫn tự chặn: người dùng này không có quyền ở pháp nhân của nhân viên.
        await using var app = new App(f, f.OtherEntityHrUserId);

        var run = await app.RecalculateAsync(employee, D0);

        run.DayRowCount.Should().Be(0);
        (await f.Connection.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_TimecardDays] WHERE [EmployeeId] = @Emp", new { Emp = employee }, f.Transaction))
            .Should().Be(0);
    }

    // ------------------------------------------------------------------ Executor thật (kết nối riêng)

    [TaEngineFact]
    public async Task RealSpExecutor_CallsTheEngineAndTheReadProcedure_WithTheirRealParameters()
    {
        var sp = new SpExecutor(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DefaultConnection"] = TestDatabase.ConnectionString,
        }).Build(), NullLogger<SpExecutor>.Instance);
        var nobody = new Mock<ICurrentUser>();
        nobody.Setup(u => u.UserId).Returns(Guid.NewGuid());

        // Người dùng không tồn tại → rỗng; điều cần chứng minh là lời gọi thật (tên tham số, kiểu bảng GuidList, hai result set) chạy được.
        var result = await new TaTimecardEngine(sp).CalculateAsync(
            new TaTimecardEngineRequest(Guid.NewGuid(), Guid.NewGuid(), new[] { Guid.NewGuid(), Guid.NewGuid() }, D0, D0.AddDays(30)));
        var days = await new TaTimecardReadService(sp, nobody.Object).GetDaysAsync(
            new TaTimecardDayQuery { EmployeeId = Guid.NewGuid(), FromDate = new DateTime(2099, 3, 2), ToDate = new DateTime(2099, 3, 31) });

        result.Days.Should().BeEmpty();
        result.OtRequests.Should().BeEmpty();
        days.Should().BeEmpty();
    }
}
