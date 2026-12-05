using System.Data;
using System.Text.Json;
using Dapper;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Moq;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.Application;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// E5.3 trên SQL Server: ghi nhận nghỉ việc → phát phiếu theo mẫu chuẩn (biểu mẫu HRM_EXIT_INTERVIEW_STD seed ở 0065) → nhân viên gửi →
/// các SP đọc (migration 0066) đọc đúng trên CÙNG giao dịch: chi tiết hồ sơ, danh sách (kèm fail-closed), "của tôi", phiếu, báo cáo.
/// Rollback ở cuối — không để lại dữ liệu.
/// </summary>
[Collection("SqlServer")]
public class ExitInterviewSqlIntegrationTests
{
    private const string ConnectionString = "Server=localhost;Database=ShdOneErpDb;User Id=sa;Password=ssa;TrustServerCertificate=True;";

    private static string Resolve() =>
        Environment.GetEnvironmentVariable("SHD_TEST_DB_CONNECTION_STRING") is { Length: > 0 } s ? s : ConnectionString;

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task ExitInterview_IssueSubmit_ReadProcedures_OnSqlServer()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);
        if (!await context.Database.SqlQueryRaw<int>("SELECT COUNT(1) AS [Value] FROM sys.objects WHERE name = 'sp_Hrm_ExitInterview_GetReport'").AnyAsync(v => v > 0))
            return; // DB chưa chạy migration 0065 / 0066
        if (!await context.ExitInterviewTemplates.AnyAsync(t => t.Code == "STD")) return;
        await using var tx = await context.Database.BeginTransactionAsync();

        var hr = await context.Users.OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).FirstAsync();
        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        var me = new User($"ei{suffix}".ToLowerInvariant(), $"ei{suffix}@test.local".ToLowerInvariant(), "x", "Nhân viên phỏng vấn");
        context.Users.Add(me);
        var current = hr;
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(() => current);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.GetUserPermissionsAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(TestGrants.Global(TestGrants.AllCodes));
        var read = new EfOffboardingReadService(context);
        var employees = HrmTestServices.CreateEmployeeWriteService(context);
        var service = new OffboardingService(context, user.Object, permissions.Object, new ApprovalChainService(context, user.Object, permissions.Object, read),
            employees, new EmailQueue(context), read);
        var exit = new ExitInterviewService(context, user.Object, permissions.Object, new EfExitInterviewReadService(context), new EmailQueue(context));

        var today = DateTime.UtcNow.Date;
        var le = new LegalEntity($"EI{suffix}", $"EI pháp nhân {suffix}", status: EntityStatus.Active);
        context.LegalEntities.Add(le);
        var group = new TerminationReasonGroup(le.Id, $"V{suffix}", "Tự nguyện (test)", null, 10, "Voluntary");
        context.TerminationReasonGroups.Add(group);
        var reason = new TerminationReason(le.Id, group.Id, $"R{suffix}", "Chuyển việc (test)", null, 10, true, true, true, true, null);
        context.TerminationReasons.Add(reason);
        await context.SaveChangesAsync();
        var onboard = await employees.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = $"EI{suffix}", FirstName = "Phỏng", LastName = "Vấn", LegalEntityId = le.Id, UserId = me.Id,
                Department = "Phòng test", JobTitle = "Chuyên viên", JoinedDate = today.AddMonths(-8), Status = "Active",
            },
        }, hr);
        onboard.Success.Should().BeTrue(onboard.Message);
        context.ChangeTracker.Clear();
        var code = await context.Employees.AsNoTracking().Where(e => e.Id == onboard.Data).Select(e => e.EmployeeCode).SingleAsync(); // DB dev có thể tự cấp mã

        var created = await service.CreateDirectAsync(new CreateOffboardingDirectRequest
        {
            EmployeeId = onboard.Data, LastDay = today.AddDays(7), TerminationReasonId = reason.Id, AccountLockMode = AccountLockModes.AtLastDay,
        });
        created.Success.Should().BeTrue(created.Message);
        created.Data!.ExitInterviewStatus.Should().Be(ExitInterviewStatuses.Pending);
        context.ChangeTracker.Clear();
        var interview = await context.ExitInterviews.AsNoTracking().SingleAsync(x => x.OffboardingCaseId == created.Data.Id);
        interview.TemplateName.Should().NotBeNullOrEmpty();
        ExitInterviewService.ReadQuestions(interview.QuestionsJson)
            .Should().Contain(q => q.FieldCode == "sat_job" && q.MetricKind == ExitInterviewMetricKinds.Scale5 && q.Options.Count == 5);

        current = me.Id;
        var answers = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(JsonSerializer.Serialize(new
        {
            reason_primary = "PAY", sat_job = "4", sat_manager = "3", sat_pay = "2", sat_env = "4", sat_growth = "5",
            would_return = true, would_recommend = false, suggestions = "Tăng lương",
        }))!;
        var submitted = await exit.SubmitAsync(interview.Id, new SubmitExitInterviewRequest { Answers = answers });
        submitted.Success.Should().BeTrue(submitted.Message);

        // ------------------------------------------------ SP thật, cùng kết nối + giao dịch
        var conn = context.Database.GetDbConnection();
        var dbTx = context.Database.CurrentTransaction!.GetDbTransaction();
        using (var grid = await conn.QueryMultipleAsync("sp_Hrm_Offboarding_GetById", new { Id = created.Data.Id }, dbTx, commandType: CommandType.StoredProcedure))
        {
            var row = await grid.ReadSingleAsync<OffboardingCaseRow>();
            row.EmployeeName.Should().Be("Vấn Phỏng");
            row.LegalEntityName.Should().Be(le.Name);
            row.ReasonGroupName.Should().Be("Tự nguyện (test)");
            row.ExitInterviewStatus.Should().Be(ExitInterviewStatuses.Submitted);
            row.EmployeeUserId.Should().Be(me.Id);
            (await grid.ReadAsync<ApprovalTaskRow>()).Should().BeEmpty("HR tạo trực tiếp, không qua duyệt");
        }

        var p = new DynamicParameters(new { SearchTerm = code, CurrentUserId = hr, ScopeAll = false, ScopeLegalEntityIds = le.Id.ToString() });
        p.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        var page = (await conn.QueryAsync<OffboardingListItemDto>("sp_Hrm_Offboarding_GetPagedList", p, dbTx, commandType: CommandType.StoredProcedure)).ToList();
        p.Get<int>("TotalCount").Should().Be(1);
        page.Single().ExitInterviewStatus.Should().Be(ExitInterviewStatuses.Submitted);
        // Phạm vi rỗng → fail-closed
        var denied = new DynamicParameters(new { CurrentUserId = hr, ScopeAll = false, ScopeLegalEntityIds = (string?)null });
        denied.Add("TotalCount", dbType: DbType.Int32, direction: ParameterDirection.Output);
        (await conn.QueryAsync<OffboardingListItemDto>("sp_Hrm_Offboarding_GetPagedList", denied, dbTx, commandType: CommandType.StoredProcedure)).Should().BeEmpty();

        using (var grid = await conn.QueryMultipleAsync("sp_Hrm_Offboarding_GetMyContext", new { UserId = me.Id }, dbTx, commandType: CommandType.StoredProcedure))
        {
            (await grid.ReadSingleAsync<MyOffboardingContextRow>()).EmployeeCode.Should().Be(code);
            (await grid.ReadSingleAsync<EmploymentSnapshotDto>()).PositionName.Should().Be("Chuyên viên");
            (await grid.ReadAsync<OffboardingListItemDto>()).Should().ContainSingle(c => c.Id == created.Data.Id);
        }

        var mine = (await conn.QueryAsync<ExitInterviewRow>("sp_Hrm_ExitInterview_GetByEmployeeUser", new { UserId = me.Id }, dbTx,
            commandType: CommandType.StoredProcedure)).Single();
        mine.AnswersJson.Should().Contain("PAY");
        mine.HrNote.Should().BeNull();

        using (var grid = await conn.QueryMultipleAsync("sp_Hrm_ExitInterview_GetReport",
                   new { From = today.AddDays(-1), To = today.AddDays(30), LegalEntityId = le.Id, CurrentUserId = hr, ScopeAll = true }, dbTx,
                   commandType: CommandType.StoredProcedure))
        {
            var summary = await grid.ReadSingleAsync<ExitReportSummaryRow>();
            summary.LeftCount.Should().Be(1);
            summary.VoluntaryCount.Should().Be(1);
            summary.RegrettableCount.Should().Be(1);
            summary.InterviewAnswered.Should().Be(1);
            (await grid.ReadAsync<ExitReportCountRow>()).Single().Label.Should().Be("Chuyển việc (test)");
            await grid.ReadAsync<ExitReportCountRow>();
            (await grid.ReadAsync<ExitReportCountRow>()).Single().Code.Should().Be("PAY");
            var metrics = (await grid.ReadAsync<ExitReportMetricRow>()).ToList();
            metrics.Single(m => m.Code == "SAT_JOB").Average.Should().Be(4);
            metrics.Single(m => m.Code == "WOULD_RETURN").YesCount.Should().Be(1);
            metrics.Single(m => m.Code == "WOULD_RECOMMEND").YesCount.Should().Be(0);
        }

        await tx.RollbackAsync();
    }
}
