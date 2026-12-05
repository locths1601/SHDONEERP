using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Authentication;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Infrastructure.Services.Platform;
using ShdOneErp.Tests.Integration.TaEngine;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>Fact chạy trên SQL Server thật có thủ tục xác nhận công (migration 20261205_0159); không có thì SKIP, không PASS.</summary>
public sealed class TaPeriodConfirmationsFactAttribute : FactAttribute
{
    public TaPeriodConfirmationsFactAttribute()
    {
        Skip = TestDatabase.SkipReason(
            "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_PeriodConfirmation_Mine_GetList') IS NULL THEN 0 ELSE 1 END",
            "DB chưa chạy migration 20261205_0159 (sp_Ta_PeriodConfirmation_Mine_GetList).");
    }
}

/// <summary>
/// T34 — xác nhận công trên SQL Server thật: hẹn giờ tự xác nhận được lưu cùng lần mở xác nhận, chạy được bởi một tiến trình MỚI (khởi
/// động lại) qua <see cref="TimerDispatcher"/>, đổi đúng các dòng còn chờ một lần duy nhất, nhật ký ghi tài khoản dịch vụ
/// <c>svc-ta-calc</c>; phạm vi của các thủ tục đọc (của tôi / của kỳ). Dữ liệu nằm trong transaction của <see cref="TaGoldenFixture"/>
/// rồi rollback.
/// </summary>
[Collection("SqlServer")]
public class TaPeriodConfirmationsSqlIntegrationTests
{
    /// <summary>02/04/2099 10:00 giờ Việt Nam. Không có cài đặt pháp nhân → hạn 05/04, hẹn giờ 05/04 17:00 UTC (00:00 ngày 06/04 giờ VN).</summary>
    private static readonly DateTimeOffset OpenedAt = new(2099, 4, 2, 3, 0, 0, TimeSpan.Zero);
    private static readonly DateTime TimerDueUtc = new(2099, 4, 5, 17, 0, 0, DateTimeKind.Utc);

    // ------------------------------------------------------------------ Hạ tầng thử

    private sealed class FixedClock : TimeProvider
    {
        private readonly DateTimeOffset _now;
        public FixedClock(DateTimeOffset now) => _now = now;
        public override DateTimeOffset GetUtcNow() => _now;
    }

    /// <summary><see cref="ISpExecutor"/> chạy trên kết nối + transaction của fixture.</summary>
    private sealed class TransactionSpExecutor : ISpExecutor
    {
        private readonly TaGoldenFixture _f;
        public TransactionSpExecutor(TaGoldenFixture f) => _f = f;

        public async Task<PagedResult<T>> ExecuteStoredProcedurePagedAsync<T>(string procedureName, object? parameters = null, string totalCountParamName = "TotalCount", CancellationToken cancellationToken = default)
        {
            var args = new DynamicParameters(parameters);
            args.Add(totalCountParamName, dbType: DbType.Int32, direction: ParameterDirection.Output);
            var items = (await _f.Connection.QueryAsync<T>(procedureName, args, _f.Transaction, commandType: CommandType.StoredProcedure)).ToList();
            return new PagedResult<T>(items, 1, items.Count, args.Get<int>(totalCountParamName));
        }

        public async Task<T?> ExecuteStoredProcedureSingleAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => await _f.Connection.QueryFirstOrDefaultAsync<T>(procedureName, parameters, _f.Transaction, commandType: CommandType.StoredProcedure);

        public async Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => (await _f.Connection.QueryAsync<T>(procedureName, parameters, _f.Transaction, commandType: CommandType.StoredProcedure)).ToList();

        public Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(string procedureName, Func<IMultipleResultReader, Task<TResult>> mapFunc,
            object? parameters = null, CancellationToken cancellationToken = default)
            => throw new NotSupportedException();
    }

    private static ShdOneErpDbContext Context(TaGoldenFixture f, ICurrentUser? auditUser = null)
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(f.Connection);
        if (auditUser != null) options.AddInterceptors(new AuditSaveChangesInterceptor(auditUser));
        var context = new ShdOneErpDbContext(options.Options);
        context.Database.UseTransaction(f.Transaction);
        return context;
    }

    private static ICurrentUser As(Guid? userId)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(userId);
        return user.Object;
    }

    private static IPermissionResolver AllowEverything()
    {
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return permissions.Object;
    }

    private static TaPeriodConfirmationService Confirmations(ShdOneErpDbContext c, Guid? userId, TimeProvider? clock = null)
        => new(c, As(userId), AllowEverything(), new TimerService(c), clock ?? new FixedClock(OpenedAt));

    private static TaPeriodWriteService Writer(TaGoldenFixture f, ShdOneErpDbContext c, Guid userId)
        => new(c, As(userId), AllowEverything(), new TaPeriodReadService(new TransactionSpExecutor(f), As(userId)),
            new TaPeriodApprovalService(c, As(userId), AllowEverything(), new TaUnitApprovalPolicy(c), new WorkflowExecutionService(c, As(userId), AllowEverything())),
            Confirmations(c, userId));

    private static TaPeriodConfirmationReadService Read(TaGoldenFixture f, Guid? userId) => new(new TransactionSpExecutor(f), As(userId));

    /// <summary>Kỳ 03/2099 của pháp nhân chính; HR của fixture được thêm <c>ta.period.manage</c> tại pháp nhân này (thủ tục lọc theo quyền thật).</summary>
    private static async Task<Guid> SeedPeriodAsync(TaGoldenFixture f, string status = TaPeriodStatuses.Open)
    {
        var id = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardPeriods] ([Id],[LegalEntityId],[Code],[FromDate],[ToDate],[Status],[ConfirmationDueDate])
              VALUES (@Id, @Le, N'2099-03', '2099-03-01', '2099-03-31', @Status, CASE WHEN @Status = N'EmployeeConfirming' THEN '2099-04-05' END);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@Group, @Tag + '_PM', N'Quản lý kỳ công', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @Group, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'ta.period.manage';
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@Hr, @Group, @Le);",
            new { Id = id, Le = f.LegalEntityId, Status = status, Group = Guid.NewGuid(), f.Tag, Hr = f.HrUserId });
        return id;
    }

    private static Task DayAsync(TaGoldenFixture f, Guid periodId, Guid employee, string date = "2099-03-02")
        => f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDays] ([EmployeeId],[WorkDate],[LegalEntityId],[PeriodId],[IsDeleted]) VALUES (@Emp, @Date, @Le, @Period, 0);",
            new { Emp = employee, Date = date, Le = f.LegalEntityId, Period = periodId });

    /// <summary>Nhân viên có tài khoản đăng nhập đang hoạt động (<paramref name="active"/> = false: tài khoản bị khóa); trả mã tài khoản.</summary>
    private static async Task<(Guid Employee, Guid User)> EmployeeWithLoginAsync(TaGoldenFixture f, string suffix, bool active = true)
    {
        var employee = await f.NewEmployeeAsync();
        var user = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive])
              VALUES (@User, @Tag + @Suffix, @Tag + @Suffix + '@golden.test', N'x', N'NV ' + @Suffix, @Active);
              UPDATE [dbo].[Hrm_Employees] SET [UserId] = @User WHERE [Id] = @Emp;",
            new { User = user, f.Tag, Suffix = suffix, Emp = employee, Active = active });
        return (employee, user);
    }

    private sealed record Row(Guid Id, Guid EmployeeId, string Status, DateTime? RespondedAtUtc, long Version);

    private static async Task<Dictionary<Guid, Row>> RowsAsync(TaGoldenFixture f, Guid periodId)
        => (await f.Connection.QueryAsync<Row>(
                @"SELECT [Id], [EmployeeId], [Status], [RespondedAtUtc], CAST([RowVersion] AS BIGINT) AS [Version]
                  FROM [dbo].[Ta_TimecardConfirmations] WHERE [PeriodId] = @Period;", new { Period = periodId }, f.Transaction))
            .ToDictionary(r => r.EmployeeId);

    /// <summary>
    /// "Tiến trình mới": một ServiceProvider dựng từ đầu như sau khi ứng dụng khởi động lại — chỉ có những gì đã lưu trong DB. DbContext có
    /// interceptor nhật ký thật với <see cref="CurrentUser"/> thật (không có HttpContext → danh tính lấy từ <see cref="SystemActor"/>).
    /// </summary>
    private static ServiceProvider FreshProcess(TaGoldenFixture f, DateTimeOffset now)
    {
        var services = new ServiceCollection();
        services.AddSingleton<IHttpContextAccessor>(new HttpContextAccessor());
        services.AddScoped<ICurrentUser, CurrentUser>();
        services.AddScoped(sp => Context(f, sp.GetRequiredService<ICurrentUser>()));
        services.AddScoped<IShdOneErpDbContext>(sp => sp.GetRequiredService<ShdOneErpDbContext>());
        services.AddSingleton<TimeProvider>(new FixedClock(now));
        services.AddSingleton(AllowEverything());
        services.AddScoped<ITimerService, TimerService>();
        services.AddScoped<ITaServiceUser, TaTimecardServiceUser>();
        services.AddScoped<ITaPeriodConfirmationService, TaPeriodConfirmationService>();
        services.AddScoped<ITimerHandler, TaPeriodConfirmationAutoConfirmTimerHandler>();
        return services.BuildServiceProvider();
    }

    // ------------------------------------------------------------------ Tự xác nhận: bền qua khởi động lại, một lần, tài khoản dịch vụ

    [TaPeriodConfirmationsFact]
    public async Task AutoConfirmation_SurvivesARestart_FiresOnce_AndIsAuditedAsTheServiceUser()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var periodId = await SeedPeriodAsync(f);
        var (alice, aliceUser) = await EmployeeWithLoginAsync(f, "alice");
        var (silent, _) = await EmployeeWithLoginAsync(f, "silent");
        var noLogin = await f.NewEmployeeAsync();
        foreach (var employee in new[] { alice, silent, noLogin }) await DayAsync(f, periodId, employee);

        // Tiến trình cũ: HR mở xác nhận, Alice xác nhận; rồi tiến trình dừng (mọi DbContext bị bỏ).
        await using (var before = Context(f))
        {
            var period = await before.TaTimecardPeriods.AsNoTracking().SingleAsync(p => p.Id == periodId);
            var opened = await Writer(f, before, f.HrUserId).TransitionAsync(periodId, new TransitionTaPeriodRequest
            {
                ToStatus = TaPeriodStatuses.EmployeeConfirming, RowVersionBase64 = Convert.ToBase64String(period.RowVersion)
            });
            opened.Success.Should().BeTrue(opened.Message);
        }
        await using (var aliceSession = Context(f))
            (await Confirmations(aliceSession, aliceUser).ConfirmMineAsync(periodId)).Success.Should().BeTrue();

        var timer = await f.Connection.QuerySingleAsync<(string Status, DateTime DueAtUtc)>(
            "SELECT [Status], [DueAtUtc] FROM [dbo].[Sys_Timers] WHERE [EntityId] = @Period AND [TimerType] = @Type;",
            new { Period = periodId, Type = TaPeriodConfirmationAutoConfirmTimerHandler.Type }, f.Transaction);
        timer.Should().Be((SysTimer.Statuses.Pending, TimerDueUtc), "hẹn giờ được lưu cùng lần mở xác nhận");
        var serviceUser = await f.Connection.QuerySingleAsync<Guid>(
            "SELECT [Id] FROM [dbo].[Identity_Users] WHERE [Username] = N'svc-ta-calc';", transaction: f.Transaction);

        // Tiến trình mới: một phút trước hạn hẹn giờ không có gì chạy; đến hạn thì chạy đúng một lần.
        await using var early = FreshProcess(f, new DateTimeOffset(TimerDueUtc.AddMinutes(-1)));
        await TimerDispatcher.RunDueAsync(early.GetRequiredService<IServiceScopeFactory>(), NullLogger.Instance, TimerDueUtc.AddMinutes(-1), 10_000, default);
        (await RowsAsync(f, periodId))[silent].Status.Should().Be(TaConfirmationStatuses.Pending);

        var firedAt = TimerDueUtc.AddMinutes(1);
        await using var after = FreshProcess(f, new DateTimeOffset(firedAt));
        await TimerDispatcher.RunDueAsync(after.GetRequiredService<IServiceScopeFactory>(), NullLogger.Instance, firedAt, 10_000, default);
        var rows = await RowsAsync(f, periodId);

        rows[alice].Status.Should().Be(TaConfirmationStatuses.Confirmed, "câu trả lời của nhân viên được giữ");
        rows[silent].Status.Should().Be(TaConfirmationStatuses.AutoConfirmed);
        rows[noLogin].Status.Should().Be(TaConfirmationStatuses.AutoConfirmed, "Q-CONF-1: không có tài khoản = tự xác nhận khi đến hạn");
        rows[silent].RespondedAtUtc.Should().BeCloseTo(firedAt, TimeSpan.FromSeconds(1));
        (await f.Connection.QuerySingleAsync<string>("SELECT [Status] FROM [dbo].[Sys_Timers] WHERE [EntityId] = @Period;",
            new { Period = periodId }, f.Transaction)).Should().Be(SysTimer.Statuses.Fired);

        var audited = (await f.Connection.QueryAsync<(Guid? UserId, string NewValues)>(
            @"SELECT [UserId], [NewValues] FROM [dbo].[Audit_SystemLogs]
              WHERE [EntityName] = N'TaTimecardConfirmation' AND [EntityId] IN (@Silent, @NoLogin) AND [NewValues] LIKE N'%AutoConfirmed%';",
            new { Silent = rows[silent].Id.ToString(), NoLogin = rows[noLogin].Id.ToString() }, f.Transaction)).ToList();
        audited.Should().HaveCount(2).And.OnlyContain(a => a.UserId == serviceUser, "tự xác nhận được ghi nhật ký dưới tên tài khoản dịch vụ svc-ta-calc");

        // Chạy lại (vd. một tiến trình khác, hoặc lần quét sau): không còn gì để đổi.
        await using var again = FreshProcess(f, new DateTimeOffset(firedAt.AddDays(1)));
        var firedAgain = await TimerDispatcher.RunDueAsync(again.GetRequiredService<IServiceScopeFactory>(), NullLogger.Instance, firedAt.AddDays(1), 10_000, default);
        var handler = again.CreateScope().ServiceProvider.GetRequiredService<ITaPeriodConfirmationService>();
        (await handler.AutoConfirmOverdueAsync(periodId, firedAt.AddDays(1))).Should().Be(0);

        (await RowsAsync(f, periodId)).Values.Select(r => r.Version).Should().Equal(rows.Values.Select(r => r.Version), "không dòng nào bị ghi lần hai");
        firedAgain.Should().Be(0, "hẹn giờ của kỳ đã chạy");
    }

    // ------------------------------------------------------------------ Phạm vi đọc

    [TaPeriodConfirmationsFact]
    public async Task Mine_ReturnsOnlyTheSignedInEmployeesOwnRows_AndNeverAColleagues()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        var (alice, aliceUser) = await EmployeeWithLoginAsync(f, "alice");
        var (bob, _) = await EmployeeWithLoginAsync(f, "bob");
        var (_, lockedUser) = await EmployeeWithLoginAsync(f, "locked", active: false);
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardConfirmations] ([PeriodId],[EmployeeId],[Status]) VALUES (@Period, @Alice, N'Pending'), (@Period, @Bob, N'Pending');",
            new { Period = periodId, Alice = alice, Bob = bob });

        var mine = await Read(f, aliceUser).GetMineAsync();

        mine.Should().ContainSingle().Which.EmployeeId.Should().Be(alice);
        mine[0].PeriodCode.Should().Be("2099-03");
        (await Read(f, lockedUser).GetMineAsync()).Should().BeEmpty("tài khoản bị khóa");
        (await Read(f, null).GetMineAsync()).Should().BeEmpty();
        (await Read(f, f.HrUserId).GetMineAsync()).Should().BeEmpty("quyền HR không mở dòng của nhân viên khác trong màn tự phục vụ");

        var view = new TaPeriodConfirmationViewService(Read(f, aliceUser), Mock.Of<ITaPeriodReadService>(), As(aliceUser), AllowEverything(),
            new FixedClock(OpenedAt));
        (await view.GetMineAsync()).Data!.Single().CanRespond.Should().BeTrue("kỳ đang chờ nhân viên xác nhận, chưa quá hạn 05/04");
    }

    [TaPeriodConfirmationsFact]
    public async Task ProgressAndList_AreForPeriodManagersOfThatLegalEntityOnly()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        var pending = await f.NewEmployeeAsync();
        var disputed = await f.NewEmployeeAsync();
        var confirmed = await f.NewEmployeeAsync();
        var late = await f.NewEmployeeAsync();
        await DayAsync(f, periodId, late);
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardConfirmations] ([PeriodId],[EmployeeId],[Status],[DisputedDatesJson],[Comment]) VALUES
                  (@Period, @Pending, N'Pending', NULL, NULL), (@Period, @Disputed, N'Disputed', N'[""2099-03-02""]', N'Sai'),
                  (@Period, @Confirmed, N'Confirmed', NULL, NULL);",
            new { Period = periodId, Pending = pending, Disputed = disputed, Confirmed = confirmed });

        var summary = await Read(f, f.HrUserId).GetSummaryAsync(periodId);
        var list = await Read(f, f.HrUserId).GetPagedAsync(periodId, new TaPeriodConfirmationQuery());
        var onlyDisputes = await Read(f, f.HrUserId).GetPagedAsync(periodId, new TaPeriodConfirmationQuery { Status = TaConfirmationStatuses.Disputed });

        summary.Should().NotBeNull();
        summary!.LegalEntityId.Should().Be(f.LegalEntityId);
        (summary.TotalCount, summary.PendingCount, summary.DisputedCount, summary.ConfirmedCount, summary.EmployeesWithoutConfirmationCount)
            .Should().Be((3, 1, 1, 1, 1));
        list.TotalItems.Should().Be(3);
        list.Items[0].EmployeeId.Should().Be(disputed, "khiếu nại chưa xử lý lên đầu");
        list.Items[0].DisputedDates.Should().Equal("2099-03-02");
        onlyDisputes.Items.Should().ContainSingle().Which.Comment.Should().Be("Sai");

        // HR của pháp nhân khác (có ta.timecard.view ở đó, không có ta.period.manage ở pháp nhân của kỳ) không thấy gì.
        (await Read(f, f.OtherEntityHrUserId).GetSummaryAsync(periodId)).Should().BeNull();
        (await Read(f, f.OtherEntityHrUserId).GetPagedAsync(periodId, new TaPeriodConfirmationQuery())).TotalItems.Should().Be(0);
        (await Read(f, null).GetSummaryAsync(periodId)).Should().BeNull();
    }
}
