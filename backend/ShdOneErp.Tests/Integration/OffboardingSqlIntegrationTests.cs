using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.Application;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// E5 trên SQL Server thật: HR ghi nhận nghỉ việc (HĐ + gói lương + phân công) → hủy nghỉ việc trả lại đúng → ghi nhận lại.
/// Chạy trong MỘT transaction và rollback ở cuối — không để lại dữ liệu. Bắt lỗi chỉ có trên DB thật
/// (chỉ mục duy nhất "một hồ sơ mở / quan hệ lao động", khóa ngoại, rowversion, cột mới của migration 0063).
/// </summary>
[Collection("SqlServer")]
public class OffboardingSqlIntegrationTests
{
    private const string ConnectionString = "Server=localhost;Database=ShdOneErpDb;User Id=sa;Password=ssa;TrustServerCertificate=True;";

    private static string Resolve() =>
        Environment.GetEnvironmentVariable("SHD_TEST_DB_CONNECTION_STRING") is { Length: > 0 } s ? s : ConnectionString;

    private sealed class NoopRead : IHrActionReadService
    {
        public Task<IReadOnlyList<HrTimelineItemDto>> GetTimelineAsync(Guid employeeId, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrTimelineItemDto>>(Array.Empty<HrTimelineItemDto>());
        public Task<IReadOnlyList<HrPendingActionDto>> GetPendingAsync(Guid? legalEntityId, CancellationToken ct = default)
            => Task.FromResult<IReadOnlyList<HrPendingActionDto>>(Array.Empty<HrPendingActionDto>());
        public Task<ShdOneErp.Application.Common.Models.PagedResult<WorkHistoryItemDto>> GetWorkHistoryPagedAsync(WorkHistoryQuery query, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new ShdOneErp.Application.Common.Models.PagedResult<WorkHistoryItemDto>(Array.Empty<WorkHistoryItemDto>(), 0, 1, 25));
        public Task<WorkHistorySummaryDto> GetWorkHistorySummaryAsync(Guid? legalEntityId, Guid? orgUnitId, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new WorkHistorySummaryDto());
        public Task<ShdOneErp.Application.Common.Models.PagedResult<HrActionBatchListItemDto>> GetBatchesPagedAsync(HrActionBatchQuery query, Guid? currentUserId, CancellationToken ct = default)
            => Task.FromResult(new ShdOneErp.Application.Common.Models.PagedResult<HrActionBatchListItemDto>(Array.Empty<HrActionBatchListItemDto>(), 0, 1, 20));
        public Task<HrActionBatchDetailDto?> GetBatchDetailAsync(Guid batchId, CancellationToken ct = default)
            => Task.FromResult<HrActionBatchDetailDto?>(null);
    }

    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task RecordCancelRecord_RestoresContractPackageAssignment_OnSqlServer()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);
        if (!await context.Database.SqlQueryRaw<int>("SELECT COUNT(1) AS [Value] FROM sys.tables WHERE name = 'Hrm_OffboardingCases'").AnyAsync(v => v > 0))
            return; // DB chưa chạy migration 0063
        await using var tx = await context.Database.BeginTransactionAsync();
        var actor = await context.Users.OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).FirstOrDefaultAsync();
        if (actor == Guid.Empty) return;

        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(actor);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var actions = new HrActionService(context, user.Object, permissions.Object, new AssignmentCatalogResolver(context), new NoopRead());
        var employees = HrmTestServices.CreateEmployeeWriteService(context, actions: actions);
        // Đọc bằng EF trên CÙNG giao dịch (SP chạy kết nối riêng sẽ bị giao dịch chưa commit chặn); SP thật kiểm ở cuối test qua Dapper cùng giao dịch
        var read = new EfOffboardingReadService(context);
        var service = new OffboardingService(context, user.Object, permissions.Object,
            new ApprovalChainService(context, user.Object, permissions.Object, read), employees, new EmailQueue(context), read, null, actions);

        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        var today = DateTime.UtcNow.Date;
        var le = new LegalEntity($"OB{suffix}", $"OB pháp nhân {suffix}", status: EntityStatus.Active);
        context.LegalEntities.Add(le);
        var group = new TerminationReasonGroup(le.Id, $"G{suffix}", "Nhóm test", null, 10, "Involuntary");
        context.TerminationReasonGroups.Add(group);
        var reason = new TerminationReason(le.Id, group.Id, $"R{suffix}", "Hết hạn HĐ (test)", null, 10, false, true, true, false, null);
        context.TerminationReasons.Add(reason);
        await context.SaveChangesAsync();

        var hireDate = today.AddMonths(-3);
        var onboard = await employees.OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = $"OB{suffix}", FirstName = "Nghỉ", LastName = "Kiểm thử", LegalEntityId = le.Id,
                Department = "Phòng test", JobTitle = "Chuyên viên", JoinedDate = hireDate, Status = "Active",
            },
            Contract = new CreateEmploymentContractRequest { ContractNumber = $"HD-OB-{suffix}", SignDate = hireDate, EffectiveFrom = hireDate, EffectiveTo = hireDate.AddYears(1) },
            Compensation = new CreateCompensationPackageRequest
            {
                PackageName = "OB", EffectiveFrom = hireDate,
                Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương", Amount = 9_000_000 } },
            },
        }, actor);
        onboard.Success.Should().BeTrue(onboard.Message);
        var employeeId = onboard.Data;
        context.ChangeTracker.Clear();
        var contractBefore = await context.EmploymentContracts.AsNoTracking().Where(c => c.EmployeeId == employeeId).Select(c => new { c.Status, c.EffectiveTo }).SingleAsync();
        var packageBefore = await context.CompensationPackages.AsNoTracking().Where(p => p.EmployeeId == employeeId).Select(p => new { p.Status, p.EffectiveTo }).SingleAsync();

        // ------------------------------------------------ HR ghi nhận nghỉ việc (không có tài khoản → không cần chọn khóa)
        var lastDay = today.AddDays(14);
        var created = await service.CreateDirectAsync(new CreateOffboardingDirectRequest
        {
            EmployeeId = employeeId, LastDay = lastDay, TerminationReasonId = reason.Id, ReasonNote = "Kiểm thử tích hợp",
        });
        created.Success.Should().BeTrue(created.Message);
        created.Data!.CaseNumber.Should().Be($"OB{suffix}/{today.Year}/NV-0001");
        context.ChangeTracker.Clear();
        (await context.EmploymentContracts.AsNoTracking().SingleAsync(c => c.EmployeeId == employeeId)).EffectiveTo.Should().Be(lastDay);
        (await context.CompensationPackages.AsNoTracking().SingleAsync(p => p.EmployeeId == employeeId)).EffectiveTo.Should().Be(lastDay);
        (await context.Employments.AsNoTracking().SingleAsync(m => m.EmployeeId == employeeId)).OffboardingCaseId.Should().Be(created.Data.Id);

        // ------------------------------------------------ Hủy nghỉ việc → trả lại đúng như trước
        var cancelled = await service.CancelRecordedAsync(created.Data.Id, new CancelOffboardingRequest { Reason = "Ở lại", RowVersionBase64 = created.Data.RowVersionBase64 });
        cancelled.Success.Should().BeTrue(cancelled.Message);
        context.ChangeTracker.Clear();
        var employment = await context.Employments.AsNoTracking().SingleAsync(m => m.EmployeeId == employeeId);
        employment.EndDate.Should().BeNull();
        employment.Status.Should().Be(EmploymentStatuses.Active);
        var contractAfter = await context.EmploymentContracts.AsNoTracking().Where(c => c.EmployeeId == employeeId).Select(c => new { c.Status, c.EffectiveTo }).SingleAsync();
        contractAfter.Should().Be(contractBefore);
        var packageAfter = await context.CompensationPackages.AsNoTracking().Where(p => p.EmployeeId == employeeId).Select(p => new { p.Status, p.EffectiveTo }).SingleAsync();
        packageAfter.Should().Be(packageBefore);
        (await context.WorkAssignments.AsNoTracking().Where(a => a.EmployeeId == employeeId).AllAsync(a => a.EffectiveTo == null)).Should().BeTrue();

        // ------------------------------------------------ Ghi nhận lại: chỉ mục "một hồ sơ mở" không chặn vì hồ sơ cũ đã hủy
        var again = await service.CreateDirectAsync(new CreateOffboardingDirectRequest { EmployeeId = employeeId, LastDay = lastDay.AddDays(7), TerminationReasonId = reason.Id });
        again.Success.Should().BeTrue(again.Message);
        again.Data!.CaseNumber.Should().EndWith("NV-0002");

        await tx.RollbackAsync();
    }
}
