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

    public TaPeriodApprovalService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITaUnitApprovalPolicy policy, IWorkflowExecutionService workflow)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _policy = policy;
        _workflow = workflow;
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
                var approverUserId = await _policy.ApproverAsync(period, group.Key, 1, ct);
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
        var saved = await SaveAsync(ct);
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

        if (TaRowVersion.Check(approval.RowVersion, request.RowVersionBase64) is { } stale) return stale;
        if (period.IsLocked) return TaPeriodLock.Error(Locked(period));
        if (period.Status != TaPeriodStatuses.ManagerApproving)
            return Result.Fail("TA_PERIOD_NOT_APPROVING", $"Kỳ công {period.Code} không ở bước quản lý duyệt.");
        if (!approval.IsOpenForDecision)
            return Result.Fail("TA_UNIT_APPROVAL_NOT_PENDING", "Bảng công đơn vị này không còn chờ duyệt.");
        if (instance?.Definition == null || instance.Status != WorkflowStatus.Pending)
            return Result.Fail("WORKFLOW_TERMINATED", "Quy trình duyệt của đơn vị đã kết thúc.");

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
            nextAssignee = await _policy.ApproverAsync(period, approval.OrgUnitId, LevelOf(schema, transition.ToState), ct);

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

        var saved = await SaveAsync(ct);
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
        var saved = await SaveAsync(ct);
        return saved.Success ? Result.Ok("Đã gửi duyệt lại bảng công đơn vị.") : saved;
    }

    // ------------------------------------------------------------------ Hỗ trợ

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

    private async Task<Result> SaveAsync(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return Result.Ok();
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
