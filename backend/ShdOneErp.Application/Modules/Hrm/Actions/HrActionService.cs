using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.HrmSetup.Interfaces;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Modules.Hrm.Actions;

public interface IHrActionService
{
    Task<Result<HrActionContextDto>> GetContextAsync(Guid employeeId, Guid? employmentId, CancellationToken ct = default);
    Task<Result<HrActionResultDto>> CreateAsync(Guid employeeId, CreateHrActionRequest request, CancellationToken ct = default);
    Task<Result<HrActionResultDto>> ApproveAsync(Guid actionId, DecideHrActionRequest request, CancellationToken ct = default);
    Task<Result> RejectAsync(Guid actionId, DecideHrActionRequest request, CancellationToken ct = default);
    /// <summary>Đang chờ duyệt: rút lại. Đã áp dụng: "Hủy thay đổi này" (trong ngày, là thay đổi mới nhất).</summary>
    Task<Result> CancelAsync(Guid actionId, DecideHrActionRequest request, CancellationToken ct = default);
    Task<Result<HrActionResultDto>> CorrectAsync(Guid actionId, CorrectHrActionRequest request, CancellationToken ct = default);
    Task<Result<IReadOnlyList<HrTimelineItemDto>>> GetTimelineAsync(Guid employeeId, CancellationToken ct = default);
    Task<IReadOnlyList<HrPendingActionDto>> GetPendingAsync(Guid? legalEntityId, CancellationToken ct = default);
    /// <summary>
    /// Nghỉ việc: hủy các quyết định có hiệu lực SAU ngày làm việc cuối (đã áp dụng → trả lại hồ sơ; chờ duyệt → rút lại).
    /// Không lưu — người gọi lưu cùng giao dịch nghỉ việc. Trả về số quyết định đã hủy.
    /// </summary>
    Task<int> VoidActionsAfterAsync(Guid employmentId, DateTime lastDay, string reason, CancellationToken ct = default);
}

/// <summary>Đọc dòng thời gian / hộp chờ duyệt / quá trình công tác qua Stored Procedures (migrations 0048 & 0076).</summary>
public interface IHrActionReadService
{
    Task<IReadOnlyList<HrTimelineItemDto>> GetTimelineAsync(Guid employeeId, CancellationToken ct = default);
    Task<IReadOnlyList<HrPendingActionDto>> GetPendingAsync(Guid? legalEntityId, CancellationToken ct = default);
    Task<PagedResult<WorkHistoryItemDto>> GetWorkHistoryPagedAsync(WorkHistoryQuery query, Guid? currentUserId, CancellationToken ct = default);
    Task<WorkHistorySummaryDto> GetWorkHistorySummaryAsync(Guid? legalEntityId, Guid? orgUnitId, Guid? currentUserId, CancellationToken ct = default);
    Task<PagedResult<HrActionBatchListItemDto>> GetBatchesPagedAsync(HrActionBatchQuery query, Guid? currentUserId, CancellationToken ct = default);
    Task<HrActionBatchDetailDto?> GetBatchDetailAsync(Guid batchId, CancellationToken ct = default);
}

/// <summary>
/// HRM-EMP-001 E2 — ghi nhận thay đổi quá trình công tác qua quyết định nhân sự.
/// Mỗi thay đổi: lập kế hoạch (kiểm tra hết, chưa ghi) → áp dụng ngay hoặc gửi duyệt (Workflow Engine HRM_ACTION_APPROVAL)
/// → khi duyệt thì lập lại kế hoạch trên dữ liệu mới nhất và áp dụng trong CÙNG một lần lưu với bước chuyển quy trình.
/// </summary>
public class HrActionService : IHrActionService
{
    public const string CreatePermission = "hrm.action.create";
    public const string ApprovePermission = "hrm.action.approve";
    public const string CorrectPermission = "hrm.action.correct";
    public const string EmployeeViewPermission = "hrm.employee.view";
    public const string CompensationViewPermission = "hrm.compensation.view";
    public const string CompensationManagePermission = "hrm.compensation.manage";
    public const string ContractManagePermission = "hrm.contract.manage";
    public const string WorkflowCode = "HRM_ACTION_APPROVAL";
    public const string WorkflowEntityType = "HrmHrAction";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IAssignmentCatalogResolver _catalog;
    private readonly IHrActionReadService _read;

    public HrActionService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IAssignmentCatalogResolver catalog, IHrActionReadService read)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _catalog = catalog;
        _read = read;
    }

    private Guid? UserId => _currentUser.UserId;
    private static DateTime Today => DateTime.UtcNow.Date;

    // =====================================================================================
    // Ngữ cảnh màn "Ghi nhận thay đổi"
    // =====================================================================================

    public async Task<Result<HrActionContextDto>> GetContextAsync(Guid employeeId, Guid? employmentId, CancellationToken ct = default)
    {
        var employee = await _context.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee == null) return Result<HrActionContextDto>.Fail("NOT_FOUND", "Không tìm thấy nhân sự.");
        var employment = await ResolveEmploymentAsync(employeeId, employmentId, tracked: false, ct);
        if (employment == null)
            return Result<HrActionContextDto>.Fail("NO_ACTIVE_EMPLOYMENT", "Nhân sự không còn quan hệ lao động hiệu lực — không ghi nhận thay đổi được.");
        // Fail-closed theo pháp nhân của quan hệ lao động: policy endpoint chỉ là cổng "bất kỳ scope".
        if (!await CanAtAsync(CreatePermission, employment.LegalEntityId, ct))
            return Result<HrActionContextDto>.Fail("FORBIDDEN", $"Bạn không có quyền {CreatePermission} tại pháp nhân này.");

        // Quyền xem lương xét tại đúng pháp nhân của nhân sự (không dùng any-scope).
        var canViewComp = await CanAtAsync(CompensationViewPermission, employment.LegalEntityId, ct);
        var date = Max(Today, employment.StartDate);
        var current = await SnapshotAsync(employment, date, ct);
        if (!canViewComp) { current.BaseSalary = null; current.Allowances = null; current.InsuranceSalary = null; }

        var types = await _context.DecisionTypes.AsNoTracking()
            .Where(t => t.IsActive && (t.LegalEntityId == null || t.LegalEntityId == employment.LegalEntityId))
            .OrderBy(t => t.SortOrder).ThenBy(t => t.Name)
            .ToListAsync(ct);
        var overrides = await _context.DecisionTypeOverrides.AsNoTracking()
            .Where(o => o.LegalEntityId == employment.LegalEntityId).ToListAsync(ct);
        var legalEntity = await _context.LegalEntities.AsNoTracking().FirstAsync(l => l.Id == employment.LegalEntityId, ct);
        var nextSeq = await PeekDecisionSequenceAsync(employment.LegalEntityId, ct);

        var pending = await (from a in _context.HrActions.AsNoTracking()
                             join t in _context.DecisionTypes.AsNoTracking() on a.DecisionTypeId equals t.Id
                             where a.EmploymentId == employment.Id && a.Status == HrActionStatuses.Submitted
                             select new HrActionPendingInfo { Id = a.Id, Title = t.Name, EffectiveDate = a.EffectiveDate })
            .FirstOrDefaultAsync(ct);
        var lastApplied = await _context.HrActions.AsNoTracking()
            .Where(a => a.EmploymentId == employment.Id && a.Status == HrActionStatuses.Applied)
            .MaxAsync(a => (DateTime?)a.EffectiveDate, ct);

        var concurrent = await (from w in _context.WorkAssignments.AsNoTracking()
                                where w.EmploymentId == employment.Id && !w.IsPrimary
                                      && w.EffectiveFrom <= date && (w.EffectiveTo == null || w.EffectiveTo >= date)
                                select new ConcurrentAssignmentDto
                                {
                                    AssignmentId = w.Id, OrgUnitName = w.DepartmentName, PositionName = w.PositionTitle, EffectiveFrom = w.EffectiveFrom
                                }).ToListAsync(ct);

        var setting = await _context.HrmLegalEntitySettings.AsNoTracking().FirstOrDefaultAsync(s => s.LegalEntityId == employment.LegalEntityId, ct);

        var dto = new HrActionContextDto
        {
            EmployeeId = employee.Id,
            EmployeeCode = employee.EmployeeCode,
            FullName = await PersonNameAsync(employee.PartyId, employee.EmployeeCode, ct),
            LegalEntityId = employment.LegalEntityId,
            EmploymentId = employment.Id,
            EmploymentStatus = employment.Status,
            EmploymentStartDate = employment.StartDate,
            Current = current,
            ConcurrentAssignments = concurrent,
            NextAmendmentNumber = current.ContractId.HasValue ? await NextAmendmentNumberAsync(current.ContractId.Value, ct) : null,
            RequireAmendmentOnCompensationChange = setting?.RequireAmendmentOnCompensationChange ?? true,
            CanViewCompensation = canViewComp,
            CanCorrect = await CanAtAsync(CorrectPermission, employment.LegalEntityId, ct),
            MinEffectiveDate = lastApplied.HasValue ? lastApplied.Value.AddDays(1) : employment.StartDate,
            PendingAction = pending,
        };
        foreach (var t in types)
        {
            var cfg = t.EffectiveConfig(overrides.FirstOrDefault(o => o.DecisionTypeId == t.Id));
            dto.DecisionTypes.Add(new DecisionTypeOptionDto
            {
                Id = t.Id, Code = t.Code, Name = t.Name, Category = t.Category, SystemAction = t.SystemAction,
                LegalDocumentMode = cfg.LegalDocumentMode, DecisionNumberMode = cfg.DecisionNumberMode, ApprovalMode = cfg.ApprovalMode,
                AllowBackdateDays = t.AllowBackdateDays, IsQuickAction = t.IsQuickAction, Icon = t.Icon,
                IsSupported = HrSystemActions.Supported.Contains(t.SystemAction),
                NextDecisionNumber = cfg.DecisionNumberMode == DecisionNumberModes.Auto
                    ? DecisionNumberPattern.Render(t.NumberingPattern, nextSeq, Today, legalEntity.Code) : null
            });
        }
        return Result<HrActionContextDto>.Ok(dto);
    }

    // =====================================================================================
    // Lập quyết định
    // =====================================================================================

    public async Task<Result<HrActionResultDto>> CreateAsync(Guid employeeId, CreateHrActionRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee == null) return Fail("NOT_FOUND", "Không tìm thấy nhân sự.");
        var employment = await ResolveEmploymentAsync(employeeId, request.EmploymentId, tracked: true, ct);
        if (employment == null) return Fail("NO_ACTIVE_EMPLOYMENT", "Nhân sự không còn quan hệ lao động hiệu lực.");
        if (!await CanAtAsync(CreatePermission, employment.LegalEntityId, ct))
            return Fail("FORBIDDEN", $"Bạn không có quyền {CreatePermission} tại pháp nhân này.");

        var type = await _context.DecisionTypes.FirstOrDefaultAsync(t => t.Id == request.DecisionTypeId, ct);
        if (type == null || !type.IsActive || (type.LegalEntityId.HasValue && type.LegalEntityId != employment.LegalEntityId))
            return Fail("DECISION_TYPE_NOT_FOUND", "Loại thay đổi không tồn tại hoặc không dùng cho pháp nhân này.");
        var config = await EffectiveConfigAsync(type, employment.LegalEntityId, ct);

        var gate = await CheckCreateGatesAsync(employment, type, request, isCorrection: false, ct);
        if (gate != null) return gate;

        var plan = await BuildPlanAsync(employment, employee, type, config, request.EffectiveDate.Date, request.Changes, ct);
        if (!plan.Success) return Fail(plan.ErrorCode!, plan.Message!);

        var numberCheck = await CheckDecisionNumberAsync(config, request.DecisionNumber, employment.LegalEntityId, null, null, ct);
        if (numberCheck != null) return numberCheck;

        var action = new HrAction(employment.LegalEntityId, employee.Id, employment.Id, type.Id, type.SystemAction, request.EffectiveDate,
            config.DecisionNumberMode == DecisionNumberModes.Hidden || config.DecisionNumberMode == DecisionNumberModes.Auto ? null : request.DecisionNumber,
            JsonSerializer.Serialize(request.Changes, Json), plan.Data!.Summary, request.Notes, UserId);
        _context.HrActions.Add(action);

        if (config.ApprovalMode == ApprovalModes.RequiresApproval)
        {
            var started = await StartWorkflowAsync(action, ct);
            if (started != null) return started;
        }
        else
        {
            await ExecutePlanAsync(plan.Data!, action, type, config, ct);
        }

        return await SaveAsync(action, plan.Data!.Warnings);
    }

    internal async Task<Result<HrActionResultDto>?> CheckCreateGatesInternalAsync(Employment employment, DecisionType type, CreateHrActionRequest request,
        bool isCorrection, CancellationToken ct) => await CheckCreateGatesAsync(employment, type, request, isCorrection, ct);

    internal async Task<Result<Plan>> BuildPlanInternalAsync(Employment employment, Employee employee, DecisionType type, DecisionTypeConfig config,
        DateTime date, HrActionChanges ch, CancellationToken ct) => await BuildPlanAsync(employment, employee, type, config, date, ch, ct);

    internal Task ExecutePlanInternalAsync(Plan plan, HrAction action, DecisionType type, DecisionTypeConfig config, CancellationToken ct)
        => ExecutePlanAsync(plan, action, type, config, ct);

    internal Task<DecisionTypeConfig> EffectiveConfigInternalAsync(DecisionType type, Guid legalEntityId, CancellationToken ct)
        => EffectiveConfigAsync(type, legalEntityId, ct);

    internal Task<Result<HrActionResultDto>?> CheckDecisionNumberInternalAsync(DecisionTypeConfig config, string? number, Guid legalEntityId,
        Guid? ignoreActionId, Guid? ignoreBatchId, CancellationToken ct)
        => CheckDecisionNumberAsync(config, number, legalEntityId, ignoreActionId, ignoreBatchId, ct);

    internal Task<string> AllocateDecisionNumberInternalAsync(Guid legalEntityId, string? pattern, CancellationToken ct)
        => AllocateDecisionNumberAsync(legalEntityId, pattern, ct);

    internal Task<Result<HrActionResultDto>?> StartWorkflowInternalAsync(HrAction action, CancellationToken ct)
        => StartWorkflowAsync(action, ct);

    internal Task<Result> TransitionWorkflowInternalAsync(HrAction action, string actionCode, string? comment, CancellationToken ct)
        => TransitionWorkflowAsync(action, actionCode, comment, ct);

    internal Task<Employment?> ResolveEmploymentInternalAsync(Guid employeeId, Guid? employmentId, bool tracked, CancellationToken ct)
        => ResolveEmploymentAsync(employeeId, employmentId, tracked, ct);

    internal Task<WorkSnapshot> SnapshotInternalAsync(Employment employment, DateTime date, CancellationToken ct)
        => SnapshotAsync(employment, date, ct);

    internal Task<string> PersonNameInternalAsync(Guid partyId, string fallback, CancellationToken ct)
        => PersonNameAsync(partyId, fallback, ct);

    internal Task<bool> CanAtInternalAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => CanAtAsync(permission, legalEntityId, ct);

    internal Task<bool> HasAnyScopeInternalAsync(string permission, CancellationToken ct)
        => HasAnyScopeAsync(permission, ct);

    private async Task<Result<HrActionResultDto>?> CheckCreateGatesAsync(Employment employment, DecisionType type, CreateHrActionRequest request,
        bool isCorrection, CancellationToken ct)
    {
        if (!HrSystemActions.Supported.Contains(type.SystemAction))
            return type.SystemAction == HrSystemActions.Terminate
                ? Fail("USE_TERMINATION_SCREEN", "Nghỉ việc ghi nhận ở màn \"Nghỉ việc\" (có bàn giao công việc).")
                : Fail("ACTION_NOT_SUPPORTED", $"Loại thay đổi '{type.Name}' chưa được hỗ trợ.");

        var date = request.EffectiveDate.Date;
        if (date == default) return Fail("EFFECTIVE_DATE_REQUIRED", "Hãy chọn ngày hiệu lực.");
        if (date < employment.StartDate)
            return Fail("EFFECTIVE_BEFORE_START", $"Ngày hiệu lực không thể trước ngày vào làm ({employment.StartDate:dd/MM/yyyy}).");
        if (employment.EndDate.HasValue && date > employment.EndDate.Value)
            return Fail("EFFECTIVE_AFTER_END", $"Nhân sự đã có ngày nghỉ việc (làm việc đến hết {employment.EndDate.Value:dd/MM/yyyy}). Thay đổi phải có hiệu lực trước ngày đó.");

        if (await _context.HrActions.AnyAsync(a => a.EmploymentId == employment.Id && a.Status == HrActionStatuses.Submitted, ct))
            return Fail("PENDING_ACTION_EXISTS", "Nhân sự đang có một thay đổi chờ duyệt. Hãy duyệt hoặc rút lại thay đổi đó trước.");

        if (!isCorrection)
        {
            var lastApplied = await _context.HrActions.Where(a => a.EmploymentId == employment.Id && a.Status == HrActionStatuses.Applied)
                .MaxAsync(a => (DateTime?)a.EffectiveDate, ct);
            if (lastApplied.HasValue && date <= lastApplied.Value)
                return Fail("EFFECTIVE_BEFORE_LATEST_CHANGE",
                    $"Đã có thay đổi hiệu lực từ {lastApplied:dd/MM/yyyy}. Thay đổi mới phải có hiệu lực sau ngày đó; muốn sửa thay đổi cũ hãy dùng \"Đính chính\".");

            // Hồi tố quá số ngày cho phép cần quyền đính chính (HRM-EMP-001 mục 5.3)
            if (type.AllowBackdateDays.HasValue && date < Today.AddDays(-type.AllowBackdateDays.Value)
                && !await CanAtAsync(CorrectPermission, employment.LegalEntityId, ct))
                return Fail("BACKDATE_LIMIT", $"Chỉ được ghi nhận lùi tối đa {type.AllowBackdateDays} ngày. Ngày cũ hơn cần người có quyền đính chính.");
        }

        if (request.Changes.Compensation != null && !await CanAtAsync(CompensationManagePermission, employment.LegalEntityId, ct))
            return Fail("FORBIDDEN", "Bạn không có quyền thay đổi lương (hrm.compensation.manage).");
        if (request.Changes.Contract != null && !await CanAtAsync(ContractManagePermission, employment.LegalEntityId, ct))
            return Fail("FORBIDDEN", "Bạn không có quyền lập hợp đồng (hrm.contract.manage).");
        return null;
    }

    // =====================================================================================
    // Duyệt / trả lại / rút lại / hủy
    // =====================================================================================

    public async Task<Result<HrActionResultDto>> ApproveAsync(Guid actionId, DecideHrActionRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var action = await _context.HrActions.FirstOrDefaultAsync(a => a.Id == actionId, ct);
        if (action == null) return Fail("NOT_FOUND", "Không tìm thấy quyết định.");
        var concurrency = CheckRowVersion(action.RowVersion, request.RowVersionBase64);
        if (concurrency != null) return Fail(concurrency.ErrorCode!, concurrency.Message!);
        if (!action.IsPending) return Fail("HR_ACTION_NOT_PENDING", "Quyết định không còn chờ duyệt.");
        if (action.CreatedByUserId == UserId)
            return Fail("SELF_APPROVAL_NOT_ALLOWED", "Người lập không được tự duyệt quyết định của mình.");

        var transition = await TransitionWorkflowAsync(action, "Approve", request.Comment, ct);
        if (!transition.Success) return Fail(transition.ErrorCode!, transition.Message!);

        var employment = await _context.Employments.FirstAsync(m => m.Id == action.EmploymentId, ct);
        var employee = await _context.Employees.FirstAsync(e => e.Id == action.EmployeeId, ct);
        var type = await _context.DecisionTypes.FirstAsync(t => t.Id == action.DecisionTypeId, ct);
        var config = await EffectiveConfigAsync(type, action.LegalEntityId, ct);
        var changes = JsonSerializer.Deserialize<HrActionChanges>(action.PayloadJson, Json) ?? new HrActionChanges();

        // Lập lại kế hoạch trên dữ liệu hiện tại: hồ sơ có thể đã đổi từ lúc lập
        var plan = await BuildPlanAsync(employment, employee, type, config, action.EffectiveDate, changes, ct);
        if (!plan.Success)
            return Fail(plan.ErrorCode!, $"Không áp dụng được quyết định: {plan.Message} Hãy trả lại để người lập sửa.");

        action.RecordDecision(UserId.Value, request.Comment);
        action.SetSummary(plan.Data!.Summary);
        await ExecutePlanAsync(plan.Data!, action, type, config, ct);
        return await SaveAsync(action);
    }

    public async Task<Result> RejectAsync(Guid actionId, DecideHrActionRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        if (string.IsNullOrWhiteSpace(request.Comment)) return Result.Fail("COMMENT_REQUIRED", "Hãy ghi lý do trả lại.");
        var action = await _context.HrActions.FirstOrDefaultAsync(a => a.Id == actionId, ct);
        if (action == null) return Result.Fail("NOT_FOUND", "Không tìm thấy quyết định.");
        var concurrency = CheckRowVersion(action.RowVersion, request.RowVersionBase64);
        if (concurrency != null) return concurrency;
        if (!action.IsPending) return Result.Fail("HR_ACTION_NOT_PENDING", "Quyết định không còn chờ duyệt.");
        if (action.CreatedByUserId == UserId)
            return Result.Fail("SELF_APPROVAL_NOT_ALLOWED", "Người lập không tự trả lại; hãy dùng \"Rút lại\".");

        var transition = await TransitionWorkflowAsync(action, "Reject", request.Comment, ct);
        if (!transition.Success) return Result.Fail(transition.ErrorCode!, transition.Message!);
        action.Reject(UserId.Value, request.Comment!);
        var saved = await SaveAsync(action);
        return saved.Success ? Result.Ok("Đã trả lại quyết định.") : Result.Fail(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result> CancelAsync(Guid actionId, DecideHrActionRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var action = await _context.HrActions.FirstOrDefaultAsync(a => a.Id == actionId, ct);
        if (action == null) return Result.Fail("NOT_FOUND", "Không tìm thấy quyết định.");
        var concurrency = CheckRowVersion(action.RowVersion, request.RowVersionBase64);
        if (concurrency != null) return concurrency;

        if (action.IsPending)
        {
            var isCreator = action.CreatedByUserId == UserId;
            if (!isCreator && !await CanAtAsync(ApprovePermission, action.LegalEntityId, ct))
                return Result.Fail("FORBIDDEN", "Chỉ người lập hoặc người duyệt mới rút lại được quyết định.");
            if (action.WorkflowInstanceId.HasValue)
            {
                var instance = await _context.WorkflowInstances.Include(i => i.Definition).FirstOrDefaultAsync(i => i.Id == action.WorkflowInstanceId.Value, ct);
                if (instance != null && instance.Status == Domain.Enums.WorkflowStatus.Pending)
                {
                    var from = instance.CurrentState;
                    instance.Cancel(UserId.Value, request.Comment ?? "Rút lại quyết định", instance.Definition?.Code ?? WorkflowCode);
                    _context.WorkflowHistories.Add(new WorkflowHistory(instance.Id, "Cancel", from, instance.CurrentState, UserId.Value, request.Comment));
                }
            }
            action.CancelPending(UserId.Value, request.Comment);
            var saved = await SaveAsync(action);
            return saved.Success ? Result.Ok("Đã rút lại quyết định.") : Result.Fail(saved.ErrorCode!, saved.Message!);
        }

        if (!action.IsApplied) return Result.Fail("HR_ACTION_NOT_APPLIED", "Quyết định đã kết thúc, không hủy được.");
        if (!await CanAtAsync(CreatePermission, action.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {CreatePermission} tại pháp nhân này.");
        var blocked = await RevertBlockedReasonAsync(action, requireSameDay: true, ct);
        if (blocked != null) return Result.Fail("CORRECTION_REQUIRED", blocked);

        await RevertAsync(action, request.Comment ?? "Hủy thay đổi nhập nhầm", corrected: false, ct);
        var result = await SaveAsync(action);
        return result.Success ? Result.Ok("Đã hủy thay đổi; hồ sơ được trả lại như trước.") : Result.Fail(result.ErrorCode!, result.Message!);
    }

    public async Task<int> VoidActionsAfterAsync(Guid employmentId, DateTime lastDay, string reason, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return 0;
        var day = lastDay.Date;
        var count = 0;

        var pending = await _context.HrActions
            .Where(a => a.EmploymentId == employmentId && a.Status == HrActionStatuses.Submitted && a.EffectiveDate > day)
            .ToListAsync(ct);
        foreach (var action in pending)
        {
            if (action.WorkflowInstanceId.HasValue)
            {
                var instance = await _context.WorkflowInstances.Include(i => i.Definition).FirstOrDefaultAsync(i => i.Id == action.WorkflowInstanceId.Value, ct);
                if (instance != null && instance.Status == Domain.Enums.WorkflowStatus.Pending)
                {
                    var from = instance.CurrentState;
                    instance.Cancel(UserId.Value, reason, instance.Definition?.Code ?? WorkflowCode);
                    _context.WorkflowHistories.Add(new WorkflowHistory(instance.Id, "Cancel", from, instance.CurrentState, UserId.Value, reason));
                }
            }
            action.CancelPending(UserId.Value, reason);
            count++;
        }

        // Mới nhất trước: quyết định sau luôn có hiệu lực sau quyết định trước nên trả lại theo thứ tự ngược là đúng.
        var applied = await _context.HrActions
            .Where(a => a.EmploymentId == employmentId && a.Status == HrActionStatuses.Applied && a.EffectiveDate > day)
            .OrderByDescending(a => a.AppliedAtUtc)
            .ToListAsync(ct);
        foreach (var action in applied)
        {
            await RevertAsync(action, reason, corrected: false, ct);
            count++;
        }
        return count;
    }

    // =====================================================================================
    // Đính chính: trả lại quyết định gốc + áp dụng quyết định mới, trong một transaction
    // =====================================================================================

    public async Task<Result<HrActionResultDto>> CorrectAsync(Guid actionId, CorrectHrActionRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        if (string.IsNullOrWhiteSpace(request.Reason)) return Fail("REASON_REQUIRED", "Hãy ghi lý do đính chính.");
        var original = await _context.HrActions.FirstOrDefaultAsync(a => a.Id == actionId, ct);
        if (original == null) return Fail("NOT_FOUND", "Không tìm thấy quyết định.");
        if (!original.IsApplied) return Fail("HR_ACTION_NOT_APPLIED", "Chỉ đính chính được quyết định đã áp dụng.");
        if (!await CanAtAsync(CorrectPermission, original.LegalEntityId, ct))
            return Fail("FORBIDDEN", $"Đính chính cần quyền {CorrectPermission}.");
        var blocked = await RevertBlockedReasonAsync(original, requireSameDay: false, ct);
        if (blocked != null) return Fail("CORRECTION_NOT_LATEST", blocked);
        if (request.DecisionTypeId == Guid.Empty) request.DecisionTypeId = original.DecisionTypeId;

        // SqlServerRetryingExecutionStrategy không cho mở transaction thủ công: chạy cả khối qua execution strategy.
        // Bước trả lại phải LƯU trước để bước lập kế hoạch mới đọc đúng dữ liệu, nên cần transaction bao cả hai bước.
        async Task<Result<HrActionResultDto>> RunAsync()
        {
            // 1. Trả hồ sơ về như trước quyết định gốc và lưu, để bước lập kế hoạch mới đọc đúng dữ liệu
            await RevertAsync(original, $"Đính chính: {request.Reason.Trim()}", corrected: true, ct);
            var reverted = await SaveAsync(original);
            if (!reverted.Success) return reverted;

            // 2. Áp dụng quyết định đính chính (không qua duyệt — người có quyền đính chính chịu trách nhiệm)
            var employment = await _context.Employments.FirstAsync(m => m.Id == original.EmploymentId, ct);
            var employee = await _context.Employees.FirstAsync(e => e.Id == original.EmployeeId, ct);
            var type = await _context.DecisionTypes.FirstOrDefaultAsync(t => t.Id == request.DecisionTypeId, ct);
            if (type == null || !type.IsActive) return Fail("DECISION_TYPE_NOT_FOUND", "Loại thay đổi không tồn tại.");
            var config = await EffectiveConfigAsync(type, employment.LegalEntityId, ct);
            var gate = await CheckCreateGatesAsync(employment, type, request, isCorrection: true, ct);
            if (gate != null) return gate;
            var plan = await BuildPlanAsync(employment, employee, type, config, request.EffectiveDate.Date, request.Changes, ct);
            if (!plan.Success) return Fail(plan.ErrorCode!, plan.Message!);

            // Đính chính giữ số quyết định gốc nếu người dùng không nhập số mới
            var number = string.IsNullOrWhiteSpace(request.DecisionNumber) ? original.DecisionNumber : request.DecisionNumber;
            var numberCheck = await CheckDecisionNumberAsync(config with { DecisionNumberMode = number != null ? DecisionNumberModes.Optional : config.DecisionNumberMode },
                number, employment.LegalEntityId, original.Id, original.BatchId, ct);
            if (numberCheck != null) return numberCheck;

            var correction = new HrAction(employment.LegalEntityId, employee.Id, employment.Id, type.Id, type.SystemAction, request.EffectiveDate,
                number, JsonSerializer.Serialize(request.Changes, Json), plan.Data!.Summary,
                string.IsNullOrWhiteSpace(request.Notes) ? $"Đính chính: {request.Reason.Trim()}" : request.Notes, UserId, original.Id);
            _context.HrActions.Add(correction);
            await ExecutePlanAsync(plan.Data!, correction, type, config with { DecisionNumberMode = number != null ? DecisionNumberModes.Optional : config.DecisionNumberMode }, ct);
            var saved = await SaveAsync(correction);
            return saved;
        }

        if ((_context.Database.ProviderName ?? string.Empty).Contains("InMemory", StringComparison.OrdinalIgnoreCase)
            || _context.Database.CurrentTransaction != null)
            return await RunAsync(); // in-memory không hỗ trợ transaction; hoặc người gọi đã mở transaction

        var strategy = _context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await _context.Database.BeginTransactionAsync(ct);
            var result = await RunAsync();
            if (result.Success) await tx.CommitAsync(ct);
            else await tx.RollbackAsync(ct);
            return result;
        });
    }

    // =====================================================================================
    // Đọc
    // =====================================================================================

    public async Task<Result<IReadOnlyList<HrTimelineItemDto>>> GetTimelineAsync(Guid employeeId, CancellationToken ct = default)
    {
        var employee = await _context.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee == null) return Result<IReadOnlyList<HrTimelineItemDto>>.Fail("NOT_FOUND", "Không tìm thấy nhân sự.");
        if (!await CanAtAsync(EmployeeViewPermission, employee.LegalEntityId, ct))
            return Result<IReadOnlyList<HrTimelineItemDto>>.Fail("FORBIDDEN", $"Bạn không có quyền {EmployeeViewPermission} tại pháp nhân này.");
        var items = await _read.GetTimelineAsync(employeeId, ct);
        var canViewComp = await CanAtAsync(CompensationViewPermission, employee.LegalEntityId, ct);
        var canApprove = await CanAtAsync(ApprovePermission, employee.LegalEntityId, ct);
        var canCreate = await CanAtAsync(CreatePermission, employee.LegalEntityId, ct);
        var canCorrect = await CanAtAsync(CorrectPermission, employee.LegalEntityId, ct);

        // Quyết định có thể hủy / đính chính: quyết định đã áp dụng mới nhất của từng quan hệ lao động
        var latestApplied = items.Where(i => i.Kind == "Action" && i.Status == HrActionStatuses.Applied)
            .GroupBy(i => i.EmploymentId)
            .Select(g => g.OrderByDescending(i => i.AppliedAtUtc).First().Id)
            .ToHashSet();

        foreach (var item in items)
        {
            if (!canViewComp)
            {
                item.PayloadJson = StripCompensation(item.PayloadJson, "compensation");
                item.BeforeJson = StripCompensation(item.BeforeJson, "baseSalary", "allowances", "insuranceSalary");
                if (item.SystemAction == HrSystemActions.ChangeCompensation) item.Summary = "Điều chỉnh lương / phụ cấp (cần quyền xem lương để xem chi tiết).";
            }
            if (item.Kind != "Action") continue;
            if (item.Status == HrActionStatuses.Submitted)
            {
                item.CanApprove = canApprove && item.CreatedByUserId != UserId;
                item.CanCancel = item.CreatedByUserId == UserId || canApprove;
            }
            else if (item.Status == HrActionStatuses.Applied)
            {
                var isLatest = latestApplied.Contains(item.Id);
                var sameDay = item.AppliedAtUtc?.Date == Today;
                item.CanCancel = canCreate && isLatest && sameDay;
                item.CanCorrect = canCorrect && isLatest;
                item.CancelBlockedReason = !isLatest ? "Đã có thay đổi sau thay đổi này."
                    : !sameDay ? "Chỉ hủy được trong ngày áp dụng; sau đó dùng \"Đính chính\"." : null;
            }
        }
        return Result<IReadOnlyList<HrTimelineItemDto>>.Ok(items);
    }

    public async Task<IReadOnlyList<HrPendingActionDto>> GetPendingAsync(Guid? legalEntityId, CancellationToken ct = default)
    {
        var items = await _read.GetPendingAsync(legalEntityId, ct);
        var result = new List<HrPendingActionDto>();
        var cache = new Dictionary<Guid, bool>();
        foreach (var item in items)
        {
            if (!cache.TryGetValue(item.LegalEntityId, out var can))
                cache[item.LegalEntityId] = can = await CanAtAsync(ApprovePermission, item.LegalEntityId, ct);
            if (!can && item.CreatedByUserId != UserId) continue; // chỉ thấy quyết định mình duyệt được hoặc mình lập
            item.CanApprove = can && item.CreatedByUserId != UserId;
            result.Add(item);
        }
        return result;
    }

    // =====================================================================================
    // Lập kế hoạch thay đổi (chỉ đọc + kiểm tra, chưa ghi gì)
    // =====================================================================================

    internal sealed class Plan
    {
        public Employment Employment = null!;
        public Employee Employee = null!;
        public DateTime Date;
        public WorkSnapshot Before = new();
        public WorkSnapshot After = new();
        public WorkAssignment? EndAssignment;
        public NewAssignment? NewAssignment;
        public EmploymentContract? EndContract;
        public NewContractInput? NewContract;
        public EmploymentContract? AmendContract;
        public string? AmendmentNumber;
        public DateTime? AmendmentSignDate;
        public CompensationPackage? EndPackage;
        public BuiltCompensation? NewCompensation;
        /// <summary>Ký HĐ mới mà không đổi lương: gói đang hiệu lực được nối tiếp sang HĐ mới (gói bắt đầu đúng ngày đó thì chỉ gắn lại căn cứ).</summary>
        public CompensationPackage? CarryPackage;
        public CompensationPackage? RelinkPackage;
        public ContractType? NewContractType;
        public bool AutoContractNumber;
        public string PersonName = string.Empty;
        public List<string> Warnings = new();
        public string? NewEmploymentStatus;
        public bool SyncEmployeeSnapshot;
        public string Summary = string.Empty;
    }

    internal sealed record NewAssignment(bool IsPrimary, Guid? BusinessUnitId, Guid? BranchId, string DepartmentName, string PositionTitle,
        string? JobGrade, Guid? ManagerEmployeeId, Guid? OrgUnitId, Guid? OrgUnitPositionId, Guid? JobId, Guid? GradeId, string? Reason);

    private async Task<Result<Plan>> BuildPlanAsync(Employment employment, Employee employee, DecisionType type, DecisionTypeConfig config,
        DateTime date, HrActionChanges ch, CancellationToken ct)
    {
        var plan = new Plan { Employment = employment, Employee = employee, Date = date };
        plan.Before = await SnapshotAsync(employment, date, ct);
        plan.After = Clone(plan.Before);
        var name = await PersonNameAsync(employee.PartyId, employee.EmployeeCode, ct);
        plan.PersonName = name;
        var lastDay = date.AddDays(-1);
        var sa = type.SystemAction;

        // ---------------------------------------------------------------- Phân công chính
        if (HrSystemActions.PrimaryAssignmentChanges.Contains(sa))
        {
            if (!plan.Before.AssignmentId.HasValue)
                return PlanFail("NO_ASSIGNMENT", "Nhân sự chưa có phân công công tác hiệu lực tại ngày này.");
            var current = await _context.WorkAssignments.FirstAsync(w => w.Id == plan.Before.AssignmentId.Value, ct);
            if (current.EffectiveFrom >= date)
                return PlanFail("SAME_DAY_CHANGE", $"Phân công hiện tại bắt đầu từ {current.EffectiveFrom:dd/MM/yyyy}. Thay đổi mới phải có hiệu lực sau ngày đó.");
            if (!current.OrgUnitPositionId.HasValue && sa is not (HrSystemActions.ChangeManager or HrSystemActions.Relocate))
                return PlanFail("ASSIGNMENT_NOT_LINKED", "Phân công hiện tại chưa gắn chức vụ theo danh mục. Hãy dùng \"Đổi phòng ban / đơn vị\" để chọn lại đơn vị và chức vụ.");

            var unitId = current.OrgUnitId;
            var positionId = current.OrgUnitPositionId;
            var jobId = current.JobId;
            var gradeId = current.GradeId;
            var branchId = current.BranchId;
            var managerId = current.ReportingManagerEmployeeId;
            var touchesPosition = false;

            switch (sa)
            {
                case HrSystemActions.Transfer:
                    if (!ch.OrgUnitId.HasValue || !ch.OrgUnitPositionId.HasValue)
                        return PlanFail("POSITION_REQUIRED", "Hãy chọn đơn vị mới và chức vụ trong đơn vị đó.");
                    unitId = ch.OrgUnitId; positionId = ch.OrgUnitPositionId; touchesPosition = true;
                    jobId = ch.JobId ?? jobId; gradeId = ch.GradeId ?? gradeId; branchId = ch.BranchId ?? branchId;
                    break;
                case HrSystemActions.Promote or HrSystemActions.Demote or HrSystemActions.Appoint or HrSystemActions.DismissPosition:
                    if (!ch.OrgUnitPositionId.HasValue)
                        return PlanFail("POSITION_REQUIRED", "Hãy chọn chức vụ mới.");
                    unitId = ch.OrgUnitId ?? unitId; positionId = ch.OrgUnitPositionId; touchesPosition = true;
                    jobId = ch.JobId ?? jobId; gradeId = ch.GradeId ?? gradeId;
                    break;
                case HrSystemActions.ChangeGrade:
                    if (!ch.GradeId.HasValue) return PlanFail("GRADE_REQUIRED", "Hãy chọn cấp bậc mới.");
                    gradeId = ch.GradeId;
                    break;
                case HrSystemActions.ChangeManager:
                    if (!ch.ReportingManagerEmployeeId.HasValue) return PlanFail("MANAGER_REQUIRED", "Hãy chọn quản lý trực tiếp mới.");
                    managerId = ch.ReportingManagerEmployeeId;
                    break;
                case HrSystemActions.Relocate:
                    if (!ch.BranchId.HasValue) return PlanFail("BRANCH_REQUIRED", "Hãy chọn nơi làm việc mới.");
                    branchId = ch.BranchId;
                    break;
            }
            if (sa is not HrSystemActions.ChangeManager && ch.ReportingManagerEmployeeId.HasValue) managerId = ch.ReportingManagerEmployeeId;
            if (managerId == employee.Id) return PlanFail("INVALID_MANAGER", "Quản lý trực tiếp không thể là chính nhân sự.");

            if (branchId.HasValue && branchId != current.BranchId &&
                !await _context.Branches.AnyAsync(b => b.Id == branchId.Value && b.LegalEntityId == employment.LegalEntityId, ct))
                return PlanFail("BRANCH_NOT_FOUND", "Nơi làm việc không thuộc pháp nhân của nhân sự.");

            var departmentName = current.DepartmentName;
            var positionTitle = current.PositionTitle;
            var gradeName = current.JobGrade;
            var businessUnitId = current.BusinessUnitId;
            string? reason = null;

            if (positionId.HasValue && unitId.HasValue)
            {
                var resolved = await _catalog.ResolveAsync(new AssignmentCatalogInput
                {
                    LegalEntityId = employment.LegalEntityId, OrgUnitId = unitId.Value, OrgUnitPositionId = positionId.Value,
                    JobId = jobId, GradeId = gradeId, IsPrimary = true, EffectiveDate = date, EmployeeId = employee.Id,
                    OverQuotaReason = positionId != current.OrgUnitPositionId ? ch.OverQuotaReason : "giữ nguyên chức vụ"
                }, ct);
                if (!resolved.Success) return PlanFail(resolved.ErrorCode!, resolved.Message!);
                var s = resolved.Data!;
                departmentName = s.OrgUnitName; positionTitle = s.PositionName; gradeName = s.GradeName;
                jobId = s.JobId; businessUnitId = s.BusinessUnitId ?? businessUnitId;
                if (touchesPosition && !ch.ReportingManagerEmployeeId.HasValue && (positionId != current.OrgUnitPositionId))
                    managerId = s.SuggestedManagerEmployeeId; // đổi chức vụ → quản lý theo chức vụ cấp trên mới
                if (s.QuotaExceeded && positionId != current.OrgUnitPositionId) reason = $"Vượt định biên: {ch.OverQuotaReason?.Trim()}";
            }

            if (unitId == current.OrgUnitId && positionId == current.OrgUnitPositionId && jobId == current.JobId && gradeId == current.GradeId
                && branchId == current.BranchId && managerId == current.ReportingManagerEmployeeId)
                return PlanFail("NO_CHANGE", "Chưa có thông tin nào thay đổi so với hiện tại.");

            plan.EndAssignment = current;
            plan.NewAssignment = new NewAssignment(true, businessUnitId, branchId, Cap(departmentName, 100), Cap(positionTitle, 100),
                gradeName == null ? null : Cap(gradeName, 50), managerId, unitId, positionId, jobId, gradeId, reason);
            plan.SyncEmployeeSnapshot = date <= Today;
            plan.After.AssignmentFrom = date;
            plan.After.OrgUnitId = unitId; plan.After.OrgUnitPositionId = positionId; plan.After.JobId = jobId; plan.After.GradeId = gradeId;
            plan.After.BranchId = branchId; plan.After.ManagerEmployeeId = managerId;
            await FillNamesAsync(plan.After, ct);
        }
        else if (sa == HrSystemActions.ConcurrentAssign)
        {
            if (!ch.OrgUnitId.HasValue || !ch.OrgUnitPositionId.HasValue)
                return PlanFail("POSITION_REQUIRED", "Hãy chọn đơn vị và chức vụ kiêm nhiệm.");
            if (ch.OrgUnitPositionId == plan.Before.OrgUnitPositionId)
                return PlanFail("SAME_AS_PRIMARY", "Chức vụ kiêm nhiệm trùng với chức vụ chính.");
            if (await _context.WorkAssignments.AnyAsync(w => w.EmploymentId == employment.Id && w.OrgUnitPositionId == ch.OrgUnitPositionId
                    && w.EffectiveFrom <= date && (w.EffectiveTo == null || w.EffectiveTo >= date), ct))
                return PlanFail("ALREADY_HOLDS_POSITION", "Nhân sự đang giữ chức vụ này.");
            var resolved = await _catalog.ResolveAsync(new AssignmentCatalogInput
            {
                LegalEntityId = employment.LegalEntityId, OrgUnitId = ch.OrgUnitId.Value, OrgUnitPositionId = ch.OrgUnitPositionId.Value,
                JobId = ch.JobId, GradeId = null, IsPrimary = false, EffectiveDate = date, EmployeeId = employee.Id
            }, ct);
            if (!resolved.Success) return PlanFail(resolved.ErrorCode!, resolved.Message!);
            var s = resolved.Data!;
            plan.NewAssignment = new NewAssignment(false, s.BusinessUnitId, plan.Before.BranchId, Cap(s.OrgUnitName, 100), Cap(s.PositionName, 100),
                null, ch.ReportingManagerEmployeeId ?? s.SuggestedManagerEmployeeId, s.OrgUnitId, s.OrgUnitPositionId, s.JobId, null, "Kiêm nhiệm");
        }
        else if (sa == HrSystemActions.EndConcurrent)
        {
            if (!ch.EndAssignmentId.HasValue) return PlanFail("ASSIGNMENT_REQUIRED", "Hãy chọn chức vụ kiêm nhiệm cần thôi.");
            var target = await _context.WorkAssignments.FirstOrDefaultAsync(w => w.Id == ch.EndAssignmentId.Value && w.EmploymentId == employment.Id, ct);
            if (target == null || target.IsPrimary || !(target.EffectiveTo == null || target.EffectiveTo >= date))
                return PlanFail("ASSIGNMENT_NOT_FOUND", "Không tìm thấy chức vụ kiêm nhiệm đang hiệu lực.");
            if (target.EffectiveFrom >= date) return PlanFail("SAME_DAY_CHANGE", "Ngày thôi kiêm nhiệm phải sau ngày bắt đầu kiêm nhiệm.");
            plan.EndAssignment = target;
        }
        else if (sa == HrSystemActions.ChangeCompensation && ch.Compensation == null)
        {
            return PlanFail("COMPENSATION_REQUIRED", "Hãy nhập lương / phụ cấp mới.");
        }
        else if (sa == HrSystemActions.ConfirmProbation)
        {
            if (employment.Status != EmploymentStatuses.Probation)
                return PlanFail("NOT_ON_PROBATION", "Nhân sự không ở trạng thái thử việc.");
            // Trạng thái chỉ đổi khi đến ngày hiệu lực → chặn lập lần hai khi đã có quyết định chuyển chính thức đang chờ đến ngày
            var scheduled = await _context.HrActions.AsNoTracking()
                .Where(a => a.EmploymentId == employment.Id && a.Status == HrActionStatuses.Applied
                    && a.SystemAction == HrSystemActions.ConfirmProbation && a.EffectiveDate > Today)
                .Select(a => (DateTime?)a.EffectiveDate).FirstOrDefaultAsync(ct);
            if (scheduled.HasValue)
                return PlanFail("PROBATION_CONFIRM_SCHEDULED", $"Đã có quyết định chuyển chính thức từ {scheduled.Value:dd/MM/yyyy}.");
            plan.NewEmploymentStatus = EmploymentStatuses.Active;
            plan.After.EmploymentStatus = EmploymentStatuses.Active;
        }

        // ---------------------------------------------------------------- Lương
        if (ch.Compensation != null)
        {
            var builder = new CompensationBuilder(_context);
            var built = await builder.BuildAsync(employment.LegalEntityId, ch.Compensation,
                await builder.AuthorityLevelAsync(plan.After.OrgUnitPositionId, ct), ct);
            if (!built.Success) return PlanFail(built.ErrorCode!, built.Message!);
            plan.Warnings.AddRange(built.Data!.Warnings);
            var package = await _context.CompensationPackages
                .Where(p => p.EmploymentId == employment.Id && CompensationPackageStatuses.InForce.Contains(p.Status) && p.EffectiveFrom <= date && (p.EffectiveTo == null || p.EffectiveTo >= date))
                .OrderByDescending(p => p.EffectiveFrom).FirstOrDefaultAsync(ct);
            if (package != null && package.EffectiveFrom >= date)
                return PlanFail("SAME_DAY_COMPENSATION", "Gói lương hiện tại bắt đầu đúng ngày này. Hãy chọn ngày hiệu lực khác.");
            if (await _context.CompensationPackages.AnyAsync(p => p.EmploymentId == employment.Id && p.Status == "Approved" && p.EffectiveFrom > date, ct))
                return PlanFail("FUTURE_COMPENSATION_EXISTS", "Đã có gói lương hiệu lực sau ngày này.");
            plan.EndPackage = package;
            plan.NewCompensation = built.Data;
            plan.After.BaseSalary = built.Data.BaseSalary;
            plan.After.Allowances = built.Data.AllowanceSnapshot();
            plan.After.InsuranceSalary = built.Data.InsuranceSalary;
        }

        // ---------------------------------------------------------------- Văn bản pháp lý đi kèm (mục 5.1 + DEC-EMP-04)
        var setting = await _context.HrmLegalEntitySettings.AsNoTracking().FirstOrDefaultAsync(s => s.LegalEntityId == employment.LegalEntityId, ct);
        var compensationNeedsAmendment = ch.Compensation != null && (setting?.RequireAmendmentOnCompensationChange ?? true);
        var needContract = config.LegalDocumentMode == LegalDocumentModes.NewContract;
        var needAmendment = !needContract && (config.LegalDocumentMode == LegalDocumentModes.Amendment
                            || (config.LegalDocumentMode == LegalDocumentModes.Optional && ch.IncludeAmendment)
                            || compensationNeedsAmendment);

        if (needContract)
        {
            if (ch.Contract == null)
                return PlanFail("CONTRACT_REQUIRED", "Loại thay đổi này cần hợp đồng mới — hãy chọn loại hợp đồng và thời hạn.");
            var allocator = new ContractNumberAllocator(_context);
            var contractTypeCode = string.IsNullOrWhiteSpace(ch.Contract.ContractType) ? plan.Before.ContractType ?? "FIXED_TERM" : ch.Contract.ContractType;
            var contractType = await allocator.FindTypeAsync(employment.LegalEntityId, contractTypeCode, ct);
            if (contractType is { IsActive: false })
                return PlanFail("CONTRACT_TYPE_INACTIVE", $"Loại hợp đồng \"{contractType.Name}\" đã ngừng sử dụng.");
            ch.Contract.ContractType = contractType?.Code ?? contractTypeCode;
            plan.NewContractType = contractType;
            string number;
            if (string.IsNullOrWhiteSpace(ch.Contract.ContractNumber))
            {
                plan.AutoContractNumber = true;
                number = await allocator.PreviewAsync(employment.LegalEntityId, contractType, date, ct);
            }
            else
            {
                number = ch.Contract.ContractNumber.Trim().ToUpperInvariant();
                if (await _context.EmploymentContracts.AnyAsync(c => c.ContractNumber == number && c.Status != ContractStatuses.Cancelled, ct))
                    return PlanFail("DUPLICATE_CONTRACT_NUMBER", $"Số hợp đồng '{number}' đã tồn tại.");
            }
            if (ch.Contract.EffectiveTo.HasValue && ch.Contract.EffectiveTo.Value.Date < date)
                return PlanFail("INVALID_CONTRACT_DATES", "Ngày hết hạn hợp đồng phải sau ngày hiệu lực.");
            var priorFixed = 0;
            foreach (var prev in await _context.EmploymentContracts.AsNoTracking()
                         .Where(c => c.EmploymentId == employment.Id && c.Status != ContractStatuses.Cancelled && c.Status != ContractStatuses.Draft)
                         .Select(c => c.ContractType).ToListAsync(ct))
            {
                var prevType = await allocator.FindTypeAsync(employment.LegalEntityId, prev, ct);
                if (prevType is { HasFixedTerm: true, IsProbation: false }) priorFixed++;
            }
            plan.Warnings.AddRange(ContractTypeRules.Warnings(contractType, date, ch.Contract.EffectiveTo?.Date, priorFixed));
            var open = await OpenContractsAsync(employment.Id, ct);
            if (open.Any(c => c.EffectiveFrom >= date))
                return PlanFail("CONTRACT_OVERLAP", "Đã có hợp đồng bắt đầu từ ngày này hoặc sau đó.");
            plan.EndContract = open.FirstOrDefault(c => c.EffectiveTo == null || c.EffectiveTo >= date);
            plan.NewContract = ch.Contract;
            if (plan.NewCompensation == null) await PlanCarryOverAsync(plan, employment.Id, date, ct);
            plan.After.ContractNumber = number;
            plan.After.ContractType = ch.Contract.ContractType;
            plan.After.ContractTo = ch.Contract.EffectiveTo?.Date;
        }
        else if (needAmendment)
        {
            if (!plan.Before.ContractId.HasValue)
                return PlanFail("NO_CONTRACT_FOR_AMENDMENT",
                    "Chưa có hợp đồng đang hiệu lực để lập phụ lục. Hãy ký hợp đồng trước (\"Ký tiếp hợp đồng\") rồi ghi nhận thay đổi này.");
            var contract = await _context.EmploymentContracts.Include(c => c.Amendments).FirstAsync(c => c.Id == plan.Before.ContractId.Value, ct);
            var amendmentNumber = string.IsNullOrWhiteSpace(ch.Amendment?.AmendmentNumber)
                ? await NextAmendmentNumberAsync(contract.Id, ct)
                : ch.Amendment!.AmendmentNumber!.Trim().ToUpperInvariant();
            if (contract.Amendments.Any(a => a.AmendmentNumber == amendmentNumber && a.Status != ContractStatuses.Cancelled))
                return PlanFail("DUPLICATE_AMENDMENT_NUMBER", $"Hợp đồng đã có phụ lục số {amendmentNumber}.");
            plan.AmendContract = contract;
            plan.AmendmentNumber = amendmentNumber;
            plan.AmendmentSignDate = ch.Amendment?.SignDate?.Date ?? date;
        }

        if (plan.NewAssignment == null && plan.EndAssignment == null && plan.NewCompensation == null && plan.NewContract == null
            && plan.NewEmploymentStatus == null)
            return PlanFail("NO_CHANGE", "Chưa có thông tin nào thay đổi.");

        plan.Summary = BuildSummary(name, type, plan);
        return Result<Plan>.Ok(plan);
    }

    /// <summary>
    /// HĐ mới phải ghi lại mức lương: lương đang hưởng được nối tiếp sang HĐ mới từ ngày hiệu lực,
    /// để "lương hiện tại theo văn bản nào" luôn trỏ về HĐ đang hiệu lực.
    /// </summary>
    private async Task PlanCarryOverAsync(Plan plan, Guid employmentId, DateTime date, CancellationToken ct)
    {
        var package = await _context.CompensationPackages.Include(p => p.Components)
            .Where(p => p.EmploymentId == employmentId && CompensationPackageStatuses.InForce.Contains(p.Status) && p.EffectiveFrom <= date && (p.EffectiveTo == null || p.EffectiveTo >= date))
            .OrderByDescending(p => p.EffectiveFrom).FirstOrDefaultAsync(ct);
        if (package != null)
        {
            if (package.EffectiveFrom == date) plan.RelinkPackage = package;
            else plan.CarryPackage = package;
        }
        var later = await _context.CompensationPackages.AsNoTracking()
            .Where(p => p.EmploymentId == employmentId && CompensationPackageStatuses.InForce.Contains(p.Status) && p.EffectiveFrom > date)
            .OrderBy(p => p.EffectiveFrom).Select(p => (DateTime?)p.EffectiveFrom).FirstOrDefaultAsync(ct);
        if (later.HasValue)
            plan.Warnings.Add($"Đã có gói lương bắt đầu {later.Value:dd/MM/yyyy} — gói đó vẫn theo văn bản cũ, hãy gắn lại căn cứ ở tab Pháp lý nếu cần.");
    }

    // =====================================================================================
    // Áp dụng kế hoạch (ghi vào context; người gọi lưu một lần)
    // =====================================================================================

    private sealed class UndoStep
    {
        public string Kind { get; set; } = string.Empty;
        public Guid Id { get; set; }
        public DateTime? PrevTo { get; set; }
        public bool PrevPrimary { get; set; }
        public string? PrevStatus { get; set; }
        public Guid? PrevBusinessUnitId { get; set; }
        public Guid? PrevBranchId { get; set; }
        public string? PrevDepartment { get; set; }
        public string? PrevJobTitle { get; set; }
        public Guid? PrevManagerId { get; set; }
        public Guid? PrevSourceContractId { get; set; }
        public Guid? PrevSourceAmendmentId { get; set; }
    }

    private async Task ExecutePlanAsync(Plan plan, HrAction action, DecisionType type, DecisionTypeConfig config, CancellationToken ct)
    {
        var undo = new List<UndoStep>();
        var date = plan.Date;
        var lastDay = date.AddDays(-1);
        var actor = UserId;

        if (config.DecisionNumberMode == DecisionNumberModes.Auto && string.IsNullOrWhiteSpace(action.DecisionNumber))
            action.SetDecisionNumber(await AllocateDecisionNumberAsync(action.LegalEntityId, type.NumberingPattern, ct));

        if (plan.EndAssignment != null)
        {
            undo.Add(new UndoStep { Kind = "AssignmentEnd", Id = plan.EndAssignment.Id, PrevTo = plan.EndAssignment.EffectiveTo, PrevPrimary = plan.EndAssignment.IsPrimary });
            plan.EndAssignment.EndAt(lastDay);
        }
        if (plan.NewAssignment != null)
        {
            var n = plan.NewAssignment;
            var assignment = new WorkAssignment(plan.Employment.Id, plan.Employee.Id, n.BusinessUnitId, n.BranchId, n.DepartmentName, null,
                n.PositionTitle, n.JobGrade, n.ManagerEmployeeId, n.IsPrimary, date, null, Cap(n.Reason ?? type.Name, 200), n.OrgUnitId,
                null, null, n.OrgUnitPositionId, n.JobId, n.GradeId);
            assignment.LinkHrAction(action.Id);
            _context.WorkAssignments.Add(assignment);
        }

        if (plan.EndContract != null)
        {
            undo.Add(new UndoStep { Kind = "ContractEnd", Id = plan.EndContract.Id, PrevTo = plan.EndContract.EffectiveTo, PrevStatus = plan.EndContract.Status });
            plan.EndContract.Terminate(lastDay < plan.EndContract.EffectiveFrom ? plan.EndContract.EffectiveFrom : lastDay);
        }
        EmploymentContract? newContract = null;
        ContractAmendment? newAmendment = null;
        if (plan.NewContract != null)
        {
            var c = plan.NewContract;
            var number = c.ContractNumber;
            if (plan.AutoContractNumber || string.IsNullOrWhiteSpace(number))
            {
                var previewed = plan.After.ContractNumber;
                number = await new ContractNumberAllocator(_context).AllocateAsync(plan.Employment.LegalEntityId, plan.NewContractType, date, ct);
                plan.After.ContractNumber = number;
                if (number != previewed) action.SetSummary(BuildSummary(plan.PersonName, type, plan));
            }
            newContract = new EmploymentContract(plan.Employment.Id, plan.Employee.Id, number, c.ContractType,
                c.SignDate?.Date ?? date, date, c.EffectiveTo?.Date, c.SignerRepresentativeName, null,
                c.IsSigned ? ContractStatuses.Signed : ContractStatuses.Draft, Cap(action.Summary, 1000));
            newContract.LinkHrAction(action.Id);
            _context.EmploymentContracts.Add(newContract);
        }
        if (plan.AmendContract != null)
        {
            var amendmentTypeCode = AmendmentTypeCodeFor(type.SystemAction, plan.NewCompensation != null);
            var amendmentTypeId = await _context.ContractAmendmentTypes.AsNoTracking()
                .Where(t => t.Code == amendmentTypeCode && t.IsActive && (t.LegalEntityId == null || t.LegalEntityId == plan.Employment.LegalEntityId))
                .Select(t => (Guid?)t.Id).FirstOrDefaultAsync(ct);
            newAmendment = plan.AmendContract.AddAmendment(plan.AmendmentNumber!, plan.AmendmentSignDate ?? date, date, Cap(action.Summary, 1000), null, amendmentTypeId);
            newAmendment.LinkHrAction(action.Id);
        }

        if (plan.NewCompensation != null)
        {
            if (plan.EndPackage != null)
            {
                undo.Add(new UndoStep { Kind = "PackageEnd", Id = plan.EndPackage.Id, PrevTo = plan.EndPackage.EffectiveTo, PrevStatus = plan.EndPackage.Status });
                plan.EndPackage.Deactivate(lastDay < plan.EndPackage.EffectiveFrom ? plan.EndPackage.EffectiveFrom : lastDay);
            }
            var package = plan.NewCompensation.ToPackage(plan.Employment.Id, plan.Employee.Id, $"{type.Name} {date:dd/MM/yyyy}", date, actor, action.Summary);
            // Văn bản nguồn (mục 6.3): HĐ mới hoặc phụ lục lập cùng quyết định; pháp nhân tắt quy tắc phụ lục thì để trống.
            if (newContract != null) package.LinkSource(newContract.Id, null);
            else if (newAmendment != null) package.LinkSource(plan.AmendContract!.Id, newAmendment.Id);
            package.LinkHrAction(action.Id);
            _context.CompensationPackages.Add(package);
        }
        else if (newContract != null && plan.CarryPackage != null)
        {
            var old = plan.CarryPackage;
            var carried = old.CarryOver(date, $"{old.PackageName} (theo HĐ {newContract.ContractNumber})", actor, action.Summary);
            undo.Add(new UndoStep { Kind = "PackageEnd", Id = old.Id, PrevTo = old.EffectiveTo, PrevStatus = old.Status });
            old.Deactivate(lastDay);
            carried.LinkSource(newContract.Id, null);
            carried.LinkHrAction(action.Id);
            _context.CompensationPackages.Add(carried);
        }
        else if (newContract != null && plan.RelinkPackage != null)
        {
            var p = plan.RelinkPackage;
            undo.Add(new UndoStep { Kind = "PackageSource", Id = p.Id, PrevSourceContractId = p.SourceContractId, PrevSourceAmendmentId = p.SourceAmendmentId });
            p.LinkSource(newContract.Id, null);
        }

        if (plan.NewEmploymentStatus != null)
        {
            // Luôn ghi bước trả lại (kể cả khi chưa đổi) để hủy / đính chính sau ngày hiệu lực vẫn trả đúng trạng thái cũ.
            undo.Add(new UndoStep { Kind = "EmploymentStatus", Id = plan.Employment.Id, PrevStatus = plan.Employment.Status });
            undo.Add(EmployeeUndo(plan.Employee));
            // Quyết định có hiệu lực tương lai: trạng thái chỉ đổi khi đến ngày (HrmScheduledStatusService chạy nền).
            if (date <= Today)
            {
                plan.Employment.UpdateStatus(plan.NewEmploymentStatus);
                plan.Employee.SetStatus(plan.NewEmploymentStatus);
            }
        }

        if (plan.SyncEmployeeSnapshot && plan.NewAssignment is { IsPrimary: true } na)
        {
            if (undo.All(u => u.Kind != "Employee")) undo.Add(EmployeeUndo(plan.Employee));
            var jobName = plan.After.JobName ?? na.PositionTitle;
            plan.Employee.SyncWorkSnapshot(na.BusinessUnitId, na.BranchId, na.DepartmentName, Cap(jobName, 100), na.ManagerEmployeeId);
        }

        var beforeJson = JsonSerializer.Serialize(plan.Before, Json);
        var afterJson = JsonSerializer.Serialize(plan.After, Json);
        _context.EmploymentEvents.Add(new EmploymentEvent(plan.Employee.Id, plan.Employment.Id, type.SystemAction, date, action.DecisionNumber,
            beforeJson, afterJson, action.Summary, actor, action.Id));
        action.MarkApplied(actor, beforeJson, JsonSerializer.Serialize(undo, Json));
    }

    private static UndoStep EmployeeUndo(Employee e) => new()
    {
        Kind = "Employee", Id = e.Id, PrevStatus = e.Status, PrevBusinessUnitId = e.BusinessUnitId, PrevBranchId = e.BranchId,
        PrevDepartment = e.Department, PrevJobTitle = e.JobTitle, PrevManagerId = e.DirectManagerEmployeeId
    };

    /// <summary>Trả hồ sơ về như trước khi áp dụng quyết định (chưa lưu).</summary>
    private async Task RevertAsync(HrAction action, string reason, bool corrected, CancellationToken ct)
    {
        var steps = string.IsNullOrWhiteSpace(action.UndoJson)
            ? new List<UndoStep>()
            : JsonSerializer.Deserialize<List<UndoStep>>(action.UndoJson, Json) ?? new List<UndoStep>();

        // Bản ghi do quyết định tạo ra
        var created = await _context.WorkAssignments.Where(w => w.HrActionId == action.Id).ToListAsync(ct);
        _context.WorkAssignments.RemoveRange(created);
        foreach (var c in await _context.EmploymentContracts.Where(c => c.HrActionId == action.Id).ToListAsync(ct)) c.Cancel();
        foreach (var a in await _context.ContractAmendments.Where(a => a.HrActionId == action.Id).ToListAsync(ct)) a.Cancel();
        foreach (var p in await _context.CompensationPackages.Where(p => p.HrActionId == action.Id).ToListAsync(ct)) p.Cancel();

        // Bản ghi bị quyết định sửa → trả lại giá trị cũ (theo thứ tự ngược)
        foreach (var step in Enumerable.Reverse(steps))
        {
            switch (step.Kind)
            {
                case "AssignmentEnd":
                    var assignment = await _context.WorkAssignments.FirstOrDefaultAsync(w => w.Id == step.Id, ct);
                    assignment?.Restore(step.PrevTo, step.PrevPrimary);
                    break;
                case "ContractEnd":
                    var contract = await _context.EmploymentContracts.FirstOrDefaultAsync(c => c.Id == step.Id, ct);
                    contract?.Restore(step.PrevTo, step.PrevStatus ?? ContractStatuses.Signed);
                    break;
                case "PackageEnd":
                    var package = await _context.CompensationPackages.FirstOrDefaultAsync(p => p.Id == step.Id, ct);
                    package?.Restore(step.PrevTo, step.PrevStatus ?? "Approved");
                    break;
                case "PackageSource":
                    var relinked = await _context.CompensationPackages.FirstOrDefaultAsync(p => p.Id == step.Id, ct);
                    relinked?.LinkSource(step.PrevSourceContractId, step.PrevSourceAmendmentId);
                    break;
                case "EmploymentStatus":
                    var employment = await _context.Employments.FirstOrDefaultAsync(m => m.Id == step.Id, ct);
                    if (employment != null && step.PrevStatus != null) employment.UpdateStatus(step.PrevStatus);
                    break;
                case "Employee":
                    var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == step.Id, ct);
                    if (employee != null)
                    {
                        employee.SyncWorkSnapshot(step.PrevBusinessUnitId, step.PrevBranchId, step.PrevDepartment ?? employee.Department,
                            step.PrevJobTitle ?? employee.JobTitle, step.PrevManagerId);
                        if (step.PrevStatus != null) employee.SetStatus(step.PrevStatus);
                    }
                    break;
            }
        }

        _context.EmploymentEvents.Add(new EmploymentEvent(action.EmployeeId, action.EmploymentId, corrected ? "ACTION_CORRECTED" : "ACTION_REVERTED",
            action.EffectiveDate, action.DecisionNumber, null, null, reason, UserId, action.Id));
        action.MarkReverted(UserId!.Value, reason, corrected);
    }

    /// <summary>Lý do không hủy / đính chính được, hoặc null nếu được.</summary>
    private async Task<string?> RevertBlockedReasonAsync(HrAction action, bool requireSameDay, CancellationToken ct)
    {
        if (await _context.HrActions.AnyAsync(a => a.EmploymentId == action.EmploymentId && a.Status == HrActionStatuses.Submitted, ct))
            return "Nhân sự đang có thay đổi chờ duyệt. Hãy xử lý thay đổi đó trước.";
        var newer = await _context.HrActions.AnyAsync(a => a.EmploymentId == action.EmploymentId && a.Id != action.Id
            && a.Status == HrActionStatuses.Applied && a.AppliedAtUtc > action.AppliedAtUtc, ct);
        if (newer) return "Đã có thay đổi khác sau thay đổi này. Hãy hủy / đính chính từ thay đổi mới nhất trở về.";
        var appliedAt = action.AppliedAtUtc ?? DateTime.MinValue;
        var manualLater = await _context.WorkAssignments.AnyAsync(w => w.EmploymentId == action.EmploymentId && w.HrActionId != action.Id
            && w.CreatedAtUtc > appliedAt, ct);
        if (manualLater) return "Phân công công tác đã được sửa sau thay đổi này.";
        if (requireSameDay && action.AppliedAtUtc?.Date != Today)
            return "Chỉ hủy được trong ngày áp dụng. Sau đó hãy dùng \"Đính chính\" (cần quyền riêng, bắt buộc lý do).";
        return null;
    }

    // =====================================================================================
    // Quy trình duyệt (Workflow Engine) — chuyển trạng thái trong CÙNG lần lưu với quyết định
    // =====================================================================================

    private async Task<Result<HrActionResultDto>?> StartWorkflowAsync(HrAction action, CancellationToken ct)
    {
        var definition = await _context.WorkflowDefinitions.Where(d => d.Code == WorkflowCode && d.IsActive)
            .OrderByDescending(d => d.Version).FirstOrDefaultAsync(ct);
        if (definition == null) return Fail("WORKFLOW_DEFINITION_NOT_FOUND", $"Chưa cấu hình quy trình duyệt {WorkflowCode}.");
        var schema = WorkflowStateMachineParser.ParseAndValidate(definition.DefinitionJson);
        var instance = new WorkflowInstance(definition.Id, definition.Version, action.LegalEntityId, WorkflowEntityType, action.Id.ToString(),
            schema.InitialState, UserId!.Value, JsonSerializer.Serialize(new { action.Summary, action.EffectiveDate }, Json),
            workflowCode: definition.Code);
        _context.WorkflowInstances.Add(instance);
        _context.WorkflowHistories.Add(new WorkflowHistory(instance.Id, "Submit", string.Empty, schema.InitialState, UserId!.Value, "Gửi duyệt quyết định nhân sự"));
        action.AttachWorkflow(instance.Id);
        return null;
    }

    private async Task<Result> TransitionWorkflowAsync(HrAction action, string actionCode, string? comment, CancellationToken ct)
    {
        if (!action.WorkflowInstanceId.HasValue)
            return await CanAtAsync(ApprovePermission, action.LegalEntityId, ct)
                ? Result.Ok()
                : Result.Fail("FORBIDDEN", $"Bạn không có quyền {ApprovePermission} tại pháp nhân này.");

        var instance = await _context.WorkflowInstances.Include(i => i.Definition).FirstOrDefaultAsync(i => i.Id == action.WorkflowInstanceId.Value, ct);
        if (instance?.Definition == null) return Result.Fail("WORKFLOW_INSTANCE_NOT_FOUND", "Không tìm thấy quy trình duyệt của quyết định.");
        if (instance.Status != Domain.Enums.WorkflowStatus.Pending) return Result.Fail("WORKFLOW_TERMINATED", "Quy trình duyệt đã kết thúc.");
        var schema = WorkflowStateMachineParser.ParseAndValidate(instance.Definition.DefinitionJson);
        var transition = schema.FindTransition(instance.CurrentState, actionCode);
        if (transition == null) return Result.Fail("INVALID_TRANSITION", $"Không thực hiện được '{actionCode}' ở bước hiện tại.");
        // Fail-closed: bước Approve/Reject không khai báo requiredPermission vẫn bắt buộc hrm.action.approve tại pháp nhân.
        var requiredPermission = string.IsNullOrWhiteSpace(transition.RequiredPermission) ? ApprovePermission : transition.RequiredPermission;
        if (!await CanAtAsync(requiredPermission, action.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {requiredPermission} tại pháp nhân này.");
        if (transition.RequiresComment && string.IsNullOrWhiteSpace(comment))
            return Result.Fail("COMMENT_REQUIRED", "Hãy ghi ý kiến / lý do.");

        var from = instance.CurrentState;
        instance.TransitionTo(transition.ToState, transition.TargetStatus, UserId!.Value, actionCode, comments: comment, workflowCode: instance.Definition.Code);
        _context.WorkflowHistories.Add(new WorkflowHistory(instance.Id, actionCode, from, transition.ToState, UserId!.Value, comment));
        return Result.Ok();
    }

    // =====================================================================================
    // Hỗ trợ
    // =====================================================================================

    private async Task<Result<HrActionResultDto>> SaveAsync(HrAction action, List<string>? warnings = null)
    {
        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Fail("CONCURRENCY_CONFLICT", "Hồ sơ vừa được người khác cập nhật. Vui lòng tải lại và thao tác lại.");
        }
        catch (DbUpdateException ex) when (ex.InnerException?.Message.Contains("UX_Hrm_HrActions_DecisionNumber", StringComparison.Ordinal) == true
                                            || ex.InnerException?.Message.Contains("UX_Hrm_DecisionNumberSequences", StringComparison.Ordinal) == true)
        {
            return Fail("DUPLICATE_DECISION_NUMBER", "Số quyết định vừa được dùng cho quyết định khác. Vui lòng thao tác lại.");
        }
        return Result<HrActionResultDto>.Ok(new HrActionResultDto
        {
            Id = action.Id, Status = action.Status, DecisionNumber = action.DecisionNumber, Summary = action.Summary,
            Warnings = warnings ?? new List<string>()
        }, action.Status switch
        {
            HrActionStatuses.Applied => "Đã ghi nhận và áp dụng thay đổi.",
            HrActionStatuses.Submitted => "Đã gửi duyệt. Hồ sơ chỉ thay đổi khi quyết định được duyệt.",
            _ => "Đã cập nhật quyết định."
        });
    }

    private async Task<Employment?> ResolveEmploymentAsync(Guid employeeId, Guid? employmentId, bool tracked, CancellationToken ct)
    {
        var query = tracked ? _context.Employments : _context.Employments.AsNoTracking();
        var effective = EmploymentStatuses.Effective;
        return employmentId.HasValue
            ? await query.FirstOrDefaultAsync(m => m.Id == employmentId.Value && m.EmployeeId == employeeId && effective.Contains(m.Status), ct)
            : await query.Where(m => m.EmployeeId == employeeId && effective.Contains(m.Status))
                .OrderByDescending(m => m.IsPrimary).ThenByDescending(m => m.StartDate).FirstOrDefaultAsync(ct);
    }

    private async Task<DecisionTypeConfig> EffectiveConfigAsync(DecisionType type, Guid legalEntityId, CancellationToken ct)
    {
        var o = await _context.DecisionTypeOverrides.AsNoTracking().FirstOrDefaultAsync(x => x.DecisionTypeId == type.Id && x.LegalEntityId == legalEntityId, ct);
        return type.EffectiveConfig(o);
    }

    private async Task<Result<HrActionResultDto>?> CheckDecisionNumberAsync(DecisionTypeConfig config, string? number, Guid legalEntityId,
        Guid? ignoreActionId, Guid? ignoreBatchId, CancellationToken ct)
    {
        if (config.DecisionNumberMode == DecisionNumberModes.Required && string.IsNullOrWhiteSpace(number))
            return Fail("DECISION_NUMBER_REQUIRED", "Loại thay đổi này bắt buộc nhập số quyết định.");
        if (config.DecisionNumberMode is DecisionNumberModes.Hidden or DecisionNumberModes.Auto || string.IsNullOrWhiteSpace(number)) return null;
        var n = number.Trim();
        if (n.Length > 50) return Fail("DECISION_NUMBER_TOO_LONG", "Số quyết định tối đa 50 ký tự.");
        var used = await _context.HrActions.AnyAsync(a => a.LegalEntityId == legalEntityId && a.DecisionNumber == n && a.Id != ignoreActionId
            && (!ignoreBatchId.HasValue || a.BatchId != ignoreBatchId.Value)
            && (a.Status == HrActionStatuses.Submitted || a.Status == HrActionStatuses.Applied), ct);
        if (!used)
        {
            used = await _context.HrActionBatches.AnyAsync(b => b.Id != ignoreBatchId && b.CollectiveDecisionNumber == n
                && b.Status != HrActionBatchStatuses.Cancelled
                && (b.LegalEntityId == null || b.LegalEntityId == legalEntityId), ct);
        }
        return used ? Fail("DUPLICATE_DECISION_NUMBER", $"Số quyết định '{n}' đã được dùng trong pháp nhân.") : null;
    }

    private async Task<int> PeekDecisionSequenceAsync(Guid legalEntityId, CancellationToken ct)
    {
        var year = Today.Year;
        var seq = await _context.DecisionNumberSequences.AsNoTracking().FirstOrDefaultAsync(s => s.LegalEntityId == legalEntityId && s.Year == year, ct);
        return (seq?.LastValue ?? 0) + 1;
    }

    private async Task<string> AllocateDecisionNumberAsync(Guid legalEntityId, string? pattern, CancellationToken ct)
    {
        var year = Today.Year;
        var seq = await _context.DecisionNumberSequences.FirstOrDefaultAsync(s => s.LegalEntityId == legalEntityId && s.Year == year, ct)
                  ?? _context.DecisionNumberSequences.Local.FirstOrDefault(s => s.LegalEntityId == legalEntityId && s.Year == year);
        if (seq == null)
        {
            seq = new DecisionNumberSequence(legalEntityId, year);
            _context.DecisionNumberSequences.Add(seq);
        }
        var leCode = await _context.LegalEntities.Where(l => l.Id == legalEntityId).Select(l => l.Code).FirstAsync(ct);
        for (var guard = 0; guard < 1000; guard++)
        {
            var candidate = DecisionNumberPattern.Render(pattern, seq.Next(), Today, leCode);
            var used = await _context.HrActions.AnyAsync(a => a.LegalEntityId == legalEntityId && a.DecisionNumber == candidate
                && (a.Status == HrActionStatuses.Submitted || a.Status == HrActionStatuses.Applied), ct)
                || _context.HrActions.Local.Any(a => a.LegalEntityId == legalEntityId && a.DecisionNumber == candidate
                && (a.Status == HrActionStatuses.Submitted || a.Status == HrActionStatuses.Applied))
                || await _context.HrActionBatches.AnyAsync(b => b.CollectiveDecisionNumber == candidate
                && b.Status != HrActionBatchStatuses.Cancelled
                && (b.LegalEntityId == null || b.LegalEntityId == legalEntityId), ct)
                || _context.HrActionBatches.Local.Any(b => b.CollectiveDecisionNumber == candidate
                && b.Status != HrActionBatchStatuses.Cancelled
                && (b.LegalEntityId == null || b.LegalEntityId == legalEntityId));
            if (!used) return candidate;
        }
        throw new BusinessRuleViolationException("DECISION_NUMBER_EXHAUSTED", "Không cấp được số quyết định mới.");
    }

    private async Task<List<EmploymentContract>> OpenContractsAsync(Guid employmentId, CancellationToken ct)
    {
        var open = ContractStatuses.Open;
        return await _context.EmploymentContracts.Where(c => c.EmploymentId == employmentId && open.Contains(c.Status))
            .OrderByDescending(c => c.EffectiveFrom).ToListAsync(ct);
    }

    private async Task<string> NextAmendmentNumberAsync(Guid contractId, CancellationToken ct)
    {
        var count = await _context.ContractAmendments.CountAsync(a => a.ContractId == contractId && a.Status != ContractStatuses.Cancelled, ct);
        var existing = await _context.ContractAmendments.Where(a => a.ContractId == contractId).Select(a => a.AmendmentNumber).ToListAsync(ct);
        var n = count + 1;
        while (existing.Contains($"PL{n:00}")) n++;
        return $"PL{n:00}";
    }

    /// <summary>Thông tin công tác tại ngày <paramref name="date"/> (phân công chính, hợp đồng, gói lương).</summary>
    private async Task<WorkSnapshot> SnapshotAsync(Employment employment, DateTime date, CancellationToken ct)
    {
        var s = new WorkSnapshot { EmploymentStatus = employment.Status };
        var assignment = await _context.WorkAssignments.AsNoTracking()
            .Where(w => w.EmploymentId == employment.Id && w.IsPrimary && w.EffectiveFrom <= date && (w.EffectiveTo == null || w.EffectiveTo >= date))
            .OrderByDescending(w => w.EffectiveFrom).FirstOrDefaultAsync(ct);
        if (assignment != null)
        {
            s.AssignmentId = assignment.Id; s.AssignmentFrom = assignment.EffectiveFrom;
            s.OrgUnitId = assignment.OrgUnitId; s.OrgUnitPositionId = assignment.OrgUnitPositionId; s.JobId = assignment.JobId;
            s.GradeId = assignment.GradeId; s.BranchId = assignment.BranchId; s.ManagerEmployeeId = assignment.ReportingManagerEmployeeId;
            s.OrgUnitName = assignment.DepartmentName; s.PositionName = assignment.PositionTitle; s.GradeName = assignment.JobGrade;
            await FillNamesAsync(s, ct);
        }

        var open = ContractStatuses.Open;
        var contract = await _context.EmploymentContracts.AsNoTracking()
            .Where(c => c.EmploymentId == employment.Id && open.Contains(c.Status) && c.Status != ContractStatuses.Draft
                        && c.EffectiveFrom <= date && (c.EffectiveTo == null || c.EffectiveTo >= date))
            .OrderByDescending(c => c.EffectiveFrom).FirstOrDefaultAsync(ct);
        if (contract != null)
        {
            s.ContractId = contract.Id; s.ContractNumber = contract.ContractNumber; s.ContractType = contract.ContractType;
            s.ContractFrom = contract.EffectiveFrom; s.ContractTo = contract.EffectiveTo;
        }

        var package = await _context.CompensationPackages.AsNoTracking().Include(p => p.Components)
            .Where(p => p.EmploymentId == employment.Id && CompensationPackageStatuses.InForce.Contains(p.Status) && p.EffectiveFrom <= date && (p.EffectiveTo == null || p.EffectiveTo >= date))
            .OrderByDescending(p => p.EffectiveFrom).FirstOrDefaultAsync(ct);
        if (package != null)
        {
            s.BaseSalary = package.Components.Where(c => c.ComponentType == "BaseSalary").Sum(c => c.Amount);
            s.Allowances = package.Components.Where(c => c.ComponentType != "BaseSalary")
                .Select(c => new AllowanceInput
                {
                    PayComponentTypeId = c.PayComponentTypeId, Name = c.ComponentName, Amount = c.Amount, Percent = c.Percent,
                    IsInsurable = c.IsInsurable, CalculationMethod = c.CalculationMethod
                }).ToList();
            s.InsuranceSalary = package.InsuranceSalary;
        }
        return s;
    }

    private async Task FillNamesAsync(WorkSnapshot s, CancellationToken ct)
    {
        if (s.OrgUnitId.HasValue)
            s.OrgUnitName = await _context.OrgUnits.Where(u => u.Id == s.OrgUnitId).Select(u => u.Name).FirstOrDefaultAsync(ct) ?? s.OrgUnitName;
        if (s.OrgUnitPositionId.HasValue)
            s.PositionName = await _context.OrgUnitPositions.Where(p => p.Id == s.OrgUnitPositionId).Select(p => p.Name).FirstOrDefaultAsync(ct) ?? s.PositionName;
        s.JobName = s.JobId.HasValue ? await _context.Jobs.Where(j => j.Id == s.JobId).Select(j => j.Name).FirstOrDefaultAsync(ct) : null;
        if (s.GradeId.HasValue)
            s.GradeName = await _context.Grades.Where(g => g.Id == s.GradeId).Select(g => g.Name).FirstOrDefaultAsync(ct) ?? s.GradeName;
        s.BranchName = s.BranchId.HasValue ? await _context.Branches.Where(b => b.Id == s.BranchId).Select(b => b.Name).FirstOrDefaultAsync(ct) : null;
        if (s.ManagerEmployeeId.HasValue)
        {
            var manager = await _context.Employees.AsNoTracking().Where(e => e.Id == s.ManagerEmployeeId).Select(e => new { e.PartyId, e.EmployeeCode }).FirstOrDefaultAsync(ct);
            s.ManagerName = manager == null ? null : await PersonNameAsync(manager.PartyId, manager.EmployeeCode, ct);
        }
        else s.ManagerName = null;
    }

    private async Task<string> PersonNameAsync(Guid partyId, string fallback, CancellationToken ct)
    {
        var p = await _context.Persons.AsNoTracking().Where(x => x.PartyId == partyId).Select(x => new { x.LastName, x.FirstName }).FirstOrDefaultAsync(ct);
        return p == null ? fallback : $"{p.LastName} {p.FirstName}".Trim();
    }

    /// <summary>Câu tóm tắt bằng lời — người dùng đọc lại câu này thay vì soát từng ô (mục 5.2).</summary>
    private static string BuildSummary(string name, DecisionType type, Plan plan)
    {
        var b = plan.Before;
        var a = plan.After;
        var parts = new List<string>();
        void Diff(string label, string? oldValue, string? newValue)
        {
            if (string.Equals(oldValue ?? string.Empty, newValue ?? string.Empty, StringComparison.Ordinal)) return;
            parts.Add(string.IsNullOrWhiteSpace(oldValue) ? $"{label} {newValue}" : $"{label} {oldValue} → {newValue ?? "—"}");
        }

        switch (type.SystemAction)
        {
            case HrSystemActions.ConcurrentAssign when plan.NewAssignment != null:
                parts.Add($"kiêm nhiệm {plan.NewAssignment.PositionTitle} ({plan.NewAssignment.DepartmentName})");
                break;
            case HrSystemActions.EndConcurrent when plan.EndAssignment != null:
                parts.Add($"thôi kiêm nhiệm {plan.EndAssignment.PositionTitle} ({plan.EndAssignment.DepartmentName})");
                break;
            case HrSystemActions.ConfirmProbation:
                parts.Add("hết thử việc, chuyển chính thức");
                break;
            default:
                if (plan.NewAssignment != null)
                {
                    Diff("đơn vị", b.OrgUnitName, a.OrgUnitName);
                    Diff("chức vụ", b.PositionName, a.PositionName);
                    Diff("chức danh", b.JobName, a.JobName);
                    Diff("cấp bậc", b.GradeName, a.GradeName);
                    Diff("nơi làm việc", b.BranchName, a.BranchName);
                    Diff("quản lý trực tiếp", b.ManagerName, a.ManagerName);
                }
                break;
        }
        if (plan.NewContract != null) parts.Add($"ký hợp đồng {plan.After.ContractNumber}");
        if (plan.NewCompensation == null && (plan.CarryPackage != null || plan.RelinkPackage != null)) parts.Add("giữ nguyên lương, ghi theo HĐ mới");
        if (plan.AmendContract != null) parts.Add($"ký phụ lục {plan.AmendmentNumber} của HĐ {plan.AmendContract.ContractNumber}");
        if (plan.NewCompensation != null)
        {
            parts.Add(b.BaseSalary.HasValue
                ? $"lương {Money(b.BaseSalary)} → {Money(plan.NewCompensation.BaseSalary)}"
                : $"lương {Money(plan.NewCompensation.BaseSalary)}");
            var allowances = plan.NewCompensation.Allowances.Where(x => x.Amount > 0).ToList();
            if (allowances.Count > 0) parts.Add("phụ cấp " + string.Join(", ", allowances.Select(x => $"{ShortAllowanceName(x.Name)} {Money(x.Amount)}")));
            if (b.InsuranceSalary != plan.NewCompensation.InsuranceSalary)
                parts.Add($"lương đóng BHXH {Money(plan.NewCompensation.InsuranceSalary)}{(plan.NewCompensation.InsuranceSalaryOverride.HasValue ? " (HR sửa)" : string.Empty)}");
        }
        var body = parts.Count > 0 ? string.Join("; ", parts) : type.Name.ToLower(Vi);
        return $"Từ {plan.Date:dd/MM/yyyy}, {name}: {body}.";
    }

    /// <summary>Loại phụ lục (danh mục S1) cho phụ lục tự lập theo quyết định.</summary>
    private static string AmendmentTypeCodeFor(string systemAction, bool hasCompensation) => systemAction switch
    {
        HrSystemActions.ChangeCompensation => "SALARY_ADJUST",
        HrSystemActions.Relocate => "WORKPLACE_CHANGE",
        HrSystemActions.Transfer or HrSystemActions.Promote or HrSystemActions.Demote or HrSystemActions.Appoint
            or HrSystemActions.DismissPosition or HrSystemActions.ChangeGrade or HrSystemActions.ConcurrentAssign
            or HrSystemActions.EndConcurrent => "TITLE_CHANGE",
        _ => hasCompensation ? "SALARY_ADJUST" : "OTHER"
    };

    /// <summary>"Phụ cấp ăn trưa" → "ăn trưa" để câu tóm tắt không lặp "phụ cấp phụ cấp".</summary>
    private static string ShortAllowanceName(string name)
    {
        var n = name.Trim();
        return n.StartsWith("Phụ cấp ", StringComparison.OrdinalIgnoreCase) ? n[8..].Trim() : n;
    }

    private static string Money(decimal? value) => value.HasValue ? value.Value.ToString("#,##0", Vi) : "—";

    private static WorkSnapshot Clone(WorkSnapshot s) => JsonSerializer.Deserialize<WorkSnapshot>(JsonSerializer.Serialize(s, Json), Json)!;

    private static string? StripCompensation(string? json, params string[] keys)
    {
        if (string.IsNullOrWhiteSpace(json)) return json;
        try
        {
            var node = System.Text.Json.Nodes.JsonNode.Parse(json) as System.Text.Json.Nodes.JsonObject;
            if (node == null) return json;
            foreach (var k in keys) node.Remove(k);
            return node.ToJsonString();
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static string Cap(string value, int max) => value.Length > max ? value[..max] : value;
    private static DateTime Max(DateTime a, DateTime b) => a > b ? a : b;

    private async Task<bool> CanAtAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => UserId.HasValue && await _permissions.HasPermissionAsync(UserId.Value, permission, legalEntityId, cancellationToken: ct);

    private async Task<bool> HasAnyScopeAsync(string permission, CancellationToken ct)
        => UserId.HasValue && await _permissions.HasAnyScopePermissionAsync(UserId.Value, permission, ct);

    private static Result? CheckRowVersion(byte[] current, string? rowVersionBase64)
    {
        if (string.IsNullOrWhiteSpace(rowVersionBase64)) return null;
        try
        {
            return current.SequenceEqual(Convert.FromBase64String(rowVersionBase64))
                ? null
                : Result.Fail("CONCURRENCY_CONFLICT", "Quyết định vừa được người khác xử lý. Vui lòng tải lại.");
        }
        catch (FormatException)
        {
            return Result.Fail("INVALID_ROW_VERSION", "Phiên bản dữ liệu không hợp lệ. Vui lòng tải lại.");
        }
    }

    private static Result<HrActionResultDto> Fail(string code, string message) => Result<HrActionResultDto>.Fail(code, message);
    private static Result<Plan> PlanFail(string code, string message) => Result<Plan>.Fail(code, message);
}
