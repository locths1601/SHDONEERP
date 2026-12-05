using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Nhân duyệt của đơn TA — xem <see cref="ITaApprovalKernel"/>. Không biết gì về loại đơn cụ thể: chỉ làm việc với
/// <see cref="TaRequestBase"/> và <see cref="TaRequestTypeDescriptor"/>.
///
/// Khởi tạo quy trình đi qua Workflow Engine (<c>PrepareStartAsync</c>). Bước duyệt / từ chối / hủy thì nhân duyệt tự chuyển
/// trạng thái instance (như HRM): engine kiểm <c>requiredPermission</c> của bước nên sẽ chặn quản lý trực tiếp — người
/// được giao nhưng không có quyền HR. <c>requiredPermission</c> trong định nghĩa vẫn giữ để endpoint workflow chung
/// không cho người ngoài HR tác động vào instance của TA.
/// </summary>
public class TaApprovalKernel : ITaApprovalKernel
{
    private const string ApproveAction = "Approve";
    private const string RejectAction = "Reject";
    private const string CancelAction = "Cancel";
    private const string CancelledState = "Cancelled";
    private const string PublishedStatus = "Published";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaCurrentEmployeeResolver _employeeResolver;
    private readonly IWorkflowExecutionService _workflow;

    public TaApprovalKernel(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITaCurrentEmployeeResolver employeeResolver, IWorkflowExecutionService workflow)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _employeeResolver = employeeResolver;
        _workflow = workflow;
    }

    // ------------------------------------------------------------------ Lập đơn

    public async Task<Result<TaRequestOwner>> ResolveOwnerAsync(TaRequestTypeDescriptor type, TaRequestActor actor, Guid? employeeId, CancellationToken ct = default)
    {
        if (actor == TaRequestActor.Self)
        {
            var mine = await _employeeResolver.ResolveAsync(ct);
            return mine.Success
                ? Result<TaRequestOwner>.Ok(new TaRequestOwner(mine.Data!.EmployeeId, mine.Data.LegalEntityId, mine.Data.UserId))
                : Result<TaRequestOwner>.Fail(mine.ErrorCode!, mine.Message!);
        }

        if (_currentUser.UserId is not { } userId)
            return Result<TaRequestOwner>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var employee = await _context.Employees.AsNoTracking()
            .Where(e => e.Id == employeeId && !e.IsDeleted)
            .Select(e => new { e.Id, e.LegalEntityId })
            .FirstOrDefaultAsync(ct);
        // Không phân biệt "không tồn tại" với "ngoài phạm vi" để không lộ nhân viên của pháp nhân khác.
        if (employee == null || !await HasAsync(type.CreatePermission, employee.LegalEntityId, ct))
            return Result<TaRequestOwner>.Fail("FORBIDDEN", $"Bạn không có quyền lập {Lower(type)} thay nhân viên này.");
        return Result<TaRequestOwner>.Ok(new TaRequestOwner(employee.Id, employee.LegalEntityId, userId));
    }

    // ------------------------------------------------------------------ Gửi duyệt

    public async Task<Result<TaApprovalRouting>> SubmitAsync(TaRequestBase request, TaRequestTypeDescriptor type, TaRequestActor actor, string? rowVersionBase64,
        Func<CancellationToken, Task<Result?>>? typeChecks = null, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Fail<TaApprovalRouting>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var access = await CheckOwnerAccessAsync(request, type, actor, type.CreatePermission, ct);
        if (access != null) return Fail<TaApprovalRouting>(access);
        if (rowVersionBase64 != null && TaRowVersion.Check(request.RowVersion, rowVersionBase64) is { } stale) return Fail<TaApprovalRouting>(stale);
        if (request.Status != TaRequestStatuses.Draft)
            return Fail<TaApprovalRouting>("REQUEST_NOT_DRAFT", "Chỉ gửi duyệt được đơn nháp.");

        if (typeChecks != null && await typeChecks(ct) is { } typeError) return Fail<TaApprovalRouting>(typeError);

        var approverUserId = await ResolveApproverAsync(request.EmployeeId, ct);
        var started = await _workflow.PrepareStartAsync(new StartWorkflowRequest
        {
            WorkflowCode = type.WorkflowCode,
            LegalEntityId = request.LegalEntityId,
            EntityType = type.WorkflowEntityType,
            EntityId = request.Id.ToString(),
            AssignedUserId = approverUserId,
            InitialComment = approverUserId.HasValue
                ? $"Gửi duyệt {Lower(type)} tới quản lý trực tiếp"
                : $"Gửi duyệt {Lower(type)} tới người có quyền duyệt (không tìm được quản lý trực tiếp có tài khoản)"
        }, ct);
        if (!started.Success || started.Data == null)
            return Fail<TaApprovalRouting>(started.ErrorCode ?? "WORKFLOW_START_FAILED", started.Message ?? "Không khởi tạo được quy trình duyệt.");

        request.MarkSubmitted(started.Data.InstanceId, userId);
        return Result<TaApprovalRouting>.Ok(new TaApprovalRouting(started.Data.InstanceId, approverUserId));
    }

    /// <summary>
    /// Người duyệt cấp 1 = quản lý trực tiếp: <c>ReportingManagerEmployeeId</c> của phân công công việc chính đang hiệu lực,
    /// không có thì <c>DirectManagerEmployeeId</c> trên hồ sơ. Trả NULL (→ người có quyền duyệt của pháp nhân, Q-APPR-1) khi
    /// không có quản lý, quản lý chưa có tài khoản / tài khoản bị vô hiệu, hoặc quản lý chính là chủ đơn.
    /// </summary>
    private async Task<Guid?> ResolveApproverAsync(Guid employeeId, CancellationToken ct)
    {
        var today = TaClock.Today().ToDateTime(TimeOnly.MinValue);
        var employee = await _context.Employees.AsNoTracking().Where(e => e.Id == employeeId)
            .Select(e => new { e.UserId, e.DirectManagerEmployeeId }).FirstOrDefaultAsync(ct);
        var assignedManagerId = await _context.WorkAssignments.AsNoTracking()
            .Where(w => w.EmployeeId == employeeId && w.EffectiveFrom <= today && (w.EffectiveTo == null || w.EffectiveTo >= today))
            .OrderByDescending(w => w.IsPrimary).ThenByDescending(w => w.EffectiveFrom)
            .Select(w => w.ReportingManagerEmployeeId)
            .FirstOrDefaultAsync(ct);
        var managerId = assignedManagerId ?? employee?.DirectManagerEmployeeId;
        if (managerId == null || managerId == employeeId) return null;

        var managerUserId = await _context.Employees.AsNoTracking().Where(e => e.Id == managerId && !e.IsDeleted)
            .Select(e => e.UserId).FirstOrDefaultAsync(ct);
        if (managerUserId == null || managerUserId == employee?.UserId) return null;
        return await _context.Users.AsNoTracking().AnyAsync(u => u.Id == managerUserId && u.IsActive, ct) ? managerUserId : null;
    }

    // ------------------------------------------------------------------ Duyệt / từ chối

    public async Task<Result> DecideAsync(TaRequestBase request, TaRequestTypeDescriptor type, bool approve, TaRequestDecisionRequest decision, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var instance = request.WorkflowInstanceId.HasValue
            ? await _context.WorkflowInstances.Include(i => i.Definition).FirstOrDefaultAsync(i => i.Id == request.WorkflowInstanceId.Value, ct)
            : null;

        // 1. Chỉ người được giao, hoặc người có quyền duyệt thay tại pháp nhân của đơn (engine không tự kiểm điều này).
        var isAssignee = instance?.AssignedUserId == userId;
        if (!isAssignee && !await HasAsync(type.ApprovePermission, request.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"{type.DisplayName} này không được giao cho bạn duyệt và bạn không có quyền duyệt thay tại pháp nhân của đơn.");

        // 2. Chủ đơn không tự duyệt, kể cả khi có quyền duyệt thay.
        var ownerUserId = await _context.Employees.AsNoTracking().Where(e => e.Id == request.EmployeeId).Select(e => e.UserId).FirstOrDefaultAsync(ct);
        if (ownerUserId == userId)
            return Result.Fail("FORBIDDEN", "Bạn không thể tự duyệt đơn của chính mình.");

        if (TaRowVersion.Check(request.RowVersion, decision.RowVersionBase64) is { } stale) return stale;
        if (request.Status != TaRequestStatuses.Submitted)
            return Result.Fail("REQUEST_NOT_PENDING", "Đơn không còn ở trạng thái chờ duyệt.");
        if (instance?.Definition == null || instance.Status != WorkflowStatus.Pending)
            return Result.Fail("WORKFLOW_TERMINATED", "Quy trình duyệt của đơn đã kết thúc. Hãy hủy đơn và lập đơn mới.");

        var action = approve ? ApproveAction : RejectAction;
        var schema = WorkflowStateMachineParser.ParseAndValidate(await SchemaJsonAsync(instance, ct));
        var transition = schema.FindTransition(instance.CurrentState, action);
        if (transition == null)
            return Result.Fail("INVALID_TRANSITION", $"Không thực hiện được '{action}' ở bước hiện tại của quy trình.");
        var comment = string.IsNullOrWhiteSpace(decision.Comment) ? null : decision.Comment.Trim();
        if (comment == null && (!approve || transition.RequiresComment))
            return Result.Fail("COMMENT_REQUIRED", "Phải ghi lý do khi từ chối đơn.");
        if (comment is { Length: > 1000 })
            return Result.Fail("COMMENT_TOO_LONG", "Ý kiến tối đa 1000 ký tự.");

        // --- Mọi kiểm tra đã đạt: từ đây mới thay đổi entity ---
        var fromState = instance.CurrentState;
        // Giữ người được giao trên instance đã kết thúc để lịch sử còn biết đơn từng được giao cho ai.
        instance.TransitionTo(transition.ToState, transition.TargetStatus, userId, action, nextAssignedUserId: instance.AssignedUserId,
            comments: comment, workflowCode: instance.Definition.Code);
        _context.WorkflowHistories.Add(new WorkflowHistory(instance.Id, action, fromState, transition.ToState, userId, comment));
        if (approve) request.MarkApproved(userId, comment);
        else request.MarkRejected(userId, comment!);
        return Result.Ok(approve ? $"Đã duyệt {Lower(type)}." : $"Đã từ chối {Lower(type)}.");
    }

    // ------------------------------------------------------------------ Hủy

    public async Task<Result> CancelAsync(TaRequestBase request, TaRequestTypeDescriptor type, TaRequestActor actor, TaRequestCancelRequest cancel, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var access = await CheckOwnerAccessAsync(request, type, actor, type.ApprovePermission, ct);
        if (access != null) return access;
        if (TaRowVersion.Check(request.RowVersion, cancel.RowVersionBase64) is { } stale) return stale;

        var wasApproved = request.Status == TaRequestStatuses.Approved;
        if (request.Status is not (TaRequestStatuses.Draft or TaRequestStatuses.Submitted or TaRequestStatuses.Approved))
            return Result.Fail("REQUEST_ALREADY_CLOSED", "Đơn đã kết thúc, không hủy được.");
        // Q-LEAVE-1: nhân viên tự hủy đơn đã duyệt chỉ khi chưa tới ngày đầu của đơn; từ ngày đó trở đi HR hủy.
        if (actor == TaRequestActor.Self && wasApproved && TaClock.Today() >= request.EffectFromDate)
            return Result.Fail("CANCEL_REQUIRES_HR", "Đơn đã duyệt và đã tới ngày bắt đầu — hãy liên hệ Phòng Nhân sự để hủy.");
        var reason = string.IsNullOrWhiteSpace(cancel.Reason) ? null : cancel.Reason.Trim();
        if (reason == null && (actor == TaRequestActor.Hr || wasApproved))
            return Result.Fail("REASON_REQUIRED", wasApproved ? "Phải ghi lý do khi hủy đơn đã duyệt." : "Phải ghi lý do khi hủy đơn thay nhân viên.");
        if (reason is { Length: > 1000 })
            return Result.Fail("REASON_TOO_LONG", "Lý do tối đa 1000 ký tự.");

        if (request.WorkflowInstanceId.HasValue)
        {
            var instance = await _context.WorkflowInstances.Include(i => i.Definition).FirstOrDefaultAsync(i => i.Id == request.WorkflowInstanceId.Value, ct);
            if (instance != null)
            {
                // Quy trình đã kết thúc (đơn đã duyệt) không chuyển trạng thái được nữa: chỉ ghi thêm dòng lịch sử hủy.
                var fromState = instance.CurrentState;
                if (instance.Status == WorkflowStatus.Pending)
                    instance.Cancel(userId, reason, instance.Definition?.Code ?? type.WorkflowCode);
                _context.WorkflowHistories.Add(new WorkflowHistory(instance.Id, CancelAction, fromState, CancelledState, userId, reason));
            }
        }
        request.MarkCancelled(userId, reason);
        return Result.Ok($"Đã hủy {Lower(type)}.");
    }

    public async Task<Result> SaveAsync(CancellationToken ct = default)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return Result.Ok();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Đơn vừa được người khác xử lý. Vui lòng tải lại và thao tác lại.");
        }
    }

    // ------------------------------------------------------------------ Hỗ trợ

    /// <summary>
    /// Tự phục vụ: đơn phải là của nhân viên gắn với tài khoản đăng nhập (đơn của người khác coi như không tồn tại).
    /// HR: cần <paramref name="hrPermission"/> tại pháp nhân của đơn.
    /// </summary>
    private async Task<Result?> CheckOwnerAccessAsync(TaRequestBase request, TaRequestTypeDescriptor type, TaRequestActor actor, string hrPermission, CancellationToken ct)
    {
        if (actor == TaRequestActor.Self)
        {
            var mine = await _employeeResolver.ResolveAsync(ct);
            if (!mine.Success) return Result.Fail(mine.ErrorCode!, mine.Message!);
            return mine.Data!.EmployeeId == request.EmployeeId ? null : Result.Fail("NOT_FOUND", $"Không tìm thấy {Lower(type)}.");
        }
        return await HasAsync(hrPermission, request.LegalEntityId, ct)
            ? null
            : Result.Fail("FORBIDDEN", $"Bạn không có quyền {hrPermission} tại pháp nhân của đơn.");
    }

    private Task<bool> HasAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissionResolver, _currentUser.UserId, permission, legalEntityId, ct);

    /// <summary>JSON của ĐÚNG phiên bản quy trình mà instance đã ghim; định nghĩa chưa có bản ghi phiên bản thì dùng JSON trên header.</summary>
    private async Task<string> SchemaJsonAsync(WorkflowInstance instance, CancellationToken ct)
        => await _context.WorkflowDefinitionVersions.AsNoTracking()
               .Where(v => v.DefinitionId == instance.DefinitionId && v.Version == instance.DefinitionVersion && v.Status == PublishedStatus)
               .Select(v => v.DefinitionJson)
               .FirstOrDefaultAsync(ct)
           ?? instance.Definition!.DefinitionJson;

    private static string Lower(TaRequestTypeDescriptor type) => char.ToLowerInvariant(type.DisplayName[0]) + type.DisplayName[1..];

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
    private static Result<T> Fail<T>(Result error) => Result<T>.Fail(error.ErrorCode!, error.Message!, error.Details);
}
