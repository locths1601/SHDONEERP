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
/// Kiểm thử tích hợp Phương án 3 trên SQL Server thật (rollback cuối test):
///   1. Preview hàng loạt: cộng dồn định biên, mô phỏng biến động quỹ lương, gợi ý bậc
///   2. Lập đợt với 1 Số Quyết định tập thể cho nhiều nhân sự (không đụng UX_Hrm_HrActions_DecisionNumber)
///   3. Duyệt cả lô -> áp dụng toàn bộ HrActions & cập nhật tiến độ Batch
/// </summary>
[Collection("SqlServer")]
public class HrActionBulkSqlIntegrationTests
{
    public sealed class BulkDatabaseFactAttribute : FactAttribute
    {
        public BulkDatabaseFactAttribute()
        {
            try
            {
                using var probe = new Microsoft.Data.SqlClient.SqlConnection(HrActionSqlIntegrationTests.Resolve());
                probe.Open();
                using var cmd = new Microsoft.Data.SqlClient.SqlCommand(
                    "SELECT CASE WHEN OBJECT_ID('dbo.Hrm_HrActionBatches','U') IS NOT NULL AND OBJECT_ID('dbo.sp_Hrm_WorkAssignment_GetEnterprisePagedList','P') IS NOT NULL THEN 1 ELSE 0 END",
                    probe);
                if ((int)cmd.ExecuteScalar()! == 0) Skip = "DB chưa chạy migration 0076.";
            }
            catch (Exception ex)
            {
                Skip = $"Không kết nối được SQL Server: {ex.Message}";
            }
        }
    }

    private sealed class NoopBulkRead : IHrActionReadService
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

    [BulkDatabaseFact]
    public async Task BulkCollectiveDecision_PreviewCommitApproveAndExcelTemplate_WorkEndToEnd()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(HrActionSqlIntegrationTests.Resolve()).Options);
        await using var tx = await context.Database.BeginTransactionAsync();

        var users = await context.Users.OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).Take(2).ToListAsync();
        if (users.Count < 2) return;
        var creator = users[0];
        var approver = users[1];
        var actor = creator;

        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(() => actor);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

        var read = new NoopBulkRead();
        var actionService = new HrActionService(context, currentUser.Object, permissions.Object, new AssignmentCatalogResolver(context), read);
        var bulkService = new HrActionBulkService(context, currentUser.Object, permissions.Object, actionService, read);

        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        var today = DateTime.UtcNow.Date;
        var hireDate = today.AddDays(-30);

        var le = new LegalEntity($"BK{suffix}", $"Bulk LE {suffix}", status: EntityStatus.Active);
        var srcUnit = new OrgUnit(le.Id, null, $"SRC-{suffix}", $"Phòng Nguồn {suffix}", null, "Department");
        var dstUnit = new OrgUnit(le.Id, null, $"DST-{suffix}", $"Phòng Đích {suffix}", null, "Department");
        context.LegalEntities.Add(le);
        context.OrgUnits.AddRange(srcUnit, dstUnit);

        var staffType = await context.PositionTypes.FirstAsync(t => t.Code == "STAFF");
        var srcPos = new OrgUnitPosition(le.Id, srcUnit.Id, staffType.Id, "STAFF", $"NV Nguồn {suffix}", null, 90, false, null);
        // Định biên = 1 nhưng chuẩn bị chuyển 2 người vào -> phải phát hiện vượt định biên cộng dồn!
        var dstPos = new OrgUnitPosition(le.Id, dstUnit.Id, staffType.Id, "STAFF", $"NV Đích {suffix}", null, 90, false, 1);
        context.OrgUnitPositions.AddRange(srcPos, dstPos);

        var transferType = new DecisionType(le.Id, "TRANSFER", "Điều chuyển (BK)", null, 10, DecisionCategories.Movement, HrSystemActions.Transfer,
            LegalDocumentModes.None, DecisionNumberModes.Optional, null, ApprovalModes.RequiresApproval, null, true, null);
        context.DecisionTypes.Add(transferType);
        await context.SaveChangesAsync();

        var grades = await (from g in context.Grades join s in context.GradeScales on g.GradeScaleId equals s.Id
                            where s.ScopeType == GradeScaleScopes.Group && s.IsActive && g.IsActive orderby g.Rank select g).Take(2).ToListAsync();
        grades.Should().NotBeEmpty();

        var writer = HrmTestServices.CreateEmployeeWriteService(context);
        var empIds = new List<Guid>();
        for (var idx = 1; idx <= 2; idx++)
        {
            var res = await writer.OnboardAsync(new OnboardEmployeeRequest
            {
                Employee = new CreateEmployeeRequest
                {
                    EmployeeCode = $"BK{suffix}-{idx}", FirstName = $"Nhân viên {idx}", LastName = "Kiểm thử", LegalEntityId = le.Id,
                    OrgUnitId = srcUnit.Id, OrgUnitPositionId = srcPos.Id, GradeId = grades[0].Id, JoinedDate = hireDate, Status = "Active"
                },
                Contract = new CreateEmploymentContractRequest
                {
                    ContractNumber = $"HD-BK-{suffix}-{idx}",
                    SignDate = hireDate,
                    EffectiveFrom = hireDate,
                    EffectiveTo = hireDate.AddYears(1)
                },
                Compensation = new CreateCompensationPackageRequest
                {
                    PackageName = "Base", EffectiveFrom = hireDate,
                    Components = { new CreateCompensationComponentItem { ComponentType = "BaseSalary", ComponentName = "Lương cơ bản", Amount = 10_000_000 } }
                }
            }, creator);
            res.Success.Should().BeTrue(res.Message);
            empIds.Add(res.Data);
        }

        // 1. Preview thiếu lý do vượt định biên -> phải cộng dồn 2 người vào định biên 1 -> Blocked (HEADCOUNT_REASON_REQUIRED)
        var previewBlocked = await bulkService.PreviewAsync(new BulkHrActionPreviewRequest
        {
            Mode = HrActionBatchModes.OrgRestructuring,
            NumberingMode = HrActionBatchNumberingModes.Collective,
            CollectiveDecisionNumber = $"QD-TT-{suffix}",
            DecisionTypeId = transferType.Id,
            EffectiveDate = today,
            SourceOrgUnitId = srcUnit.Id,
            Defaults = new BulkHrActionDefaultChanges
            {
                OrgUnitId = dstUnit.Id,
                OrgUnitPositionId = dstPos.Id,
                CompensationFormula = new BulkCompensationFormulaInput { Mode = "PercentIncrease", Value = 10 }
            },
            Rows = empIds.Select(id => new BulkHrActionRowInput { EmployeeId = id }).ToList()
        });

        previewBlocked.Success.Should().BeTrue();
        previewBlocked.Data!.QuotaImpacts.Should().ContainSingle(q => q.PositionId == dstPos.Id && q.IncomingCount == 2 && q.ExceedsQuota);
        previewBlocked.Data.BlockedCount.Should().Be(2);

        // 2. Bổ sung OverQuotaReason -> Preview Warning (hợp lệ), tổng quỹ lương tăng 2,000,000 (10% trên 20M)
        var commitReq = new BulkHrActionCommitRequest
        {
            Title = $"Tái cơ cấu {suffix}",
            Mode = HrActionBatchModes.OrgRestructuring,
            NumberingMode = HrActionBatchNumberingModes.Collective,
            CollectiveDecisionNumber = $"QD-TT-{suffix}",
            DecisionTypeId = transferType.Id,
            EffectiveDate = today,
            SourceOrgUnitId = srcUnit.Id,
            SkipBlockedRows = true,
            Defaults = new BulkHrActionDefaultChanges
            {
                OrgUnitId = dstUnit.Id,
                OrgUnitPositionId = dstPos.Id,
                OverQuotaReason = "Mở rộng chi nhánh",
                CompensationFormula = new BulkCompensationFormulaInput { Mode = "PercentIncrease", Value = 10 }
            },
            Rows = empIds.Select(id => new BulkHrActionRowInput { EmployeeId = id }).ToList()
        };

        var previewReady = await bulkService.PreviewAsync(commitReq);
        previewReady.Success.Should().BeTrue();
        previewReady.Data!.BlockedCount.Should().Be(0);
        previewReady.Data.WarningCount.Should().Be(2);
        previewReady.Data.MonthlyPayrollDelta.Should().Be(2_000_000m);
        previewReady.Data.OrgUnitDeltas.Should().Contain(d => d.OrgUnitId == srcUnit.Id && d.OutgoingCount == 2);
        previewReady.Data.OrgUnitDeltas.Should().Contain(d => d.OrgUnitId == dstUnit.Id && d.IncomingCount == 2);

        // 3. Commit batch với 1 Số QĐ tập thể cho 2 người
        var committed = await bulkService.CreateBatchAsync(commitReq);
        committed.Success.Should().BeTrue(committed.Message);
        committed.Data!.CreatedCount.Should().Be(2);
        committed.Data.SubmittedCount.Should().Be(2);
        committed.Data.CollectiveDecisionNumber.Should().Be($"QD-TT-{suffix}");

        // 4. Người duyệt duyệt cả lô
        actor = approver;
        var approvedBatch = await bulkService.ApproveBatchAsync(committed.Data.BatchId, new BatchDecisionRequest { Comment = "Duyệt cả lô OK" });
        approvedBatch.Success.Should().BeTrue(approvedBatch.Message);
        approvedBatch.Data!.SucceededCount.Should().Be(2);
        approvedBatch.Data.Status.Should().Be(HrActionBatchStatuses.Applied);

        context.ChangeTracker.Clear();
        (await context.WorkAssignments.CountAsync(w => empIds.Contains(w.EmployeeId) && w.OrgUnitId == dstUnit.Id)).Should().Be(2);

        // 5. Excel Template tải được (.xlsx PK zip signature)
        var tpl = await bulkService.BuildExcelTemplateAsync(new ExcelTemplateRequest { EmployeeIds = empIds });
        tpl.Success.Should().BeTrue();
        tpl.Data!.Length.Should().BeGreaterThan(100);
        tpl.Data[0].Should().Be(0x50);
        tpl.Data[1].Should().Be(0x4B);
    }

    [BulkDatabaseFact]
    public async Task BulkRespectsDecisionTypeConfig_RequiredNumberDuplicateAndNewContract()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(HrActionSqlIntegrationTests.Resolve()).Options);
        await using var tx = await context.Database.BeginTransactionAsync();

        var creator = await context.Users.OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).FirstOrDefaultAsync();
        if (creator == Guid.Empty) return;

        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(creator);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

        var read = new NoopBulkRead();
        var actionService = new HrActionService(context, currentUser.Object, permissions.Object, new AssignmentCatalogResolver(context), read);
        var bulkService = new HrActionBulkService(context, currentUser.Object, permissions.Object, actionService, read);

        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        var today = DateTime.UtcNow.Date;
        var hireDate = today.AddDays(-20);

        var le = new LegalEntity($"CF{suffix}", $"Config LE {suffix}", status: EntityStatus.Active);
        var srcUnit = new OrgUnit(le.Id, null, $"SRC-{suffix}", $"Nguồn {suffix}", null, "Department");
        var dstUnit = new OrgUnit(le.Id, null, $"DST-{suffix}", $"Đích {suffix}", null, "Department");
        context.LegalEntities.Add(le);
        context.OrgUnits.AddRange(srcUnit, dstUnit);

        var staffType = await context.PositionTypes.FirstAsync(t => t.Code == "STAFF");
        var srcPos = new OrgUnitPosition(le.Id, srcUnit.Id, staffType.Id, "STAFF", $"NV Nguồn {suffix}", null, 90, false, null);
        var dstPos = new OrgUnitPosition(le.Id, dstUnit.Id, staffType.Id, "STAFF", $"NV Đích {suffix}", null, 90, false, null);
        context.OrgUnitPositions.AddRange(srcPos, dstPos);

        var reqNumTransfer = new DecisionType(le.Id, $"REQ_{suffix}", "Điều chuyển (Bắt buộc QĐ)", null, 10, DecisionCategories.Movement, HrSystemActions.Transfer,
            LegalDocumentModes.None, DecisionNumberModes.Required, null, ApprovalModes.ApplyImmediately, null, true, null);
        var probConfirmType = new DecisionType(le.Id, $"PROB_{suffix}", "Công nhận hết thử việc", null, 20, DecisionCategories.Contract, HrSystemActions.ConfirmProbation,
            LegalDocumentModes.NewContract, DecisionNumberModes.Auto, null, ApprovalModes.ApplyImmediately, null, true, null);
        context.DecisionTypes.AddRange(reqNumTransfer, probConfirmType);
        await context.SaveChangesAsync();

        var grades = await (from g in context.Grades join s in context.GradeScales on g.GradeScaleId equals s.Id
                            where s.ScopeType == GradeScaleScopes.Group && s.IsActive && g.IsActive orderby g.Rank select g).Take(1).ToListAsync();
        grades.Should().NotBeEmpty();

        var writer = HrmTestServices.CreateEmployeeWriteService(context);
        var empIds = new List<Guid>();
        for (var idx = 1; idx <= 2; idx++)
        {
            var res = await writer.OnboardAsync(new OnboardEmployeeRequest
            {
                Employee = new CreateEmployeeRequest
                {
                    EmployeeCode = $"CF{suffix}-{idx}", FirstName = $"Test {idx}", LastName = "Config", LegalEntityId = le.Id,
                    OrgUnitId = srcUnit.Id, OrgUnitPositionId = srcPos.Id, GradeId = grades[0].Id, JoinedDate = hireDate, Status = "Probation"
                },
                Contract = new CreateEmploymentContractRequest
                {
                    ContractNumber = $"HD-CF-{suffix}-{idx}", ContractType = "PROBATION",
                    SignDate = hireDate, EffectiveFrom = hireDate, EffectiveTo = today.AddDays(-1)
                }
            }, creator);
            res.Success.Should().BeTrue(res.Message);
            empIds.Add(res.Data);
        }

        // 1. DecisionNumberMode.Required: thiếu số QĐ ở dòng 2 + trùng số ở dòng 1/2 -> phải phát hiện đúng ở Preview
        var pvMissing = await bulkService.PreviewAsync(new BulkHrActionPreviewRequest
        {
            DecisionTypeId = reqNumTransfer.Id,
            EffectiveDate = today,
            NumberingMode = HrActionBatchNumberingModes.PerAction,
            Defaults = new BulkHrActionDefaultChanges { OrgUnitId = dstUnit.Id, OrgUnitPositionId = dstPos.Id },
            Rows = new List<BulkHrActionRowInput>
            {
                new() { EmployeeId = empIds[0], DecisionNumber = $"QD-{suffix}-01" },
                new() { EmployeeId = empIds[1], DecisionNumber = null },
            }
        });
        pvMissing.Success.Should().BeTrue();
        // Dòng hợp lệ có thể là Warning (P0: CONTRACT_AMENDMENT_RECOMMENDED khi đổi chức vụ không kèm phụ lục — chỉ cảnh báo).
        (pvMissing.Data!.ReadyCount + pvMissing.Data.WarningCount).Should().Be(1);
        pvMissing.Data.BlockedCount.Should().Be(1);
        pvMissing.Data.Items[1].BlockingCode.Should().Be("DECISION_NUMBER_REQUIRED");

        var pvDup = await bulkService.PreviewAsync(new BulkHrActionPreviewRequest
        {
            DecisionTypeId = reqNumTransfer.Id,
            EffectiveDate = today,
            NumberingMode = HrActionBatchNumberingModes.PerAction,
            Defaults = new BulkHrActionDefaultChanges { OrgUnitId = dstUnit.Id, OrgUnitPositionId = dstPos.Id },
            Rows = empIds.Select(id => new BulkHrActionRowInput { EmployeeId = id, DecisionNumber = $"QD-{suffix}-SAME" }).ToList()
        });
        pvDup.Success.Should().BeTrue();
        pvDup.Data!.BlockedCount.Should().Be(1);
        pvDup.Data.Items[1].BlockingCode.Should().Be("DUPLICATE_DECISION_NUMBER");

        var pvCollectiveMissing = await bulkService.PreviewAsync(new BulkHrActionPreviewRequest
        {
            DecisionTypeId = reqNumTransfer.Id,
            EffectiveDate = today,
            NumberingMode = HrActionBatchNumberingModes.Collective,
            CollectiveDecisionNumber = null,
            Defaults = new BulkHrActionDefaultChanges { OrgUnitId = dstUnit.Id, OrgUnitPositionId = dstPos.Id },
            Rows = empIds.Select(id => new BulkHrActionRowInput { EmployeeId = id }).ToList()
        });
        pvCollectiveMissing.Data!.CollectiveDecisionError.Should().NotBeNullOrWhiteSpace();

        // 2. LegalDocumentMode.NewContract + ApprovalMode.ApplyImmediately + DecisionNumberMode.Auto (CONFIRM_PROBATION)
        var commitConfirm = await bulkService.CreateBatchAsync(new BulkHrActionCommitRequest
        {
            DecisionTypeId = probConfirmType.Id,
            EffectiveDate = today,
            NumberingMode = HrActionBatchNumberingModes.PerAction,
            Defaults = new BulkHrActionDefaultChanges
            {
                Contract = new NewContractInput
                {
                    ContractNumber = "",
                    ContractType = "FIXED_TERM",
                    SignDate = today,
                    EffectiveTo = today.AddYears(1).AddDays(-1),
                    IsSigned = true
                }
            },
            Rows = empIds.Select(id => new BulkHrActionRowInput { EmployeeId = id }).ToList()
        });
        commitConfirm.Success.Should().BeTrue(commitConfirm.Message);
        commitConfirm.Data!.AppliedCount.Should().Be(2);
        commitConfirm.Data.SubmittedCount.Should().Be(0);
    }
}
