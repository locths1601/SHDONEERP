using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.HrmSetup.Services;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;

namespace ShdOneErp.Application.Modules.Hrm.Actions;

public interface IHrActionBulkService
{
    Task<Result<PagedResult<WorkHistoryItemDto>>> GetWorkHistoryPagedAsync(WorkHistoryQuery query, CancellationToken ct = default);
    Task<Result<WorkHistorySummaryDto>> GetWorkHistorySummaryAsync(Guid? legalEntityId, Guid? orgUnitId, CancellationToken ct = default);
    Task<Result<PagedResult<HrActionBatchListItemDto>>> GetBatchesPagedAsync(HrActionBatchQuery query, CancellationToken ct = default);
    Task<Result<HrActionBatchDetailDto>> GetBatchDetailAsync(Guid batchId, CancellationToken ct = default);
    /// <summary>Kịch bản biến động hàng loạt (spec P0 §1) — FE render theo đây, preview/commit kiểm lại.</summary>
    IReadOnlyList<BulkScenarioDto> GetScenarios();
    Task<Result<IReadOnlyList<OrgRestructureCandidateDto>>> GetOrgRestructureCandidatesAsync(OrgRestructureCandidatesRequest request, CancellationToken ct = default);
    Task<Result<BulkHrActionPreviewResponse>> PreviewAsync(BulkHrActionPreviewRequest request, CancellationToken ct = default);
    Task<Result<BulkHrActionCommitResponse>> CreateBatchAsync(BulkHrActionCommitRequest request, CancellationToken ct = default);
    Task<Result<BatchDecisionResultDto>> ApproveBatchAsync(Guid batchId, BatchDecisionRequest request, CancellationToken ct = default);
    Task<Result<BatchDecisionResultDto>> RejectBatchAsync(Guid batchId, BatchDecisionRequest request, CancellationToken ct = default);
    Task<Result<BatchDecisionResultDto>> CancelBatchAsync(Guid batchId, BatchDecisionRequest request, CancellationToken ct = default);
    Task<Result<byte[]>> BuildExcelTemplateAsync(ExcelTemplateRequest request, CancellationToken ct = default);
    Task<Result<ExcelMatrixImportResultDto>> ParseExcelMatrixAsync(Stream stream, string fileName, BulkHrActionPreviewRequest baseRequest, CancellationToken ct = default);
    /// <summary>Bản nhận form multipart: tự giải mã <paramref name="payloadJson"/>; JSON sai → INVALID_PAYLOAD.</summary>
    Task<Result<ExcelMatrixImportResultDto>> ParseExcelMatrixAsync(Stream stream, string fileName, string? payloadJson, CancellationToken ct = default);
    Task<Result<byte[]>> ExportWorkHistoryExcelAsync(WorkHistoryQuery query, CancellationToken ct = default);
}

/// <summary>
/// Phương án 3 — Quản trị Quá trình công tác tập trung, Biến động hàng loạt,
/// Tái cơ cấu đơn vị, Số Quyết định tập thể và Excel Ma trận.
/// Mọi kiểm tra cổng/định biên/thang lương đều tái sử dụng <see cref="HrActionService"/> để giữ một nguồn chân lý duy nhất.
/// </summary>
public class HrActionBulkService : IHrActionBulkService
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IHrActionService _actionService;
    private readonly HrActionService _engine;
    private readonly IHrActionReadService _read;

    public HrActionBulkService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissions,
        IHrActionService actionService,
        IHrActionReadService read)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _actionService = actionService;
        _engine = (HrActionService)actionService;
        _read = read;
    }

    private Guid? UserId => _currentUser.UserId;
    private static DateTime Today => DateTime.UtcNow.Date;

    public async Task<Result<PagedResult<WorkHistoryItemDto>>> GetWorkHistoryPagedAsync(WorkHistoryQuery query, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<PagedResult<WorkHistoryItemDto>>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        // Có chọn pháp nhân → phải có quyền tại ĐÚNG pháp nhân đó; không chọn → SP lọc theo membership của @CurrentUserId (migration 0081).
        var scopeError = await CheckViewScopeAsync(query.LegalEntityId, ct);
        if (scopeError != null) return Result<PagedResult<WorkHistoryItemDto>>.Fail(scopeError.ErrorCode!, scopeError.Message!);

        var normalized = new WorkHistoryQuery
        {
            SearchTerm = query.SearchTerm,
            LegalEntityId = query.LegalEntityId,
            OrgUnitId = query.OrgUnitId,
            PositionId = query.PositionId,
            SystemAction = query.SystemAction,
            AssignmentScope = query.AssignmentScope,
            Validity = query.Validity,
            FromDate = query.FromDate,
            ToDate = query.ToDate,
            BatchId = query.BatchId,
            SortBy = query.SortBy,
            SortOrder = query.SortOrder,
            Page = query.Page,
            PageSize = query.PageSize,
        };
        var paged = await _read.GetWorkHistoryPagedAsync(normalized, UserId, ct);
        return Result<PagedResult<WorkHistoryItemDto>>.Ok(paged);
    }

    public async Task<Result<WorkHistorySummaryDto>> GetWorkHistorySummaryAsync(Guid? legalEntityId, Guid? orgUnitId, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<WorkHistorySummaryDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var scopeError = await CheckViewScopeAsync(legalEntityId, ct);
        if (scopeError != null) return Result<WorkHistorySummaryDto>.Fail(scopeError.ErrorCode!, scopeError.Message!);
        var summary = await _read.GetWorkHistorySummaryAsync(legalEntityId, orgUnitId, UserId, ct);
        return Result<WorkHistorySummaryDto>.Ok(summary);
    }

    public async Task<Result<PagedResult<HrActionBatchListItemDto>>> GetBatchesPagedAsync(HrActionBatchQuery query, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<PagedResult<HrActionBatchListItemDto>>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var scopeError = await CheckViewScopeAsync(query.LegalEntityId, ct);
        if (scopeError != null) return Result<PagedResult<HrActionBatchListItemDto>>.Fail(scopeError.ErrorCode!, scopeError.Message!);
        // Trạng thái chờ duyệt thực tế của lô là Submitted (CK_Hrm_HrActionBatches_Status). "PendingApproval" (bản spec cũ) → Submitted.
        // AwaitingMyApproval mà không chọn trạng thái → mặc định chỉ lấy Submitted.
        if (string.Equals(query.Status, "PendingApproval", StringComparison.OrdinalIgnoreCase)
            || (query.AwaitingMyApproval && string.IsNullOrWhiteSpace(query.Status)))
            query.Status = HrActionBatchStatuses.Submitted;
        var paged = await _read.GetBatchesPagedAsync(query, UserId, ct);
        var compCache = new Dictionary<Guid, bool>();
        var approveCache = new Dictionary<Guid, bool>();
        foreach (var row in paged.Items)
        {
            await MaskBatchPayrollAsync(row, compCache, ct);
            await ResolveBatchCanApproveAsync(row, approveCache, ct);
        }
        return Result<PagedResult<HrActionBatchListItemDto>>.Ok(paged);
    }

    public async Task<Result<HrActionBatchDetailDto>> GetBatchDetailAsync(Guid batchId, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<HrActionBatchDetailDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var detail = await _read.GetBatchDetailAsync(batchId, ct);
        if (detail == null) return Result<HrActionBatchDetailDto>.Fail("NOT_FOUND", "Không tìm thấy đợt biến động.");

        // Phạm vi xem theo từng pháp nhân: lô một pháp nhân → phải xem được pháp nhân đó;
        // lô đa pháp nhân → chỉ trả các dòng thuộc pháp nhân được xem, không còn dòng nào → FORBIDDEN.
        var viewableLes = new Dictionary<Guid, bool>();
        async Task<bool> CanViewLeAsync(Guid le)
        {
            if (!viewableLes.TryGetValue(le, out var can))
                viewableLes[le] = can = await _engine.CanAtInternalAsync(HrActionService.EmployeeViewPermission, le, ct);
            return can;
        }
        var forbidden = Result<HrActionBatchDetailDto>.Fail("FORBIDDEN", $"Bạn không có quyền {HrActionService.EmployeeViewPermission} tại pháp nhân của đợt biến động này.");
        if (detail.Header.LegalEntityId.HasValue && !await CanViewLeAsync(detail.Header.LegalEntityId.Value))
            return forbidden;
        var visibleItems = new List<HrActionBatchItemDto>();
        foreach (var item in detail.Items)
            if (await CanViewLeAsync(item.LegalEntityId)) visibleItems.Add(item);
        if (!detail.Header.LegalEntityId.HasValue && detail.Items.Count > 0 && visibleItems.Count == 0)
            return forbidden;
        detail.Items = visibleItems;

        var compLes = new Dictionary<Guid, bool>();
        await MaskBatchPayrollAsync(detail.Header, compLes, ct);
        var approvableLes = new Dictionary<Guid, bool>();
        var cancelableLes = new Dictionary<Guid, bool>();

        foreach (var item in detail.Items)
        {
            if (!compLes.TryGetValue(item.LegalEntityId, out var canViewComp))
            {
                canViewComp = await _engine.CanAtInternalAsync(HrActionService.CompensationViewPermission, item.LegalEntityId, ct);
                compLes[item.LegalEntityId] = canViewComp;
            }
            if (!canViewComp)
            {
                item.BeforeJson = null;
                item.PayloadJson = null;
            }
            if (!approvableLes.TryGetValue(item.LegalEntityId, out var canApp))
            {
                canApp = await _engine.CanAtInternalAsync(HrActionService.ApprovePermission, item.LegalEntityId, ct);
                approvableLes[item.LegalEntityId] = canApp;
            }
            if (!cancelableLes.TryGetValue(item.LegalEntityId, out var canCreate))
            {
                canCreate = await _engine.CanAtInternalAsync(HrActionService.CreatePermission, item.LegalEntityId, ct);
                cancelableLes[item.LegalEntityId] = canCreate;
            }

            item.CanApprove = item.Status == HrActionStatuses.Submitted && canApp && item.CreatedByUserId != UserId;
            item.CanCancel = item.Status == HrActionStatuses.Submitted && (item.CreatedByUserId == UserId || canApp || canCreate);
        }

        detail.CanApproveAny = detail.Items.Any(x => x.CanApprove);
        detail.CanCancelAny = detail.Items.Any(x => x.CanCancel);
        return Result<HrActionBatchDetailDto>.Ok(detail);
    }

    // =====================================================================================
    // 1. Lấy danh sách nhân sự cho chế độ Tái cơ cấu / Sáp nhập đơn vị
    // =====================================================================================

    public async Task<Result<IReadOnlyList<OrgRestructureCandidateDto>>> GetOrgRestructureCandidatesAsync(
        OrgRestructureCandidatesRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<IReadOnlyList<OrgRestructureCandidateDto>>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        // Cho phép SourceOrgUnitIds rỗng + LegalEntityId null để Workbench nạp danh sách nhân sự đang hiệu lực
        // — nhưng CHỈ trong các pháp nhân người dùng có hrm.action.create (lọc bên dưới).
        if (request.LegalEntityId.HasValue && !await _engine.CanAtInternalAsync(HrActionService.CreatePermission, request.LegalEntityId.Value, ct))
            return Result<IReadOnlyList<OrgRestructureCandidateDto>>.Fail("FORBIDDEN", $"Bạn không có quyền {HrActionService.CreatePermission} tại pháp nhân này.");

        var effectiveStatuses = request.IncludeInactiveStatuses
            ? new[] { EmploymentStatuses.Active, EmploymentStatuses.Probation, EmploymentStatuses.OnLeave }
            : EmploymentStatuses.Effective;

        // Mở rộng kèm đơn vị con nếu chọn đơn vị cha
        var orgUnitIds = new HashSet<Guid>(request.SourceOrgUnitIds ?? new List<Guid>());
        if (orgUnitIds.Count > 0)
        {
            var allUnits = await _context.OrgUnits.AsNoTracking()
                .Select(u => new { u.Id, u.ParentOrgUnitId })
                .ToListAsync(ct);
            var added = true;
            while (added)
            {
                added = false;
                foreach (var u in allUnits)
                {
                    if (u.ParentOrgUnitId.HasValue && orgUnitIds.Contains(u.ParentOrgUnitId.Value) && orgUnitIds.Add(u.Id))
                        added = true;
                }
            }
        }

        var today = Today;

        var allRows = await (
            from emp in _context.Employments.AsNoTracking()
            join e in _context.Employees.AsNoTracking() on emp.EmployeeId equals e.Id
            join p in _context.Persons.AsNoTracking() on e.PartyId equals p.PartyId
            join le in _context.LegalEntities.AsNoTracking() on emp.LegalEntityId equals le.Id
            where !e.IsDeleted
                  && effectiveStatuses.Contains(emp.Status)
                  && (!request.LegalEntityId.HasValue || emp.LegalEntityId == request.LegalEntityId.Value)
            select new { emp, e, p, le }
        ).ToListAsync(ct);

        var createLes = await PermittedLegalEntitiesAsync(HrActionService.CreatePermission, allRows.Select(r => r.emp.LegalEntityId), ct);
        var compLes = await PermittedLegalEntitiesAsync(HrActionService.CompensationViewPermission, createLes, ct);
        var rows = allRows.Where(r => createLes.Contains(r.emp.LegalEntityId)).ToList();

        var empIds = rows.Select(r => r.emp.Id).Distinct().ToList();
        var compEmpIds = rows.Where(r => compLes.Contains(r.emp.LegalEntityId)).Select(r => r.emp.Id).Distinct().ToList();
        var activeAssignments = await _context.WorkAssignments.AsNoTracking()
            .Where(w => empIds.Contains(w.EmploymentId) && w.IsPrimary && w.EffectiveFrom <= today && (w.EffectiveTo == null || w.EffectiveTo >= today))
            .ToListAsync(ct);
        var assignByEmp = activeAssignments
            .GroupBy(w => w.EmploymentId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.EffectiveFrom).First());

        var pendingEmpIdsList = await _context.HrActions.AsNoTracking()
            .Where(a => empIds.Contains(a.EmploymentId) && a.Status == HrActionStatuses.Submitted)
            .Select(a => a.EmploymentId)
            .Distinct()
            .ToListAsync(ct);
        var pendingEmpIds = pendingEmpIdsList.ToHashSet();

        var salaries = compEmpIds.Count > 0
            ? await _context.CompensationPackages.AsNoTracking()
                .Where(pk => compEmpIds.Contains(pk.EmploymentId) && CompensationPackageStatuses.InForce.Contains(pk.Status)
                             && pk.EffectiveFrom <= today && (pk.EffectiveTo == null || pk.EffectiveTo >= today))
                .Select(pk => new
                {
                    pk.EmploymentId,
                    pk.EffectiveFrom,
                    Base = pk.Components.Where(c => c.ComponentType == "BaseSalary").Sum(c => c.Amount)
                })
                .ToListAsync(ct)
            : new();
        var salaryByEmp = salaries.GroupBy(s => s.EmploymentId).ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.EffectiveFrom).First().Base);

        var unitNames = await _context.OrgUnits.AsNoTracking().ToDictionaryAsync(u => u.Id, u => u.Name, ct);
        var managerNames = await (
            from me in _context.Employees.AsNoTracking()
            join mp in _context.Persons.AsNoTracking() on me.PartyId equals mp.PartyId
            select new { me.Id, Name = (mp.LastName + " " + mp.FirstName).Trim() }
        ).ToDictionaryAsync(x => x.Id, x => x.Name, ct);

        var result = new List<OrgRestructureCandidateDto>();
        foreach (var r in rows)
        {
            assignByEmp.TryGetValue(r.emp.Id, out var wa);
            if (orgUnitIds.Count > 0 && (wa?.OrgUnitId == null || !orgUnitIds.Contains(wa.OrgUnitId.Value)))
                continue;

            var unitName = wa?.OrgUnitId != null && unitNames.TryGetValue(wa.OrgUnitId.Value, out var un) ? un : wa?.DepartmentName ?? r.e.Department;
            var mgrName = wa?.ReportingManagerEmployeeId != null && managerNames.TryGetValue(wa.ReportingManagerEmployeeId.Value, out var mn) ? mn : null;

            result.Add(new OrgRestructureCandidateDto
            {
                EmployeeId = r.e.Id,
                EmployeeCode = r.e.EmployeeCode,
                EmployeeName = $"{r.p.LastName} {r.p.FirstName}".Trim(),
                EmployeeStatus = r.e.Status,
                LegalEntityId = r.emp.LegalEntityId,
                LegalEntityName = r.le.Name,
                OrgUnitId = wa?.OrgUnitId,
                OrgUnitName = unitName,
                OrgUnitPositionId = wa?.OrgUnitPositionId,
                PositionName = wa?.PositionTitle ?? r.e.JobTitle,
                GradeId = wa?.GradeId,
                GradeName = wa?.JobGrade,
                ManagerEmployeeId = wa?.ReportingManagerEmployeeId,
                ManagerName = mgrName,
                BaseSalary = salaryByEmp.TryGetValue(r.emp.Id, out var b) ? b : null,
                HasPendingAction = pendingEmpIds.Contains(r.emp.Id),
            });
        }

        return Result<IReadOnlyList<OrgRestructureCandidateDto>>.Ok(result.OrderBy(x => x.EmployeeCode).ToList());
    }

    // =====================================================================================
    // 2. Preview hàng loạt (Kiểm tra cổng, cộng dồn định biên, thang lương & mô phỏng quỹ lương)
    // =====================================================================================

    public IReadOnlyList<BulkScenarioDto> GetScenarios() => BulkScenarioCatalog.GetAll();

    public async Task<Result<BulkHrActionPreviewResponse>> PreviewAsync(BulkHrActionPreviewRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<BulkHrActionPreviewResponse>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var tooMany = CheckRowLimit(request.Rows);
        if (tooMany != null) return Result<BulkHrActionPreviewResponse>.Fail(tooMany.ErrorCode!, tooMany.Message!);
        var type = await _context.DecisionTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == request.DecisionTypeId, ct);
        if (type == null || !type.IsActive)
            return Result<BulkHrActionPreviewResponse>.Fail("DECISION_TYPE_NOT_FOUND", "Loại quyết định không tồn tại hoặc đã ngừng sử dụng.");
        var unsupported = BulkScenarioCatalog.UnsupportedReason(type.SystemAction, type.Name);
        if (unsupported != null)
            return Result<BulkHrActionPreviewResponse>.Fail("ACTION_NOT_SUPPORTED", unsupported);

        var eval = await EvaluateBatchInternalAsync(request, type, allocateCollectiveAutoNumber: false, ct);
        return Result<BulkHrActionPreviewResponse>.Ok(eval.Response);
    }

    // =====================================================================================
    // 3. Tạo đợt biến động hàng loạt (Commit Batch + từng HrAction độc lập theo DEC-EMP-10)
    // =====================================================================================

    public async Task<Result<BulkHrActionCommitResponse>> CreateBatchAsync(BulkHrActionCommitRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<BulkHrActionCommitResponse>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        if (request.Rows == null || request.Rows.Count == 0)
            return Result<BulkHrActionCommitResponse>.Fail("ROWS_REQUIRED", "Hãy chọn ít nhất 1 nhân sự để tạo biến động.");
        var tooMany = CheckRowLimit(request.Rows);
        if (tooMany != null) return Result<BulkHrActionCommitResponse>.Fail(tooMany.ErrorCode!, tooMany.Message!);

        var type = await _context.DecisionTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == request.DecisionTypeId, ct);
        if (type == null || !type.IsActive)
            return Result<BulkHrActionCommitResponse>.Fail("DECISION_TYPE_NOT_FOUND", "Loại quyết định không tồn tại hoặc đã ngừng sử dụng.");
        var unsupported = BulkScenarioCatalog.UnsupportedReason(type.SystemAction, type.Name);
        if (unsupported != null)
            return Result<BulkHrActionCommitResponse>.Fail("ACTION_NOT_SUPPORTED", unsupported);

        var activeRows = request.Rows.Where(r => !r.Excluded).ToList();
        if (activeRows.Count == 0)
            return Result<BulkHrActionCommitResponse>.Fail("ROWS_REQUIRED", "Không có nhân sự nào được giữ lại trong đợt biến động.");

        var eval = await EvaluateBatchInternalAsync(request, type, allocateCollectiveAutoNumber: false, ct);
        if (!string.IsNullOrWhiteSpace(eval.Response.CollectiveDecisionError))
            return Result<BulkHrActionCommitResponse>.Fail("DUPLICATE_DECISION_NUMBER", eval.Response.CollectiveDecisionError);

        var blocked = eval.Items.Where(i => i.Preview.Severity == "Blocked").ToList();
        if (!request.SkipBlockedRows && blocked.Count > 0)
        {
            return Result<BulkHrActionCommitResponse>.Fail(
                blocked[0].Preview.BlockingCode ?? "BATCH_VALIDATION_FAILED",
                $"Có {blocked.Count} nhân sự chưa hợp lệ (vd. {blocked[0].Preview.EmployeeCode}: {blocked[0].Preview.BlockingMessage}).");
        }

        var actionable = eval.Items.Where(i => i.Preview.Severity is "Ready" or "Warning").ToList();
        if (actionable.Count == 0)
            return Result<BulkHrActionCommitResponse>.Fail("NO_VALID_ROWS", "Tất cả nhân sự đã chọn đều bị chặn hoặc không có thay đổi hợp lệ.");

        var distinctLegalEntities = actionable.Select(a => a.Preview.LegalEntityId).Distinct().ToList();
        Guid? batchLegalEntityId = distinctLegalEntities.Count == 1 ? distinctLegalEntities[0] : null;
        var batchCode = await GenerateBatchCodeAsync(ct);
        var defaultTitle = string.IsNullOrWhiteSpace(request.Title)
            ? $"{type.Name} ({actionable.Count} nhân sự) · {request.EffectiveDate:dd/MM/yyyy}"
            : request.Title.Trim();

        var numberingMode = string.Equals(request.NumberingMode, HrActionBatchNumberingModes.Collective, StringComparison.OrdinalIgnoreCase)
            ? HrActionBatchNumberingModes.Collective
            : HrActionBatchNumberingModes.PerAction;

        var response = new BulkHrActionCommitResponse
        {
            BatchCode = batchCode,
            Title = defaultTitle,
            TotalRequested = activeRows.Count,
        };

        var strategy = _context.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            var ownsTx = _context.Database.CurrentTransaction == null;
            var tx = ownsTx ? await _context.Database.BeginTransactionAsync(ct) : null;
            try
            {

            string? collectiveNumber = null;
            if (numberingMode == HrActionBatchNumberingModes.Collective)
            {
                var effModes = new List<string>(actionable.Count);
                foreach (var a in actionable)
                {
                    var c = await _engine.EffectiveConfigInternalAsync(type, a.Preview.LegalEntityId, ct);
                    effModes.Add(c.DecisionNumberMode);
                }
                var allHidden = effModes.All(m => m == DecisionNumberModes.Hidden);
                var anyAuto = effModes.Any(m => m == DecisionNumberModes.Auto);

                if (allHidden)
                {
                    collectiveNumber = null;
                }
                else if (anyAuto)
                {
                    var allocLe = batchLegalEntityId ?? distinctLegalEntities[0];
                    collectiveNumber = await _engine.AllocateDecisionNumberInternalAsync(allocLe, type.NumberingPattern, ct);
                }
                else if (!string.IsNullOrWhiteSpace(request.CollectiveDecisionNumber))
                {
                    collectiveNumber = request.CollectiveDecisionNumber.Trim();
                }
                else
                {
                    var allocLe = batchLegalEntityId ?? distinctLegalEntities[0];
                    collectiveNumber = await _engine.AllocateDecisionNumberInternalAsync(allocLe, type.NumberingPattern, ct);
                }
            }

            var batch = new HrActionBatch(
                batchCode,
                defaultTitle,
                batchLegalEntityId,
                type.Id,
                type.SystemAction,
                request.Mode,
                numberingMode,
                collectiveNumber,
                request.EffectiveDate,
                request.Notes,
                request.SourceOrgUnitId,
                request.Defaults.OrgUnitId,
                request.Defaults.OrgUnitPositionId,
                request.Defaults.ReportingManagerEmployeeId,
                activeRows.Count,
                eval.Response.CanViewCompensation ? eval.Response.MonthlyPayrollDelta : null,
                UserId);

            _context.HrActionBatches.Add(batch);

            var appliedCount = 0;
            var submittedCount = 0;
            var skipped = new List<BulkCommitFailureDto>();

            foreach (var b in blocked)
            {
                skipped.Add(new BulkCommitFailureDto
                {
                    EmployeeId = b.Preview.EmployeeId,
                    EmployeeCode = b.Preview.EmployeeCode,
                    EmployeeName = b.Preview.EmployeeName,
                    Code = b.Preview.BlockingCode ?? "BLOCKED",
                    Message = b.Preview.BlockingMessage ?? "Không đủ điều kiện."
                });
            }

            foreach (var row in actionable)
            {
                var employee = await _context.Employees.FirstAsync(e => e.Id == row.Preview.EmployeeId, ct);
                var employment = await _engine.ResolveEmploymentInternalAsync(employee.Id, row.Preview.EmploymentId, tracked: true, ct);
                if (employment == null)
                {
                    skipped.Add(new BulkCommitFailureDto
                    {
                        EmployeeId = employee.Id,
                        EmployeeCode = employee.EmployeeCode,
                        EmployeeName = row.Preview.EmployeeName,
                        Code = "NO_ACTIVE_EMPLOYMENT",
                        Message = "Nhân sự không còn quan hệ lao động hiệu lực."
                    });
                    continue;
                }

                var config = await _engine.EffectiveConfigInternalAsync(type, employment.LegalEntityId, ct);
                var effectiveDecisionNum = numberingMode == HrActionBatchNumberingModes.Collective
                    ? (config.DecisionNumberMode == DecisionNumberModes.Hidden ? null : collectiveNumber)
                    : (config.DecisionNumberMode is DecisionNumberModes.Hidden or DecisionNumberModes.Auto ? null : row.Row.DecisionNumber?.Trim());

                if (numberingMode == HrActionBatchNumberingModes.PerAction)
                {
                    var numCheck = await _engine.CheckDecisionNumberInternalAsync(config, effectiveDecisionNum, employment.LegalEntityId, null, null, ct);
                    if (numCheck != null)
                    {
                        skipped.Add(new BulkCommitFailureDto
                        {
                            EmployeeId = employee.Id,
                            EmployeeCode = employee.EmployeeCode,
                            EmployeeName = row.Preview.EmployeeName,
                            Code = numCheck.ErrorCode ?? "INVALID_DECISION_NUMBER",
                            Message = numCheck.Message ?? "Số quyết định không hợp lệ."
                        });
                        continue;
                    }
                }

                var singleReq = new CreateHrActionRequest
                {
                    DecisionTypeId = type.Id,
                    EmploymentId = employment.Id,
                    EffectiveDate = request.EffectiveDate.Date,
                    DecisionNumber = effectiveDecisionNum,
                    Notes = string.IsNullOrWhiteSpace(row.Row.Notes) ? request.Notes : row.Row.Notes,
                    Changes = row.Preview.EffectiveChanges
                };

                var gate = await _engine.CheckCreateGatesInternalAsync(employment, type, singleReq, isCorrection: false, ct);
                if (gate != null)
                {
                    skipped.Add(new BulkCommitFailureDto
                    {
                        EmployeeId = employee.Id,
                        EmployeeCode = employee.EmployeeCode,
                        EmployeeName = row.Preview.EmployeeName,
                        Code = gate.ErrorCode ?? "GATE_FAILED",
                        Message = gate.Message ?? "Không đạt kiểm tra hợp lệ."
                    });
                    continue;
                }

                var plan = await _engine.BuildPlanInternalAsync(employment, employee, type, config, request.EffectiveDate.Date, singleReq.Changes, ct);
                if (!plan.Success)
                {
                    skipped.Add(new BulkCommitFailureDto
                    {
                        EmployeeId = employee.Id,
                        EmployeeCode = employee.EmployeeCode,
                        EmployeeName = row.Preview.EmployeeName,
                        Code = plan.ErrorCode ?? "PLAN_FAILED",
                        Message = plan.Message ?? "Không lập được kế hoạch thay đổi."
                    });
                    continue;
                }

                string? finalDecisionNumber;
                bool isCollective;
                if (numberingMode == HrActionBatchNumberingModes.Collective)
                {
                    finalDecisionNumber = config.DecisionNumberMode == DecisionNumberModes.Hidden ? null : collectiveNumber;
                    isCollective = finalDecisionNumber != null;
                }
                else
                {
                    finalDecisionNumber = config.DecisionNumberMode == DecisionNumberModes.Hidden || config.DecisionNumberMode == DecisionNumberModes.Auto
                        ? null
                        : row.Row.DecisionNumber?.Trim();
                    isCollective = false;
                }

                var action = new HrAction(
                    employment.LegalEntityId,
                    employee.Id,
                    employment.Id,
                    type.Id,
                    type.SystemAction,
                    request.EffectiveDate,
                    finalDecisionNumber,
                    JsonSerializer.Serialize(singleReq.Changes, Json),
                    plan.Data!.Summary,
                    singleReq.Notes,
                    UserId);

                action.AttachToBatch(batch.Id, isCollective);
                _context.HrActions.Add(action);

                if (config.ApprovalMode == ApprovalModes.RequiresApproval)
                {
                    var wfErr = await _engine.StartWorkflowInternalAsync(action, ct);
                    if (wfErr != null)
                    {
                        skipped.Add(new BulkCommitFailureDto
                        {
                            EmployeeId = employee.Id,
                            EmployeeCode = employee.EmployeeCode,
                            EmployeeName = row.Preview.EmployeeName,
                            Code = wfErr.ErrorCode ?? "WORKFLOW_ERROR",
                            Message = wfErr.Message ?? "Không khởi tạo được quy trình duyệt."
                        });
                        _context.HrActions.Remove(action);
                        continue;
                    }
                    submittedCount++;
                }
                else
                {
                    await _engine.ExecutePlanInternalAsync(plan.Data!, action, type, config, ct);
                    appliedCount++;
                }
            }

            var createdCount = appliedCount + submittedCount;
            if (createdCount == 0)
            {
                if (tx != null) await tx.RollbackAsync(ct);
                response.SkippedCount = skipped.Count;
                response.SkippedItems = skipped;
                return;
            }

            batch.UpdateProgress(createdCount, appliedCount, skipped.Count, 0, 0);
            await _context.SaveChangesAsync(ct);
            if (tx != null) await tx.CommitAsync(ct);

            response.BatchId = batch.Id;
            response.Status = batch.Status;
            response.CollectiveDecisionNumber = batch.CollectiveDecisionNumber;
            response.CreatedCount = createdCount;
            response.AppliedCount = appliedCount;
            response.SubmittedCount = submittedCount;
            response.SkippedCount = skipped.Count;
            response.SkippedItems = skipped;
            }
            finally
            {
                if (tx != null) await tx.DisposeAsync();
            }
        });

        if (response.BatchId == Guid.Empty)
        {
            var first = response.SkippedItems.FirstOrDefault();
            return Result<BulkHrActionCommitResponse>.Fail(
                first?.Code ?? "BATCH_EMPTY",
                first != null ? $"Không tạo được quyết định nào: {first.EmployeeCode} — {first.Message}" : "Không tạo được quyết định nào.");
        }

        var msg = response.SubmittedCount > 0 && response.AppliedCount == 0
            ? $"Đã lập đợt {response.BatchCode}: {response.SubmittedCount} quyết định chờ phê duyệt."
            : $"Đã lập đợt {response.BatchCode}: {response.AppliedCount} áp dụng ngay, {response.SubmittedCount} chờ duyệt.";
        return Result<BulkHrActionCommitResponse>.Ok(response, msg);
    }

    // =====================================================================================
    // 4. Duyệt / Trả lại / Hủy cả lô biến động
    // =====================================================================================

    public async Task<Result<BatchDecisionResultDto>> ApproveBatchAsync(Guid batchId, BatchDecisionRequest request, CancellationToken ct = default)
        => await DecideBatchAsync(batchId, approve: true, request.Comment, ct);

    public async Task<Result<BatchDecisionResultDto>> RejectBatchAsync(Guid batchId, BatchDecisionRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Comment))
            return Result<BatchDecisionResultDto>.Fail("COMMENT_REQUIRED", "Hãy ghi lý do trả lại lô quyết định.");
        return await DecideBatchAsync(batchId, approve: false, request.Comment, ct);
    }

    private async Task<Result<BatchDecisionResultDto>> DecideBatchAsync(Guid batchId, bool approve, string? comment, CancellationToken ct)
    {
        if (!UserId.HasValue) return Result<BatchDecisionResultDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var batch = await _context.HrActionBatches.FirstOrDefaultAsync(b => b.Id == batchId, ct);
        if (batch == null) return Result<BatchDecisionResultDto>.Fail("NOT_FOUND", "Không tìm thấy đợt biến động.");

        var pending = await _context.HrActions
            .Where(a => a.BatchId == batchId && a.Status == HrActionStatuses.Submitted)
            .OrderBy(a => a.CreatedAtUtc)
            .ToListAsync(ct);

        if (pending.Count == 0)
            return Result<BatchDecisionResultDto>.Fail("NO_PENDING_ITEMS", "Đợt này không còn quyết định nào đang chờ duyệt.");

        var empIds = pending.Select(p => p.EmployeeId).Distinct().ToList();
        var empMap = await (
            from e in _context.Employees.AsNoTracking()
            join p in _context.Persons.AsNoTracking() on e.PartyId equals p.PartyId
            where empIds.Contains(e.Id)
            select new { e.Id, e.EmployeeCode, Name = (p.LastName + " " + p.FirstName).Trim() }
        ).ToDictionaryAsync(x => x.Id, ct);

        var type = await _context.DecisionTypes.FirstAsync(t => t.Id == batch.DecisionTypeId, ct);
        var succeeded = 0;
        var failures = new List<BulkCommitFailureDto>();

        var strategy = _context.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            var ownsTx = _context.Database.CurrentTransaction == null;
            var tx = ownsTx ? await _context.Database.BeginTransactionAsync(ct) : null;
            try
            {
            foreach (var action in pending)
            {
                empMap.TryGetValue(action.EmployeeId, out var empInfo);
                var code = empInfo?.EmployeeCode ?? "";
                var name = empInfo?.Name ?? "";

                if (action.CreatedByUserId == UserId)
                {
                    failures.Add(new BulkCommitFailureDto { EmployeeId = action.EmployeeId, EmployeeCode = code, EmployeeName = name, Code = "SELF_APPROVAL_NOT_ALLOWED", Message = "Người lập không tự duyệt quyết định của mình." });
                    continue;
                }

                var actionCode = approve ? "Approve" : "Reject";
                var transition = await _engine.TransitionWorkflowInternalAsync(action, actionCode, comment, ct);
                if (!transition.Success)
                {
                    failures.Add(new BulkCommitFailureDto { EmployeeId = action.EmployeeId, EmployeeCode = code, EmployeeName = name, Code = transition.ErrorCode ?? "FORBIDDEN", Message = transition.Message ?? "Không thể xử lý bước duyệt." });
                    continue;
                }

                if (approve)
                {
                    var employment = await _context.Employments.FirstAsync(m => m.Id == action.EmploymentId, ct);
                    var employee = await _context.Employees.FirstAsync(e => e.Id == action.EmployeeId, ct);
                    var config = await _engine.EffectiveConfigInternalAsync(type, action.LegalEntityId, ct);
                    var changes = JsonSerializer.Deserialize<HrActionChanges>(action.PayloadJson, Json) ?? new HrActionChanges();
                    var plan = await _engine.BuildPlanInternalAsync(employment, employee, type, config, action.EffectiveDate, changes, ct);
                    if (!plan.Success)
                    {
                        failures.Add(new BulkCommitFailureDto { EmployeeId = action.EmployeeId, EmployeeCode = code, EmployeeName = name, Code = plan.ErrorCode ?? "PLAN_ERROR", Message = plan.Message ?? "Không thể áp dụng." });
                        continue;
                    }

                    action.RecordDecision(UserId.Value, comment);
                    action.SetSummary(plan.Data!.Summary);
                    await _engine.ExecutePlanInternalAsync(plan.Data!, action, type, config, ct);
                }
                else
                {
                    action.Reject(UserId.Value, comment!);
                }

                succeeded++;
            }

            if (succeeded > 0)
            {
                await _context.SaveChangesAsync(ct);
                var allInBatch = await _context.HrActions.AsNoTracking().Where(a => a.BatchId == batchId).Select(a => a.Status).ToListAsync(ct);
                batch.UpdateProgress(
                    allInBatch.Count,
                    allInBatch.Count(s => s == HrActionStatuses.Applied),
                    batch.FailedCount,
                    allInBatch.Count(s => s == HrActionStatuses.Rejected),
                    allInBatch.Count(s => s == HrActionStatuses.Cancelled || s == HrActionStatuses.Reverted));
                await _context.SaveChangesAsync(ct);
                if (tx != null) await tx.CommitAsync(ct);
            }
            else if (tx != null)
            {
                await tx.RollbackAsync(ct);
            }
            }
            finally
            {
                if (tx != null) await tx.DisposeAsync();
            }
        });

        var resultDto = new BatchDecisionResultDto
        {
            BatchId = batch.Id,
            Status = batch.Status,
            SucceededCount = succeeded,
            FailedCount = failures.Count,
            Failures = failures
        };

        if (succeeded == 0 && failures.Count > 0)
            return Result<BatchDecisionResultDto>.Fail(failures[0].Code, failures[0].Message);

        var verb = approve ? "duyệt & áp dụng" : "trả lại";
        return Result<BatchDecisionResultDto>.Ok(resultDto, $"Đã {verb} {succeeded} quyết định trong đợt {batch.BatchCode}.");
    }

    public async Task<Result<BatchDecisionResultDto>> CancelBatchAsync(Guid batchId, BatchDecisionRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<BatchDecisionResultDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var batch = await _context.HrActionBatches.FirstOrDefaultAsync(b => b.Id == batchId, ct);
        if (batch == null) return Result<BatchDecisionResultDto>.Fail("NOT_FOUND", "Không tìm thấy đợt biến động.");

        var pending = await _context.HrActions.Where(a => a.BatchId == batchId && a.Status == HrActionStatuses.Submitted).ToListAsync(ct);
        if (pending.Count == 0)
            return Result<BatchDecisionResultDto>.Fail("NO_PENDING_ITEMS", "Chỉ rút lại được các quyết định đang chờ duyệt trong đợt.");

        var succeeded = 0;
        var failures = new List<BulkCommitFailureDto>();
        foreach (var action in pending)
        {
            var res = await _actionService.CancelAsync(action.Id, new DecideHrActionRequest { Comment = request.Comment }, ct);
            if (res.Success) succeeded++;
            else failures.Add(new BulkCommitFailureDto { EmployeeId = action.EmployeeId, Code = res.ErrorCode ?? "CANCEL_FAILED", Message = res.Message ?? "Không rút lại được." });
        }

        var allStatuses = await _context.HrActions.AsNoTracking().Where(a => a.BatchId == batchId).Select(a => a.Status).ToListAsync(ct);
        batch.UpdateProgress(
            allStatuses.Count,
            allStatuses.Count(s => s == HrActionStatuses.Applied),
            batch.FailedCount,
            allStatuses.Count(s => s == HrActionStatuses.Rejected),
            allStatuses.Count(s => s == HrActionStatuses.Cancelled || s == HrActionStatuses.Reverted));
        await _context.SaveChangesAsync(ct);

        return Result<BatchDecisionResultDto>.Ok(new BatchDecisionResultDto
        {
            BatchId = batch.Id,
            Status = batch.Status,
            SucceededCount = succeeded,
            FailedCount = failures.Count,
            Failures = failures
        }, $"Đã rút lại {succeeded} quyết định chờ duyệt trong đợt {batch.BatchCode}.");
    }

    // =====================================================================================
    // 5. Excel Ma trận (Xuất mẫu + Nhập ma trận + Xuất quá trình công tác)
    // =====================================================================================

    public async Task<Result<byte[]>> BuildExcelTemplateAsync(ExcelTemplateRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<byte[]>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");

        var today = Today;
        var empQuery = from emp in _context.Employments.AsNoTracking()
                       join e in _context.Employees.AsNoTracking() on emp.EmployeeId equals e.Id
                       join p in _context.Persons.AsNoTracking() on e.PartyId equals p.PartyId
                       join le in _context.LegalEntities.AsNoTracking() on emp.LegalEntityId equals le.Id
                       where !e.IsDeleted && EmploymentStatuses.Effective.Contains(emp.Status)
                       select new { emp, e, p, le };

        if (request.EmployeeIds.Count > 0)
            empQuery = empQuery.Where(x => request.EmployeeIds.Contains(x.e.Id));
        else if (request.LegalEntityId.HasValue)
            empQuery = empQuery.Where(x => x.emp.LegalEntityId == request.LegalEntityId.Value);

        if (request.LegalEntityId.HasValue && !await _engine.CanAtInternalAsync(HrActionService.CreatePermission, request.LegalEntityId.Value, ct))
            return Result<byte[]>.Fail("FORBIDDEN", $"Bạn không có quyền {HrActionService.CreatePermission} tại pháp nhân này.");

        // Không cắt âm thầm: quá giới hạn đợt → báo rõ để người dùng thu hẹp bộ lọc (spec P0 §2).
        var allCandidates = await empQuery.OrderBy(x => x.e.EmployeeCode).ToListAsync(ct);
        // Mẫu nhập chỉ chứa nhân sự thuộc pháp nhân được lập quyết định; lương hiện tại chỉ điền khi có quyền xem lương tại pháp nhân đó.
        var createLes = await PermittedLegalEntitiesAsync(HrActionService.CreatePermission, allCandidates.Select(c => c.emp.LegalEntityId), ct);
        var compLes = await PermittedLegalEntitiesAsync(HrActionService.CompensationViewPermission, createLes, ct);
        var candidates = allCandidates.Where(c => createLes.Contains(c.emp.LegalEntityId)).ToList();

        // Lọc theo đơn vị nguồn nếu có
        var empIds = candidates.Select(c => c.emp.Id).ToList();
        var compEmpIds = candidates.Where(c => compLes.Contains(c.emp.LegalEntityId)).Select(c => c.emp.Id).ToList();
        var assigns = await _context.WorkAssignments.AsNoTracking()
            .Where(w => empIds.Contains(w.EmploymentId) && w.IsPrimary && w.EffectiveFrom <= today && (w.EffectiveTo == null || w.EffectiveTo >= today))
            .ToListAsync(ct);
        var assignByEmp = assigns.GroupBy(w => w.EmploymentId).ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.EffectiveFrom).First());

        var unitDict = await _context.OrgUnits.AsNoTracking().ToDictionaryAsync(u => u.Id, ct);
        var posDict = await _context.OrgUnitPositions.AsNoTracking().ToDictionaryAsync(p => p.Id, ct);
        var gradeDict = await _context.Grades.AsNoTracking().ToDictionaryAsync(g => g.Id, ct);

        var salaries = await _context.CompensationPackages.AsNoTracking()
            .Where(pk => compEmpIds.Contains(pk.EmploymentId) && CompensationPackageStatuses.InForce.Contains(pk.Status)
                         && pk.EffectiveFrom <= today && (pk.EffectiveTo == null || pk.EffectiveTo >= today))
            .Select(pk => new { pk.EmploymentId, pk.EffectiveFrom, Base = pk.Components.Where(c => c.ComponentType == "BaseSalary").Sum(c => c.Amount) })
            .ToListAsync(ct);
        var salByEmp = salaries.GroupBy(s => s.EmploymentId).ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.EffectiveFrom).First().Base);

        var filterOrgIds = new HashSet<Guid>(request.SourceOrgUnitIds ?? new List<Guid>());
        var inScope = filterOrgIds.Count == 0
            ? candidates.Count
            : candidates.Count(c => assignByEmp.TryGetValue(c.emp.Id, out var a) && a.OrgUnitId.HasValue && filterOrgIds.Contains(a.OrgUnitId.Value));
        if (inScope > BulkHrActionLimits.MaxRows)
            return Result<byte[]>.Fail(BulkHrActionLimits.TooManyRowsCode,
                $"Có {inScope} nhân sự phù hợp — mẫu Excel tối đa {BulkHrActionLimits.MaxRows} người/đợt. Hãy thu hẹp bộ lọc (chọn pháp nhân, đơn vị nguồn hoặc danh sách nhân sự) rồi tải lại.");
        var rows = new List<IReadOnlyList<string?>>();

        foreach (var c in candidates)
        {
            assignByEmp.TryGetValue(c.emp.Id, out var wa);
            if (filterOrgIds.Count > 0 && (wa?.OrgUnitId == null || !filterOrgIds.Contains(wa.OrgUnitId.Value)))
                continue;

            var unit = wa?.OrgUnitId != null && unitDict.TryGetValue(wa.OrgUnitId.Value, out var u) ? u : null;
            var pos = wa?.OrgUnitPositionId != null && posDict.TryGetValue(wa.OrgUnitPositionId.Value, out var ps) ? ps : null;
            var grade = wa?.GradeId != null && gradeDict.TryGetValue(wa.GradeId.Value, out var gr) ? gr : null;
            var baseSal = salByEmp.TryGetValue(c.emp.Id, out var b) ? b.ToString("0", CultureInfo.InvariantCulture) : "";

            rows.Add(new string?[]
            {
                c.e.EmployeeCode,
                $"{c.p.LastName} {c.p.FirstName}".Trim(),
                c.le.Code,
                unit?.Code ?? "",
                unit?.Name ?? wa?.DepartmentName ?? c.e.Department,
                pos?.Code ?? "",
                pos?.Name ?? wa?.PositionTitle ?? c.e.JobTitle,
                grade?.Code ?? "",
                baseSal,
                "", // MaDonViMoi
                "", // MaChucVuMoi
                "", // MaCapBacMoi
                "", // MaQuanLyMoi
                "", // LuongCoBanMoi
                "", // LuongBHXHMoi
                "", // SoQuyetDinhRieng
                "", // LyDoVuotDinhBien
                "", // GhiChu
            });
        }

        var headers = new[]
        {
            "MaNV", "HoTen", "PhapNhan", "MaDonViHienTai", "DonViHienTai",
            "MaChucVuHienTai", "ChucVuHienTai", "MaCapBacHienTai", "LuongCoBanHienTai",
            "MaDonViMoi", "MaChucVuMoi", "MaCapBacMoi", "MaQuanLyMoi",
            "LuongCoBanMoi", "LuongBHXHMoi", "SoQuyetDinhRieng", "LyDoVuotDinhBien", "GhiChu"
        };

        // Sheet 2: Danh mục tham chiếu mã Đơn vị - Chức vụ để HR copy chính xác
        var refRows = new List<IReadOnlyList<string?>>();
        var leDict = await _context.LegalEntities.AsNoTracking().ToDictionaryAsync(l => l.Id, l => l.Code, ct);
        foreach (var ps in posDict.Values.Where(x => x.IsActive).OrderBy(x => x.Name))
        {
            unitDict.TryGetValue(ps.OrgUnitId, out var u);
            if (u == null) continue;
            if (request.LegalEntityId.HasValue && u.LegalEntityId != request.LegalEntityId.Value) continue;
            refRows.Add(new string?[]
            {
                leDict.TryGetValue(u.LegalEntityId, out var lec) ? lec : "",
                u.Code,
                u.Name,
                ps.Code,
                ps.Name,
                ps.HeadcountQuota?.ToString() ?? "Không giới hạn",
            });
        }

        var gradeRefRows = gradeDict.Values
            .Where(g => g.IsActive)
            .OrderBy(g => g.Rank)
            .Select(g => (IReadOnlyList<string?>)new string?[] { g.Code, g.Name, g.Rank.ToString() })
            .ToList();

        var bytes = StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("DanhSachBienDong", headers, rows),
            new StudentExcelPackageHelper.ExcelSheetInput("DanhMucDonViChucVu", new[] { "PhapNhan", "MaDonVi", "TenDonVi", "MaChucVu", "TenChucVu", "DinhBien" }, refRows),
            new StudentExcelPackageHelper.ExcelSheetInput("DanhMucCapBac", new[] { "MaCapBac", "TenCapBac", "ThuTu" }, gradeRefRows));

        return Result<byte[]>.Ok(bytes);
    }

    public async Task<Result<ExcelMatrixImportResultDto>> ParseExcelMatrixAsync(
        Stream stream, string fileName, string? payloadJson, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<ExcelMatrixImportResultDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        BulkHrActionPreviewRequest baseRequest;
        try
        {
            baseRequest = string.IsNullOrWhiteSpace(payloadJson)
                ? new BulkHrActionPreviewRequest()
                : JsonSerializer.Deserialize<BulkHrActionPreviewRequest>(payloadJson, Json) ?? new BulkHrActionPreviewRequest();
        }
        catch (JsonException)
        {
            return Result<ExcelMatrixImportResultDto>.Fail("INVALID_PAYLOAD", "Thông tin kèm tệp (payloadJson) không đúng định dạng JSON.");
        }
        return await ParseExcelMatrixAsync(stream, fileName, baseRequest, ct);
    }

    public async Task<Result<ExcelMatrixImportResultDto>> ParseExcelMatrixAsync(
        Stream stream, string fileName, BulkHrActionPreviewRequest baseRequest, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<ExcelMatrixImportResultDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");

        StudentExcelPackageHelper.ParsedTabularData parsed;
        try
        {
            parsed = StudentExcelPackageHelper.ParseFile(stream, fileName, maxRows: BulkHrActionLimits.MaxRows + 1);
        }
        catch (Exception ex)
        {
            return Result<ExcelMatrixImportResultDto>.Fail("EXCEL_PARSE_ERROR", ex.Message);
        }

        if (parsed.Rows.Count == 0)
            return Result<ExcelMatrixImportResultDto>.Fail("EXCEL_EMPTY", "Tệp Excel không có dòng dữ liệu nào.");
        if (parsed.Rows.Count > BulkHrActionLimits.MaxRows)
            return Result<ExcelMatrixImportResultDto>.Fail(BulkHrActionLimits.TooManyRowsCode,
                $"Tệp có hơn {BulkHrActionLimits.MaxRows} dòng — mỗi đợt tối đa {BulkHrActionLimits.MaxRows} người. Hãy tách thành nhiều tệp / nhiều đợt.");

        var employees = await _context.Employees.AsNoTracking().Where(e => !e.IsDeleted)
            .Select(e => new { e.Id, e.EmployeeCode, e.LegalEntityId })
            .ToListAsync(ct);
        var empByCode = employees.GroupBy(e => e.EmployeeCode.Trim().ToUpperInvariant()).ToDictionary(g => g.Key, g => g.First());

        var units = await _context.OrgUnits.AsNoTracking().ToListAsync(ct);
        var positions = await _context.OrgUnitPositions.AsNoTracking().ToListAsync(ct);
        var grades = await _context.Grades.AsNoTracking().ToListAsync(ct);

        var parseErrors = new List<string>();
        var parsedRows = new List<BulkHrActionRowInput>();

        static string Get(Dictionary<string, string> row, params string[] keys)
        {
            foreach (var k in keys)
            {
                var found = row.FirstOrDefault(kv => string.Equals(kv.Key.Trim(), k, StringComparison.OrdinalIgnoreCase)
                                                     || kv.Key.Contains(k, StringComparison.OrdinalIgnoreCase));
                if (!string.IsNullOrWhiteSpace(found.Value)) return found.Value.Trim();
            }
            return string.Empty;
        }

        for (var i = 0; i < parsed.Rows.Count; i++)
        {
            var r = parsed.Rows[i];
            var lineNo = i + 2;
            var empCode = Get(r, "MaNV", "EmployeeCode");
            if (string.IsNullOrWhiteSpace(empCode))
            {
                parseErrors.Add($"Dòng {lineNo}: Thiếu MaNV.");
                continue;
            }
            if (!empByCode.TryGetValue(empCode.ToUpperInvariant(), out var emp))
            {
                parseErrors.Add($"Dòng {lineNo}: Không tìm thấy nhân sự mã '{empCode}'.");
                continue;
            }

            var unitCode = Get(r, "MaDonViMoi", "NewOrgUnitCode");
            var posCode = Get(r, "MaChucVuMoi", "NewPositionCode");
            var gradeCode = Get(r, "MaCapBacMoi", "NewGradeCode");
            var mgrCode = Get(r, "MaQuanLyMoi", "NewManagerCode");
            var baseSalStr = Get(r, "LuongCoBanMoi", "NewBaseSalary");
            var insSalStr = Get(r, "LuongBHXHMoi", "NewInsuranceSalary");
            var decNum = Get(r, "SoQuyetDinhRieng", "DecisionNumber");
            var overQuota = Get(r, "LyDoVuotDinhBien", "OverQuotaReason");
            var notes = Get(r, "GhiChu", "Notes");

            Guid? unitId = null;
            if (!string.IsNullOrWhiteSpace(unitCode))
            {
                var matchedUnit = units.FirstOrDefault(u => u.LegalEntityId == emp.LegalEntityId &&
                    (string.Equals(u.Code, unitCode, StringComparison.OrdinalIgnoreCase) || string.Equals(u.Name, unitCode, StringComparison.OrdinalIgnoreCase)))
                    ?? units.FirstOrDefault(u => string.Equals(u.Code, unitCode, StringComparison.OrdinalIgnoreCase));
                if (matchedUnit == null)
                    parseErrors.Add($"Dòng {lineNo} ({empCode}): Không khớp đơn vị '{unitCode}'.");
                else
                    unitId = matchedUnit.Id;
            }

            Guid? posId = null;
            if (!string.IsNullOrWhiteSpace(posCode))
            {
                var scopedPositions = unitId.HasValue ? positions.Where(p => p.OrgUnitId == unitId.Value) : positions.AsEnumerable();
                var matchedPos = scopedPositions.FirstOrDefault(p => string.Equals(p.Code, posCode, StringComparison.OrdinalIgnoreCase)
                                                                     || string.Equals(p.Name, posCode, StringComparison.OrdinalIgnoreCase));
                if (matchedPos == null)
                    parseErrors.Add($"Dòng {lineNo} ({empCode}): Không khớp chức vụ '{posCode}' trong đơn vị.");
                else
                    posId = matchedPos.Id;
            }

            Guid? gradeId = null;
            if (!string.IsNullOrWhiteSpace(gradeCode))
            {
                Guid? targetScaleId = null;
                if (unitId.HasValue)
                {
                    var u = units.FirstOrDefault(x => x.Id == unitId.Value);
                    if (u != null) targetScaleId = await GradeScaleResolution.ResolveAsync(_context, u, ct);
                }
                var scopedGrades = targetScaleId.HasValue ? grades.Where(g => g.GradeScaleId == targetScaleId.Value) : grades.AsEnumerable();
                var matchedGrade = scopedGrades.FirstOrDefault(g => string.Equals(g.Code, gradeCode, StringComparison.OrdinalIgnoreCase)
                                                                  || string.Equals(g.Name, gradeCode, StringComparison.OrdinalIgnoreCase));
                if (matchedGrade == null)
                    parseErrors.Add($"Dòng {lineNo} ({empCode}): Không khớp cấp bậc '{gradeCode}'.");
                else
                    gradeId = matchedGrade.Id;
            }

            Guid? mgrId = null;
            if (!string.IsNullOrWhiteSpace(mgrCode))
            {
                if (empByCode.TryGetValue(mgrCode.ToUpperInvariant(), out var mgr)) mgrId = mgr.Id;
                else parseErrors.Add($"Dòng {lineNo} ({empCode}): Không tìm thấy quản lý mã '{mgrCode}'.");
            }

            CompensationInput? compInput = null;
            if (decimal.TryParse(baseSalStr.Replace(".", "").Replace(",", ""), NumberStyles.Any, CultureInfo.InvariantCulture, out var parsedSal) && parsedSal > 0)
            {
                decimal? parsedIns = null;
                if (decimal.TryParse(insSalStr.Replace(".", "").Replace(",", ""), NumberStyles.Any, CultureInfo.InvariantCulture, out var ins) && ins > 0)
                    parsedIns = ins;
                compInput = new CompensationInput
                {
                    BaseSalary = parsedSal,
                    InsuranceSalary = parsedIns,
                    InsuranceSalaryReason = parsedIns.HasValue ? "Nhập theo ma trận Excel" : null
                };
            }

            parsedRows.Add(new BulkHrActionRowInput
            {
                EmployeeId = emp.Id,
                DecisionNumber = string.IsNullOrWhiteSpace(decNum) ? null : decNum,
                Notes = string.IsNullOrWhiteSpace(notes) ? null : notes,
                Overrides = new HrActionChanges
                {
                    OrgUnitId = unitId,
                    OrgUnitPositionId = posId,
                    GradeId = gradeId,
                    ReportingManagerEmployeeId = mgrId,
                    OverQuotaReason = string.IsNullOrWhiteSpace(overQuota) ? null : overQuota,
                    Compensation = compInput
                }
            });
        }

        BulkHrActionPreviewResponse? preview = null;
        if (parsedRows.Count > 0 && baseRequest.DecisionTypeId != Guid.Empty)
        {
            var previewReq = new BulkHrActionPreviewRequest
            {
                Title = baseRequest.Title,
                Mode = HrActionBatchModes.ExcelMatrix,
                NumberingMode = baseRequest.NumberingMode,
                CollectiveDecisionNumber = baseRequest.CollectiveDecisionNumber,
                DecisionTypeId = baseRequest.DecisionTypeId,
                EffectiveDate = baseRequest.EffectiveDate == default ? Today : baseRequest.EffectiveDate,
                Notes = baseRequest.Notes,
                Defaults = baseRequest.Defaults ?? new BulkHrActionDefaultChanges(),
                Rows = parsedRows,
            };
            var pvRes = await PreviewAsync(previewReq, ct);
            if (pvRes.Success) preview = pvRes.Data;
        }

        return Result<ExcelMatrixImportResultDto>.Ok(new ExcelMatrixImportResultDto
        {
            ParseErrors = parseErrors,
            ParsedRows = parsedRows,
            Preview = preview
        });
    }

    public async Task<Result<byte[]>> ExportWorkHistoryExcelAsync(WorkHistoryQuery query, CancellationToken ct = default)
    {
        query.Page = 1;
        query.PageSize = 200;
        var res = await GetWorkHistoryPagedAsync(query, ct);
        if (!res.Success) return Result<byte[]>.Fail(res.ErrorCode!, res.Message!);

        var headers = new[]
        {
            "MaNV", "HoTen", "PhapNhan", "DonVi", "ChucVu", "CapBac", "QuanLyTrucTiep",
            "LoaiPhanCong", "HieuLucTu", "HieuLucDen", "SoQuyetDinh", "TrangThaiHieuLuc", "TomTatBienDong", "MaDotHangLoat"
        };

        var rows = res.Data!.Items.Select(x => (IReadOnlyList<string?>)new string?[]
        {
            x.EmployeeCode,
            x.EmployeeName,
            x.LegalEntityName,
            x.OrgUnitName,
            x.PositionTitle,
            x.GradeName,
            x.ReportingManagerName,
            x.IsPrimary ? "Chính" : "Kiêm nhiệm",
            x.EffectiveFrom.ToString("dd/MM/yyyy"),
            x.EffectiveTo?.ToString("dd/MM/yyyy") ?? "Hiện tại",
            x.DecisionNumber ?? "",
            x.ValidityStatus == "Active" ? "Đang giữ" : x.ValidityStatus == "Upcoming" ? "Sắp áp dụng" : "Đã kết thúc",
            x.HrActionSummary ?? x.ChangeReason ?? "",
            x.BatchCode ?? ""
        }).ToList();

        var bytes = StudentExcelPackageHelper.BuildXlsx(new StudentExcelPackageHelper.ExcelSheetInput("QuaTrinhCongTac", headers, rows));
        return Result<byte[]>.Ok(bytes);
    }

    // =====================================================================================
    // Lõi mô phỏng Preview dùng chung (tái sử dụng CheckCreateGates + BuildPlan + cộng dồn định biên)
    // =====================================================================================

    private sealed record EvaluatedRow(BulkHrActionRowInput Row, BulkHrActionPreviewItemDto Preview);

    private sealed class BatchEvalResult
    {
        public BulkHrActionPreviewResponse Response { get; init; } = new();
        public List<EvaluatedRow> Items { get; init; } = new();
    }

    private async Task<BatchEvalResult> EvaluateBatchInternalAsync(
        BulkHrActionPreviewRequest request, DecisionType type, bool allocateCollectiveAutoNumber, CancellationToken ct)
    {
        var date = (request.EffectiveDate == default ? Today : request.EffectiveDate).Date;
        // Cờ UI tổng (hiển thị cột lương); từng dòng vẫn xét quyền xem lương tại pháp nhân của nhân sự.
        var canViewCompAny = await _engine.HasAnyScopeInternalAsync(HrActionService.CompensationViewPermission, ct);
        var compByLe = new Dictionary<Guid, bool>();
        var evaluated = new List<EvaluatedRow>();

        var employees = await _context.Employees.AsNoTracking().ToListAsync(ct);
        var empMap = employees.ToDictionary(e => e.Id);
        var leMap = await _context.LegalEntities.AsNoTracking().ToDictionaryAsync(l => l.Id, ct);
        var unitMap = await _context.OrgUnits.AsNoTracking().ToDictionaryAsync(u => u.Id, ct);
        var posMap = await _context.OrgUnitPositions.AsNoTracking().ToDictionaryAsync(p => p.Id, ct);
        var grades = await _context.Grades.AsNoTracking().Where(g => g.IsActive).OrderBy(g => g.Rank).ToListAsync(ct);
        var gradesByScale = grades.GroupBy(g => g.GradeScaleId).ToDictionary(g => g.Key, g => g.ToList());

        var targetQuotaTrack = new Dictionary<Guid, int>(); // PositionId -> incoming count trong batch
        var sourceOrgOutgoing = new Dictionary<Guid, int>();
        var targetOrgIncoming = new Dictionary<Guid, int>();
        var planned = new List<PlannedRow>();

        // Dữ liệu cho kiểm tra bổ sung (spec P0 §2) — nạp theo lô, không N+1.
        var rowEmpIds = request.Rows.Where(r => !r.Excluded).Select(r => r.EmployeeId).Distinct().ToList();
        var guard = await LoadGuardDataAsync(rowEmpIds, date, ct);

        var isCollectiveMode = string.Equals(request.NumberingMode, HrActionBatchNumberingModes.Collective, StringComparison.OrdinalIgnoreCase);
        var seenManualNumbers = new HashSet<(Guid LegalEntityId, string Number)>();
        var collectiveNumberPreview = request.CollectiveDecisionNumber?.Trim();
        string? collectiveError = null;
        if (isCollectiveMode && !string.IsNullOrWhiteSpace(collectiveNumberPreview))
        {
            var conflictIndividual = await _context.HrActions.AsNoTracking().AnyAsync(a =>
                a.DecisionNumber == collectiveNumberPreview && (a.Status == HrActionStatuses.Submitted || a.Status == HrActionStatuses.Applied), ct);
            var conflictBatch = await _context.HrActionBatches.AsNoTracking().AnyAsync(b =>
                b.CollectiveDecisionNumber == collectiveNumberPreview && b.Status != HrActionBatchStatuses.Cancelled, ct);
            if (conflictIndividual || conflictBatch)
                collectiveError = $"Số quyết định tập thể '{collectiveNumberPreview}' đã tồn tại trên hệ thống.";
        }

        string decisionMode = type.DecisionNumberMode;
        string approvalMode = type.ApprovalMode;

        decimal totalCurPayroll = 0m;
        decimal totalProjPayroll = 0m;

        foreach (var rowInput in request.Rows)
        {
            if (!empMap.TryGetValue(rowInput.EmployeeId, out var emp))
            {
                evaluated.Add(new EvaluatedRow(rowInput, new BulkHrActionPreviewItemDto
                {
                    EmployeeId = rowInput.EmployeeId,
                    Severity = rowInput.Excluded ? "Excluded" : "Blocked",
                    Excluded = rowInput.Excluded,
                    BlockingCode = "NOT_FOUND",
                    BlockingMessage = "Không tìm thấy nhân sự."
                }));
                continue;
            }

            var personName = await _engine.PersonNameInternalAsync(emp.PartyId, emp.EmployeeCode, ct);
            leMap.TryGetValue(emp.LegalEntityId, out var le);

            if (rowInput.Excluded)
            {
                evaluated.Add(new EvaluatedRow(rowInput, new BulkHrActionPreviewItemDto
                {
                    EmployeeId = emp.Id,
                    EmployeeCode = emp.EmployeeCode,
                    EmployeeName = personName,
                    LegalEntityId = emp.LegalEntityId,
                    LegalEntityName = le?.Name ?? "",
                    Excluded = true,
                    Severity = "Excluded"
                }));
                continue;
            }

            var employment = await _engine.ResolveEmploymentInternalAsync(emp.Id, rowInput.EmploymentId, tracked: false, ct);
            if (employment == null)
            {
                evaluated.Add(new EvaluatedRow(rowInput, new BulkHrActionPreviewItemDto
                {
                    EmployeeId = emp.Id,
                    EmployeeCode = emp.EmployeeCode,
                    EmployeeName = personName,
                    LegalEntityId = emp.LegalEntityId,
                    LegalEntityName = le?.Name ?? "",
                    Severity = "Blocked",
                    BlockingCode = "NO_ACTIVE_EMPLOYMENT",
                    BlockingMessage = "Nhân sự không còn quan hệ lao động hiệu lực."
                }));
                continue;
            }

            var config = await _engine.EffectiveConfigInternalAsync(type, employment.LegalEntityId, ct);
            decisionMode = config.DecisionNumberMode;
            approvalMode = config.ApprovalMode;

            if (isCollectiveMode && config.DecisionNumberMode == DecisionNumberModes.Required && string.IsNullOrWhiteSpace(collectiveNumberPreview))
            {
                collectiveError ??= "Loại quyết định này bắt buộc nhập Số quyết định tập thể.";
            }

            var manualNumForRow = isCollectiveMode
                ? (config.DecisionNumberMode == DecisionNumberModes.Hidden ? null : collectiveNumberPreview)
                : (config.DecisionNumberMode is DecisionNumberModes.Hidden or DecisionNumberModes.Auto ? null : rowInput.DecisionNumber?.Trim());

            var before = await _engine.SnapshotInternalAsync(employment, date, ct);
            var changes = BuildRowChanges(request, rowInput, before);

            if (!compByLe.TryGetValue(employment.LegalEntityId, out var canViewComp))
                compByLe[employment.LegalEntityId] = canViewComp =
                    await _engine.CanAtInternalAsync(HrActionService.CompensationViewPermission, employment.LegalEntityId, ct);

            // Resolve available grades for target OrgUnit
            var targetUnitId = changes.OrgUnitId ?? before.OrgUnitId;
            var availableGrades = new List<GradeChoiceDto>();
            if (targetUnitId.HasValue && unitMap.TryGetValue(targetUnitId.Value, out var targetUnit))
            {
                var scaleId = await GradeScaleResolution.ResolveAsync(_context, targetUnit, ct);
                if (scaleId.HasValue && gradesByScale.TryGetValue(scaleId.Value, out var list))
                {
                    availableGrades = list.Select(g => new GradeChoiceDto { Id = g.Id, Code = g.Code, Name = g.Name, Rank = g.Rank }).ToList();
                }
            }

            var itemDto = new BulkHrActionPreviewItemDto
            {
                EmployeeId = emp.Id,
                EmployeeCode = emp.EmployeeCode,
                EmployeeName = personName,
                LegalEntityId = employment.LegalEntityId,
                LegalEntityName = le?.Name ?? "",
                EmploymentId = employment.Id,
                Before = canViewComp ? before : StripSnap(before),
                After = canViewComp ? before : StripSnap(before),
                EffectiveChanges = changes,
                AvailableGrades = availableGrades,
                ResolvedDecisionNumber = isCollectiveMode
                    ? (config.DecisionNumberMode == DecisionNumberModes.Hidden
                        ? null
                        : (config.DecisionNumberMode == DecisionNumberModes.Auto ? "QĐ tập thể (tự sinh)" : (collectiveNumberPreview ?? "QĐ tập thể (tự sinh)")))
                    : (manualNumForRow ?? (config.DecisionNumberMode == DecisionNumberModes.Auto ? "Tự sinh riêng" : null)),
                CurrentBaseSalary = canViewComp ? before.BaseSalary : null,
                ProjectedBaseSalary = canViewComp ? (changes.Compensation?.BaseSalary ?? before.BaseSalary) : null,
            };

            if (!await _engine.CanAtInternalAsync(HrActionService.CreatePermission, employment.LegalEntityId, ct))
            {
                itemDto.Severity = "Blocked";
                itemDto.BlockingCode = "FORBIDDEN";
                itemDto.BlockingMessage = $"Bạn không có quyền lập quyết định tại {le?.Name ?? "pháp nhân này"}.";
                evaluated.Add(new EvaluatedRow(rowInput, itemDto));
                continue;
            }

            // Kịch bản (spec §1) + kiểm tra bổ sung (spec §2) — chặn trước khi chạy engine đơn lẻ để trả mã cụ thể.
            var violation = BulkScenarioCatalog.Validate(type.SystemAction, changes, config.LegalDocumentMode)
                            ?? CheckRowGuards(employment, changes, before, date, guard, unitMap, posMap);
            if (violation != null)
            {
                itemDto.Severity = "Blocked";
                itemDto.BlockingCode = violation.Code;
                itemDto.BlockingMessage = violation.Message;
                evaluated.Add(new EvaluatedRow(rowInput, itemDto));
                continue;
            }

            if (!isCollectiveMode)
            {
                var numGate = await _engine.CheckDecisionNumberInternalAsync(config, manualNumForRow, employment.LegalEntityId, null, null, ct);
                if (numGate != null)
                {
                    itemDto.Severity = "Blocked";
                    itemDto.BlockingCode = numGate.ErrorCode;
                    itemDto.BlockingMessage = numGate.Message;
                    evaluated.Add(new EvaluatedRow(rowInput, itemDto));
                    continue;
                }
                if (!string.IsNullOrWhiteSpace(manualNumForRow)
                    && !seenManualNumbers.Add((employment.LegalEntityId, manualNumForRow.ToUpperInvariant())))
                {
                    itemDto.Severity = "Blocked";
                    itemDto.BlockingCode = "DUPLICATE_DECISION_NUMBER";
                    itemDto.BlockingMessage = $"Số quyết định '{manualNumForRow}' bị trùng với một nhân sự khác trong đợt.";
                    evaluated.Add(new EvaluatedRow(rowInput, itemDto));
                    continue;
                }
            }

            var checkReq = new CreateHrActionRequest
            {
                DecisionTypeId = type.Id,
                EmploymentId = employment.Id,
                EffectiveDate = date,
                DecisionNumber = itemDto.ResolvedDecisionNumber,
                Changes = changes
            };

            var gate = await _engine.CheckCreateGatesInternalAsync(employment, type, checkReq, isCorrection: false, ct);
            if (gate != null)
            {
                itemDto.Severity = "Blocked";
                itemDto.BlockingCode = gate.ErrorCode;
                itemDto.BlockingMessage = gate.Message;
                evaluated.Add(new EvaluatedRow(rowInput, itemDto));
                continue;
            }

            var plan = await _engine.BuildPlanInternalAsync(employment, emp, type, config, date, changes, ct);
            if (!plan.Success)
            {
                if (plan.ErrorCode is "GRADE_NOT_IN_SCALE" or "GRADE_OUT_OF_RANGE")
                    itemDto.NeedsGradeSelection = true;
                if (plan.ErrorCode == "HEADCOUNT_REASON_REQUIRED")
                    itemDto.NeedsOverQuotaReason = true;

                itemDto.Severity = "Blocked";
                itemDto.BlockingCode = plan.ErrorCode;
                itemDto.BlockingMessage = plan.Message;
                evaluated.Add(new EvaluatedRow(rowInput, itemDto));
                continue;
            }

            var p = plan.Data!;
            itemDto.Summary = p.Summary;
            itemDto.After = canViewComp ? p.After : StripSnap(p.After);
            foreach (var w in p.Warnings) AddWarning(itemDto, BulkWarningCodes.Other, w);
            AddRowWarnings(itemDto, employment, p, before, date, guard);
            itemDto.Severity = itemDto.Warnings.Count > 0 ? "Warning" : "Ready";

            if (canViewComp)
            {
                var curSal = before.BaseSalary ?? 0m;
                var projSal = p.After.BaseSalary ?? curSal;
                itemDto.CurrentBaseSalary = before.BaseSalary;
                itemDto.ProjectedBaseSalary = p.After.BaseSalary ?? before.BaseSalary;
                itemDto.SalaryDelta = projSal - curSal;
            }

            var evaluatedRow = new EvaluatedRow(rowInput, itemDto);
            evaluated.Add(evaluatedRow);
            planned.Add(new PlannedRow(evaluatedRow, emp.Id, before, p.NewAssignment, p.After.ManagerEmployeeId, canViewComp,
                before.BaseSalary ?? 0m, p.After.BaseSalary ?? before.BaseSalary ?? 0m));
        }

        // Vòng báo cáo: tính cả các thay đổi quản lý khác trong cùng đợt (spec §2 REPORTING_CYCLE).
        await ApplyReportingCycleCheckAsync(planned, date, ct);

        foreach (var pr in planned.Where(x => x.Row.Preview.Severity != "Blocked"))
        {
            if (pr.CanViewComp)
            {
                totalCurPayroll += pr.CurrentSalary;
                totalProjPayroll += pr.ProjectedSalary;
            }

            // Theo dõi định biên & dịch chuyển đơn vị trong đợt
            if (pr.NewAssignment is { IsPrimary: true, OrgUnitPositionId: not null } na)
            {
                if (na.OrgUnitPositionId.Value != pr.Before.OrgUnitPositionId)
                {
                    targetQuotaTrack[na.OrgUnitPositionId.Value] = targetQuotaTrack.GetValueOrDefault(na.OrgUnitPositionId.Value) + 1;
                }
                if (pr.Before.OrgUnitId.HasValue && na.OrgUnitId.HasValue && pr.Before.OrgUnitId.Value != na.OrgUnitId.Value)
                {
                    sourceOrgOutgoing[pr.Before.OrgUnitId.Value] = sourceOrgOutgoing.GetValueOrDefault(pr.Before.OrgUnitId.Value) + 1;
                    targetOrgIncoming[na.OrgUnitId.Value] = targetOrgIncoming.GetValueOrDefault(na.OrgUnitId.Value) + 1;
                }
            }
        }

        // Cộng dồn kiểm tra định biên toàn lô cho các vị trí nhận >= 1 người
        var quotaImpacts = new List<BulkQuotaImpactDto>();
        foreach (var (posId, incomingCount) in targetQuotaTrack)
        {
            if (!posMap.TryGetValue(posId, out var pos)) continue;
            var holders = await _context.WorkAssignments.AsNoTracking()
                .Where(w => w.OrgUnitPositionId == posId && w.IsPrimary && w.EffectiveFrom <= date && (w.EffectiveTo == null || w.EffectiveTo >= date))
                .Select(w => w.EmployeeId).Distinct().CountAsync(ct);

            var unitName = unitMap.TryGetValue(pos.OrgUnitId, out var u) ? u.Name : "";
            var impact = new BulkQuotaImpactDto
            {
                OrgUnitId = pos.OrgUnitId,
                OrgUnitName = unitName,
                PositionId = posId,
                PositionName = pos.Name,
                CurrentHolders = holders,
                IncomingCount = incomingCount,
                HeadcountQuota = pos.HeadcountQuota
            };
            quotaImpacts.Add(impact);

            if (impact.ExceedsQuota)
            {
                foreach (var row in evaluated.Where(x => x.Preview.Severity != "Blocked" && x.Preview.Severity != "Excluded"
                    && x.Preview.After.OrgUnitPositionId == posId && x.Preview.Before.OrgUnitPositionId != posId))
                {
                    if (string.IsNullOrWhiteSpace(row.Preview.EffectiveChanges.OverQuotaReason))
                    {
                        row.Preview.NeedsOverQuotaReason = true;
                        row.Preview.Severity = "Blocked";
                        row.Preview.BlockingCode = "HEADCOUNT_REASON_REQUIRED";
                        row.Preview.BlockingMessage = $"Tổng đợt vượt định biên '{pos.Name}' ({impact.ProjectedHolders}/{pos.HeadcountQuota}). Hãy nhập lý do vượt định biên.";
                    }
                    else
                    {
                        AddWarning(row.Preview, BulkWarningCodes.HeadcountOverQuota, $"Vượt định biên '{pos.Name}' sau đợt ({impact.ProjectedHolders}/{pos.HeadcountQuota}).");
                        if (row.Preview.Severity == "Ready") row.Preview.Severity = "Warning";
                    }
                }
            }
        }

        // Tổng hợp biến động quân số từng đơn vị cho chế độ Tái cơ cấu
        var orgUnitDeltas = new List<BulkOrgUnitDeltaDto>();
        var impactedUnitIds = sourceOrgOutgoing.Keys.Union(targetOrgIncoming.Keys).Distinct().ToList();
        if (impactedUnitIds.Count > 0)
        {
            var currentCounts = await _context.WorkAssignments.AsNoTracking()
                .Where(w => w.OrgUnitId.HasValue && impactedUnitIds.Contains(w.OrgUnitId.Value)
                            && w.IsPrimary && w.EffectiveFrom <= date && (w.EffectiveTo == null || w.EffectiveTo >= date))
                .GroupBy(w => w.OrgUnitId!.Value)
                .Select(g => new { OrgUnitId = g.Key, Count = g.Select(x => x.EmployeeId).Distinct().Count() })
                .ToDictionaryAsync(x => x.OrgUnitId, x => x.Count, ct);

            foreach (var uid in impactedUnitIds)
            {
                orgUnitDeltas.Add(new BulkOrgUnitDeltaDto
                {
                    OrgUnitId = uid,
                    OrgUnitName = unitMap.TryGetValue(uid, out var u) ? u.Name : "",
                    CurrentActiveCount = currentCounts.GetValueOrDefault(uid),
                    OutgoingCount = sourceOrgOutgoing.GetValueOrDefault(uid),
                    IncomingCount = targetOrgIncoming.GetValueOrDefault(uid),
                });
            }
        }

        var response = new BulkHrActionPreviewResponse
        {
            SystemAction = type.SystemAction,
            DecisionTypeName = type.Name,
            ApprovalMode = approvalMode,
            DecisionNumberMode = decisionMode,
            CanViewCompensation = canViewCompAny,
            TotalCount = evaluated.Count,
            ReadyCount = evaluated.Count(x => x.Preview.Severity == "Ready"),
            WarningCount = evaluated.Count(x => x.Preview.Severity == "Warning"),
            BlockedCount = evaluated.Count(x => x.Preview.Severity == "Blocked"),
            ExcludedCount = evaluated.Count(x => x.Preview.Severity == "Excluded"),
            CollectiveDecisionError = collectiveError,
            CurrentMonthlyPayroll = totalCurPayroll,
            ProjectedMonthlyPayroll = totalProjPayroll,
            QuotaImpacts = quotaImpacts,
            OrgUnitDeltas = orgUnitDeltas,
            Items = evaluated.Select(x => x.Preview).ToList()
        };

        return new BatchEvalResult { Response = response, Items = evaluated };
    }

    // =====================================================================================
    // Kiểm tra bổ sung P0 (docs/hrm/HRM_BULK_ACTION_P0_SPEC.md §2)
    // =====================================================================================

    private sealed record PlannedRow(EvaluatedRow Row, Guid EmployeeId, WorkSnapshot Before, HrActionService.NewAssignment? NewAssignment,
        Guid? ManagerAfter, bool CanViewComp, decimal CurrentSalary, decimal ProjectedSalary);

    private sealed record OffboardingInfo(string CaseNumber, string Status, DateTime LastDay);

    private sealed class GuardData
    {
        /// <summary>EmploymentId → hồ sơ nghỉ việc chưa đóng / hủy có ngày làm việc cuối sớm nhất.</summary>
        public Dictionary<Guid, OffboardingInfo> Offboarding { get; init; } = new();
        /// <summary>EmploymentId → ngày hiệu lực xa nhất của biến động đã áp dụng / phân công chính bắt đầu SAU ngày hiệu lực đợt.</summary>
        public Dictionary<Guid, DateTime> FutureChange { get; init; } = new();
    }

    // List (không phải mảng): tránh EF dịch nhầm sang MemoryExtensions.Contains(ReadOnlySpan) trên C# 14.
    private static readonly List<string> OffboardingNotClosed =
        OffboardingStatuses.Open.Append(OffboardingStatuses.Left).ToList();

    private async Task<GuardData> LoadGuardDataAsync(List<Guid> employeeIds, DateTime date, CancellationToken ct)
    {
        if (employeeIds.Count == 0) return new GuardData();

        var cases = await _context.OffboardingCases.AsNoTracking()
            .Where(o => employeeIds.Contains(o.EmployeeId) && OffboardingNotClosed.Contains(o.Status))
            .Select(o => new { o.EmploymentId, o.CaseNumber, o.Status, o.ApprovedLastDay, o.RequestedLastDay })
            .ToListAsync(ct);
        var offboarding = cases
            .Select(c => (c.EmploymentId, Info: new OffboardingInfo(c.CaseNumber, c.Status, (c.ApprovedLastDay ?? c.RequestedLastDay).Date)))
            .GroupBy(x => x.EmploymentId)
            .ToDictionary(g => g.Key, g => g.OrderBy(x => x.Info.LastDay).First().Info);

        var futureActions = await _context.HrActions.AsNoTracking()
            .Where(a => employeeIds.Contains(a.EmployeeId) && a.Status == HrActionStatuses.Applied && a.EffectiveDate > date)
            .Select(a => new { a.EmploymentId, a.EffectiveDate })
            .ToListAsync(ct);
        var futureAssignments = await _context.WorkAssignments.AsNoTracking()
            .Where(w => employeeIds.Contains(w.EmployeeId) && w.IsPrimary && w.EffectiveFrom > date)
            .Select(w => new { w.EmploymentId, EffectiveDate = w.EffectiveFrom })
            .ToListAsync(ct);
        var future = futureActions.Concat(futureAssignments)
            .GroupBy(x => x.EmploymentId)
            .ToDictionary(g => g.Key, g => g.Max(x => x.EffectiveDate).Date);

        return new GuardData { Offboarding = offboarding, FutureChange = future };
    }

    /// <summary>Kiểm tra chặn trước engine: nghỉ việc, đơn vị / chức vụ đích, ghi chèn lịch sử. Chỉ dùng dữ liệu đã nạp sẵn.</summary>
    private static BulkScenarioViolation? CheckRowGuards(Employment employment, HrActionChanges changes, WorkSnapshot before, DateTime date,
        GuardData guard, IReadOnlyDictionary<Guid, OrgUnit> unitMap, IReadOnlyDictionary<Guid, OrgUnitPosition> posMap)
    {
        if (guard.Offboarding.TryGetValue(employment.Id, out var off) && off.LastDay <= date)
            return new BulkScenarioViolation(BulkBlockingCodes.OffboardingInProgress,
                $"Nhân sự có hồ sơ nghỉ việc {off.CaseNumber} (làm việc đến hết {off.LastDay:dd/MM/yyyy}) — không lập biến động có hiệu lực từ {date:dd/MM/yyyy}.");

        if (changes.OrgUnitId.HasValue && unitMap.TryGetValue(changes.OrgUnitId.Value, out var unit))
        {
            if (unit.LegalEntityId != employment.LegalEntityId)
                return new BulkScenarioViolation(BulkBlockingCodes.TargetOrgUnitOtherLegalEntity,
                    $"Đơn vị \"{unit.Name}\" thuộc pháp nhân khác với quan hệ lao động của nhân sự — chuyển pháp nhân cần chấm dứt và ký HĐ mới.");
            var day = DateOnly.FromDateTime(date);
            if (!string.Equals(unit.Status, "Active", StringComparison.OrdinalIgnoreCase)
                || unit.EffectiveFrom > day || (unit.EffectiveTo.HasValue && unit.EffectiveTo.Value < day))
                return new BulkScenarioViolation(BulkBlockingCodes.TargetOrgUnitInactive,
                    $"Đơn vị \"{unit.Name}\" ngừng hoạt động hoặc chưa có hiệu lực tại ngày {date:dd/MM/yyyy}.");
        }

        if (changes.OrgUnitPositionId.HasValue && posMap.TryGetValue(changes.OrgUnitPositionId.Value, out var pos))
        {
            var targetUnitId = changes.OrgUnitId ?? before.OrgUnitId;
            if (targetUnitId.HasValue && pos.OrgUnitId != targetUnitId.Value)
            {
                var unitName = unitMap.TryGetValue(targetUnitId.Value, out var tu) ? tu.Name : "đơn vị đích";
                return new BulkScenarioViolation(BulkBlockingCodes.PositionNotInOrgUnit,
                    $"Chức vụ \"{pos.Name}\" không thuộc đơn vị \"{unitName}\".");
            }
        }

        if (guard.FutureChange.TryGetValue(employment.Id, out var future))
            return new BulkScenarioViolation(BulkBlockingCodes.FutureActionConflict,
                $"Nhân sự đã có biến động hiệu lực từ {future:dd/MM/yyyy} (sau ngày hiệu lực đợt {date:dd/MM/yyyy}) — không ghi chèn vào giữa lịch sử; hãy chọn ngày hiệu lực sau ngày đó hoặc dùng \"Đính chính\".");
        return null;
    }

    private static void AddWarning(BulkHrActionPreviewItemDto item, string code, string message)
    {
        // Giữ WarningCodes song song chỉ số với Warnings.
        while (item.WarningCodes.Count < item.Warnings.Count) item.WarningCodes.Add(BulkWarningCodes.Other);
        item.Warnings.Add(message);
        item.WarningCodes.Add(code);
    }

    private static void AddRowWarnings(BulkHrActionPreviewItemDto item, Employment employment, HrActionService.Plan p, WorkSnapshot before,
        DateTime date, GuardData guard)
    {
        if (guard.Offboarding.TryGetValue(employment.Id, out var off) && off.LastDay > date)
            AddWarning(item, BulkWarningCodes.OffboardingPending,
                $"Nhân sự đang có hồ sơ nghỉ việc {off.CaseNumber} (làm việc đến hết {off.LastDay:dd/MM/yyyy}) — biến động chỉ còn tác dụng đến ngày nghỉ.");

        var salaryChanged = p.NewCompensation != null;
        var titleChanged = p.After.JobId != before.JobId || p.After.OrgUnitPositionId != before.OrgUnitPositionId;
        var workplaceChanged = p.After.BranchId != before.BranchId;
        if ((salaryChanged || titleChanged || workplaceChanged) && p.AmendContract == null && p.NewContract == null)
        {
            var what = new List<string>();
            if (salaryChanged) what.Add("lương");
            if (titleChanged) what.Add("chức danh");
            if (workplaceChanged) what.Add("nơi làm việc");
            AddWarning(item, BulkWarningCodes.ContractAmendmentRecommended,
                $"Đổi {string.Join(", ", what)} mà không kèm phụ lục hợp đồng — nên lập phụ lục (chờ pháp chế xác nhận).");
        }

        if (p.NewCompensation != null && before.BaseSalary.HasValue && p.After.BaseSalary.HasValue
            && p.After.BaseSalary.Value < before.BaseSalary.Value)
            AddWarning(item, BulkWarningCodes.SalaryDecreaseConsent,
                "Lương mới thấp hơn lương hiện tại — cần thỏa thuận bằng văn bản của người lao động (chờ pháp chế xác nhận).");
    }

    /// <summary>
    /// Chặn dòng có quản lý mới tạo vòng báo cáo. Đồ thị = quản lý trực tiếp hiện hành tại ngày hiệu lực,
    /// ghi đè bằng quản lý sau thay đổi của MỌI dòng hợp lệ trong đợt. Nạp đồ thị một lần (không N+1).
    /// </summary>
    private async Task ApplyReportingCycleCheckAsync(List<PlannedRow> planned, DateTime date, CancellationToken ct)
    {
        var changing = planned.Where(x => x.NewAssignment is { IsPrimary: true } && x.ManagerAfter.HasValue
                                           && x.ManagerAfter != x.Before.ManagerEmployeeId).ToList();
        if (changing.Count == 0) return;

        var current = await _context.WorkAssignments.AsNoTracking()
            .Where(w => w.IsPrimary && w.ReportingManagerEmployeeId != null && w.EffectiveFrom <= date && (w.EffectiveTo == null || w.EffectiveTo >= date))
            .Select(w => new { w.EmployeeId, w.EffectiveFrom, ManagerId = w.ReportingManagerEmployeeId!.Value })
            .ToListAsync(ct);
        var graph = current.GroupBy(x => x.EmployeeId)
            .ToDictionary(g => g.Key, g => (Guid?)g.OrderByDescending(x => x.EffectiveFrom).First().ManagerId);
        foreach (var pr in planned.Where(x => x.NewAssignment is { IsPrimary: true }))
            graph[pr.EmployeeId] = pr.ManagerAfter;

        foreach (var pr in changing)
        {
            if (!BulkReportingGraph.CreatesCycle(pr.EmployeeId, pr.ManagerAfter!.Value, graph)) continue;
            pr.Row.Preview.Severity = "Blocked";
            pr.Row.Preview.BlockingCode = BulkBlockingCodes.ReportingCycle;
            pr.Row.Preview.BlockingMessage = "Quản lý trực tiếp mới tạo vòng báo cáo (tính cả các thay đổi quản lý khác trong đợt).";
        }
    }

    private static Result? CheckRowLimit(IEnumerable<BulkHrActionRowInput>? rows)
    {
        var active = rows?.Count(r => !r.Excluded) ?? 0;
        return active > BulkHrActionLimits.MaxRows
            ? Result.Fail(BulkHrActionLimits.TooManyRowsCode,
                $"Đợt có {active} nhân sự — tối đa {BulkHrActionLimits.MaxRows} người/đợt. Hãy loại bớt hoặc tách thành nhiều đợt.")
            : null;
    }

    /// <summary>
    /// CanApprove của dòng danh sách đợt: lô một pháp nhân → hrm.action.approve tại ĐÚNG pháp nhân đó (PermissionResolver);
    /// lô đa pháp nhân → giá trị SP (migration 0086 tính theo pháp nhân từng quyết định). Luôn chặn tự duyệt và lô không còn chờ duyệt.
    /// </summary>
    private async Task ResolveBatchCanApproveAsync(HrActionBatchListItemDto row, Dictionary<Guid, bool> cache, CancellationToken ct)
    {
        if (row.PendingCount <= 0 || row.CreatedByUserId == UserId)
        {
            row.CanApprove = false;
            return;
        }
        if (row.LegalEntityId.HasValue)
        {
            if (!cache.TryGetValue(row.LegalEntityId.Value, out var can))
                cache[row.LegalEntityId.Value] = can = await _engine.CanAtInternalAsync(HrActionService.ApprovePermission, row.LegalEntityId.Value, ct);
            row.CanApprove = can;
        }
    }

    private static HrActionChanges BuildRowChanges(BulkHrActionPreviewRequest request, BulkHrActionRowInput row, WorkSnapshot before)
    {
        var def = request.Defaults ?? new BulkHrActionDefaultChanges();
        var ov = row.Overrides ?? new HrActionChanges();

        var changes = new HrActionChanges
        {
            OrgUnitId = ov.OrgUnitId ?? def.OrgUnitId,
            OrgUnitPositionId = ov.OrgUnitPositionId ?? def.OrgUnitPositionId,
            JobId = ov.JobId ?? def.JobId,
            GradeId = ov.GradeId ?? def.GradeId,
            BranchId = ov.BranchId ?? def.BranchId,
            ReportingManagerEmployeeId = ov.ReportingManagerEmployeeId ?? def.ReportingManagerEmployeeId,
            OverQuotaReason = !string.IsNullOrWhiteSpace(ov.OverQuotaReason) ? ov.OverQuotaReason : def.OverQuotaReason,
            EndAssignmentId = ov.EndAssignmentId,
            IncludeAmendment = ov.IncludeAmendment || def.IncludeAmendment,
            Contract = ov.Contract ?? (def.Contract != null
                ? new NewContractInput
                {
                    ContractNumber = "",
                    ContractType = def.Contract.ContractType,
                    SignDate = def.Contract.SignDate,
                    EffectiveTo = def.Contract.EffectiveTo,
                    IsSigned = def.Contract.IsSigned
                }
                : null),
            Amendment = ov.Amendment,
        };

        if (ov.Compensation != null)
        {
            changes.Compensation = ov.Compensation;
            if (changes.Compensation.Allowances.Count == 0 && before.Allowances is { Count: > 0 })
            {
                changes.Compensation.Allowances = before.Allowances.Select(a => new AllowanceInput
                {
                    PayComponentTypeId = a.PayComponentTypeId,
                    Name = a.Name,
                    Amount = a.Amount,
                    Percent = a.Percent
                }).ToList();
            }
        }
        else if (def.CompensationFormula != null && def.CompensationFormula.Mode != "KeepCurrent")
        {
            var curBase = before.BaseSalary ?? 0m;
            var newBase = def.CompensationFormula.Mode switch
            {
                "FixedAmount" => def.CompensationFormula.Value,
                "DeltaAmount" => Math.Max(0m, curBase + def.CompensationFormula.Value),
                "PercentIncrease" => Math.Round(curBase * (1m + def.CompensationFormula.Value / 100m), 0, MidpointRounding.AwayFromZero),
                _ => curBase
            };

            if (newBase > 0)
            {
                changes.Compensation = new CompensationInput
                {
                    BaseSalary = newBase,
                    Currency = "VND",
                    InsuranceSalary = def.CompensationFormula.InsuranceSalary,
                    InsuranceSalaryReason = def.CompensationFormula.InsuranceSalaryReason,
                    Allowances = (before.Allowances ?? new List<AllowanceInput>()).Select(a => new AllowanceInput
                    {
                        PayComponentTypeId = a.PayComponentTypeId,
                        Name = a.Name,
                        Amount = a.Amount,
                        Percent = a.Percent
                    }).ToList()
                };
            }
        }

        return changes;
    }

    private static WorkSnapshot StripSnap(WorkSnapshot s) => new()
    {
        AssignmentId = s.AssignmentId,
        AssignmentFrom = s.AssignmentFrom,
        OrgUnitId = s.OrgUnitId,
        OrgUnitName = s.OrgUnitName,
        OrgUnitPositionId = s.OrgUnitPositionId,
        PositionName = s.PositionName,
        JobId = s.JobId,
        JobName = s.JobName,
        GradeId = s.GradeId,
        GradeName = s.GradeName,
        BranchId = s.BranchId,
        BranchName = s.BranchName,
        ManagerEmployeeId = s.ManagerEmployeeId,
        ManagerName = s.ManagerName,
        EmploymentStatus = s.EmploymentStatus,
        ContractId = s.ContractId,
        ContractNumber = s.ContractNumber,
        ContractType = s.ContractType,
        ContractFrom = s.ContractFrom,
        ContractTo = s.ContractTo,
    };

    private async Task<string> GenerateBatchCodeAsync(CancellationToken ct)
    {
        var prefix = $"LD-{Today:yyyyMMdd}-";
        var countToday = await _context.HrActionBatches.AsNoTracking()
            .CountAsync(b => b.BatchCode.StartsWith(prefix), ct);
        for (var i = countToday + 1; i < countToday + 500; i++)
        {
            var candidate = $"{prefix}{i:000}";
            if (!await _context.HrActionBatches.AsNoTracking().AnyAsync(b => b.BatchCode == candidate, ct))
                return candidate;
        }
        return $"{prefix}{Guid.NewGuid().ToString("N")[..4].ToUpperInvariant()}";
    }

    /// <summary>
    /// Cổng phạm vi đọc (deny-by-default): có chọn pháp nhân → phải có <c>hrm.employee.view</c> tại ĐÚNG pháp nhân đó;
    /// không chọn → phải có quyền ở ít nhất một scope, còn việc thu hẹp dữ liệu do SP lọc theo membership của
    /// <c>@CurrentUserId</c> (fn_Hrm_PermittedLegalEntities, migration 0081).
    /// </summary>
    private async Task<Result?> CheckViewScopeAsync(Guid? requestedLe, CancellationToken ct)
    {
        var allowed = requestedLe.HasValue
            ? await _engine.CanAtInternalAsync(HrActionService.EmployeeViewPermission, requestedLe.Value, ct)
            : await _engine.HasAnyScopeInternalAsync(HrActionService.EmployeeViewPermission, ct);
        return allowed ? null : Result.Fail("FORBIDDEN", $"Bạn không có quyền {HrActionService.EmployeeViewPermission} tại pháp nhân này.");
    }

    /// <summary>Tập pháp nhân (trong các ứng viên) mà người dùng có <paramref name="permission"/> — kiểm tra từng pháp nhân, fail-closed.</summary>
    private async Task<HashSet<Guid>> PermittedLegalEntitiesAsync(string permission, IEnumerable<Guid> candidates, CancellationToken ct)
    {
        var result = new HashSet<Guid>();
        foreach (var le in candidates.Distinct().ToList())
            if (await _engine.CanAtInternalAsync(permission, le, ct)) result.Add(le);
        return result;
    }

    /// <summary>Che tổng chênh lệch quỹ lương của lô khi không có quyền xem lương tại pháp nhân của lô (lô đa pháp nhân: cần quyền Global).</summary>
    private async Task MaskBatchPayrollAsync(HrActionBatchListItemDto header, Dictionary<Guid, bool> cache, CancellationToken ct)
    {
        if (header.EstimatedPayrollDelta == null) return;
        bool can;
        if (header.LegalEntityId.HasValue)
        {
            if (!cache.TryGetValue(header.LegalEntityId.Value, out can))
                cache[header.LegalEntityId.Value] = can = await _engine.CanAtInternalAsync(HrActionService.CompensationViewPermission, header.LegalEntityId.Value, ct);
        }
        else
        {
            can = UserId.HasValue && await _permissions.HasGlobalPermissionAsync(UserId.Value, HrActionService.CompensationViewPermission, ct);
        }
        if (!can) header.EstimatedPayrollDelta = null;
    }
}
