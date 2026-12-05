using System.Data;
using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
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

/// <summary>Fact chạy trên SQL Server thật có thủ tục duyệt đơn vị (migration 20261205_0148); không có thì SKIP, không PASS.</summary>
public sealed class TaPeriodApprovalsFactAttribute : FactAttribute
{
    public TaPeriodApprovalsFactAttribute()
    {
        Skip = TestDatabase.SkipReason(
            "SELECT CASE WHEN OBJECT_ID(N'dbo.sp_Ta_PeriodApproval_GetList') IS NULL THEN 0 ELSE 1 END",
            "DB chưa chạy migration 20261205_0148 (sp_Ta_PeriodApproval_GetList).");
    }
}

/// <summary>
/// T35 — duyệt bảng công theo đơn vị trên SQL Server thật: kỳ vào ManagerApproving tạo một đối tượng duyệt cho mỗi đơn vị (quy tắc
/// Q-UNIT-1 mặc định), người duyệt là trưởng đơn vị → trưởng đơn vị cha → HR; dữ liệu tính lại thay đổi đưa đơn vị đã duyệt về chờ
/// duyệt và đếm số lần; khóa kỳ chỉ khi mọi đơn vị đã duyệt và mọi nhân viên có ngày công đều thuộc một đơn vị duyệt; mở lại giữ
/// kết quả duyệt (Q-UNIT-2); phạm vi của các thủ tục đọc. Dữ liệu nằm trong transaction của <see cref="TaGoldenFixture"/> rồi rollback.
/// </summary>
[Collection("SqlServer")]
public class TaPeriodApprovalsSqlIntegrationTests
{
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

    /// <summary>HR: mọi quyền (các ca ở đây kiểm dữ liệu; quyền ở tầng service có test riêng).</summary>
    private static IPermissionResolver AllowEverything()
    {
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return permissions.Object;
    }

    /// <summary>Trưởng đơn vị: không có quyền ta.* nào — chỉ duyệt được vì được giao.</summary>
    private static IPermissionResolver Nothing() => new Mock<IPermissionResolver>().Object;

    private static TaPeriodApprovalService Approvals(ShdOneErpDbContext c, Guid userId, IPermissionResolver? permissions = null)
    {
        var resolver = permissions ?? AllowEverything();
        return new TaPeriodApprovalService(c, As(userId), resolver, new TaUnitApprovalPolicy(c), new WorkflowExecutionService(c, As(userId), resolver));
    }

    private static TaPeriodReadService PeriodRead(TaGoldenFixture f, Guid? userId) => new(new TransactionSpExecutor(f), As(userId));

    private static TaPeriodApprovalReadService Read(TaGoldenFixture f, Guid? userId) => new(new TransactionSpExecutor(f), As(userId));

    private static TaPeriodWriteService Writer(TaGoldenFixture f, ShdOneErpDbContext c, Guid userId)
        => new(c, As(userId), AllowEverything(), PeriodRead(f, userId), Approvals(c, userId),
            new TaPeriodConfirmationService(c, As(userId), AllowEverything(), new TimerService(c), TimeProvider.System));

    private static TaTimecardCalculationService Calculator(TaGoldenFixture f, ShdOneErpDbContext c)
        => new(c, As(f.HrUserId), AllowEverything(), new FixtureEngine(f), NullLogger<TaTimecardCalculationService>.Instance);

    private static RecalculateTaTimecardRequest Recalc(TaGoldenFixture f, IEnumerable<Guid> employeeIds, string from, string to)
        => new() { LegalEntityId = f.LegalEntityId, EmployeeIds = employeeIds.ToList(), FromDate = DateTime.Parse(from), ToDate = DateTime.Parse(to) };

    /// <summary>
    /// Cây đơn vị của pháp nhân chính: khối P (có trưởng) gồm phòng U1 (có trưởng) và U2 (vị trí trưởng để trống); phòng U3 ở gốc,
    /// không có trưởng. Trưởng đơn vị là nhân viên giữ vị trí <c>IsHead</c> của đơn vị và có tài khoản đang hoạt động.
    /// </summary>
    private sealed record Org(Guid P, Guid U1, Guid U2, Guid U3, Guid PHeadUser, Guid U1HeadUser);

    private static async Task<Org> OrgAsync(TaGoldenFixture f)
    {
        var ids = new
        {
            P = Guid.NewGuid(), U1 = Guid.NewGuid(), U2 = Guid.NewGuid(), U3 = Guid.NewGuid(), Type = Guid.NewGuid(),
            PosP = Guid.NewGuid(), PosU1 = Guid.NewGuid(), PosU2 = Guid.NewGuid(), Le = f.LegalEntityId, f.Tag
        };
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name]) VALUES
                  (@P, @Le, NULL, @Tag + 'P', N'Khối thử'), (@U1, @Le, @P, @Tag + 'U1', N'Phòng một'),
                  (@U2, @Le, @P, @Tag + 'U2', N'Phòng hai'), (@U3, @Le, NULL, @Tag + 'U3', N'Phòng ba');
              INSERT INTO [dbo].[Hrm_PositionTypes] ([Id],[Code],[Name],[AuthorityLevel],[IsManagerial],[IsHeadOfUnit])
              VALUES (@Type, @Tag + 'HEAD', N'Trưởng đơn vị', 1, 1, 1);
              INSERT INTO [dbo].[Hrm_OrgUnitPositions] ([Id],[LegalEntityId],[OrgUnitId],[PositionTypeId],[Code],[Name],[IsHead]) VALUES
                  (@PosP, @Le, @P, @Type, @Tag + 'PH', N'Giám đốc khối', 1), (@PosU1, @Le, @U1, @Type, @Tag + 'U1H', N'Trưởng phòng một', 1),
                  (@PosU2, @Le, @U2, @Type, @Tag + 'U2H', N'Trưởng phòng hai', 1);", ids);
        var pHead = await HeadAsync(f, ids.P, ids.PosP, "ph");
        var u1Head = await HeadAsync(f, ids.U1, ids.PosU1, "u1h");
        return new Org(ids.P, ids.U1, ids.U2, ids.U3, pHead, u1Head);
    }

    /// <summary>Nhân viên giữ vị trí trưởng của <paramref name="unit"/>, có tài khoản; trả mã tài khoản.</summary>
    private static async Task<Guid> HeadAsync(TaGoldenFixture f, Guid unit, Guid position, string suffix)
    {
        var employee = await f.NewEmployeeAsync();
        var user = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive])
              VALUES (@User, @Tag + @Suffix, @Tag + @Suffix + '@golden.test', N'x', N'Trưởng ' + @Suffix, 1);
              UPDATE [dbo].[Hrm_Employees] SET [UserId] = @User WHERE [Id] = @Emp;
              UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @Unit, [OrgUnitPositionId] = @Position WHERE [EmployeeId] = @Emp;",
            new { User = user, f.Tag, Suffix = suffix, Emp = employee, Unit = unit, Position = position });
        return user;
    }

    /// <summary>Nhân viên thuộc <paramref name="unit"/> (phân công chính) — đơn vị trên dòng ngày công do engine lấy từ phân công này.</summary>
    private static async Task<Guid> MemberAsync(TaGoldenFixture f, Guid unit)
    {
        var employee = await f.NewEmployeeAsync();
        await f.ExecAsync("UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @Unit WHERE [EmployeeId] = @Emp;", new { Unit = unit, Emp = employee });
        return employee;
    }

    /// <summary>
    /// Kỳ 03/2099 của pháp nhân chính. HR của fixture được thêm <c>ta.period.manage</c> tại pháp nhân này — thủ tục điều kiện khóa
    /// (<c>sp_Ta_Period_GetLockBlockers</c>) lọc theo quyền thật trong DB.
    /// </summary>
    private static async Task<Guid> SeedPeriodAsync(TaGoldenFixture f, string status)
    {
        var id = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardPeriods] ([Id],[LegalEntityId],[Code],[FromDate],[ToDate],[Status])
              VALUES (@Id, @Le, N'2099-03', '2099-03-01', '2099-03-31', @Status);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@Group, @Tag + '_PM', N'Quản lý kỳ công', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @Group, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'ta.period.manage';
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@Hr, @Group, @Le);",
            new { Id = id, Le = f.LegalEntityId, Status = status, Group = Guid.NewGuid(), f.Tag, Hr = f.HrUserId });
        return id;
    }

    /// <summary>Dòng ngày công tối thiểu của kỳ (dùng khi ca thử không cần engine).</summary>
    private static Task DayAsync(TaGoldenFixture f, Guid periodId, Guid employee, string date, Guid? unit, bool deleted = false)
        => f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDays] ([EmployeeId],[WorkDate],[LegalEntityId],[PeriodId],[OrgUnitId],[IsDeleted])
              VALUES (@Emp, @Date, @Le, @Period, @Unit, @Deleted);",
            new { Emp = employee, Date = date, Le = f.LegalEntityId, Period = periodId, Unit = unit, Deleted = deleted });

    private static async Task<Result> TransitionAsync(TaGoldenFixture f, ShdOneErpDbContext c, Guid periodId, string to)
    {
        c.ChangeTracker.Clear();
        var period = await c.TaTimecardPeriods.AsNoTracking().SingleAsync(p => p.Id == periodId);
        return await Writer(f, c, f.HrUserId).TransitionAsync(periodId, new TransitionTaPeriodRequest
        {
            ToStatus = to, Reason = to == TaPeriodStatuses.Open ? "Sai công" : null, RowVersionBase64 = Convert.ToBase64String(period.RowVersion)
        });
    }

    private sealed record ApprovalRow(Guid Id, Guid OrgUnitId, string Status, int ResetCount, string? CurrentStep, Guid? AssignedUserId,
        string? WorkflowState, string? WorkflowStatus, string Members);

    private static async Task<Dictionary<Guid, ApprovalRow>> ApprovalsAsync(TaGoldenFixture f, Guid periodId)
        => (await f.Connection.QueryAsync<ApprovalRow>(
                @"SELECT a.[Id], a.[OrgUnitId], a.[Status], a.[ResetCount], a.[CurrentStep], i.[AssignedUserId],
                         i.[CurrentState] AS [WorkflowState], i.[Status] AS [WorkflowStatus],
                         ISNULL((SELECT STRING_AGG(CONVERT(NVARCHAR(36), m.[EmployeeId]), ',') WITHIN GROUP (ORDER BY CONVERT(NVARCHAR(36), m.[EmployeeId]))
                                 FROM [dbo].[Ta_TimecardApprovalEmployees] m WHERE m.[ApprovalId] = a.[Id]), N'') AS [Members]
                  FROM [dbo].[Ta_TimecardApprovals] a
                  LEFT JOIN [dbo].[Wf_Instances] i ON i.[Id] = a.[WorkflowInstanceId]
                  WHERE a.[PeriodId] = @Period;", new { Period = periodId }, f.Transaction))
            .ToDictionary(a => a.OrgUnitId);

    private static string Members(params Guid[] employees)
        => string.Join(',', employees.Select(e => e.ToString("D").ToUpperInvariant()).OrderBy(s => s, StringComparer.Ordinal));

    private static async Task<Result> DecideAsync(TaGoldenFixture f, ShdOneErpDbContext c, Guid approvalId, Guid userId, bool approve,
        IPermissionResolver? permissions = null, string? comment = null)
    {
        c.ChangeTracker.Clear();
        var approval = await c.TaTimecardApprovals.AsNoTracking().SingleAsync(a => a.Id == approvalId);
        var request = new TaPeriodApprovalDecisionRequest { Comment = comment, RowVersionBase64 = Convert.ToBase64String(approval.RowVersion) };
        var service = Approvals(c, userId, permissions);
        return approve ? await service.ApproveAsync(approvalId, request) : await service.RejectAsync(approvalId, request);
    }

    // ------------------------------------------------------------------ Tạo đối tượng duyệt khi vào ManagerApproving

    [TaPeriodApprovalsFact]
    public async Task EnteringManagerApproving_CreatesOneApprovalPerUnit_RoutedToTheUnitHead_ThenTheParentHead_ThenHr()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var org = await OrgAsync(f);
        var e1 = await MemberAsync(f, org.U1);
        var e2 = await MemberAsync(f, org.U1);
        var e3 = await MemberAsync(f, org.U2);
        var e4 = await MemberAsync(f, org.U3);
        // Chuyển từ U2 sang U1 giữa kỳ: thuộc đơn vị của phân công chính NGÀY CUỐI KỲ (Q-UNIT-1 mặc định).
        var moved = await MemberAsync(f, org.U2);
        await f.ExecAsync(
            @"UPDATE [dbo].[Hrm_WorkAssignments] SET [EffectiveTo] = '2099-03-15' WHERE [EmployeeId] = @Emp;
              INSERT INTO [dbo].[Hrm_WorkAssignments] ([EmploymentId],[EmployeeId],[DepartmentName],[PositionTitle],[IsPrimary],[EffectiveFrom],[OrgUnitId])
              SELECT TOP (1) [EmploymentId], [EmployeeId], N'Phòng một', N'NV', 1, '2099-03-16', @U1 FROM [dbo].[Hrm_WorkAssignments] WHERE [EmployeeId] = @Emp;",
            new { Emp = moved, org.U1 });
        // Chỉ còn dòng đã xoá mềm: không thuộc bảng công của kỳ.
        var gone = await MemberAsync(f, org.U3);
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        foreach (var (employee, unit) in new[] { (e1, org.U1), (e2, org.U1), (e3, org.U2), (e4, org.U3) })
            await DayAsync(f, periodId, employee, "2099-03-02", unit);
        await DayAsync(f, periodId, moved, "2099-03-02", org.U2);
        await DayAsync(f, periodId, moved, "2099-03-20", org.U1);
        await DayAsync(f, periodId, gone, "2099-03-02", org.U3, deleted: true);
        await using var c = Context(f);

        var moving = await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving);

        moving.Success.Should().BeTrue(moving.Message);
        var approvals = await ApprovalsAsync(f, periodId);
        approvals.Keys.Should().BeEquivalentTo(new[] { org.U1, org.U2, org.U3 }, "một đối tượng duyệt cho mỗi đơn vị có ngày công trong kỳ");
        approvals[org.U1].Members.Should().Be(Members(e1, e2, moved));
        approvals[org.U2].Members.Should().Be(Members(e3));
        approvals[org.U3].Members.Should().Be(Members(e4));
        approvals[org.U1].AssignedUserId.Should().Be(org.U1HeadUser, "trưởng đơn vị");
        approvals[org.U2].AssignedUserId.Should().Be(org.PHeadUser, "vị trí trưởng U2 trống → trưởng đơn vị cha");
        approvals[org.U3].AssignedUserId.Should().BeNull("không có trưởng đơn vị lẫn đơn vị cha → người có quyền duyệt (HR)");
        approvals.Values.Should().OnlyContain(a => a.Status == TaTimecardApprovalStatuses.Pending && a.ResetCount == 0
                                                   && a.CurrentStep == "PendingApproval" && a.WorkflowState == "PendingApproval" && a.WorkflowStatus == "Pending");
    }

    // ------------------------------------------------------------------ Dữ liệu thay đổi → về chờ duyệt

    [TaPeriodApprovalsFact]
    public async Task ARecalculatedChange_ResetsOnlyTheApprovedUnitItTouches_AndCountsTheReset()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var org = await OrgAsync(f);
        var e1 = await MemberAsync(f, org.U1);
        var e3 = await MemberAsync(f, org.U2);
        await f.LogsAsync(e1, new DateOnly(2099, 3, 2), "08:00", "17:30");
        await f.LogsAsync(e3, new DateOnly(2099, 3, 2), "08:00", "17:30");
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        await using var c = Context(f);
        (await Calculator(f, c).RecalculateAsync(Recalc(f, new[] { e1, e3 }, "2099-03-02", "2099-03-03"))).Success.Should().BeTrue();
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving)).Success.Should().BeTrue();
        var created = await ApprovalsAsync(f, periodId);
        (await DecideAsync(f, c, created[org.U1].Id, org.U1HeadUser, approve: true, Nothing())).Success.Should().BeTrue();
        (await DecideAsync(f, c, created[org.U2].Id, org.PHeadUser, approve: true, Nothing())).Success.Should().BeTrue();

        // Tính lại mà kết quả không đổi: không đụng tới kết quả duyệt.
        c.ChangeTracker.Clear();
        (await Calculator(f, c).RecalculateAsync(Recalc(f, new[] { e1, e3 }, "2099-03-02", "2099-03-03"))).Success.Should().BeTrue();
        (await ApprovalsAsync(f, periodId)).Values.Should().OnlyContain(a => a.Status == TaTimecardApprovalStatuses.Approved && a.ResetCount == 0);

        // Log mới của nhân viên U1 → ngày công 03/03 đổi → U1 về chờ duyệt; U2 không đổi.
        await f.LogsAsync(e1, new DateOnly(2099, 3, 3), "08:00", "12:00");
        c.ChangeTracker.Clear();
        (await Calculator(f, c).RecalculateAsync(Recalc(f, new[] { e1, e3 }, "2099-03-02", "2099-03-03"))).Success.Should().BeTrue();

        var after = await ApprovalsAsync(f, periodId);
        after[org.U1].Status.Should().Be(TaTimecardApprovalStatuses.Pending);
        after[org.U1].ResetCount.Should().Be(1);
        after[org.U1].WorkflowState.Should().Be("PendingApproval");
        after[org.U1].WorkflowStatus.Should().Be("Pending", "quy trình chạy lại từ bước đầu");
        after[org.U1].AssignedUserId.Should().Be(org.U1HeadUser);
        after[org.U2].Status.Should().Be(TaTimecardApprovalStatuses.Approved);
        after[org.U2].ResetCount.Should().Be(0);
        (await f.Connection.ExecuteScalarAsync<int>(
            "SELECT COUNT(1) FROM [dbo].[Wf_History] h JOIN [dbo].[Ta_TimecardApprovals] a ON a.[WorkflowInstanceId] = h.[InstanceId] WHERE a.[Id] = @Id AND h.[Action] = N'Reset';",
            new { after[org.U1].Id }, f.Transaction)).Should().Be(1, "lần quay về chờ duyệt được ghi vào lịch sử quy trình");

        // Duyệt lại được từ đầu.
        (await DecideAsync(f, c, after[org.U1].Id, org.U1HeadUser, approve: true, Nothing())).Success.Should().BeTrue();
        (await ApprovalsAsync(f, periodId))[org.U1].Status.Should().Be(TaTimecardApprovalStatuses.Approved);
    }

    [TaPeriodApprovalsFact]
    public async Task AfterAReopen_ApprovalsAreKept_AndOnlyAUnitWhoseDataChanges_GoesBackToPending()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var org = await OrgAsync(f);
        var e1 = await MemberAsync(f, org.U1);
        var e3 = await MemberAsync(f, org.U2);
        await f.LogsAsync(e1, new DateOnly(2099, 3, 2), "08:00", "17:30");
        await f.LogsAsync(e3, new DateOnly(2099, 3, 2), "08:00", "17:30");
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        await using var c = Context(f);
        (await Calculator(f, c).RecalculateAsync(Recalc(f, new[] { e1, e3 }, "2099-03-02", "2099-03-02"))).Success.Should().BeTrue();
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving)).Success.Should().BeTrue();
        foreach (var approval in (await ApprovalsAsync(f, periodId)).Values)
            (await DecideAsync(f, c, approval.Id, f.HrUserId, approve: true)).Success.Should().BeTrue();
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.Locked)).Success.Should().BeTrue();

        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.Open)).Success.Should().BeTrue();
        (await ApprovalsAsync(f, periodId)).Values.Should().OnlyContain(a => a.Status == TaTimecardApprovalStatuses.Approved, "mở lại giữ kết quả duyệt (Q-UNIT-2)");

        await f.LogsAsync(e3, new DateOnly(2099, 3, 2), "19:00");
        c.ChangeTracker.Clear();
        (await Calculator(f, c).RecalculateAsync(Recalc(f, new[] { e1, e3 }, "2099-03-02", "2099-03-02"))).Success.Should().BeTrue();

        var after = await ApprovalsAsync(f, periodId);
        after[org.U2].Status.Should().Be(TaTimecardApprovalStatuses.Pending);
        after[org.U2].ResetCount.Should().Be(1);
        after[org.U1].Status.Should().Be(TaTimecardApprovalStatuses.Approved);
    }

    // ------------------------------------------------------------------ Khóa kỳ

    [TaPeriodApprovalsFact]
    public async Task Lock_IsPossibleOnlyWhenEveryUnitIsApproved_AndEveryEmployeeWithDaysBelongsToAUnitApproval()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var org = await OrgAsync(f);
        var e1 = await MemberAsync(f, org.U1);
        var e3 = await MemberAsync(f, org.U2);
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        await DayAsync(f, periodId, e1, "2099-03-02", org.U1);
        await DayAsync(f, periodId, e3, "2099-03-02", org.U2);
        await using var c = Context(f);
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving)).Success.Should().BeTrue();
        var approvals = await ApprovalsAsync(f, periodId);

        (await DecideAsync(f, c, approvals[org.U1].Id, org.U1HeadUser, approve: true, Nothing())).Success.Should().BeTrue();
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.Locked)).ErrorCode.Should().Be("TA_PERIOD_UNITS_NOT_APPROVED");

        var rejected = await DecideAsync(f, c, approvals[org.U2].Id, org.PHeadUser, approve: false, Nothing(), comment: "Thiếu công ngày 02");
        rejected.Success.Should().BeTrue(rejected.Message);
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.Locked)).ErrorCode.Should().Be("TA_PERIOD_UNITS_NOT_APPROVED");

        // HR gửi duyệt lại đơn vị bị từ chối, trưởng khối duyệt.
        c.ChangeTracker.Clear();
        var stored = await c.TaTimecardApprovals.AsNoTracking().SingleAsync(a => a.Id == approvals[org.U2].Id);
        (await Approvals(c, f.HrUserId).ResubmitAsync(stored.Id, new TaPeriodApprovalResubmitRequest { RowVersionBase64 = Convert.ToBase64String(stored.RowVersion) }))
            .Success.Should().BeTrue();
        (await DecideAsync(f, c, approvals[org.U2].Id, org.PHeadUser, approve: true, Nothing())).Success.Should().BeTrue();

        // Nhân viên mới có ngày công trong kỳ nhưng chưa thuộc đơn vị duyệt nào: chặn khóa cho tới khi HR cập nhật đơn vị duyệt.
        var newcomer = await MemberAsync(f, org.U1);
        await DayAsync(f, periodId, newcomer, "2099-03-03", org.U1);
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.Locked)).ErrorCode.Should().Be("TA_PERIOD_EMPLOYEES_WITHOUT_UNIT_APPROVAL");

        c.ChangeTracker.Clear();
        var synced = await Approvals(c, f.HrUserId).SyncAsync(periodId);
        synced.Success.Should().BeTrue(synced.Message);
        synced.Data!.AddedEmployeeCount.Should().Be(1);
        var withNewcomer = await ApprovalsAsync(f, periodId);
        withNewcomer[org.U1].Members.Should().Be(Members(e1, newcomer));
        withNewcomer[org.U1].Status.Should().Be(TaTimecardApprovalStatuses.Pending, "đơn vị đã duyệt có thêm dữ liệu → về chờ duyệt");
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.Locked)).ErrorCode.Should().Be("TA_PERIOD_UNITS_NOT_APPROVED");

        (await DecideAsync(f, c, approvals[org.U1].Id, org.U1HeadUser, approve: true, Nothing())).Success.Should().BeTrue();
        var locked = await TransitionAsync(f, c, periodId, TaPeriodStatuses.Locked);
        locked.Success.Should().BeTrue(locked.Message);
    }

    // ------------------------------------------------------------------ Ai được quyết định (tầng service)

    /// <summary>Có <paramref name="permission"/> chỉ tại <paramref name="legalEntityId"/>.</summary>
    private static IPermissionResolver Only(string permission, Guid legalEntityId)
    {
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return permissions.Object;
    }

    [TaPeriodApprovalsFact]
    public async Task Deciding_NeedsTheAssignment_OrTheApprovePermissionAtThePeriodsLegalEntity_AndARejectionNeedsAComment()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var org = await OrgAsync(f);
        var e1 = await MemberAsync(f, org.U1);
        var e4 = await MemberAsync(f, org.U3);
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        await DayAsync(f, periodId, e1, "2099-03-02", org.U1);
        await DayAsync(f, periodId, e4, "2099-03-02", org.U3);
        await using var c = Context(f);
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving)).Success.Should().BeTrue();
        var approvals = await ApprovalsAsync(f, periodId);
        var stranger = Guid.NewGuid();

        // Không được giao, không có quyền → FORBIDDEN, không đổi gì.
        (await DecideAsync(f, c, approvals[org.U1].Id, stranger, approve: true, Nothing())).ErrorCode.Should().Be("FORBIDDEN");
        // Trưởng U1 không được giao U3 (không có trưởng → HR) và không có quyền.
        (await DecideAsync(f, c, approvals[org.U3].Id, org.U1HeadUser, approve: true, Nothing())).ErrorCode.Should().Be("FORBIDDEN");
        // Có quyền duyệt nhưng ở pháp nhân khác → FORBIDDEN.
        (await DecideAsync(f, c, approvals[org.U3].Id, stranger, approve: true, Only(TaPeriodApprovalWorkflow.ApprovePermission, f.OtherLegalEntityId)))
            .ErrorCode.Should().Be("FORBIDDEN");
        (await ApprovalsAsync(f, periodId)).Values.Should().OnlyContain(a => a.Status == TaTimecardApprovalStatuses.Pending);

        // Từ chối phải có lý do — kể cả người được giao.
        (await DecideAsync(f, c, approvals[org.U1].Id, org.U1HeadUser, approve: false, Nothing(), comment: "  ")).ErrorCode.Should().Be("COMMENT_REQUIRED");

        // Người được giao (không cần quyền) và người có quyền tại pháp nhân của kỳ: được.
        (await DecideAsync(f, c, approvals[org.U1].Id, org.U1HeadUser, approve: true, Nothing())).Success.Should().BeTrue();
        (await DecideAsync(f, c, approvals[org.U3].Id, stranger, approve: false, Only(TaPeriodApprovalWorkflow.ApprovePermission, f.LegalEntityId), comment: "Sai ca"))
            .Success.Should().BeTrue();
        var after = await ApprovalsAsync(f, periodId);
        after[org.U1].Status.Should().Be(TaTimecardApprovalStatuses.Approved);
        after[org.U3].Status.Should().Be(TaTimecardApprovalStatuses.Rejected);
        // Đã quyết định: không quyết định lại.
        (await DecideAsync(f, c, approvals[org.U1].Id, org.U1HeadUser, approve: false, Nothing(), comment: "đổi ý")).ErrorCode.Should().Be("TA_UNIT_APPROVAL_NOT_PENDING");
    }

    // ------------------------------------------------------------------ T38: không tự duyệt bảng công có công của chính mình

    /// <summary>Nhân viên thuộc <paramref name="unit"/> có tài khoản đang hoạt động; trả (nhân viên, tài khoản).</summary>
    private static async Task<(Guid Employee, Guid User)> MemberWithAccountAsync(TaGoldenFixture f, Guid unit, string suffix)
    {
        var employee = await MemberAsync(f, unit);
        var user = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive])
              VALUES (@User, @Tag + @Suffix, @Tag + @Suffix + '@golden.test', N'x', N'Người ' + @Suffix, 1);
              UPDATE [dbo].[Hrm_Employees] SET [UserId] = @User WHERE [Id] = @Emp;",
            new { User = user, f.Tag, Suffix = suffix, Emp = employee });
        return (employee, user);
    }

    /// <summary>Nhân viên gắn với tài khoản <paramref name="user"/>.</summary>
    private static Task<Guid> EmployeeOfAsync(TaGoldenFixture f, Guid user)
        => f.Connection.ExecuteScalarAsync<Guid>("SELECT [Id] FROM [dbo].[Hrm_Employees] WHERE [UserId] = @User;", new { User = user }, f.Transaction);

    [TaPeriodApprovalsFact]
    public async Task AUnitHeadWhoseOwnDaysAreInTheUnit_IsNotAssigned_TheParentHeadIs_AndCannotDecideItThroughThePermissionEither()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var org = await OrgAsync(f);
        var e1 = await MemberAsync(f, org.U1);
        var u1Head = await EmployeeOfAsync(f, org.U1HeadUser);
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        await DayAsync(f, periodId, e1, "2099-03-02", org.U1);
        await DayAsync(f, periodId, u1Head, "2099-03-02", org.U1);
        await using var c = Context(f);

        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving)).Success.Should().BeTrue();

        var approval = (await ApprovalsAsync(f, periodId))[org.U1];
        approval.Members.Should().Be(Members(e1, u1Head));
        approval.AssignedUserId.Should().Be(org.PHeadUser, "trưởng U1 có công trong U1 → cấp kế tiếp (trưởng đơn vị cha)");
        var own = await DecideAsync(f, c, approval.Id, org.U1HeadUser, approve: true, Only(TaPeriodApprovalWorkflow.ApprovePermission, f.LegalEntityId));
        own.ErrorCode.Should().Be("FORBIDDEN", "kể cả khi có quyền duyệt thay");
        own.Message.Should().Contain("chính mình");
        (await DecideAsync(f, c, approval.Id, org.PHeadUser, approve: true, Nothing())).Success.Should().BeTrue();
        (await ApprovalsAsync(f, periodId))[org.U1].Status.Should().Be(TaTimecardApprovalStatuses.Approved);
    }

    [TaPeriodApprovalsFact]
    public async Task AnHrApproverWhoseOwnDaysAreInTheUnit_CannotApproveOrRejectIt_AnotherApproverCan()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var org = await OrgAsync(f);
        var e4 = await MemberAsync(f, org.U3);
        var (hrEmployee, hrUser) = await MemberWithAccountAsync(f, org.U3, "hr3");
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        await DayAsync(f, periodId, e4, "2099-03-02", org.U3);
        await DayAsync(f, periodId, hrEmployee, "2099-03-02", org.U3);
        await using var c = Context(f);
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving)).Success.Should().BeTrue();
        var approval = (await ApprovalsAsync(f, periodId))[org.U3];
        approval.AssignedUserId.Should().BeNull("U3 không có trưởng → người có quyền duyệt");
        var canApprove = Only(TaPeriodApprovalWorkflow.ApprovePermission, f.LegalEntityId);

        (await DecideAsync(f, c, approval.Id, hrUser, approve: true, canApprove)).ErrorCode.Should().Be("FORBIDDEN");
        (await DecideAsync(f, c, approval.Id, hrUser, approve: false, canApprove, comment: "Sai")).ErrorCode.Should().Be("FORBIDDEN");
        (await ApprovalsAsync(f, periodId))[org.U3].Status.Should().Be(TaTimecardApprovalStatuses.Pending);

        (await DecideAsync(f, c, approval.Id, Guid.NewGuid(), approve: true, canApprove)).Success.Should().BeTrue();
    }

    /// <summary>Quy trình hai cấp (TA-DEC-03 cho phép cấu hình nhiều cấp) — chỉ trong transaction của ca thử.</summary>
    private static Task TwoLevelWorkflowAsync(TaGoldenFixture f)
    {
        const string json = """
            {
                "version": 1, "initialState": "PendingApproval",
                "states": [
                    { "code": "PendingApproval", "name": "Chờ duyệt", "stateType": 1 },
                    { "code": "PendingLevel2", "name": "Chờ duyệt cấp 2", "stateType": 2 },
                    { "code": "Approved", "name": "Đã duyệt", "stateType": 3 },
                    { "code": "Rejected", "name": "Từ chối", "stateType": 4 }
                ],
                "transitions": [
                    { "id": "approve1", "fromState": "PendingApproval", "toState": "PendingLevel2", "action": "Approve", "requiredPermission": "ta.timecard.approve", "targetStatus": 1, "requiresComment": false },
                    { "id": "reject1", "fromState": "PendingApproval", "toState": "Rejected", "action": "Reject", "requiredPermission": "ta.timecard.approve", "targetStatus": 3, "requiresComment": true },
                    { "id": "approve2", "fromState": "PendingLevel2", "toState": "Approved", "action": "Approve", "requiredPermission": "ta.timecard.approve", "targetStatus": 2, "requiresComment": false },
                    { "id": "reject2", "fromState": "PendingLevel2", "toState": "Rejected", "action": "Reject", "requiredPermission": "ta.timecard.approve", "targetStatus": 3, "requiresComment": true }
                ]
            }
            """;
        return f.ExecAsync(
            @"UPDATE [dbo].[Wf_Definitions] SET [DefinitionJson] = @Json WHERE [Code] = N'TA_TIMECARD_APPROVAL';
              UPDATE v SET [DefinitionJson] = @Json FROM [dbo].[Wf_DefinitionVersions] v
              JOIN [dbo].[Wf_Definitions] d ON d.[Id] = v.[DefinitionId] WHERE d.[Code] = N'TA_TIMECARD_APPROVAL';", new { Json = json });
    }

    [TaPeriodApprovalsFact]
    public async Task InATwoLevelWorkflow_WhoeverDecidedLevelOne_CannotDecideLevelTwo_EvenWithTheApprovePermission()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await TwoLevelWorkflowAsync(f);
        var org = await OrgAsync(f);
        var e4 = await MemberAsync(f, org.U3);
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        await DayAsync(f, periodId, e4, "2099-03-02", org.U3);
        await using var c = Context(f);
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving)).Success.Should().BeTrue();
        var approval = (await ApprovalsAsync(f, periodId))[org.U3];
        var canApprove = Only(TaPeriodApprovalWorkflow.ApprovePermission, f.LegalEntityId);
        var hr1 = Guid.NewGuid();

        (await DecideAsync(f, c, approval.Id, hr1, approve: true, canApprove)).Success.Should().BeTrue();
        var level2 = (await ApprovalsAsync(f, periodId))[org.U3];
        level2.WorkflowState.Should().Be("PendingLevel2");
        level2.Status.Should().Be(TaTimecardApprovalStatuses.InProgress);

        var again = await DecideAsync(f, c, approval.Id, hr1, approve: true, canApprove);
        again.ErrorCode.Should().Be("FORBIDDEN", "mỗi cấp một người quyết định");
        (await DecideAsync(f, c, approval.Id, hr1, approve: false, canApprove, comment: "Đổi ý")).ErrorCode.Should().Be("FORBIDDEN");
        (await DecideAsync(f, c, approval.Id, Guid.NewGuid(), approve: true, canApprove)).Success.Should().BeTrue();
        (await ApprovalsAsync(f, periodId))[org.U3].Status.Should().Be(TaTimecardApprovalStatuses.Approved);
    }

    [TaPeriodApprovalsFact]
    public async Task InATwoLevelWorkflow_LevelTwoIsNotAssignedToAMemberOfTheUnit_ItGoesFurtherUpOrToHr()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        await TwoLevelWorkflowAsync(f);
        var org = await OrgAsync(f);
        var e1 = await MemberAsync(f, org.U1);
        // Giám đốc khối P (cấp 2 theo cây) có công trong U1: không được giao cấp 2 → không còn trưởng nào phía trên → HR.
        var pHead = await EmployeeOfAsync(f, org.PHeadUser);
        await f.ExecAsync("UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @U1 WHERE [EmployeeId] = @Emp;", new { org.U1, Emp = pHead });
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        await DayAsync(f, periodId, e1, "2099-03-02", org.U1);
        await DayAsync(f, periodId, pHead, "2099-03-02", org.U1);
        await using var c = Context(f);
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving)).Success.Should().BeTrue();
        var approval = (await ApprovalsAsync(f, periodId))[org.U1];
        approval.AssignedUserId.Should().Be(org.U1HeadUser);

        (await DecideAsync(f, c, approval.Id, org.U1HeadUser, approve: true, Nothing())).Success.Should().BeTrue();

        var level2 = (await ApprovalsAsync(f, periodId))[org.U1];
        level2.WorkflowState.Should().Be("PendingLevel2");
        level2.AssignedUserId.Should().BeNull("người duyệt cấp 2 theo cây có công trong đơn vị → người có quyền duyệt (HR)");
    }

    // ------------------------------------------------------------------ Thủ tục đọc: hộp duyệt và phạm vi

    [TaPeriodApprovalsFact]
    public async Task Inbox_ShowsAUnitToItsAssignee_AndUnassignedUnitsToApprovePermissionHolders_OfThatLegalEntityOnly()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var org = await OrgAsync(f);
        var e1 = await MemberAsync(f, org.U1);
        var e4 = await MemberAsync(f, org.U3);
        var periodId = await SeedPeriodAsync(f, TaPeriodStatuses.EmployeeConfirming);
        await DayAsync(f, periodId, e1, "2099-03-02", org.U1);
        await DayAsync(f, periodId, e4, "2099-03-02", org.U3);
        var approver = Guid.NewGuid();
        var otherEntityApprover = Guid.NewGuid();
        var groupHere = Guid.NewGuid();
        var groupThere = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Identity_Users] ([Id],[Username],[Email],[PasswordHash],[FullName],[IsActive]) VALUES
                  (@A, @Tag + '_ap', @Tag + '_ap@golden.test', N'x', N'HR duyệt', 1), (@B, @Tag + '_ap2', @Tag + '_ap2@golden.test', N'x', N'HR duyệt PN khác', 1);
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES
                  (@G1, @Tag + '_AP', N'Duyệt bảng công', 'LegalEntity'), (@G2, @Tag + '_AP2', N'Duyệt bảng công PN khác', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT g.[Id], p.[Id] FROM [dbo].[Identity_Permissions] p CROSS JOIN (VALUES (@G1), (@G2)) g([Id]) WHERE p.[Code] = N'ta.timecard.approve';
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@A, @G1, @Le), (@B, @G2, @Le2);",
            new { A = approver, B = otherEntityApprover, G1 = groupHere, G2 = groupThere, f.Tag, Le = f.LegalEntityId, Le2 = f.OtherLegalEntityId });
        await using var c = Context(f);
        (await TransitionAsync(f, c, periodId, TaPeriodStatuses.ManagerApproving)).Success.Should().BeTrue();
        var approvals = await ApprovalsAsync(f, periodId);

        var headInbox = await Read(f, org.U1HeadUser).GetInboxAsync();
        var hrInbox = await Read(f, approver).GetInboxAsync();
        var otherEntityInbox = await Read(f, otherEntityApprover).GetInboxAsync();

        headInbox.Should().ContainSingle().Which.Id.Should().Be(approvals[org.U1].Id);
        headInbox[0].AssignedToMe.Should().BeTrue();
        headInbox[0].EmployeeCount.Should().Be(1);
        hrInbox.Select(i => i.Id).Should().Equal(approvals[org.U3].Id);
        otherEntityInbox.Should().BeEmpty();

        // Chi tiết và danh sách nhân viên: người được giao xem được; người khác (không quyền) thì không.
        (await Read(f, org.U1HeadUser).GetByIdAsync(approvals[org.U1].Id))!.OrgUnitName.Should().Be("Phòng một");
        (await Read(f, org.U1HeadUser).GetEmployeesAsync(approvals[org.U1].Id)).Select(e => e.EmployeeId).Should().Equal(e1);
        (await Read(f, org.U1HeadUser).GetByIdAsync(approvals[org.U3].Id)).Should().BeNull();
        (await Read(f, org.U1HeadUser).GetEmployeesAsync(approvals[org.U3].Id)).Should().BeEmpty();
        (await Read(f, otherEntityApprover).GetByIdAsync(approvals[org.U3].Id)).Should().BeNull();

        // Danh sách theo kỳ: cần quyền xem bảng công tại pháp nhân của kỳ.
        (await Read(f, f.HrUserId).GetByPeriodAsync(periodId)).Should().HaveCount(2);
        (await Read(f, f.OtherEntityHrUserId).GetByPeriodAsync(periodId)).Should().BeEmpty();
        (await Read(f, org.U1HeadUser).GetByPeriodAsync(periodId)).Should().BeEmpty();
    }
}
