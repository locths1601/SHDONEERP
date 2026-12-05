using Dapper;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Tests.TestSupport;
using Xunit;
using static ShdOneErp.Tests.Integration.TaEngine.TaGoldenFixture;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>
/// T17 trên SQL Server thật: nhận lần chạy an toàn với hai instance, tài khoản dịch vụ tính công của migration 0136 (A19),
/// worker xử lý một lần chạy hệ thống qua engine thật, thủ tục danh sách lần chạy và phạm vi nhân viên (migration 0135).
/// Trừ phép thử hai instance (cần dữ liệu đã commit, tự dọn), mọi thứ chạy trong transaction của <see cref="TaGoldenFixture"/>.
/// </summary>
[Collection("SqlServer")]
public class TaCalcRunSqlIntegrationTests
{
    private static ShdOneErpDbContext ContextOn(SqlConnection connection, SqlTransaction? transaction = null)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(connection).Options);
        if (transaction != null) context.Database.UseTransaction(transaction);
        return context;
    }

    private static async Task<Guid> ServiceUserIdAsync(TaGoldenFixture f)
    {
        await using var c = ContextOn(f.Connection, f.Transaction);
        var id = await new TaTimecardServiceUser(c).GetUserIdAsync();
        id.Should().NotBeNull("migration 20261205_0136 tạo tài khoản dịch vụ tính công");
        return id!.Value;
    }

    // ------------------------------------------------------------------ Nhận lần chạy: hai instance

    [TaEngineFact]
    public async Task TwoInstancesClaimingAtTheSameTime_NeverPickUpTheSameRun()
    {
        const int runs = 40;
        var le = Guid.NewGuid();
        var tag = $"Q{Guid.NewGuid():N}"[..9].ToUpperInvariant();
        var ids = Enumerable.Range(0, runs).Select(_ => Guid.NewGuid()).ToList();
        await using var setup = new SqlConnection(TestDatabase.ConnectionString);
        await setup.OpenAsync();
        try
        {
            // Dữ liệu phải được commit để hai kết nối khác nhau cùng thấy.
            await setup.ExecuteAsync("INSERT INTO [dbo].[Org_LegalEntities] ([Id],[Code],[Name]) VALUES (@Le, @Tag, N'PN hàng đợi ' + @Tag);",
                new { Le = le, Tag = tag });
            var created = new DateTime(2099, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            foreach (var (id, i) in ids.Select((id, i) => (id, i)))
                await setup.ExecuteAsync(
                    @"INSERT INTO [dbo].[Ta_CalcRuns] ([Id],[Trigger],[LegalEntityId],[FromDate],[ToDate],[Status],[CreatedAtUtc])
                      VALUES (@Id, N'Nightly', @Le, '2099-03-01', '2099-03-01', N'Queued', @Created);",
                    new { Id = id, Le = le, Created = created.AddSeconds(i) });

            // (1) Một instance đã nhận một lần chạy nhưng chưa commit: instance kia bỏ qua dòng đó (không chờ) và nhận dòng kế tiếp.
            await using (var holder = new SqlConnection(TestDatabase.ConnectionString))
            {
                await holder.OpenAsync();
                await using var tx = (SqlTransaction)await holder.BeginTransactionAsync();
                await using var holding = ContextOn(holder, tx);
                var held = await holding.ClaimNextTaCalcRunAsync(DateTime.UtcNow);

                await using var other = new SqlConnection(TestDatabase.ConnectionString);
                await using var otherContext = ContextOn(other);
                var next = await otherContext.ClaimNextTaCalcRunAsync(DateTime.UtcNow).WaitAsync(TimeSpan.FromSeconds(20));

                held.Should().NotBeNull();
                next.Should().NotBeNull().And.NotBe(held!.Value, "dòng đang bị instance kia giữ không được nhận lần hai");
                await tx.RollbackAsync();   // trả dòng về hàng đợi như thể instance đó chết trước khi commit
            }

            // (2) Hai instance tranh nhau đến hết hàng đợi: mọi lần chạy được nhận đúng một lần.
            async Task<List<Guid>> WorkerAsync()
            {
                await using var connection = new SqlConnection(TestDatabase.ConnectionString);
                await using var context = ContextOn(connection);
                var claimed = new List<Guid>();
                while (await context.ClaimNextTaCalcRunAsync(DateTime.UtcNow) is { } id) claimed.Add(id);
                return claimed;
            }
            var results = await Task.WhenAll(WorkerAsync(), WorkerAsync());

            var mine = results.SelectMany(r => r).Where(ids.Contains).ToList();
            mine.Should().OnlyHaveUniqueItems("không lần chạy nào được nhận hai lần");
            mine.Should().HaveCount(runs - 1, "mọi lần chạy còn chờ đều được nhận (một lần đã được nhận ở bước 1)");
            (await setup.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[Ta_CalcRuns] WHERE [LegalEntityId] = @Le AND [Status] = N'Running' AND [StartedAtUtc] IS NOT NULL",
                new { Le = le })).Should().Be(runs);
        }
        finally
        {
            await setup.ExecuteAsync("DELETE FROM [dbo].[Ta_CalcRuns] WHERE [LegalEntityId] = @Le; DELETE FROM [dbo].[Org_LegalEntities] WHERE [Id] = @Le;", new { Le = le });
        }
    }

    // ------------------------------------------------------------------ Tài khoản dịch vụ (A19)

    [TaEngineFact]
    public async Task TheServiceUser_IsActive_CannotLogInWithAPassword_AndHoldsTheTimecardPermissionsAtEveryLegalEntity()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var serviceUserId = await ServiceUserIdAsync(f);

        await using var c = ContextOn(f.Connection, f.Transaction);
        var user = await c.Users.AsNoTracking().SingleAsync(u => u.Id == serviceUserId);
        user.IsActive.Should().BeTrue();
        user.HasPassword.Should().BeFalse("đăng nhập bằng mật khẩu phải bị từ chối");
        user.Email.Should().EndWith(".invalid");
        (await c.UserExternalLogins.AnyAsync(x => x.UserId == serviceUserId)).Should().BeFalse("không liên kết SSO");
        (await c.Employees.AnyAsync(e => e.UserId == serviceUserId)).Should().BeFalse("không gắn hồ sơ nhân sự");

        // Pháp nhân vừa tạo trong test cũng có quyền: nhóm phạm vi toàn hệ thống.
        foreach (var permission in new[] { ViewPermission, ManagePermission })
            (await f.Connection.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[fn_Ta_CanSee](@User, @Permission, @Le)",
                new { User = serviceUserId, Permission = permission, Le = f.LegalEntityId }, f.Transaction)).Should().Be(1, permission);
        // Không có quyền nào khác ngoài hai quyền bảng công.
        (await f.Connection.ExecuteScalarAsync<int>("SELECT COUNT(1) FROM [dbo].[fn_Ta_CanSee](@User, N'ta.timecard.edit', @Le)",
            new { User = serviceUserId, Le = f.LegalEntityId }, f.Transaction)).Should().Be(0);
    }

    [TaEngineFact]
    public async Task TheEngine_StaysFailClosedWithoutAUser_AndCalculatesAsTheServiceUser()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await f.LogsAsync(employee, D0, "07:55", "17:35");
        var serviceUserId = await ServiceUserIdAsync(f);

        (await f.CalculateAsync(new[] { employee }, D0, D0, GoldenCaller.Nobody)).Days.Should().BeEmpty("engine fail-closed khi không có người dùng");
        var asService = await f.CalculateAsync(new[] { employee }, D0, D0, GoldenCaller.User(serviceUserId));
        asService.Days.Should().ContainSingle().Which.WorkingMinutes.Should().Be(480);
    }

    [TaEngineFact]
    public async Task ADisabledServiceUser_IsNotUsed()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var serviceUserId = await ServiceUserIdAsync(f);
        await f.ExecAsync("UPDATE [dbo].[Identity_Users] SET [IsActive] = 0 WHERE [Id] = @Id", new { Id = serviceUserId });

        await using var c = ContextOn(f.Connection, f.Transaction);
        (await new TaTimecardServiceUser(c).GetUserIdAsync()).Should().BeNull();
    }

    // ------------------------------------------------------------------ Worker: lần chạy hệ thống qua engine thật

    [TaEngineFact]
    public async Task ASystemRunForTheWholeLegalEntity_IsProcessedAsTheServiceUser_WithTheRealEngine()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var worker = await f.NewEmployeeAsync();
        await f.LogsAsync(worker, D0, "07:55", "17:35");
        var leaver = await f.NewEmployeeAsync(employmentEnd: "2099-02-28");   // nghỉ trước khoảng tính → không có ngày công
        var foreign = await f.NewEmployeeAsync(f.OtherLegalEntityId);
        await using var c = ContextOn(f.Connection, f.Transaction);
        var sp = new TaTransactionSpExecutor(f.Connection, f.Transaction);
        var nobody = new Mock<ICurrentUser>();
        var read = new TaTimecardRunReadService(sp, nobody.Object);
        var runs = new TaCalcRunService(c, nobody.Object, Mock.Of<IPermissionResolver>(), read);
        var permissions = new Mock<IPermissionResolver>();
        var serviceUserId = await ServiceUserIdAsync(f);
        permissions.Setup(p => p.HasPermissionAsync(serviceUserId, It.IsIn(ViewPermission, ManagePermission), f.LegalEntityId,
            It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var processor = new TaCalcRunProcessor(c, permissions.Object, new TaTimecardEngine(sp), read, new TaTimecardServiceUser(c),
            NullLogger<TaCalcRunProcessor>.Instance);

        var runId = await runs.EnqueueSystemRunAsync(TaCalcTriggers.Nightly, f.LegalEntityId, null, D0, D0.AddDays(1));
        c.ChangeTracker.Clear();
        (await processor.ProcessNextAsync()).Should().BeTrue();

        var run = await c.TaCalcRuns.AsNoTracking().SingleAsync(r => r.Id == runId);
        run.Status.Should().Be(TaCalcRunStatuses.Succeeded, run.ErrorJson);
        run.RequestedByUserId.Should().BeNull();
        run.DayRowCount.Should().Be(2, "hai ngày của nhân viên đang làm; người đã nghỉ không có ngày nào");
        var days = await c.TaTimecardDays.AsNoTracking().Where(d => d.CalcRunId == runId).ToListAsync();
        days.Select(d => d.EmployeeId).Distinct().Should().Equal(worker);
        days.Should().NotContain(d => d.EmployeeId == leaver || d.EmployeeId == foreign);
        days.Single(d => d.WorkDate == D0).WorkingMinutes.Should().Be(480);
    }

    // ------------------------------------------------------------------ Thủ tục: phạm vi nhân viên

    [TaEngineFact]
    public async Task ScopeEmployees_FollowTheEngineRule_TheOrgUnitTree_AndThePermissionOfTheActingUser()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var parent = Guid.NewGuid();
        var child = Guid.NewGuid();
        var sibling = Guid.NewGuid();
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Org_Units] ([Id],[LegalEntityId],[ParentOrgUnitId],[Code],[Name]) VALUES
                  (@Parent, @Le, NULL, @Tag + 'P', N'Khối'), (@Child, @Le, @Parent, @Tag + 'C', N'Phòng con'), (@Sibling, @Le, NULL, @Tag + 'S', N'Phòng khác');",
            new { Parent = parent, Child = child, Sibling = sibling, Le = f.LegalEntityId, f.Tag });
        var inChild = await f.NewEmployeeAsync();
        var inSibling = await f.NewEmployeeAsync();
        var leaver = await f.NewEmployeeAsync(employmentEnd: "2099-02-28");
        var leaverWithADay = await f.NewEmployeeAsync(employmentEnd: "2099-02-28");
        var foreign = await f.NewEmployeeAsync(f.OtherLegalEntityId);
        await f.ExecAsync("UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @Unit WHERE [EmployeeId] = @Emp", new { Unit = child, Emp = inChild });
        await f.ExecAsync("UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @Unit WHERE [EmployeeId] = @Emp", new { Unit = sibling, Emp = inSibling });
        await f.ExecAsync("UPDATE [dbo].[Hrm_WorkAssignments] SET [OrgUnitId] = @Unit WHERE [EmployeeId] = @Emp", new { Unit = child, Emp = leaverWithADay });
        // Ngày công đã lưu trước khi hợp đồng được sửa lùi ngày kết thúc: phải được tính lại (để engine xoá mềm).
        await f.ExecAsync(
            @"INSERT INTO [dbo].[Ta_TimecardDays] ([EmployeeId],[WorkDate],[LegalEntityId],[OrgUnitId],[DayType]) VALUES (@Emp, @Day, @Le, @Unit, N'Workday');",
            new { Emp = leaverWithADay, Day = D0.ToDateTime(TimeOnly.MinValue), Le = f.LegalEntityId, Unit = child });
        var read = new TaTimecardRunReadService(new TaTransactionSpExecutor(f.Connection, f.Transaction), Mock.Of<ICurrentUser>());

        var wholeEntity = await read.GetScopeEmployeeIdsAsync(f.HrUserId, f.LegalEntityId, null, D0, D0.AddDays(30));
        var parentTree = await read.GetScopeEmployeeIdsAsync(f.HrUserId, f.LegalEntityId, parent, D0, D0.AddDays(30));
        var outsider = await read.GetScopeEmployeeIdsAsync(f.OtherEntityHrUserId, f.LegalEntityId, null, D0, D0.AddDays(30));
        var tooLong = await read.GetScopeEmployeeIdsAsync(f.HrUserId, f.LegalEntityId, null, D0, D0.AddDays(62));

        wholeEntity.Should().Contain(new[] { inChild, inSibling, leaverWithADay }).And.NotContain(new[] { leaver, foreign });
        parentTree.Should().BeEquivalentTo(new[] { inChild, leaverWithADay }, "đơn vị con thuộc cây của khối; phòng khác thì không");
        outsider.Should().BeEmpty("người xử lý không có quyền xem bảng công tại pháp nhân → rỗng");
        tooLong.Should().BeEmpty("quá 62 ngày");
    }

    // ------------------------------------------------------------------ Thủ tục: danh sách lần chạy

    [TaEngineFact]
    public async Task RunList_ShowsOnlyRunsOfManagedLegalEntities_WithScopeAndReadableErrors()
    {
        await using var f = await TaGoldenFixture.CreateAsync();
        var employee = await f.NewEmployeeAsync();
        await using var c = ContextOn(f.Connection, f.Transaction);
        var failed = TaCalcRun.Queue(TaCalcTriggers.Manual, f.LegalEntityId, D0, D0.AddDays(30), f.HrUserId,
            $$"""{"employeeIds":["{{employee}}"],"orgUnitId":null,"fromDate":"2099-03-02","toDate":"2099-04-01"}""", new DateTime(2099, 1, 1, 8, 0, 0));
        failed.Claim(new DateTime(2099, 1, 1, 8, 0, 1));
        failed.ReportProgress(200, 6200);
        failed.Fail("""{"code":"TA_CALC_BATCH_FAILED","message":"Tính công lỗi ở lô 2/3.","batch":2,"batches":3,"detail":{"type":"X","message":"bí mật"}}""",
            new DateTime(2099, 1, 1, 8, 0, 30), 29000);
        var nightly = TaCalcRun.Queue(TaCalcTriggers.Nightly, f.LegalEntityId, D0, D0, null,
            """{"employeeIds":null,"orgUnitId":null,"fromDate":"2099-03-02","toDate":"2099-03-02"}""", new DateTime(2099, 1, 2));
        var otherEntity = TaCalcRun.Queue(TaCalcTriggers.Nightly, f.OtherLegalEntityId, D0, D0, null, null, new DateTime(2099, 1, 3));
        c.TaCalcRuns.AddRange(failed, nightly, otherEntity);
        await c.SaveChangesAsync();
        var sp = new TaTransactionSpExecutor(f.Connection, f.Transaction);
        TaTimecardRunReadService ReadAs(Guid? userId)
        {
            var user = new Mock<ICurrentUser>();
            user.Setup(u => u.UserId).Returns(userId);
            return new TaTimecardRunReadService(sp, user.Object);
        }

        var hr = await ReadAs(f.HrUserId).GetPagedAsync(new TaCalcRunQuery { LegalEntityId = f.LegalEntityId });
        var outsider = await ReadAs(f.OtherEntityHrUserId).GetPagedAsync(new TaCalcRunQuery { LegalEntityId = f.LegalEntityId });
        var nobody = await ReadAs(null).GetPagedAsync(new TaCalcRunQuery());
        var onlyFailed = await ReadAs(f.HrUserId).GetPagedAsync(new TaCalcRunQuery { LegalEntityId = f.LegalEntityId, Status = "Failed" });

        hr.TotalItems.Should().Be(2);
        hr.Items.Select(r => r.Id).Should().Equal(nightly.Id, failed.Id);   // mới nhất trước
        var row = hr.Items[1];
        row.ScopeKind.Should().Be("Employees");
        row.ScopeEmployeeCount.Should().Be(1);
        row.Status.Should().Be("Failed");
        row.EmployeeCount.Should().Be(200);
        row.DayRowCount.Should().Be(6200);
        row.ErrorCode.Should().Be("TA_CALC_BATCH_FAILED");
        row.ErrorMessage.Should().Be("Tính công lỗi ở lô 2/3.");
        row.FailedBatch.Should().Be(2);
        row.BatchCount.Should().Be(3);
        row.RequestedByName.Should().Be("HR golden");
        row.LegalEntityName.Should().StartWith("PN golden");
        hr.Items[0].ScopeKind.Should().Be("LegalEntity");
        hr.Items[0].RequestedByUserId.Should().BeNull();
        outsider.TotalItems.Should().Be(0, "không có quyền tính lại ở pháp nhân này");
        outsider.Items.Should().BeEmpty();
        nobody.Items.Should().BeEmpty();
        onlyFailed.Items.Should().ContainSingle().Which.Id.Should().Be(failed.Id);
    }
}
