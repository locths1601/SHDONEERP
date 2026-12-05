using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Entities.Workflow;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Duyệt bảng công theo đơn vị — xem <see cref="ITaPeriodApprovalService"/>. Đơn vị nào / ai duyệt: <see cref="ITaUnitApprovalPolicy"/>.
/// Khởi tạo instance qua Workflow Engine (<c>PrepareStartAsync</c>); duyệt / từ chối thì service tự chuyển trạng thái instance (như
/// nhân duyệt đơn từ của T19): engine kiểm <c>requiredPermission</c> của bước nên sẽ chặn trưởng đơn vị không có quyền HR.
/// </summary>
public class TaPeriodApprovalService : ITaPeriodApprovalService
{
    public const string ManagePermission = TaPeriodWriteService.ManagePermission;
    private const string ApproveAction = "Approve";
    private const string RejectAction = "Reject";
    private const string PublishedStatus = "Published";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaUnitApprovalPolicy _policy;
    private readonly IWorkflowExecutionService _workflow;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa trong giao dịch ghi (T38) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaPeriodApprovalService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITaUnitApprovalPolicy policy, IWorkflowExecutionService workflow, ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _policy = policy;
        _workflow = workflow;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    // ------------------------------------------------------------------ Tạo / cập nhật đối tượng duyệt

    public async Task<Result<TaPeriodApprovalSyncDto>> PrepareSyncAsync(TaTimecardPeriod period, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId) return Fail<TaPeriodApprovalSyncDto>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var employees = await _context.TaTimecardDays.AsNoTracking()
            .Where(d => d.PeriodId == period.Id && !d.IsDeleted)
            .Select(d => d.EmployeeId).Distinct().ToListAsync(ct);
        var members = (await _context.TaTimecardApprovalEmployees.AsNoTracking()
            .Where(m => m.PeriodId == period.Id).Select(m => m.EmployeeId).ToListAsync(ct)).ToHashSet();
        var missing = employees.Where(e => !members.Contains(e)).ToList();
        var summary = new TaPeriodApprovalSyncDto();
        if (missing.Count == 0) return Result<TaPeriodApprovalSyncDto>.Ok(summary);

        var units = await _policy.UnitsOfEmployeesAsync(period, missing, ct);
        var approvals = await _context.TaTimecardApprovals.Where(a => a.PeriodId == period.Id).ToDictionaryAsync(a => a.OrgUnitId, ct);
        summary.EmployeesWithoutUnitCount = missing.Count(e => units.GetValueOrDefault(e) == null);

        foreach (var group in missing.Where(e => units.GetValueOrDefault(e) != null).GroupBy(e => units[e]!.Value).OrderBy(g => g.Key))
        {
            if (!approvals.TryGetValue(group.Key, out var approval))
            {
                approval = new TaTimecardApproval(period.Id, group.Key);
                var approverUserId = await AssignableApproverAsync(period, group.Key, 1, (await UsersOfEmployeesAsync(group.ToList(), ct)).ToHashSet(), ct);
                var started = await _workflow.PrepareStartAsync(new StartWorkflowRequest
                {
                    WorkflowCode = TaPeriodApprovalWorkflow.Code,
                    LegalEntityId = period.LegalEntityId,
                    EntityType = TaPeriodApprovalWorkflow.EntityType,
                    EntityId = approval.Id.ToString(),
                    AssignedUserId = approverUserId,
                    PayloadJson = TaPeriodApprovalWorkflow.PayloadJson(group.Key, approverUserId),
                    InitialComment = approverUserId.HasValue
                        ? $"Kỳ {period.Code}: gửi duyệt bảng công đơn vị tới trưởng đơn vị"
                        : $"Kỳ {period.Code}: gửi duyệt bảng công đơn vị tới người có quyền duyệt (không tìm được trưởng đơn vị có tài khoản)"
                }, ct);
                if (!started.Success || started.Data == null)
                    return Fail<TaPeriodApprovalSyncDto>(started.ErrorCode ?? "WORKFLOW_START_FAILED", started.Message ?? "Không khởi tạo được quy trình duyệt bảng công đơn vị.");
                approval.AttachWorkflow(started.Data.InstanceId, started.Data.ToState);
                _context.TaTimecardApprovals.Add(approval);
                approvals[group.Key] = approval;
                summary.CreatedApprovalCount++;
            }
            else if (await TaPeriodApprovalWorkflow.ResetAsync(_context, approval, userId, TaPeriodApprovalWorkflow.DataChangedComment, ct))
            {
                summary.ResetApprovalCount++;
            }

            foreach (var employeeId in group)
                _context.TaTimecardApprovalEmployees.Add(new TaTimecardApprovalEmployee(approval.Id, period.Id, employeeId));
            summary.AddedEmployeeCount += group.Count();
        }
        return Result<TaPeriodApprovalSyncDto>.Ok(summary);
    }

    public async Task<Result<TaPeriodApprovalSyncDto>> SyncAsync(Guid periodId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is null) return Fail<TaPeriodApprovalSyncDto>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var period = await _context.TaTimecardPeriods.FirstOrDefaultAsync(p => p.Id == periodId, ct);
        if (period == null) return Fail<TaPeriodApprovalSyncDto>("NOT_FOUND", "Không tìm thấy kỳ công.");
        if (!await HasAsync(ManagePermission, period.LegalEntityId, ct))
            return Fail<TaPeriodApprovalSyncDto>("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân của kỳ công này.");
        if (period.IsLocked) return TaPeriodLock.Error<TaPeriodApprovalSyncDto>(Locked(period));
        if (period.Status != TaPeriodStatuses.ManagerApproving)
            return Fail<TaPeriodApprovalSyncDto>("TA_PERIOD_NOT_APPROVING", $"Kỳ công {period.Code} không ở bước quản lý duyệt.");

        var prepared = await PrepareSyncAsync(period, ct);
        if (!prepared.Success) return prepared;
        var saved = await SaveAsync(period, ct);
        if (!saved.Success) return Fail<TaPeriodApprovalSyncDto>(saved.ErrorCode!, saved.Message!);
        var s = prepared.Data!;
        return Result<TaPeriodApprovalSyncDto>.Ok(s, s.AddedEmployeeCount == 0
            ? "Mọi nhân viên có ngày công trong kỳ đã thuộc một đơn vị duyệt."
            : $"Đã thêm {s.AddedEmployeeCount} nhân viên vào đơn vị duyệt ({s.CreatedApprovalCount} đơn vị mới, {s.ResetApprovalCount} đơn vị về chờ duyệt).");
    }

    // ------------------------------------------------------------------ Duyệt / từ chối

    public Task<Result> ApproveAsync(Guid id, TaPeriodApprovalDecisionRequest request, CancellationToken ct = default)
        => DecideAsync(id, approve: true, request, ct);

    public Task<Result> RejectAsync(Guid id, TaPeriodApprovalDecisionRequest request, CancellationToken ct = default)
        => DecideAsync(id, approve: false, request, ct);

    private async Task<Result> DecideAsync(Guid id, bool approve, TaPeriodApprovalDecisionRequest request, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } userId) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var approval = await _context.TaTimecardApprovals.FirstOrDefaultAsync(a => a.Id == id, ct);
        if (approval == null) return Result.Fail("NOT_FOUND", "Không tìm thấy bảng công đơn vị.");
        var period = await _context.TaTimecardPeriods.FirstAsync(p => p.Id == approval.PeriodId, ct);
        var instance = approval.WorkflowInstanceId.HasValue
            ? await _context.WorkflowInstances.Include(i => i.Definition).FirstOrDefaultAsync(i => i.Id == approval.WorkflowInstanceId.Value, ct)
            : null;

        // 1. Chỉ người được giao, hoặc người có quyền duyệt thay tại pháp nhân của kỳ (engine không tự kiểm điều này).
        var isAssignee = instance?.AssignedUserId is { } assignee && assignee == userId;
        if (!isAssignee && !await HasAsync(TaPeriodApprovalWorkflow.ApprovePermission, period.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", "Bảng công đơn vị này không được giao cho bạn duyệt và bạn không có quyền duyệt thay tại pháp nhân của kỳ.");

        // 2. T38 (TBD – default applied, tách nhiệm vụ — như nhân duyệt đơn T29): người có bảng công trong đơn vị không quyết định
        //    đơn vị đó, kể cả khi được giao hay có quyền duyệt thay; người đã quyết định một cấp của vòng duyệt này không quyết định cấp sau.
        var memberUsers = await UsersOfEmployeesAsync(await _context.TaTimecardApprovalEmployees.AsNoTracking()
            .Where(m => m.ApprovalId == approval.Id).Select(m => m.EmployeeId).ToListAsync(ct), ct);
        if (memberUsers.Contains(userId))
            return Result.Fail("FORBIDDEN", "Bạn không thể tự duyệt / từ chối bảng công đơn vị có bảng công của chính mình. Người duyệt cấp kế tiếp hoặc người có quyền duyệt khác sẽ quyết định.");

        if (TaRowVersion.Check(approval.RowVersion, request.RowVersionBase64) is { } stale) return stale;
        if (period.IsLocked) return TaPeriodLock.Error(Locked(period));
        if (period.Status != TaPeriodStatuses.ManagerApproving)
            return Result.Fail("TA_PERIOD_NOT_APPROVING", $"Kỳ công {period.Code} không ở bước quản lý duyệt.");
        if (!approval.IsOpenForDecision)
            return Result.Fail("TA_UNIT_APPROVAL_NOT_PENDING", "Bảng công đơn vị này không còn chờ duyệt.");
        if (instance?.Definition == null || instance.Status != WorkflowStatus.Pending)
            return Result.Fail("WORKFLOW_TERMINATED", "Quy trình duyệt của đơn vị đã kết thúc.");
        var earlierDeciders = await DecidersOfThisRoundAsync(instance.Id, ct);
        if (earlierDeciders.Contains(userId))
            return Result.Fail("FORBIDDEN", "Bạn đã quyết định một cấp trước của bảng công đơn vị này; cấp sau phải do người khác quyết định.");

        var action = approve ? ApproveAction : RejectAction;
        var schema = WorkflowStateMachineParser.ParseAndValidate(await SchemaJsonAsync(instance, ct));
        var transition = schema.FindTransition(instance.CurrentState, action);
        if (transition == null)
            return Result.Fail("INVALID_TRANSITION", $"Không thực hiện được '{action}' ở bước hiện tại của quy trình.");
        var comment = string.IsNullOrWhiteSpace(request.Comment) ? null : request.Comment.Trim();
        if (comment == null && (!approve || transition.RequiresComment))
            return Result.Fail("COMMENT_REQUIRED", "Phải ghi lý do khi từ chối bảng công đơn vị.");
        if (comment is { Length: > TaTimecardApproval.CommentMaxLength })
            return Result.Fail("COMMENT_TOO_LONG", $"Ý kiến tối đa {TaTimecardApproval.CommentMaxLength} ký tự.");

        // Bước trung gian của quy trình nhiều cấp: giao cấp kế tiếp theo quy tắc đơn vị duyệt.
        Guid? nextAssignee = instance.AssignedUserId;
        if (approve && transition.TargetStatus == WorkflowStatus.Pending)
            nextAssignee = await AssignableApproverAsync(period, approval.OrgUnitId, LevelOf(schema, transition.ToState),
                memberUsers.Concat(earlierDeciders).Append(userId).ToHashSet(), ct);

        // --- Mọi kiểm tra đã đạt: từ đây mới thay đổi entity ---
        try
        {
            if (!approve) approval.Reject(transition.ToState, comment!);
            else if (transition.TargetStatus == WorkflowStatus.Pending) approval.MoveToStep(transition.ToState, comment);
            else approval.Approve(transition.ToState, comment, DateTime.UtcNow);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
        var fromState = instance.CurrentState;
        instance.TransitionTo(transition.ToState, transition.TargetStatus, userId, action, nextAssignedUserId: nextAssignee,
            comments: comment, workflowCode: instance.Definition.Code);
        _context.WorkflowHistories.Add(new WorkflowHistory(instance.Id, action, fromState, transition.ToState, userId, comment));

        var saved = await SaveAsync(period, ct);
        if (!saved.Success) return saved;
        return Result.Ok(!approve ? "Đã từ chối bảng công đơn vị."
            : approval.Status == TaTimecardApprovalStatuses.Approved ? "Đã duyệt bảng công đơn vị." : "Đã duyệt, chuyển cấp duyệt tiếp theo.");
    }

    // ------------------------------------------------------------------ Gửi duyệt lại

    public async Task<Result> ResubmitAsync(Guid id, TaPeriodApprovalResubmitRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var approval = await _context.TaTimecardApprovals.FirstOrDefaultAsync(a => a.Id == id, ct);
        if (approval == null) return Result.Fail("NOT_FOUND", "Không tìm thấy bảng công đơn vị.");
        var period = await _context.TaTimecardPeriods.FirstAsync(p => p.Id == approval.PeriodId, ct);
        if (!await HasAsync(ManagePermission, period.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân của kỳ công này.");
        if (TaRowVersion.Check(approval.RowVersion, request.RowVersionBase64) is { } stale) return stale;
        if (period.IsLocked) return TaPeriodLock.Error(Locked(period));
        if (period.Status != TaPeriodStatuses.ManagerApproving)
            return Result.Fail("TA_PERIOD_NOT_APPROVING", $"Kỳ công {period.Code} không ở bước quản lý duyệt.");
        if (approval.Status != TaTimecardApprovalStatuses.Rejected)
            return Result.Fail("TA_UNIT_APPROVAL_NOT_REJECTED", "Chỉ gửi duyệt lại được bảng công đơn vị đã bị từ chối.");

        await TaPeriodApprovalWorkflow.ResetAsync(_context, approval, userId, "HR gửi duyệt lại bảng công đơn vị.", ct);
        var saved = await SaveAsync(period, ct);
        return saved.Success ? Result.Ok("Đã gửi duyệt lại bảng công đơn vị.") : saved;
    }

    // ------------------------------------------------------------------ Hỗ trợ

    /// <summary>
    /// T38: người duyệt cấp <paramref name="level"/> theo <see cref="ITaUnitApprovalPolicy"/>; người đó thuộc <paramref name="excluded"/>
    /// (có bảng công trong đơn vị, hoặc đã quyết định một cấp trước) thì lấy người duyệt cấp kế tiếp theo cây, hết người thì NULL
    /// (= người có quyền <c>ta.timecard.approve</c>).
    /// </summary>
    private async Task<Guid?> AssignableApproverAsync(TaTimecardPeriod period, Guid orgUnitId, int level, IReadOnlySet<Guid> excluded, CancellationToken ct)
    {
        for (var candidateLevel = level; candidateLevel < level + MaxApproverSkips; candidateLevel++)
        {
            var candidate = await _policy.ApproverAsync(period, orgUnitId, candidateLevel, ct);
            if (candidate is not { } user || !excluded.Contains(user)) return candidate;
        }
        return null;
    }

    private const int MaxApproverSkips = 12;

    /// <summary>Tài khoản gắn với các nhân viên đã cho (nhân viên không có tài khoản bị bỏ qua).</summary>
    private async Task<List<Guid>> UsersOfEmployeesAsync(List<Guid> employeeIds, CancellationToken ct)
        => employeeIds.Count == 0
            ? new List<Guid>()
            : await _context.Employees.AsNoTracking()
                .Where(e => employeeIds.Contains(e.Id) && e.UserId != null)
                .Select(e => e.UserId!.Value)
                .ToListAsync(ct);

    /// <summary>Người đã "Approve" một cấp của instance kể từ lần về chờ duyệt gần nhất (vòng duyệt hiện tại).</summary>
    private async Task<List<Guid>> DecidersOfThisRoundAsync(Guid instanceId, CancellationToken ct)
    {
        var history = await _context.WorkflowHistories.AsNoTracking()
            .Where(h => h.InstanceId == instanceId && (h.Action == ApproveAction || h.Action == TaPeriodApprovalWorkflow.ResetAction))
            .OrderBy(h => h.OccurredAtUtc)
            .Select(h => new { h.Action, h.ActorUserId })
            .ToListAsync(ct);
        var lastReset = history.FindLastIndex(h => h.Action == TaPeriodApprovalWorkflow.ResetAction);
        return history.Skip(lastReset + 1).Select(h => h.ActorUserId).ToList();
    }

    /// <summary>Cấp của một trạng thái chờ: trạng thái đầu = 1, mỗi lần "Approve" sang một trạng thái chờ khác thì cộng 1.</summary>
    private static int LevelOf(WorkflowSchema schema, string state)
    {
        var current = schema.InitialState;
        for (var level = 1; level <= schema.States.Count; level++)
        {
            if (string.Equals(current, state, StringComparison.OrdinalIgnoreCase)) return level;
            var next = schema.FindTransition(current, ApproveAction);
            if (next == null || next.TargetStatus != WorkflowStatus.Pending) break;
            current = next.ToState;
        }
        return 1;
    }

    /// <summary>Lưu; T38: kiểm lại kỳ đã khóa trong giao dịch ghi (kỳ có thể vừa bị khóa sau lúc đọc kỳ ở trên).</summary>
    private async Task<Result> SaveAsync(TaTimecardPeriod period, CancellationToken ct)
    {
        try
        {
            return await _periodLock.SaveChangesUnlessLockedAsync(period.LegalEntityId, period.FromDate, period.ToDate, ct) ?? Result.Ok();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Bảng công đơn vị vừa được người khác xử lý. Vui lòng tải lại và thao tác lại.");
        }
        catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Đơn vị duyệt của kỳ vừa được người khác cập nhật. Vui lòng tải lại và thao tác lại.");
        }
    }

    /// <summary>JSON của ĐÚNG phiên bản quy trình mà instance đã ghim; chưa có bản ghi phiên bản thì dùng JSON trên header.</summary>
    private async Task<string> SchemaJsonAsync(WorkflowInstance instance, CancellationToken ct)
        => await _context.WorkflowDefinitionVersions.AsNoTracking()
               .Where(v => v.DefinitionId == instance.DefinitionId && v.Version == instance.DefinitionVersion && v.Status == PublishedStatus)
               .Select(v => v.DefinitionJson)
               .FirstOrDefaultAsync(ct)
           ?? instance.Definition!.DefinitionJson;

    private Task<bool> HasAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissionResolver, _currentUser.UserId, permission, legalEntityId, ct);

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);

    /// <summary>T31: thay đổi trong kỳ đã khóa trả cùng một mã với mọi đường ghi khác của module.</summary>
    private static TaLockedPeriod Locked(TaTimecardPeriod period)
        => new(period.Id, period.Code, period.FromDate, period.ToDate) { LegalEntityId = period.LegalEntityId };
}
