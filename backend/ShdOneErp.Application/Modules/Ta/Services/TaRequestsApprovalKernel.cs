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
///
/// Cấp bổ sung (TA-DEC-04, T29): lúc gửi, <see cref="ITaApprovalLevelPlanner"/> trả các cấp mà đơn khớp điều kiện; chuỗi cấp
/// (quản lý trực tiếp + các cấp đó) được CHỐT vào <see cref="TaRequestApprovalStep"/>. Duyệt một cấp chưa phải cấp cuối =
/// hành động <c>ApproveLevel</c> (instance sang <c>PendingExtraApproval</c>, giao người duyệt cấp sau); cấp cuối = <c>Approve</c>.
/// Đơn một cấp không có dòng bước nào — y như T19.
/// </summary>
public class TaApprovalKernel : ITaApprovalKernel
{
    private const string ApproveAction = "Approve";
    /// <summary>Duyệt một cấp chưa phải cấp cuối — transition có ở phiên bản 2 của quy trình (migration 20261205_0169).</summary>
    public const string ApproveLevelAction = "ApproveLevel";
    private const string DirectManagerLevel = "Quản lý trực tiếp";
    private const string RejectAction = "Reject";
    private const string CancelAction = "Cancel";
    private const string CancelledState = "Cancelled";
    private const string PublishedStatus = "Published";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaCurrentEmployeeResolver _employeeResolver;
    private readonly IWorkflowExecutionService _workflow;
    private readonly ITaApprovalLevelPlanner _levels;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="levels">Bộ lập cấp bổ sung; bỏ trống = bộ mặc định đọc <c>Ta_ApprovalLevelRules</c> qua cùng DbContext.</param>
    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaApprovalKernel(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITaCurrentEmployeeResolver employeeResolver, IWorkflowExecutionService workflow, ITaApprovalLevelPlanner? levels = null,
        ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _employeeResolver = employeeResolver;
        _workflow = workflow;
        _levels = levels ?? new TaApprovalLevelPlanner(context);
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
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
        if (await RefuseIfLockedAsync(request, ct) is { } locked) return Fail<TaApprovalRouting>(locked);

        if (typeChecks != null && await typeChecks(ct) is { } typeError) return Fail<TaApprovalRouting>(typeError);

        var (approverUserId, ownerUserId) = await ResolveApproverAsync(request.EmployeeId, ct);
        var chain = await PlanChainAsync(request, approverUserId, ownerUserId, ct);
        if (chain.Count > 1 && !await SupportsExtraLevelsAsync(type, ct))
            return Fail<TaApprovalRouting>("APPROVAL_LEVELS_UNSUPPORTED",
                $"{type.DisplayName} cần {chain.Count} cấp duyệt nhưng quy trình duyệt đang dùng chỉ có một cấp. Hãy báo quản trị hệ thống.");

        var levelsNote = chain.Count > 1 ? $" ({chain.Count} cấp duyệt)" : string.Empty;
        var started = await _workflow.PrepareStartAsync(new StartWorkflowRequest
        {
            WorkflowCode = type.WorkflowCode,
            LegalEntityId = request.LegalEntityId,
            EntityType = type.WorkflowEntityType,
            EntityId = request.Id.ToString(),
            AssignedUserId = approverUserId,
            InitialComment = approverUserId.HasValue
                ? $"Gửi duyệt {Lower(type)} tới quản lý trực tiếp{levelsNote}"
                : $"Gửi duyệt {Lower(type)} tới người có quyền duyệt (không tìm được quản lý trực tiếp có tài khoản){levelsNote}"
        }, ct);
        if (!started.Success || started.Data == null)
            return Fail<TaApprovalRouting>(started.ErrorCode ?? "WORKFLOW_START_FAILED", started.Message ?? "Không khởi tạo được quy trình duyệt.");

        request.MarkSubmitted(started.Data.InstanceId, userId);
        if (chain.Count > 1)
        {
            for (var i = 0; i < chain.Count; i++)
                _context.TaRequestApprovalSteps.Add(new TaRequestApprovalStep(started.Data.InstanceId, request.RequestType, request.Id, i + 1,
                    chain[i].RuleId == Guid.Empty ? null : chain[i].RuleId, chain[i].Description, chain[i].ApproverUserId));
        }
        return Result<TaApprovalRouting>.Ok(new TaApprovalRouting(started.Data.InstanceId, approverUserId));
    }

    /// <summary>
    /// Chuỗi cấp của đơn: cấp 1 quản lý trực tiếp, rồi các cấp bổ sung khớp điều kiện. Người duyệt cấp bổ sung là chủ đơn →
    /// cấp đó chuyển cho người có quyền duyệt thay; đã là người duyệt của một cấp trước → không thêm lần nữa.
    /// </summary>
    private async Task<List<TaPlannedApprovalLevel>> PlanChainAsync(TaRequestBase request, Guid? directManagerUserId, Guid? ownerUserId, CancellationToken ct)
    {
        var chain = new List<TaPlannedApprovalLevel> { new(Guid.Empty, DirectManagerLevel, directManagerUserId) };
        foreach (var level in await _levels.PlanAsync(request, ct))
        {
            var approver = level.ApproverUserId == ownerUserId ? null : level.ApproverUserId;
            if (approver.HasValue && chain.Any(c => c.ApproverUserId == approver)) continue;
            chain.Add(level with { ApproverUserId = approver });
        }
        return chain;
    }

    /// <summary>Phiên bản quy trình mà instance mới sẽ ghim có hành động duyệt chuyển cấp (phiên bản 2 trở đi).</summary>
    private async Task<bool> SupportsExtraLevelsAsync(TaRequestTypeDescriptor type, CancellationToken ct)
    {
        var definition = await _context.WorkflowDefinitions.AsNoTracking()
            .Where(d => d.Code == type.WorkflowCode && d.IsActive)
            .OrderByDescending(d => d.Version)
            .Select(d => new { d.Id, d.Version, d.DefinitionJson })
            .FirstOrDefaultAsync(ct);
        if (definition == null) return false;
        var json = await _context.WorkflowDefinitionVersions.AsNoTracking()
                       .Where(v => v.DefinitionId == definition.Id && v.Version == definition.Version && v.Status == PublishedStatus)
                       .Select(v => v.DefinitionJson)
                       .FirstOrDefaultAsync(ct)
                   ?? definition.DefinitionJson;
        var schema = WorkflowStateMachineParser.ParseAndValidate(json);
        return schema.FindTransition(schema.InitialState, ApproveLevelAction) is { } forward
               && schema.FindTransition(forward.ToState, ApproveAction) != null;
    }

    /// <summary>
    /// Người duyệt cấp 1 = quản lý trực tiếp: <c>ReportingManagerEmployeeId</c> của phân công công việc chính đang hiệu lực,
    /// không có thì <c>DirectManagerEmployeeId</c> trên hồ sơ. Trả NULL (→ người có quyền duyệt của pháp nhân, Q-APPR-1) khi
    /// không có quản lý, quản lý chưa có tài khoản / tài khoản bị vô hiệu, hoặc quản lý chính là chủ đơn.
    /// </summary>
    private async Task<(Guid? Approver, Guid? Owner)> ResolveApproverAsync(Guid employeeId, CancellationToken ct)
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
        var owner = employee?.UserId;
        if (managerId == null || managerId == employeeId) return (null, owner);

        var managerUserId = await _context.Employees.AsNoTracking().Where(e => e.Id == managerId && !e.IsDeleted)
            .Select(e => e.UserId).FirstOrDefaultAsync(ct);
        if (managerUserId == null || managerUserId == owner) return (null, owner);
        return (await _context.Users.AsNoTracking().AnyAsync(u => u.Id == managerUserId && u.IsActive, ct) ? managerUserId : null, owner);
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

        // 3. Đơn nhiều cấp: mỗi cấp một người — ai đã quyết định một cấp không quyết định tiếp cấp sau (kể cả HR duyệt thay).
        var steps = instance == null
            ? new List<TaRequestApprovalStep>()
            : await _context.TaRequestApprovalSteps.Where(s => s.WorkflowInstanceId == instance.Id).OrderBy(s => s.LevelNo).ToListAsync(ct);
        if (steps.Any(s => s.DecidedByUserId == userId))
            return Result.Fail("FORBIDDEN", "Bạn đã quyết định một cấp trước của đơn này; cấp sau phải do người khác quyết định.");

        if (TaRowVersion.Check(request.RowVersion, decision.RowVersionBase64) is { } stale) return stale;
        if (request.Status != TaRequestStatuses.Submitted)
            return Result.Fail("REQUEST_NOT_PENDING", "Đơn không còn ở trạng thái chờ duyệt.");
        // T31 (G16): duyệt (kể cả duyệt một cấp) đơn có ngày thuộc kỳ đã khóa bị từ chối; từ chối đơn thì vẫn được.
        if (approve && await RefuseIfLockedAsync(request, ct) is { } locked) return locked;
        if (instance?.Definition == null || instance.Status != WorkflowStatus.Pending)
            return Result.Fail("WORKFLOW_TERMINATED", "Quy trình duyệt của đơn đã kết thúc. Hãy hủy đơn và lập đơn mới.");

        var current = steps.FirstOrDefault(s => s.Status == TaApprovalStepStatuses.Pending);
        if (steps.Count > 0 && current == null)
            return Result.Fail("WORKFLOW_TERMINATED", "Quy trình duyệt của đơn đã kết thúc. Hãy hủy đơn và lập đơn mới.");
        var next = current == null ? null : steps.FirstOrDefault(s => s.LevelNo == current.LevelNo + 1);
        var forward = approve && next != null;

        var action = forward ? ApproveLevelAction : approve ? ApproveAction : RejectAction;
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
        // Chuyển cấp: giao người duyệt cấp sau. Kết thúc: giữ người được giao để lịch sử còn biết đơn từng được giao cho ai.
        instance.TransitionTo(transition.ToState, transition.TargetStatus, userId, action,
            nextAssignedUserId: forward ? next!.ApproverUserId : instance.AssignedUserId,
            comments: comment, workflowCode: instance.Definition.Code);
        _context.WorkflowHistories.Add(new WorkflowHistory(instance.Id, action, fromState, transition.ToState, userId, comment));
        current?.Decide(approve, userId);

        if (forward)
        {
            next!.Activate();
            request.MarkLevelApproved(userId);
            return Result.Ok($"Đã duyệt cấp {current!.LevelNo}/{steps.Count}; {Lower(type)} chuyển tới cấp {next.LevelNo} ({next.Description}).");
        }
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
        // T31: hủy đơn ĐÃ DUYỆT làm đổi bảng công của các ngày trong đơn; đơn nháp / đang chờ thì hủy được.
        if (wasApproved && await RefuseIfLockedAsync(request, ct) is { } locked) return locked;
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
                foreach (var step in await _context.TaRequestApprovalSteps.Where(s => s.WorkflowInstanceId == instance.Id).ToListAsync(ct))
                    step.CancelIfOpen();
            }
        }
        request.MarkCancelled(userId, reason);
        return Result.Ok($"Đã hủy {Lower(type)}.");
    }

    public async Task<Result> SaveAsync(CancellationToken ct = default)
    {
        // T31 / T38: mọi đơn sắp lưu mà làm đổi bảng công — đơn mới (kể cả nháp), đơn vừa gửi / duyệt, đơn đã duyệt vừa bị hủy — được
        // kiểm lại kỳ đã khóa TRONG giao dịch ghi (ITaPeriodLockGuard.WriteAsync): kỳ có thể vừa bị khóa sau bước kiểm tra ở trên.
        var affecting = _context.ChangeTracker.Entries<TaRequestBase>().Where(AffectsTimecard).Select(e => e.Entity).ToList();
        try
        {
            if (affecting.Count == 0)
            {
                await _context.SaveChangesAsync(ct);
                return Result.Ok();
            }
            return await _periodLock.WriteAsync(affecting.Select(r => r.LegalEntityId).ToList(), async () =>
            {
                foreach (var request in affecting)
                    if (await RefuseIfLockedAsync(request, ct) is { } locked) return locked;
                await _context.SaveChangesAsync(ct);
                return Result.Ok();
            }, ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Đơn vừa được người khác xử lý. Vui lòng tải lại và thao tác lại.");
        }
    }

    // ------------------------------------------------------------------ Hỗ trợ

    /// <summary>T31: lỗi <c>TA_PERIOD_LOCKED</c> khi khoảng ngày của đơn chạm kỳ đã khóa của pháp nhân của đơn; NULL = được.</summary>
    private Task<Result?> RefuseIfLockedAsync(TaRequestBase request, CancellationToken ct)
        => _periodLock.RefuseIfLockedAsync(request.LegalEntityId, request.EffectFromDate, request.EffectToDate, ct);

    /// <summary>Đơn mới, đơn vừa chuyển sang chờ duyệt / đã duyệt, hoặc đơn đã duyệt vừa bị hủy.</summary>
    private static bool AffectsTimecard(Microsoft.EntityFrameworkCore.ChangeTracking.EntityEntry<TaRequestBase> entry)
    {
        if (entry.State == EntityState.Added) return true;
        if (entry.State != EntityState.Modified) return false;
        var original = entry.Property(r => r.Status).OriginalValue;
        var current = entry.Entity.Status;
        if (original == current) return false;
        return current is TaRequestStatuses.Submitted or TaRequestStatuses.Approved
               || (original == TaRequestStatuses.Approved && current == TaRequestStatuses.Cancelled);
    }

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
