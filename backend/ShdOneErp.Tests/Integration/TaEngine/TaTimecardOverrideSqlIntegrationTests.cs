using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// T32 — sửa tay ngày công trên SQL Server thật: G17 (sửa tay sống qua tính lại, notes 12), chỉ mục "một sửa tay đang hiệu lực mỗi
/// trường" thật, danh sách trường được sửa khớp đúng <c>fn_Ta_Timecard_DayEffective</c> (nơi duy nhất áp giá trị hiệu lực), và công
/// được hưởng hiệu lực theo các thành phần đã sửa tay (migration 0151). Dịch vụ thật + engine thật + EF thật, cùng transaction của
/// fixture rồi rollback. Quyền ở tầng service: Application/TaTimecardOverrideServiceTests.
/// </summary>
[Collection("SqlServer")]
public class TaTimecardOverrideSqlIntegrationTests
{
    private sealed class App : IAsyncDisposable
    {
        public ShdOneErpDbContext Context { get; }
        public TaTimecardCalculationService Calculation { get; }
        public TaTimecardOverrideService Overrides { get; }
        public TaTimecardReadService Read { get; }

        public App(TaGoldenFixture fixture)
        {
            Context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(fixture.Connection).Options);
            Context.Database.UseTransaction(fixture.Transaction);
            var currentUser = new Mock<ICurrentUser>();
            currentUser.Setup(u => u.UserId).Returns(fixture.HrUserId);
            var permissions = new Mock<IPermissionResolver>();
            permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            var sp = new TaTransactionSpExecutor(fixture.Connection, fixture.Transaction);
            Calculation = new TaTimecardCalculationService(Context, currentUser.Object, permissions.Object, new TaTimecardEngine(sp),
                NullLogger<TaTimecardCalculationService>.Instance);
            Overrides = new TaTimecardOverrideService(Context, currentUser.Object, permissions.Object, new TaPeriodLockGuard(Context));
            Read = new TaTimecardReadService(sp, currentUser.Object);
        }

        public async Task RecalculateAsync(Guid employeeId, DateOnly date)
        {
            Context.ChangeTracker.Clear();   // mỗi request thật có DbContext mới
            var result = await Calculation.RecalculateAsync(new RecalculateTaTimecardRequest
            {
                EmployeeIds = { employeeId }, FromDate = date.ToDateTime(TimeOnly.MinValue), ToDate = date.ToDateTime(TimeOnly.MinValue)
            });
            result.Success.Should().BeTrue($"tính lại phải thành công ({result.ErrorCode}: {result.Message})");
        }

        public async Task<TaTimecardDayDetailData> DetailAsync(Guid employeeId, DateOnly date)
            => (await Read.GetDayDetailAsync(employeeId, date)).Should().NotBeNull().And.Subject.As<TaTimecardDayDetailData>();

        public async Task<Result<TaTimecardOverrideResultDto>> SetAsync(TaTimecardDayDetailData detail, string field, decimal value, string reason = "HR xác nhận")
        {
            Context.ChangeTracker.Clear();
            return await Overrides.SetAsync(detail.Day.Id,
                new SetTaTimecardOverrideRequest { FieldName = field, Value = value, Reason = reason, RowVersionBase64 = detail.Day.RowVersionBase64 });
        }

        public async Task<Result<TaTimecardOverrideResultDto>> RemoveAsync(TaTimecardDayDetailData detail, string field)
        {
            Context.ChangeTracker.Clear();
            return await Overrides.RemoveAsync(detail.Day.Id, field, detail.Day.RowVersionBase64);
        }

        public ValueTask DisposeAsync() => Context.DisposeAsync();
    }

    private sealed record OverrideRow(Guid Id, string FieldName, decimal OverrideValue, string Reason, bool IsActive, Guid CreatedByUserId,
        Guid? DeactivatedByUserId, long Version);

    private static async Task<List<OverrideRow>> OverrideRowsAsync(TaGoldenFixture f, Guid dayId)
        => (await f.Connection.QueryAsync<OverrideRow>(
            @"SELECT [Id],[FieldName],[OverrideValue],[Reason],[IsActive],[CreatedByUserId],[DeactivatedByUserId], CONVERT(BIGINT, [RowVersion]) AS [Version]
              FROM [dbo].[Ta_TimecardDayOverrides] WHERE [TimecardDayId] = @Day ORDER BY [CreatedAtUtc], [IsActive]",
            new { Day = dayId }, f.Transaction)).ToList();

    // ------------------------------------------------------------------ G17

    [TaEngineFact]
    public async Task G17_ManualOverride_SurvivesRecalculation_AndTheEngineValueIsKeptUnderneath()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "08:15", "17:30");   // G2
        await using var app = new App(f);
        await app.RecalculateAsync(employee, D0);
        var before = await app.DetailAsync(employee, D0);
        before.Day.WorkingCardCount.Should().Be(0.99m, "G2");

        var set = await app.SetAsync(before, "WorkingCardCount", 1m, "Kẹt xe có xác nhận của trưởng phòng");
        set.Success.Should().BeTrue($"{set.ErrorCode}: {set.Message}");
        var overrideBefore = (await OverrideRowsAsync(f, before.Day.Id)).Should().ContainSingle().Subject;

        // Notes 12 G17: "add an OT request and re-run". Pha OT còn là phần giữ chỗ (T25) nên thêm cả log 19:00 để cột engine
        // chắc chắn đổi (giờ ra, giờ theo log); giờ trong ca OT không duyệt không tính là giờ làm (A1) → công vẫn 0,99.
        await f.OtTimeRangeAsync(employee, D0, "17:30", "19:00");
        await f.LogAsync(employee, D0, "19:00");
        await app.RecalculateAsync(employee, D0);
        var after = await app.DetailAsync(employee, D0);

        after.Day.Id.Should().Be(before.Day.Id, "cùng dòng ngày công");
        after.Day.LastOut.Should().Be(At(D0, "19:00"), "cột engine được cập nhật");
        after.Day.RawLogMinutes.Should().BeGreaterThan(before.Day.RawLogMinutes);
        after.Day.WorkingCardCount.Should().Be(0.99m, "cột engine giữ giá trị bộ tính công");
        after.Day.HasOverride.Should().BeTrue();
        (await OverrideRowsAsync(f, before.Day.Id)).Should().ContainSingle().Which.Should().Be(overrideBefore, "tính lại không đụng dòng sửa tay");
        after.Effective.WorkingCardCount.Should().Be(1m, "người đọc giá trị hiệu lực thấy giá trị sửa tay");
        after.Effective.RecognizedCardCount.Should().Be(1m, "công hưởng = engine 0,99 + phần sửa tay +0,01");
        var shown = after.Overrides.Should().ContainSingle().Subject;
        (shown.FieldName, shown.OverrideValue, shown.Reason, shown.CreatedByUserId, shown.CreatedByName)
            .Should().Be(("WorkingCardCount", 1m, "Kẹt xe có xác nhận của trưởng phòng", f.HrUserId, "HR golden"));
    }

    // ------------------------------------------------------------------ Một sửa tay đang hiệu lực mỗi trường, gỡ, phiên bản

    [TaEngineFact]
    public async Task ChangingAnOverride_KeepsOneActiveRowPerField_AndRemovingRestoresTheEngineValue()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "08:15", "17:30");
        await using var app = new App(f);
        await app.RecalculateAsync(employee, D0);

        (await app.SetAsync(await app.DetailAsync(employee, D0), "WorkingCardCount", 1m)).Success.Should().BeTrue();
        var second = await app.SetAsync(await app.DetailAsync(employee, D0), "WorkingCardCount", 0.5m, "Chỉ làm buổi sáng");
        second.Success.Should().BeTrue($"{second.ErrorCode}: {second.Message}");

        var rows = await OverrideRowsAsync(f, (await app.DetailAsync(employee, D0)).Day.Id);
        rows.Should().HaveCount(2);
        rows.Should().ContainSingle(r => r.IsActive).Which.OverrideValue.Should().Be(0.5m);
        rows.Should().ContainSingle(r => !r.IsActive).Which.DeactivatedByUserId.Should().Be(f.HrUserId);
        (await app.DetailAsync(employee, D0)).Effective.WorkingCardCount.Should().Be(0.5m);

        var removed = await app.RemoveAsync(await app.DetailAsync(employee, D0), "WorkingCardCount");
        removed.Success.Should().BeTrue($"{removed.ErrorCode}: {removed.Message}");

        var restored = await app.DetailAsync(employee, D0);
        restored.Effective.WorkingCardCount.Should().Be(0.99m, "gỡ sửa tay → giá trị bộ tính công");
        restored.Effective.RecognizedCardCount.Should().Be(0.99m);
        restored.Overrides.Should().BeEmpty();
        restored.Day.HasOverride.Should().BeFalse();
        (await OverrideRowsAsync(f, restored.Day.Id)).Should().HaveCount(2).And.OnlyContain(r => !r.IsActive, "lịch sử được giữ");
    }

    [TaEngineFact]
    public async Task TheDatabase_AllowsOnlyOneActiveOverridePerField()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "08:15", "17:30");
        await using var app = new App(f);
        await app.RecalculateAsync(employee, D0);
        var detail = await app.DetailAsync(employee, D0);
        (await app.SetAsync(detail, "WorkingCardCount", 1m)).Success.Should().BeTrue();

        var insertSecondActive = () => f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDayOverrides] ([TimecardDayId],[FieldName],[OverrideValue],[Reason],[IsActive],[CreatedByUserId])
              VALUES (@Day, N'WorkingCardCount', 0.5, N'x', 1, @User);",
            new { Day = detail.Day.Id, User = f.HrUserId });

        await insertSecondActive.Should().ThrowAsync<Microsoft.Data.SqlClient.SqlException>().WithMessage("*UX_Ta_TimecardDayOverrides_Active*");
    }

    [TaEngineFact]
    public async Task AnOverrideOnADayThatWasRecalculatedSinceItWasOpened_IsAConflict()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "08:15", "17:30");
        await using var app = new App(f);
        await app.RecalculateAsync(employee, D0);
        var opened = await app.DetailAsync(employee, D0);

        await f.LogAsync(employee, D0, "19:00");
        await app.RecalculateAsync(employee, D0);   // giá trị engine đổi → phiên bản ngày công đổi

        (await app.SetAsync(opened, "WorkingCardCount", 1m)).ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
        var current = await app.DetailAsync(employee, D0);
        (await app.SetAsync(current, "WorkingCardCount", 1m)).Success.Should().BeTrue();
        (await app.SetAsync(current, "CalculatedLateMinutes", 0m)).ErrorCode.Should().Be("CONCURRENCY_CONFLICT", "sửa tay trước đó cũng đổi phiên bản ngày");
    }

    // ------------------------------------------------------------------ Danh sách trường ↔ fn_Ta_Timecard_DayEffective

    [TaEngineFact]
    public async Task EveryWhitelistedField_IsAppliedByTheEffectiveValueFunction()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();

        foreach (var (field, index) in TaTimecardOverrideFields.All.Select((field, index) => (field, index)))
        {
            var dayId = Guid.NewGuid();
            var value = field.Kind == TaTimecardOverrideKind.Minutes ? 7m : 0.375m;
            await f.ExecAsync(
                @"INSERT INTO [dbo].[Ta_TimecardDays] ([Id],[EmployeeId],[WorkDate],[LegalEntityId]) VALUES (@Id, @Emp, @Date, @Le);
                  INSERT INTO [dbo].[Ta_TimecardDayOverrides] ([TimecardDayId],[FieldName],[OverrideValue],[Reason],[IsActive],[CreatedByUserId])
                  VALUES (@Id, @Field, @Value, N'kiểm tra', 1, @User);",
                new { Id = dayId, Emp = employee, Date = D0.AddDays(index).ToDateTime(TimeOnly.MinValue), Le = f.LegalEntityId, Field = field.Name, Value = value, User = f.HrUserId });

            var effective = (IDictionary<string, object>)await f.Connection.QuerySingleAsync(
                "SELECT * FROM [dbo].[fn_Ta_Timecard_DayEffective](@Id)", new { Id = dayId }, f.Transaction);

            effective.Should().ContainKey(field.Name, "trường được sửa tay phải có cột ở hàm giá trị hiệu lực");
            Convert.ToDecimal(effective[field.Name]).Should().Be(value, $"sửa tay {field.Name} phải đổi giá trị hiệu lực của chính trường đó");
            Convert.ToInt32(effective["OverrideCount"]).Should().Be(1);
        }
    }

    [TaEngineFact]
    public async Task EffectiveRecognizedCard_FollowsOverriddenComponents_UnlessItIsOverriddenItself()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var dayId = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDays] ([Id],[EmployeeId],[WorkDate],[LegalEntityId],[WorkingCardCount],[LeavePaidCardCount],[AbsentCardCount],[RecognizedCardCount])
              VALUES (@Id, @Emp, @Date, @Le, 0.5, 0, 0.5, 0.5);",
            new { Id = dayId, Emp = employee, Date = D0.ToDateTime(TimeOnly.MinValue), Le = f.LegalEntityId });
        Task Override(string field, decimal value) => f.ExecAsync(
            @"UPDATE [dbo].[Ta_TimecardDayOverrides] SET [IsActive] = 0 WHERE [TimecardDayId] = @Id AND [FieldName] = @Field AND [IsActive] = 1;
              INSERT INTO [dbo].[Ta_TimecardDayOverrides] ([TimecardDayId],[FieldName],[OverrideValue],[Reason],[IsActive],[CreatedByUserId])
              VALUES (@Id, @Field, @Value, N'kiểm tra', 1, @User);",
            new { Id = dayId, Field = field, Value = value, User = f.HrUserId });
        Task<decimal> Recognized() => f.Connection.ExecuteScalarAsync<decimal>(
            "SELECT [RecognizedCardCount] FROM [dbo].[fn_Ta_Timecard_DayEffective](@Id)", new { Id = dayId }, f.Transaction);

        await Override("AbsentCardCount", 0m);
        (await Recognized()).Should().Be(0.5m, "công vắng không thuộc công hưởng");
        await Override("WorkingCardCount", 0.25m);
        await Override("LeavePaidCardCount", 0.5m);
        (await Recognized()).Should().Be(0.75m, "0,5 − 0,25 (làm việc) + 0,5 (nghỉ có lương)");
        await Override("RecognizedCardCount", 1m);
        (await Recognized()).Should().Be(1m, "sửa tay trực tiếp công hưởng thì thắng");
    }

    // ------------------------------------------------------------------ Duyệt đơn vị (T35): sửa tay đưa đơn vị đã duyệt về chờ duyệt

    private sealed record UnitApprovalRow(Guid Id, string Status, int ResetCount);

    private static async Task<UnitApprovalRow> UnitApprovalAsync(TaGoldenFixture f, Guid periodId)
        => (await f.Connection.QueryAsync<UnitApprovalRow>(
            "SELECT [Id],[Status],[ResetCount] FROM [dbo].[Ta_TimecardApprovals] WHERE [PeriodId] = @Period;",
            new { Period = periodId }, f.Transaction)).Should().ContainSingle().Subject;

    [TaPeriodApprovalsFact]
    public async Task ChangingOrRemovingAnOverride_SendsTheApprovedUnitBackToPending()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        var unit = Guid.NewGuid();
        var periodId = Guid.NewGuid();
        var group = Guid.NewGuid();
        // Một đơn vị không có trưởng → HR (có quyền duyệt) duyệt; kỳ 03/2099 đang "Nhân viên xác nhận"; HR quản lý kỳ tại pháp nhân.
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name]) VALUES (@Unit, @Le, NULL, @Tag + 'OVU', N'Phòng sửa tay');
              UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @Unit WHERE [EmployeeId] = @Emp;
              INSERT INTO [dbo].[Ta_TimecardPeriods] ([Id],[LegalEntityId],[Code],[FromDate],[ToDate],[Status])
              VALUES (@Period, @Le, N'2099-03', '2099-03-01', '2099-03-31', N'EmployeeConfirming');
              INSERT INTO [dbo].[Identity_UserGroups] ([Id],[Code],[Name],[ScopeType]) VALUES (@Group, @Tag + '_OPM', N'Quản lý kỳ công', 'LegalEntity');
              INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId],[PermissionId])
              SELECT @Group, p.[Id] FROM [dbo].[Identity_Permissions] p WHERE p.[Code] = N'ta.period.manage';
              INSERT INTO [dbo].[Identity_UserGroupMembers] ([UserId],[UserGroupId],[ScopeLegalEntityId]) VALUES (@Hr, @Group, @Le);",
            new { Unit = unit, Le = f.LegalEntityId, f.Tag, Emp = employee, Period = periodId, Group = group, Hr = f.HrUserId });
        await f.LogsAsync(employee, D0, "08:15", "17:30");
        await using var app = new App(f);
        await app.RecalculateAsync(employee, D0);
        (await app.SetAsync(await app.DetailAsync(employee, D0), "WorkingCardCount", 1m)).Success.Should().BeTrue();

        var hr = new Mock<ICurrentUser>();
        hr.Setup(u => u.UserId).Returns(f.HrUserId);
        var allow = new Mock<IPermissionResolver>();
        allow.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        allow.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        var c = app.Context;
        var approvals = new TaPeriodApprovalService(c, hr.Object, allow.Object, new TaUnitApprovalPolicy(c), new WorkflowExecutionService(c, hr.Object, allow.Object));
        var periods = new TaPeriodWriteService(c, hr.Object, allow.Object,
            new TaPeriodReadService(new TaTransactionSpExecutor(f.Connection, f.Transaction), hr.Object), approvals,
            new TaPeriodConfirmationService(c, hr.Object, allow.Object, new TimerService(c), TimeProvider.System));

        async Task ApproveAsync()
        {
            c.ChangeTracker.Clear();
            var approval = await c.TaTimecardApprovals.AsNoTracking().SingleAsync(a => a.PeriodId == periodId);
            var approved = await approvals.ApproveAsync(approval.Id,
                new TaPeriodApprovalDecisionRequest { RowVersionBase64 = Convert.ToBase64String(approval.RowVersion) });
            approved.Success.Should().BeTrue($"{approved.ErrorCode}: {approved.Message}");
            (await UnitApprovalAsync(f, periodId)).Status.Should().Be(TaTimecardApprovalStatuses.Approved);
        }

        c.ChangeTracker.Clear();
        var period = await c.TaTimecardPeriods.AsNoTracking().SingleAsync(p => p.Id == periodId);
        var moved = await periods.TransitionAsync(periodId, new TransitionTaPeriodRequest
        {
            ToStatus = TaPeriodStatuses.ManagerApproving, RowVersionBase64 = Convert.ToBase64String(period.RowVersion)
        });
        moved.Success.Should().BeTrue($"{moved.ErrorCode}: {moved.Message}");
        await ApproveAsync();

        // Đổi giá trị của sửa tay đang có: cột HasOverride của ngày công không đổi, chỉ dòng sửa tay đổi (ITaTimecardDayDependent).
        var changed = await app.SetAsync(await app.DetailAsync(employee, D0), "WorkingCardCount", 0.5m, "Chỉ làm buổi sáng");
        changed.Success.Should().BeTrue($"{changed.ErrorCode}: {changed.Message}");
        var afterChange = await UnitApprovalAsync(f, periodId);
        afterChange.Status.Should().Be(TaTimecardApprovalStatuses.Pending, "dữ liệu công của đơn vị đã duyệt thay đổi");
        afterChange.ResetCount.Should().Be(1);

        await ApproveAsync();
        (await app.RemoveAsync(await app.DetailAsync(employee, D0), "WorkingCardCount")).Success.Should().BeTrue();
        var afterRemove = await UnitApprovalAsync(f, periodId);
        afterRemove.Status.Should().Be(TaTimecardApprovalStatuses.Pending, "gỡ sửa tay cũng là thay đổi dữ liệu công");
        afterRemove.ResetCount.Should().Be(2);
    }
}
