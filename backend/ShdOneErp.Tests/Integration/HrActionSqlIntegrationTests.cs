using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.DTOs;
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
/// HRM-EMP-001 E2 trên SQL Server thật: gửi duyệt → duyệt → áp dụng (Workflow Engine, phụ lục, số QĐ tự sinh),
/// hủy và đính chính. Toàn bộ chạy trong MỘT transaction và rollback ở cuối — không để lại dữ liệu.
/// Bắt các lỗi chỉ có trên DB thật mà in-memory không thấy (rowversion, transaction, thứ tự INSERT theo FK).
/// </summary>
[Collection("SqlServer")]
public class HrActionSqlIntegrationTests
{
    private const string ConnectionString = "Server=localhost;Database=ShdOneErpDb;User Id=sa;Password=ssa;TrustServerCertificate=True;";

    internal static string Resolve() =>
        Environment.GetEnvironmentVariable("SHD_TEST_DB_CONNECTION_STRING") is { Length: > 0 } s ? s : ConnectionString;

    public sealed class DatabaseFactAttribute : FactAttribute
    {
        public DatabaseFactAttribute()
        {
            try
            {
                using var probe = new Microsoft.Data.SqlClient.SqlConnection(Resolve());
                probe.Open();
                using var cmd = new Microsoft.Data.SqlClient.SqlCommand("SELECT COUNT(1) FROM Wf_Definitions WHERE Code = 'HRM_ACTION_APPROVAL'", probe);
                if ((int)cmd.ExecuteScalar()! == 0) Skip = "DB chưa chạy migration 0048 (HRM_ACTION_APPROVAL).";
            }
            catch (Exception ex)
            {
                Skip = $"Không kết nối được SQL Server: {ex.Message}";
            }
        }
    }

    private static HrActionService Service(ShdOneErpDbContext context, Func<Guid> userId)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(() => userId());
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        return new HrActionService(context, user.Object, permissions.Object, new AssignmentCatalogResolver(context), new NoopRead());
    }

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

    [DatabaseFact]
    public async Task SubmitApproveCancelCorrect_WorkOnSqlServer_InsideRolledBackTransaction()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);
        await using var tx = await context.Database.BeginTransactionAsync();
        // Người lập / người duyệt phải là người dùng có thật (khóa ngoại tới Identity_Users)
        var users = await context.Users.OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).Take(2).ToListAsync();
        if (users.Count < 2) return; // DB không đủ 2 người dùng để kiểm tra tách người lập / người duyệt
        var creator = users[0];
        var approver = users[1];
        var current = creator;
        var service = Service(context, () => current);
        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        var today = DateTime.UtcNow.Date;

        // ------------------------------------------------ Dữ liệu riêng của test (rollback ở cuối)
        var le = new LegalEntity($"IT{suffix}", $"IT pháp nhân {suffix}", status: EntityStatus.Active);
        context.LegalEntities.Add(le);
        var unit = new OrgUnit(le.Id, null, $"IT-{suffix}", $"Phòng IT {suffix}", null, "Department");
        context.OrgUnits.Add(unit);
        var staffType = await context.PositionTypes.FirstAsync(t => t.Code == "STAFF");
        var headType = await context.PositionTypes.FirstAsync(t => t.Code == "DEPT_HEAD");
        var staff = new OrgUnitPosition(le.Id, unit.Id, staffType.Id, "STAFF", $"Nhân viên IT {suffix}", null, 90, false, null);
        var head = new OrgUnitPosition(le.Id, unit.Id, headType.Id, "HEAD", $"Trưởng phòng IT {suffix}", null, 10, true, 1);
        context.OrgUnitPositions.AddRange(staff, head);
        var promote = new DecisionType(le.Id, "PROMOTE", "Thăng chức (IT)", null, 10, DecisionCategories.Movement, HrSystemActions.Promote,
            LegalDocumentModes.Amendment, DecisionNumberModes.Auto, "{SEQ:3}/{YYYY}/QĐ-{LE}", ApprovalModes.RequiresApproval, null, true, null);
        var grade = new DecisionType(le.Id, "CHANGE_GRADE", "Đổi bậc (IT)", null, 20, DecisionCategories.Movement, HrSystemActions.ChangeGrade,
            LegalDocumentModes.None, DecisionNumberModes.Optional, null, ApprovalModes.ApplyImmediately, null, true, null);
        context.DecisionTypes.AddRange(promote, grade);
        await context.SaveChangesAsync();

        var grades = await (from g in context.Grades join s in context.GradeScales on g.GradeScaleId equals s.Id
                            where s.ScopeType == GradeScaleScopes.Group && s.IsActive && g.IsActive orderby g.Rank select g).Take(2).ToListAsync();
        grades.Should().HaveCount(2, "cần thang chung có ít nhất 2 bậc (migration 0047)");

        var hireDate = today.AddDays(-30);
        var onboard = await HrmTestServices.CreateEmployeeWriteService(context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = $"IT{suffix}", FirstName = "Tích hợp", LastName = "Kiểm thử", LegalEntityId = le.Id,
                OrgUnitId = unit.Id, OrgUnitPositionId = staff.Id, GradeId = grades[0].Id, JoinedDate = hireDate, Status = "Active"
            },
            Contract = new CreateEmploymentContractRequest { ContractNumber = $"HD-IT-{suffix}", SignDate = hireDate, EffectiveFrom = hireDate, EffectiveTo = hireDate.AddYears(1) },
            Compensation = new CreateCompensationPackageRequest
            {
                PackageName = "IT", EffectiveFrom = hireDate,
                Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương", Amount = 10_000_000 } }
            }
        }, creator);
        onboard.Success.Should().BeTrue(onboard.Message);
        var employeeId = onboard.Data;

        // ------------------------------------------------ Gửi duyệt → duyệt (người khác) → áp dụng
        var submitted = await service.CreateAsync(employeeId, new CreateHrActionRequest
        {
            DecisionTypeId = promote.Id, EffectiveDate = today, Changes = new HrActionChanges { OrgUnitPositionId = head.Id }
        });
        submitted.Success.Should().BeTrue(submitted.Message);
        submitted.Data!.Status.Should().Be(HrActionStatuses.Submitted);

        current = approver;
        var approved = await service.ApproveAsync(submitted.Data.Id, new DecideHrActionRequest { Comment = "OK" });
        approved.Success.Should().BeTrue(approved.Message);
        approved.Data!.DecisionNumber.Should().Be($"001/{today.Year}/QĐ-IT{suffix}");
        context.ChangeTracker.Clear();
        (await context.WorkAssignments.CountAsync(w => w.EmployeeId == employeeId)).Should().Be(2);
        (await context.ContractAmendments.CountAsync(a => a.HrActionId == submitted.Data.Id)).Should().Be(1);
        (await context.WorkflowInstances.SingleAsync(i => i.EntityId == submitted.Data.Id.ToString())).Status.Should().Be(WorkflowStatus.Approved);

        // ------------------------------------------------ Hủy trong ngày → trả lại như cũ
        var cancelled = await service.CancelAsync(submitted.Data.Id, new DecideHrActionRequest { Comment = "Nhập nhầm" });
        cancelled.Success.Should().BeTrue(cancelled.Message);
        context.ChangeTracker.Clear();
        (await context.WorkAssignments.CountAsync(w => w.EmployeeId == employeeId)).Should().Be(1);

        // ------------------------------------------------ Áp dụng ngay rồi đính chính (2 lần lưu trong transaction ngoài)
        current = creator;
        var changeGrade = await service.CreateAsync(employeeId, new CreateHrActionRequest
        {
            DecisionTypeId = grade.Id, EffectiveDate = today.AddDays(-2), Changes = new HrActionChanges { GradeId = grades[1].Id }
        });
        changeGrade.Success.Should().BeTrue(changeGrade.Message);
        context.ChangeTracker.Clear();

        var corrected = await service.CorrectAsync(changeGrade.Data!.Id, new CorrectHrActionRequest
        {
            DecisionTypeId = grade.Id, EffectiveDate = today.AddDays(-1), Changes = new HrActionChanges { GradeId = grades[1].Id }, Reason = "Sai ngày"
        });
        corrected.Success.Should().BeTrue(corrected.Message);
        context.ChangeTracker.Clear();
        var last = await context.WorkAssignments.Where(w => w.EmployeeId == employeeId).OrderByDescending(w => w.EffectiveFrom).FirstAsync();
        last.EffectiveFrom.Should().Be(today.AddDays(-1));

        await tx.RollbackAsync();
    }

    /// <summary>
    /// E3 trên SQL Server thật: gói lương theo danh mục (phụ cấp %), phụ lục tự lập + gói lương trỏ về phụ lục (thứ tự INSERT theo FK),
    /// ký tiếp HĐ với số tự sinh (Hrm_DocumentNumberSequences) ở trạng thái "Chưa ký".
    /// </summary>
    [DatabaseFact]
    public async Task E3_CompensationWithAmendmentSource_AndAutoNumberedRenewal_WorkOnSqlServer()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(Resolve()).Options);
        if (!await context.PayComponentTypes.AnyAsync(t => t.Code == "PC_THAM_NIEN")) return; // DB chưa chạy migration 0050
        await using var tx = await context.Database.BeginTransactionAsync();
        var creator = await context.Users.OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).FirstAsync();
        var service = Service(context, () => creator);
        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        var today = DateTime.UtcNow.Date;

        var le = new LegalEntity($"IT{suffix}", $"IT pháp nhân {suffix}", status: EntityStatus.Active);
        context.LegalEntities.Add(le);
        var unit = new OrgUnit(le.Id, null, $"IT-{suffix}", $"Phòng IT {suffix}", null, "Department");
        context.OrgUnits.Add(unit);
        var staffType = await context.PositionTypes.FirstAsync(t => t.Code == "STAFF");
        var staff = new OrgUnitPosition(le.Id, unit.Id, staffType.Id, "STAFF", $"Nhân viên IT {suffix}", null, 90, false, null);
        context.OrgUnitPositions.Add(staff);
        var comp = new DecisionType(le.Id, "CHANGE_COMPENSATION", "Điều chỉnh lương (IT)", null, 10, DecisionCategories.Compensation, HrSystemActions.ChangeCompensation,
            LegalDocumentModes.None, DecisionNumberModes.Optional, null, ApprovalModes.ApplyImmediately, null, true, null);
        var renew = new DecisionType(le.Id, "RENEW_CONTRACT", "Ký tiếp HĐ (IT)", null, 20, DecisionCategories.Contract, HrSystemActions.RenewContract,
            LegalDocumentModes.NewContract, DecisionNumberModes.Hidden, null, ApprovalModes.ApplyImmediately, null, true, null);
        context.DecisionTypes.AddRange(comp, renew);
        await context.SaveChangesAsync();

        var seniority = await context.PayComponentTypes.FirstAsync(t => t.Code == "PC_THAM_NIEN" && t.LegalEntityId == null);
        var hireDate = today.AddDays(-30);
        var onboard = await HrmTestServices.CreateEmployeeWriteService(context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = $"IT{suffix}", FirstName = "Tích hợp", LastName = "E3", LegalEntityId = le.Id,
                OrgUnitId = unit.Id, OrgUnitPositionId = staff.Id, JoinedDate = hireDate, Status = "Active"
            },
            Contract = new CreateEmploymentContractRequest { ContractNumber = $"HD-IT-{suffix}", ContractType = "FIXED_TERM", SignDate = hireDate, EffectiveFrom = hireDate, EffectiveTo = hireDate.AddYears(1).AddDays(-1) },
            Compensation = new CreateCompensationPackageRequest
            {
                PackageName = "IT", EffectiveFrom = hireDate,
                Components =
                {
                    new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương", Amount = 10_000_000 },
                    new CreateCompensationComponentItem { ComponentType = "Allowance", PayComponentTypeId = seniority.Id, Percent = 5 }
                }
            }
        }, creator);
        onboard.Success.Should().BeTrue(onboard.Message);
        var employeeId = onboard.Data;

        var changed = await service.CreateAsync(employeeId, new CreateHrActionRequest
        {
            DecisionTypeId = comp.Id, EffectiveDate = today,
            Changes = new HrActionChanges { Compensation = new CompensationInput { BaseSalary = 12_000_000, Allowances = { new AllowanceInput { PayComponentTypeId = seniority.Id, Percent = 5 } } } }
        });
        changed.Success.Should().BeTrue(changed.Message);
        context.ChangeTracker.Clear();
        var amendment = await context.ContractAmendments.SingleAsync(a => a.HrActionId == changed.Data!.Id);
        var package = await context.CompensationPackages.SingleAsync(p => p.HrActionId == changed.Data!.Id);
        package.SourceAmendmentId.Should().Be(amendment.Id);
        package.InsuranceSalary.Should().Be(12_600_000);

        var renewFrom = hireDate.AddYears(1);
        var renewed = await service.CreateAsync(employeeId, new CreateHrActionRequest
        {
            DecisionTypeId = renew.Id, EffectiveDate = renewFrom,
            Changes = new HrActionChanges { Contract = new NewContractInput { ContractType = "FIXED_TERM", EffectiveTo = renewFrom.AddYears(1).AddDays(-1), IsSigned = false } }
        });
        renewed.Success.Should().BeTrue(renewed.Message);
        context.ChangeTracker.Clear();
        var contract = await context.EmploymentContracts.SingleAsync(c => c.HrActionId == renewed.Data!.Id);
        contract.Status.Should().Be(ContractStatuses.Draft);
        contract.ContractNumber.Should().StartWith($"IT{suffix}/{renewFrom.Year}/");
        (await context.DocumentNumberSequences.SingleAsync(s => s.LegalEntityId == le.Id)).LastValue.Should().Be(1);

        await tx.RollbackAsync();
    }
}
