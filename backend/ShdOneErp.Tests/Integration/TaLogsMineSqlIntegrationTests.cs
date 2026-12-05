using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.Integration.TaEngine;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration;

/// <summary>Fact chạy trên SQL Server thật có thủ tục "Công của tôi" (migration 20261205_0139); không có thì SKIP, không PASS.</summary>
public sealed class TaLogsMineFactAttribute : FactAttribute
{
    public TaLogsMineFactAttribute()
    {
        Skip = TestDatabase.SkipReason(
            "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Log_Mine_Get') IS NULL THEN 0 ELSE 1 END",
            "DB chưa chạy migration 20261205_0139 (sp_Ta_Log_Mine_Get).");
    }
}

/// <summary>
/// T07 — <c>sp_Ta_Log_Mine_Get</c> qua <see cref="TaLogsReadService.GetMineAsync"/> trên SQL Server thật: lịch, công đã tính và log
/// của CHÍNH người đăng nhập trong một khoảng ngày. Thủ tục không nhận mã nhân viên; người dùng khác / chưa gắn nhân viên /
/// bị khoá / không đăng nhập không thấy dữ liệu của ai. Nền (pháp nhân, lịch T2–T6 ca HC, ngày lễ 12/03/2099) lấy từ
/// <see cref="TaGoldenFixture"/>; mọi thứ nằm trong transaction của fixture rồi rollback.
/// </summary>
[Collection("SqlServer")]
public class TaLogsMineSqlIntegrationTests
{
    /// <summary><see cref="ISpExecutor"/> chạy trên kết nối + transaction của fixture.</summary>
    private sealed class TransactionSpExecutor : ISpExecutor
    {
        private readonly TaGoldenFixture _f;
        public TransactionSpExecutor(TaGoldenFixture fixture) => _f = fixture;

        public async Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(string procedureName, Func<IMultipleResultReader, Task<TResult>> mapFunc,
            object? parameters = null, CancellationToken cancellationToken = default)
        {
            using var grid = await _f.Connection.QueryMultipleAsync(procedureName, parameters, _f.Transaction, commandType: CommandType.StoredProcedure);
            return await mapFunc(new Reader(grid));
        }

        public Task<PagedResult<T>> ExecuteStoredProcedurePagedAsync<T>(string procedureName, object? parameters = null, string totalCountParamName = "TotalCount", CancellationToken cancellationToken = default)
            => throw new NotSupportedException();

        public Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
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

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(2099, 3, 2, 1, 15, 0, TimeSpan.Zero); // 08:15 ngày 02/03/2099 giờ Việt Nam
    }

    private static readonly DateOnly Mar1 = new(2099, 3, 1);
    private static readonly DateOnly Mar15 = new(2099, 3, 15);

    private static Task<MyTaAttendanceDto> MineAsync(TaGoldenFixture f, Guid? userId, DateOnly? from = null, DateOnly? to = null)
    {
        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(userId);
        var read = new TaLogsReadService(new TransactionSpExecutor(f), currentUser.Object, new FixedClock());
        return read.GetMineAsync(new MyTaAttendanceQuery { FromDate = from ?? Mar1, ToDate = to ?? Mar15 });
    }

    /// <summary>Tài khoản mới (đang hoạt động) gắn với <paramref name="employeeId"/>; null = tài khoản chưa gắn nhân viên.</summary>
    private static async Task<Guid> UserAsync(TaGoldenFixture f, Guid? employeeId, bool active = true)
    {
        var userId = Guid.NewGuid();
        var name = $"{f.Tag}_{userId:N}"[..30];
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES (@U, @Name, @Name + '@mine.test', N'x', N'NV thử', @Active);
              UPDATE [dbo].[Hrm_Employees] SET [UserId] = @U WHERE [Id] = @Emp;",
            new { U = userId, Name = name, Active = active, Emp = employeeId });
        return userId;
    }

    private static Task WebProfileAsync(TaGoldenFixture f, Guid employeeId, bool webAllowed)
        => f.ExecAsync("INSERT INTO [dbo].[Ta_EmployeeTimeProfiles] ([EmployeeId],[LegalEntityId],[WebCheckInAllowed]) VALUES (@Emp, @Le, @Web);",
            new { Emp = employeeId, Le = f.LegalEntityId, Web = webAllowed });

    [TaLogsMineFact]
    public async Task Mine_ReturnsOnlyTheSignedInEmployeesOwnLogs_AndNeverAColleagues()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var me = await f.NewEmployeeAsync();
        var colleague = await f.NewEmployeeAsync();
        var myUser = await UserAsync(f, me);
        var colleagueUser = await UserAsync(f, colleague);
        await f.LogAsync(me, D0, "07:58");
        await f.LogAsync(me, D0, "17:31", source: "Device");
        await f.LogAsync(colleague, D0, "08:05");
        await f.LogAsync(colleague, D0, "17:00");
        await f.LogAsync(colleague, D0, "18:00");

        var mine = await MineAsync(f, myUser);
        var theirs = await MineAsync(f, colleagueUser);

        mine.Employee!.EmployeeId.Should().Be(me);
        mine.Logs.Select(l => l.LogTime.ToString("HH:mm")).Should().Equal("07:58", "17:31");
        mine.Logs.Select(l => l.Source).Should().Equal("Web", "Device");
        theirs.Employee!.EmployeeId.Should().Be(colleague);
        theirs.Logs.Select(l => l.LogTime.ToString("HH:mm")).Should().Equal("08:05", "17:00", "18:00");
    }

    [TaLogsMineFact]
    public async Task Mine_RefusesEverything_ToAnAccountWithoutAnEmployee_AnInactiveAccount_OrNobody()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var me = await f.NewEmployeeAsync();
        await f.LogAsync(me, D0, "07:58");
        var inactive = await UserAsync(f, me, active: false);
        var noEmployee = await UserAsync(f, employeeId: null);

        foreach (var userId in new Guid?[] { inactive, noEmployee, null, Guid.NewGuid() })
        {
            var result = await MineAsync(f, userId);
            result.Employee.Should().BeNull();
            result.Days.Should().BeEmpty();
            result.Logs.Should().BeEmpty();
        }
    }

    [TaLogsMineFact]
    public async Task Mine_ReportsTheProfileSwitch_SoThePageCanExplainWhyCheckInIsUnavailable()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var allowed = await f.NewEmployeeAsync();
        var refused = await f.NewEmployeeAsync();
        var noProfile = await f.NewEmployeeAsync();
        await WebProfileAsync(f, allowed, webAllowed: true);
        await WebProfileAsync(f, refused, webAllowed: false);

        (await MineAsync(f, await UserAsync(f, allowed))).Employee!.WebCheckInAllowed.Should().BeTrue();
        var refusedView = (await MineAsync(f, await UserAsync(f, refused))).Employee!;
        refusedView.WebCheckInAllowed.Should().BeFalse();
        refusedView.HasProfile.Should().BeTrue();
        var noProfileView = (await MineAsync(f, await UserAsync(f, noProfile))).Employee!;
        noProfileView.WebCheckInAllowed.Should().BeFalse();
        noProfileView.HasProfile.Should().BeFalse();
        noProfileView.EmployeeCode.Should().StartWith(f.Tag);
        noProfileView.LegalEntityId.Should().Be(f.LegalEntityId);
    }

    [TaLogsMineFact]
    public async Task Mine_ListsEveryDayOfTheRange_WithTheResolvedShiftAndHoliday()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var me = await f.NewEmployeeAsync();
        var myUser = await UserAsync(f, me);

        var result = await MineAsync(f, myUser);

        result.Days.Should().HaveCount(15);
        result.Days.Select(d => d.WorkDate).Should().BeInAscendingOrder();
        var monday = result.Days.Single(d => d.WorkDate == D0.ToDateTime(TimeOnly.MinValue));
        monday.DayType.Should().Be("Workday");
        monday.ShiftCode.Should().Be($"{f.Tag}HC");
        monday.StartOffsetMinutes.Should().Be(480);
        monday.EndOffsetMinutes.Should().Be(1050, "giờ ca không gồm khoảng OT (migration 0101)");
        result.Days.Single(d => d.WorkDate == Saturday.ToDateTime(TimeOnly.MinValue)).DayType.Should().Be("Weekend");
        var holiday = result.Days.Single(d => d.WorkDate == Holiday.ToDateTime(TimeOnly.MinValue));
        holiday.DayType.Should().Be("Holiday");
        holiday.HolidayName.Should().Be("Lễ thử");
    }

    [TaLogsMineFact]
    public async Task Mine_ShowsTheCalculatedDay_WithOverridesApplied_AndLeavesUncalculatedDaysEmpty()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var me = await f.NewEmployeeAsync();
        var myUser = await UserAsync(f, me);
        var dayId = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDays] ([Id],[EmployeeId],[WorkDate],[LegalEntityId],[FirstIn],[LastOut],[RecognizedCardCount],[CalculatedLateMinutes],[CalculatedEarlyMinutes],[CalculationStatus])
              VALUES (@Id, @Emp, '2099-03-02', @Le, '2099-03-02T08:20:00', '2099-03-02T17:30:00', 0.95, 20, 0, N'NeedsExplanation');
              INSERT INTO [dbo].[Ta_TimecardDayOverrides] ([TimecardDayId],[FieldName],[OverrideValue],[Reason],[IsActive],[CreatedByUserId])
              VALUES (@Id, N'RecognizedCardCount', 1, N'HR xác nhận', 1, @Hr);",
            new { Id = dayId, Emp = me, Le = f.LegalEntityId, Hr = f.HrUserId });

        var result = await MineAsync(f, myUser);

        var monday = result.Days.Single(d => d.WorkDate == D0.ToDateTime(TimeOnly.MinValue));
        monday.IsCalculated.Should().BeTrue();
        monday.CalculationStatus.Should().Be("NeedsExplanation");
        monday.FirstIn.Should().Be(new DateTime(2099, 3, 2, 8, 20, 0));
        monday.LastOut.Should().Be(new DateTime(2099, 3, 2, 17, 30, 0));
        monday.RecognizedCardCount.Should().Be(1m, "giá trị sửa tay đang hiệu lực thắng giá trị engine");
        monday.LateMinutes.Should().Be(20);
        var tuesday = result.Days.Single(d => d.WorkDate == D0.AddDays(1).ToDateTime(TimeOnly.MinValue));
        tuesday.IsCalculated.Should().BeFalse();
        tuesday.RecognizedCardCount.Should().BeNull();
    }

    [TaLogsMineFact]
    public async Task Mine_KeepsVoidedLogsWithTheirReason_AndOnlyLogsInsideTheRange()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var me = await f.NewEmployeeAsync();
        var myUser = await UserAsync(f, me);
        await f.LogAsync(me, D0, "08:00", voided: true);
        await f.LogAsync(me, D0, "08:01");
        await f.LogAsync(me, Mar1.AddDays(-1), "23:59");       // 28/02 — trước khoảng
        await f.LogAsync(me, Mar15, "23:59");                  // ngày cuối — trong khoảng
        await f.LogAsync(me, Mar15.AddDays(1), "00:00");       // 16/03 — sau khoảng

        var result = await MineAsync(f, myUser);

        result.Logs.Select(l => $"{l.LogTime:dd HH:mm} {l.Status}").Should().Equal("02 08:00 Voided", "02 08:01 Active", "15 23:59 Active");
        result.Logs[0].VoidReason.Should().Be("thử");
    }

    [TaLogsMineFact]
    public async Task Mine_TellsThePageWhatTodayIs_InVietnamTime_AndDefaultsToTheCurrentMonth()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var me = await f.NewEmployeeAsync();
        var myUser = await UserAsync(f, me);
        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(myUser);
        var read = new TaLogsReadService(new TransactionSpExecutor(f), currentUser.Object, new FixedClock());

        var result = await read.GetMineAsync(new MyTaAttendanceQuery());

        result.Today.Should().Be(new DateOnly(2099, 3, 2));
        result.Now.Should().Be(new DateTime(2099, 3, 2, 8, 15, 0));
        result.FromDate.Should().Be(new DateOnly(2099, 3, 1));
        result.ToDate.Should().Be(new DateOnly(2099, 3, 31));
        result.Days.Should().HaveCount(31);
    }
}
