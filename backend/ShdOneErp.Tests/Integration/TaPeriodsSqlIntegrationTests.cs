using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.Integration.TaEngine;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>Fact chạy trên SQL Server thật có thủ tục kỳ công (migration 20261205_0137); không có thì SKIP, không PASS.</summary>
public sealed class TaPeriodsFactAttribute : FactAttribute
{
    public TaPeriodsFactAttribute()
    {
        Skip = TestDatabase.SkipReason(
            "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_Period_GetPaged') IS NULL THEN 0 ELSE 1 END",
            "DB chưa chạy migration 20261205_0137 (sp_Ta_Period_GetPaged).");
    }
}

/// <summary>
/// T30 — kỳ công trên SQL Server thật: tạo kỳ (chồng lấn, mã trùng, 62 ngày, khóa ứng dụng khi hai người tạo cùng lúc), gắn kỳ
/// cho ngày công (khi tạo kỳ và ở mọi lần tính sau), kiểm "ngày đã khóa", điều kiện khóa kỳ, mở lại giữ xác nhận / duyệt đơn vị,
/// và phạm vi của các thủ tục đọc. Dữ liệu nằm trong transaction của <see cref="TaGoldenFixture"/> rồi rollback
/// (trừ ca tạo đồng thời, cần hai giao dịch thật và tự dọn dữ liệu).
/// </summary>
[Collection("SqlServer")]
public class TaPeriodsSqlIntegrationTests
{
    private static readonly DateOnly Mar1 = new(2099, 3, 1);
    private static readonly DateOnly Mar31 = new(2099, 3, 31);

    // ------------------------------------------------------------------ Hạ tầng thử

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
            int Number(string name) => (int)parameters!.GetType().GetProperty(name)!.GetValue(parameters)!;
            return new PagedResult<T>(items, Number("PageNumber"), Number("PageSize"), args.Get<int>(totalCountParamName));
        }

        public async Task<T?> ExecuteStoredProcedureSingleAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => await _f.Connection.QueryFirstOrDefaultAsync<T>(procedureName, parameters, _f.Transaction, commandType: CommandType.StoredProcedure);

        public Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(string procedureName, object? parameters = null, CancellationToken cancellationToken = default)
            => throw new NotSupportedException();

        public Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(string procedureName, Func<IMultipleResultReader, Task<TResult>> mapFunc,
            object? parameters = null, CancellationToken cancellationToken = default)
            => throw new NotSupportedException();
    }

    /// <summary>Engine thật (<c>sp_Ta_Timecard_Calculate</c>) gọi trong transaction của fixture.</summary>
    private sealed class FixtureEngine : ITaTimecardEngine
    {
        private readonly TaGoldenFixture _f;
        public FixtureEngine(TaGoldenFixture f) => _f = f;

        public async Task<TaTimecardEngineResult> CalculateAsync(TaTimecardEngineRequest request, CancellationToken ct = default)
        {
            var ids = new DataTable();
            ids.Columns.Add("Id", typeof(Guid));
            foreach (var id in request.EmployeeIds) ids.Rows.Add(id);
            using var multi = await _f.Connection.QueryMultipleAsync("sp_Ta_Timecard_Calculate", new
            {
                request.CurrentUserId,
                request.LegalEntityId,
                EmployeeIds = ids.AsTableValuedParameter("dbo.GuidList"),
                FromDate = request.FromDate.ToDateTime(TimeOnly.MinValue),
                ToDate = request.ToDate.ToDateTime(TimeOnly.MinValue),
                IsDebug = false
            }, _f.Transaction, commandType: CommandType.StoredProcedure);
            var days = (await multi.ReadAsync<TaTimecardEngineDayRow>()).ToList();
            var ot = (await multi.ReadAsync<TaTimecardEngineOtRow>()).ToList();
            return new TaTimecardEngineResult(days, ot);
        }
    }

    /// <summary>DbContext thật trên kết nối + transaction của fixture.</summary>
    private static ShdOneErpDbContext Context(TaGoldenFixture f)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(f.Connection).Options);
        context.Database.UseTransaction(f.Transaction);
        return context;
    }

    private static ICurrentUser As(Guid? userId)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(userId);
        return user.Object;
    }

    /// <summary>Tầng service cho mọi quyền: các ca ở đây kiểm dữ liệu; quyền ở tầng service có test riêng (TaPeriodsServiceTests).</summary>
    private static IPermissionResolver AllowEverything()
    {
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return permissions.Object;
    }

    private static TaPeriodReadService Read(TaGoldenFixture f, Guid? userId) => new(new TransactionSpExecutor(f), As(userId));

    private static TaPeriodWriteService Writer(TaGoldenFixture f, ShdOneErpDbContext c, Guid userId)
        => new(c, As(userId), AllowEverything(), Read(f, userId),
            new TaPeriodApprovalService(c, As(userId), AllowEverything(), new TaUnitApprovalPolicy(c), new WorkflowExecutionService(c, As(userId), AllowEverything())),
            new TaPeriodConfirmationService(c, As(userId), AllowEverything(), new TimerService(c), TimeProvider.System));

    private static TaTimecardCalculationService Calculator(TaGoldenFixture f, ShdOneErpDbContext c)
        => new(c, As(f.HrUserId), AllowEverything(), new FixtureEngine(f), NullLogger<TaTimecardCalculationService>.Instance);

    /// <summary>Người dùng có <c>ta.period.manage</c> (và <c>ta.timecard.view</c>) chỉ tại pháp nhân chính của fixture.</summary>
    private static async Task<Guid> PeriodManagerAsync(TaGoldenFixture f)
    {
        var user = Guid.NewGuid();
        var group = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive])
              VALUES (@User, @Tag + '_pm', @Tag + '_pm@golden.test', N'x', N'HR kỳ công', 1);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@Group, @Tag + '_PM', N'Quản lý kỳ công', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @Group, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] IN (N'ta.period.manage', N'ta.timecard.view');
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@User, @Group, @Le);",
            new { User = user, Group = group, f.Tag, Le = f.LegalEntityId });
        return user;
    }

    private static async Task<Guid> SeedPeriodAsync(TaGoldenFixture f, string code, string from, string to, string status = "Open", Guid? legalEntityId = null)
    {
        var id = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardPeriods] ([Id],[LegalEntityId],[Code],[FromDate],[ToDate],[Status],[LockedAtUtc],[LockedByUserId])
              VALUES (@Id, @Le, @Code, @From, @To, @Status,
                      CASE WHEN @Status = N'Locked' THEN SYSUTCDATETIME() END, CASE WHEN @Status = N'Locked' THEN @User END);",
            new { Id = id, Le = legalEntityId ?? f.LegalEntityId, Code = code, From = from, To = to, Status = status, User = f.HrUserId });
        return id;
    }

    private static Task<List<(DateTime WorkDate, Guid? PeriodId)>> DayPeriodsAsync(TaGoldenFixture f, Guid employeeId)
        => f.Connection.QueryAsync<(DateTime, Guid?)>(
                "SELECT CAST([WorkDate] AS DATETIME2), [PeriodId] FROM [dbo].[Ta_TimecardDays] WHERE [EmployeeId] = @Emp ORDER BY [WorkDate];",
                new { Emp = employeeId }, f.Transaction)
            .ContinueWith(t => t.Result.ToList());

    private static CreateTaPeriodRequest Create(TaGoldenFixture f, string code, string from, string to)
        => new() { LegalEntityId = f.LegalEntityId, Code = code, FromDate = DateTime.Parse(from), ToDate = DateTime.Parse(to) };

    private static RecalculateTaTimecardRequest Recalc(TaGoldenFixture f, Guid employeeId, string from, string to)
        => new() { LegalEntityId = f.LegalEntityId, EmployeeIds = new() { employeeId }, FromDate = DateTime.Parse(from), ToDate = DateTime.Parse(to) };

    // ------------------------------------------------------------------ Tạo kỳ: chồng lấn, mã trùng, 62 ngày

    [TaPeriodsFact]
    public async Task Create_StoresAnOpenPeriod()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await using var c = Context(f);

        var result = await Writer(f, c, f.HrUserId).CreateAsync(Create(f, "2099-03", "2099-03-01", "2099-03-31"));

        result.Success.Should().BeTrue(result.Message);
        var stored = await c.TaTimecardPeriods.AsNoTracking().SingleAsync(p => p.Id == result.Data!.Id);
        stored.Should().Match<TaTimecardPeriod>(p => p.LegalEntityId == f.LegalEntityId && p.Code == "2099-03" && p.FromDate == Mar1 && p.ToDate == Mar31
                                                    && p.Status == TaPeriodStatuses.Open && p.CreatedByUserId == f.HrUserId);
    }

    [TaPeriodsFact]
    public async Task Create_OverlappingAnotherPeriodOfTheSameLegalEntity_IsRejected_ButAnotherLegalEntityIsFree()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await SeedPeriodAsync(f, "2099-03", "2099-03-01", "2099-03-31");
        await using var c = Context(f);

        var touching = await Writer(f, c, f.HrUserId).CreateAsync(Create(f, "2099-04", "2099-03-31", "2099-04-29"));
        var adjacent = await Writer(f, c, f.HrUserId).CreateAsync(Create(f, "2099-04", "2099-04-01", "2099-04-30"));
        var otherEntity = await Writer(f, c, f.HrUserId).CreateAsync(new CreateTaPeriodRequest
        {
            LegalEntityId = f.OtherLegalEntityId, Code = "2099-03", FromDate = new DateTime(2099, 3, 1), ToDate = new DateTime(2099, 3, 31)
        });

        touching.ErrorCode.Should().Be("TA_PERIOD_OVERLAP");
        touching.Message.Should().Contain("2099-03");
        adjacent.Success.Should().BeTrue(adjacent.Message);
        otherEntity.Success.Should().BeTrue(otherEntity.Message);
    }

    [TaPeriodsFact]
    public async Task Create_WithACodeAlreadyUsedInTheLegalEntity_IsRejected()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await SeedPeriodAsync(f, "2099-03", "2099-03-01", "2099-03-31");
        await using var c = Context(f);

        var result = await Writer(f, c, f.HrUserId).CreateAsync(Create(f, "2099-03", "2099-05-01", "2099-05-31"));

        result.ErrorCode.Should().Be("DUPLICATE_CODE");
    }

    [TaPeriodsFact]
    public async Task Create_Over62Days_IsRejected_And62DaysIsAccepted()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await using var c = Context(f);

        var tooLong = await Writer(f, c, f.HrUserId).CreateAsync(Create(f, "Q1", "2099-01-01", "2099-03-04"));  // 63 ngày
        var longest = await Writer(f, c, f.HrUserId).CreateAsync(Create(f, "Q1", "2099-01-01", "2099-03-03"));  // 62 ngày

        tooLong.ErrorCode.Should().Be("TA_PERIOD_RANGE_TOO_LONG");
        longest.Success.Should().BeTrue(longest.Message);
    }

    // ------------------------------------------------------------------ Gắn kỳ cho ngày công

    [TaPeriodsFact]
    public async Task DaysCalculatedBeforeThePeriodExists_AreLinkedWhenItIsCreated_AndEveryLaterUpsertKeepsLinking()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var otherEntityEmployee = await f.NewEmployeeAsync(f.OtherLegalEntityId);
        await using var c = Context(f);

        // Tính công khi chưa có kỳ: ngày công không thuộc kỳ nào (Q-PERIOD-1: tính công không cần kỳ).
        (await Calculator(f, c).RecalculateAsync(Recalc(f, employee, "2099-02-27", "2099-03-03"))).Success.Should().BeTrue();
        await f.ExecAsync(
            "INSERT INTO [dbo].[Ta_TimecardDays] ([EmployeeId],[WorkDate],[LegalEntityId]) VALUES (@Emp, '2099-03-02', @Le2);",
            new { Emp = otherEntityEmployee, Le2 = f.OtherLegalEntityId });
        (await DayPeriodsAsync(f, employee)).Should().OnlyContain(d => d.PeriodId == null);

        var created = await Writer(f, c, f.HrUserId).CreateAsync(Create(f, "2099-03", "2099-03-01", "2099-03-31"));

        created.Success.Should().BeTrue(created.Message);
        var periodId = created.Data!.Id;
        created.Data.LinkedDayCount.Should().Be(3, "02, 03/03 (thứ 2, thứ 3) và 01/03 (Chủ nhật, có dòng ngày nghỉ) nằm trong kỳ");
        var linked = await DayPeriodsAsync(f, employee);
        linked.Where(d => d.WorkDate >= new DateTime(2099, 3, 1)).Should().OnlyContain(d => d.PeriodId == periodId);
        linked.Where(d => d.WorkDate < new DateTime(2099, 3, 1)).Should().NotBeEmpty().And.OnlyContain(d => d.PeriodId == null, "ngoài khoảng của kỳ");
        (await DayPeriodsAsync(f, otherEntityEmployee)).Should().OnlyContain(d => d.PeriodId == null, "ngày công của pháp nhân khác không thuộc kỳ này");

        // Các lần tính sau: dòng mới và dòng được tính lại đều mang kỳ.
        c.ChangeTracker.Clear();
        (await Calculator(f, c).RecalculateAsync(Recalc(f, employee, "2099-03-02", "2099-03-05"))).Success.Should().BeTrue();
        (await DayPeriodsAsync(f, employee)).Where(d => d.WorkDate >= new DateTime(2099, 3, 1))
            .Should().HaveCount(5).And.OnlyContain(d => d.PeriodId == periodId);
    }

    // ------------------------------------------------------------------ Kiểm "ngày đã khóa" trên SQL Server

    [TaPeriodsFact]
    public async Task LockGuard_OnSqlServer_SeesOnlyLockedPeriodsOfTheLegalEntity()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await SeedPeriodAsync(f, "2099-03", "2099-03-01", "2099-03-31", TaPeriodStatuses.Locked);
        await SeedPeriodAsync(f, "2099-04", "2099-04-01", "2099-04-30", TaPeriodStatuses.ManagerApproving);
        await using var c = Context(f);
        var guard = new TaPeriodLockGuard(c);

        (await guard.IsLockedAsync(f.LegalEntityId, new DateOnly(2099, 3, 31))).Should().BeTrue();
        (await guard.IsLockedAsync(f.LegalEntityId, new DateOnly(2099, 4, 1))).Should().BeFalse();
        (await guard.IsLockedAsync(f.OtherLegalEntityId, new DateOnly(2099, 3, 15))).Should().BeFalse();
        (await guard.FindLockedAsync(f.LegalEntityId, new DateOnly(2099, 2, 1), new DateOnly(2099, 5, 31)))!.Code.Should().Be("2099-03");
    }

    // ------------------------------------------------------------------ Khóa và mở lại

    [TaPeriodsFact]
    public async Task Lock_IsRefusedWhileAUnitIsNotApprovedOrADisputeIsOpen_AndAllowedOnceResolved()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var manager = await PeriodManagerAsync(f);
        var employee = await f.NewEmployeeAsync();
        var periodId = await SeedPeriodAsync(f, "2099-03", "2099-03-01", "2099-03-31", TaPeriodStatuses.ManagerApproving);
        var unit = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Unit, @Le, @Tag + 'U1', N'Phòng duyệt');
              INSERT INTO [dbo].[Ta_TimecardApprovals] ([PeriodId],[OrgUnitId],[Status]) VALUES (@Period, @Unit, N'Pending');
              INSERT INTO [dbo].[Ta_TimecardConfirmations] ([PeriodId],[EmployeeId],[Status]) VALUES (@Period, @Emp, N'Disputed');",
            new { Unit = unit, Le = f.LegalEntityId, f.Tag, Period = periodId, Emp = employee });
        await using var c = Context(f);

        async Task<Result> LockAsync()
        {
            c.ChangeTracker.Clear();
            var period = await c.TaTimecardPeriods.AsNoTracking().SingleAsync(p => p.Id == periodId);
            return await Writer(f, c, manager).TransitionAsync(periodId, new TransitionTaPeriodRequest
            {
                ToStatus = TaPeriodStatuses.Locked, RowVersionBase64 = Convert.ToBase64String(period.RowVersion)
            });
        }

        (await LockAsync()).ErrorCode.Should().Be("TA_PERIOD_UNITS_NOT_APPROVED");
        await f.ExecAsync("UPDATE [dbo].[Ta_TimecardApprovals] SET [Status] = N'Approved' WHERE [PeriodId] = @Period;", new { Period = periodId });
        (await LockAsync()).ErrorCode.Should().Be("TA_PERIOD_DISPUTES_OPEN");
        await f.ExecAsync("UPDATE [dbo].[Ta_TimecardConfirmations] SET [Status] = N'Resolved' WHERE [PeriodId] = @Period;", new { Period = periodId });

        var locked = await LockAsync();

        locked.Success.Should().BeTrue(locked.Message);
        var stored = await c.TaTimecardPeriods.AsNoTracking().SingleAsync(p => p.Id == periodId);
        stored.Status.Should().Be(TaPeriodStatuses.Locked);
        stored.LockedByUserId.Should().Be(manager);
        stored.LockedAtUtc.Should().NotBeNull();
    }

    [TaPeriodsFact]
    public async Task Reopen_KeepsEmployeeConfirmationsAndUnitApprovalsUntouched()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var manager = await PeriodManagerAsync(f);
        var employee = await f.NewEmployeeAsync();
        var periodId = await SeedPeriodAsync(f, "2099-03", "2099-03-01", "2099-03-31", TaPeriodStatuses.Locked);
        var unit = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[Code],[Name]) VALUES (@Unit, @Le, @Tag + 'U1', N'Phòng duyệt');
              INSERT INTO [dbo].[Ta_TimecardApprovals] ([PeriodId],[OrgUnitId],[Status],[ApprovedAtUtc]) VALUES (@Period, @Unit, N'Approved', SYSUTCDATETIME());
              INSERT INTO [dbo].[Ta_TimecardConfirmations] ([PeriodId],[EmployeeId],[Status],[RespondedAtUtc]) VALUES (@Period, @Emp, N'Confirmed', SYSUTCDATETIME());",
            new { Unit = unit, Le = f.LegalEntityId, f.Tag, Period = periodId, Emp = employee });
        const string snapshotSql =
            @"SELECT N'A' + a.[Status] + CONVERT(NVARCHAR(40), CAST(a.[RowVersion] AS BIGINT)) FROM [dbo].[Ta_TimecardApprovals] a WHERE a.[PeriodId] = @Period
              UNION ALL
              SELECT N'C' + c.[Status] + CONVERT(NVARCHAR(40), CAST(c.[RowVersion] AS BIGINT)) FROM [dbo].[Ta_TimecardConfirmations] c WHERE c.[PeriodId] = @Period;";
        var before = (await f.Connection.QueryAsync<string>(snapshotSql, new { Period = periodId }, f.Transaction)).ToList();
        await using var c = Context(f);
        var period = await c.TaTimecardPeriods.AsNoTracking().SingleAsync(p => p.Id == periodId);

        var reopened = await Writer(f, c, manager).TransitionAsync(periodId, new TransitionTaPeriodRequest
        {
            ToStatus = TaPeriodStatuses.Open, Reason = "Sai công ngày 12/03", RowVersionBase64 = Convert.ToBase64String(period.RowVersion)
        });

        reopened.Success.Should().BeTrue(reopened.Message);
        (await f.Connection.QueryAsync<string>(snapshotSql, new { Period = periodId }, f.Transaction)).Should().Equal(before);
        var stored = await c.TaTimecardPeriods.AsNoTracking().SingleAsync(p => p.Id == periodId);
        stored.Status.Should().Be(TaPeriodStatuses.Open);
        stored.ReopenReason.Should().Be("Sai công ngày 12/03");
        stored.LockedAtUtc.Should().BeNull();
    }

    // ------------------------------------------------------------------ Thủ tục đọc: phạm vi

    [TaPeriodsFact]
    public async Task List_IsReadableWithTimecardView_AndScopedToTheUsersLegalEntities()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var periodId = await SeedPeriodAsync(f, f.Tag + "-03", "2099-03-01", "2099-03-31", TaPeriodStatuses.Locked);
        await SeedPeriodAsync(f, f.Tag + "-04", "2099-04-01", "2099-04-30");
        await SeedPeriodAsync(f, f.Tag + "-X", "2099-03-01", "2099-03-31", legalEntityId: f.OtherLegalEntityId);
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDays] ([EmployeeId],[WorkDate],[LegalEntityId],[PeriodId],[IsDeleted]) VALUES
                  (@Emp, '2099-03-02', @Le, @Period, 0), (@Emp, '2099-03-03', @Le, @Period, 0), (@Emp, '2099-03-04', @Le, @Period, 1);",
            new { Emp = employee, Le = f.LegalEntityId, Period = periodId });
        var query = new TaPeriodQuery { SearchTerm = f.Tag, PageNumber = 1, PageSize = 25 };

        // HrUserId: ta.timecard.view (không có ta.period.manage) tại cả hai pháp nhân; OtherEntityHrUserId: chỉ pháp nhân thứ hai.
        var hr = await Read(f, f.HrUserId).GetPagedAsync(query);
        var other = await Read(f, f.OtherEntityHrUserId).GetPagedAsync(query);
        var nobody = await Read(f, null).GetPagedAsync(query);
        var stranger = await Read(f, Guid.NewGuid()).GetPagedAsync(query);

        hr.TotalItems.Should().Be(3);
        hr.Items.Select(p => p.Code).Should().StartWith(new[] { f.Tag + "-04" }, "mặc định kỳ mới nhất trước");
        var march = hr.Items.Single(p => p.Id == periodId);
        march.Should().Match<TaPeriodDto>(p => p.Status == "Locked" && p.DayCount == 31 && p.TimecardDayCount == 2 && p.EmployeeCount == 1
                                              && p.LockedByName == "HR golden" && p.RowVersion != null && p.LegalEntityId == f.LegalEntityId);
        other.Items.Select(p => p.Code).Should().Equal(f.Tag + "-X");
        nobody.TotalItems.Should().Be(0);
        stranger.TotalItems.Should().Be(0);

        (await Read(f, f.HrUserId).GetPagedAsync(new TaPeriodQuery { SearchTerm = f.Tag, Status = "Locked", PageNumber = 1, PageSize = 25 }))
            .Items.Select(p => p.Code).Should().Equal(f.Tag + "-03");
        (await Read(f, f.HrUserId).GetPagedAsync(new TaPeriodQuery { SearchTerm = f.Tag, LegalEntityId = f.OtherLegalEntityId, PageNumber = 1, PageSize = 25 }))
            .Items.Select(p => p.Code).Should().Equal(f.Tag + "-X");
        (await Read(f, f.HrUserId).GetPagedAsync(new TaPeriodQuery { SearchTerm = f.Tag, Year = 2098, PageNumber = 1, PageSize = 25 }))
            .TotalItems.Should().Be(0);
        (await Read(f, f.HrUserId).GetByIdAsync(periodId))!.Code.Should().Be(f.Tag + "-03");
        (await Read(f, f.OtherEntityHrUserId).GetByIdAsync(periodId)).Should().BeNull();
    }

    [TaPeriodsFact]
    public async Task CreateContextAndLockBlockers_NeedPeriodManage()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var manager = await PeriodManagerAsync(f);
        var periodId = await SeedPeriodAsync(f, "2099-03", "2099-03-01", "2099-03-31");
        await f.ExecAsync("UPDATE [dbo].[Ta_LegalEntitySettings] SET [PeriodStartDay] = 26 WHERE [LegalEntityId] = @Le;", new { Le = f.LegalEntityId });

        var context = await Read(f, manager).GetCreateContextAsync(f.LegalEntityId);
        var blockers = await Read(f, manager).GetLockBlockersAsync(periodId);

        context.Should().BeEquivalentTo(new TaPeriodCreateContextDto { PeriodStartDay = 26, LatestToDate = new DateTime(2099, 3, 31) });
        blockers.Should().BeEquivalentTo(new TaPeriodLockBlockersDto());
        (await Read(f, f.HrUserId).GetCreateContextAsync(f.LegalEntityId)).Should().BeNull("chỉ có ta.timecard.view / manage, không có ta.period.manage");
        (await Read(f, f.HrUserId).GetLockBlockersAsync(periodId)).Should().BeNull();
        (await Read(f, manager).GetCreateContextAsync(f.OtherLegalEntityId)).Should().BeNull("không có quyền ở pháp nhân này");
        // Pháp nhân chưa có cài đặt chấm công → ngày bắt đầu kỳ mặc định 1.
        await f.ExecAsync("DELETE FROM [dbo].[Ta_LegalEntitySettings] WHERE [LegalEntityId] = @Le;", new { Le = f.LegalEntityId });
        (await Read(f, manager).GetCreateContextAsync(f.LegalEntityId))!.PeriodStartDay.Should().Be(1);
    }

    // ------------------------------------------------------------------ Hai người tạo kỳ cùng lúc

    /// <summary>Giữ mỗi lần SaveChanges cho tới khi đủ số bên cùng tới điểm lưu (hoặc hết thời gian chờ).</summary>
    private sealed class SaveRendezvous : SaveChangesInterceptor
    {
        private readonly TaskCompletionSource _everyoneArrived = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly int _parties;
        private int _arrived;

        public SaveRendezvous(int parties) => _parties = parties;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Interlocked.Increment(ref _arrived) >= _parties) _everyoneArrived.TrySetResult();
            await Task.WhenAny(_everyoneArrived.Task, Task.Delay(TimeSpan.FromSeconds(1.5), cancellationToken));
            return result;
        }
    }

    [TaPeriodsFact]
    public async Task TwoSimultaneousOverlappingCreates_GiveOneSuccessAndOneOverlap()
    {
        var legalEntityId = Guid.NewGuid();
        var tag = $"T30{Guid.NewGuid():N}"[..10].ToUpperInvariant();
        await using (var conn = new SqlConnection(TestDatabase.ConnectionString))
            await conn.ExecuteAsync("INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN kỳ đồng thời ' + @Tag);",
                new { Le = legalEntityId, Tag = tag });
        var rendezvous = new SaveRendezvous(2);
        var contexts = new List<ShdOneErpDbContext>();
        try
        {
            var runs = new List<Func<Task<Result<TaPeriodCreatedDto>>>>();
            foreach (var (code, from, to) in new[] { ("A", "2099-03-01", "2099-03-31"), ("B", "2099-03-15", "2099-04-14") })
            {
                var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
                    .UseSqlServer(TestDatabase.ConnectionString, sql => sql.EnableRetryOnFailure(3, TimeSpan.FromSeconds(5), null))
                    .AddInterceptors(rendezvous).Options);
                contexts.Add(context);
                await context.TaTimecardPeriods.AsNoTracking().AnyAsync(p => p.Id == Guid.Empty);
                var service = new TaPeriodWriteService(context, As(Guid.NewGuid()), AllowEverything(), Mock.Of<ITaPeriodReadService>(), Mock.Of<ITaPeriodApprovalService>(), Mock.Of<ITaPeriodConfirmationService>());
                var request = new CreateTaPeriodRequest { LegalEntityId = legalEntityId, Code = code, FromDate = DateTime.Parse(from), ToDate = DateTime.Parse(to) };
                runs.Add(() => service.CreateAsync(request));
            }

            var results = await Task.WhenAll(runs.Select(run => Task.Run(run)));

            results.Count(r => r.Success).Should().Be(1);
            results.Single(r => !r.Success).ErrorCode.Should().Be("TA_PERIOD_OVERLAP");
            await using var check = new SqlConnection(TestDatabase.ConnectionString);
            (await check.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_TimecardPeriods] WHERE [LegalEntityId] = @Le;", new { Le = legalEntityId }))
                .Should().Be(1);
        }
        finally
        {
            foreach (var context in contexts) await context.DisposeAsync();
            await using var conn = new SqlConnection(TestDatabase.ConnectionString);
            await conn.ExecuteAsync(
                @"DELETE FROM [dbo].[Ta_TimecardPeriods] WHERE [LegalEntityId] = @Le;
                  DELETE FROM [dbo].[Org_LegalEntities] WHERE [Id] = @Le;", new { Le = legalEntityId });
        }
    }
}
