using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.WorkTasks.DTOs;
using ShdOneErp.Application.Modules.WorkTasks.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.WorkTasks;

namespace ShdOneErp.Application.Modules.WorkTasks.Services;

/// <summary>
/// Write-side công việc. Quy tắc nghiệp vụ: docs/task/TASK_MODULE_BUSINESS_ANALYSIS_V1.md
///   - Vòng đời (mục 4) do aggregate <see cref="WorkTask"/> bảo đảm.
///   - Vai trò trên từng việc (người thực hiện / người giao / cấp trên / reviewer / approver / quản trị) kiểm tra tại đây.
///   - Người rà soát/duyệt giải theo cấu hình (User → OrgUnit → Default) trừ khi người tạo ghi đè (R-REV-02).
/// </summary>
public class WorkTaskWriteService : IWorkTaskWriteService
{
    private readonly IShdOneErpDbContext _context;
    private readonly WorkTaskAccess _access;

    public WorkTaskWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _access = new WorkTaskAccess(context, currentUser, permissionResolver);
    }

    // =====================================================================
    // TẠO / SỬA
    // =====================================================================

    public async Task<Result<Guid>> CreateAsync(SaveWorkTaskRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermCreate, cancellationToken);
        if (denied is not null) return denied;
        var me = _access.UserId!.Value;

        var assigneeId = request.AssigneeUserId ?? me;
        var assigneeContext = await _access.GetUserContextAsync(assigneeId, cancellationToken);
        var assignError = await _access.CheckCanAssignAsync(assigneeId, assigneeContext, cancellationToken);
        if (assignError is not null) return Result<Guid>.Fail("FORBIDDEN", assignError);

        var relations = WorkTaskAccess.ToRelationInputs(request.Relations);
        var relationError = await ValidateRelationTypesAsync(relations, cancellationToken);
        if (relationError is not null) return relationError;

        var parentError = await ValidateParentAsync(request.ParentTaskId, null, cancellationToken);
        if (parentError is not null) return parentError;

        try
        {
            var planned = WorkTaskAccess.ToDateOnly(request.PlannedDate);
            var task = new WorkTask(WorkTaskAccess.NewTaskCode(WorkTaskAccess.TodayVn), request.Title, assigneeId, planned, me);
            task.UpdateDetails(
                request.Title, request.Description, request.Priority, request.Session,
                planned, WorkTaskAccess.ToDateOnly(request.DueDate), request.EstimatedHours,
                request.OrgUnitId ?? assigneeContext.OrgUnitId, assigneeContext.LegalEntityId,
                request.ParentTaskId, me);

            await ApplyReviewFlowAsync(task, request, assigneeContext, cancellationToken);
            task.ReplaceRelations(relations, me);

            _context.WorkTasks.Add(task);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(task.Id, $"Đã tạo công việc {task.Code}.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result<Guid>> UpdateAsync(Guid id, SaveWorkTaskRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermEdit, cancellationToken);
        if (denied is not null) return denied;
        var me = _access.UserId!.Value;

        var task = await LoadAsync(id, includeRelations: true, cancellationToken);
        if (task is null) return NotFound();
        if (!WorkTaskAccess.RowVersionMatches(task.RowVersion, request.RowVersion)) return WorkTaskAccess.ConcurrencyConflict();
        if (!await _access.IsOwnerSideAsync(task, cancellationToken)) return WorkTaskAccess.Forbidden();

        var assigneeId = request.AssigneeUserId ?? task.AssigneeUserId;
        var assigneeContext = await _access.GetUserContextAsync(assigneeId, cancellationToken);
        if (assigneeId != task.AssigneeUserId)
        {
            // Đổi người thực hiện = giao lại: phải là phía người giao (không tự đẩy việc cho người khác).
            if (!await _access.IsAssignerSideAsync(task, cancellationToken))
                return WorkTaskAccess.Forbidden("Chỉ người giao việc, cấp trên hoặc quản trị được đổi người thực hiện.");
            var assignError = await _access.CheckCanAssignAsync(assigneeId, assigneeContext, cancellationToken);
            if (assignError is not null) return Result<Guid>.Fail("FORBIDDEN", assignError);
        }

        var relations = WorkTaskAccess.ToRelationInputs(request.Relations);
        var relationError = await ValidateRelationTypesAsync(relations, cancellationToken);
        if (relationError is not null) return relationError;

        var parentError = await ValidateParentAsync(request.ParentTaskId, task.Id, cancellationToken);
        if (parentError is not null) return parentError;

        try
        {
            var planned = WorkTaskAccess.ToDateOnly(request.PlannedDate);
            task.AssignTo(assigneeId, me);
            task.UpdateDetails(
                request.Title, request.Description, request.Priority, request.Session,
                planned, WorkTaskAccess.ToDateOnly(request.DueDate), request.EstimatedHours,
                request.OrgUnitId ?? assigneeContext.OrgUnitId, assigneeContext.LegalEntityId ?? task.LegalEntityId,
                request.ParentTaskId, me);

            if (!task.IsInApprovalFlow)
                await ApplyReviewFlowAsync(task, request, assigneeContext, cancellationToken);

            task.ReplaceRelations(relations, me);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(task.Id, "Đã cập nhật công việc.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return WorkTaskAccess.ConcurrencyConflict();
        }
    }

    // =====================================================================
    // VÒNG ĐỜI
    // =====================================================================

    public Task<Result<Guid>> StartAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default) =>
        TransitionAsync(id, request.RowVersion, Actor.Assignee, WorkTaskAccess.PermEdit,
            (t, me) => t.Start(me), "Đã bắt đầu công việc.", cancellationToken);

    public Task<Result<Guid>> BlockAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default) =>
        TransitionAsync(id, request.RowVersion, Actor.Assignee, WorkTaskAccess.PermEdit,
            (t, me) => t.Block(request.Note ?? string.Empty, me), "Đã ghi nhận khó khăn.", cancellationToken);

    public Task<Result<Guid>> UnblockAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default) =>
        TransitionAsync(id, request.RowVersion, Actor.OwnerSide, WorkTaskAccess.PermEdit,
            (t, me) => t.Unblock(request.Note, me), "Đã gỡ khó khăn, công việc tiếp tục.", cancellationToken);

    public Task<Result<Guid>> SubmitAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default) =>
        TransitionAsync(id, request.RowVersion, Actor.Assignee, WorkTaskAccess.PermEdit,
            (t, me) => t.Submit(request.Note ?? string.Empty, WorkTaskAccess.TodayVn, me), "Đã nộp kết quả công việc.", cancellationToken);

    public Task<Result<Guid>> ReviewAsync(Guid id, WorkTaskDecisionRequest request, CancellationToken cancellationToken = default) =>
        TransitionAsync(id, request.RowVersion, Actor.Reviewer, WorkTaskAccess.PermApprove,
            (t, me) => t.Review(request.Accepted, request.Note, WorkTaskAccess.TodayVn, me),
            request.Accepted ? "Đã xác nhận rà soát đạt." : "Đã trả lại công việc.", cancellationToken);

    public Task<Result<Guid>> ApproveAsync(Guid id, WorkTaskDecisionRequest request, CancellationToken cancellationToken = default) =>
        TransitionAsync(id, request.RowVersion, Actor.Approver, WorkTaskAccess.PermApprove,
            (t, me) => t.Approve(request.Accepted, request.Note, WorkTaskAccess.TodayVn, me),
            request.Accepted ? "Đã phê duyệt kết quả công việc." : "Đã từ chối kết quả công việc.", cancellationToken);

    public Task<Result<Guid>> CancelAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default) =>
        TransitionAsync(id, request.RowVersion, Actor.AssignerSide, WorkTaskAccess.PermEdit,
            (t, me) => t.Cancel(request.Note ?? string.Empty, me), "Đã huỷ công việc.", cancellationToken);

    public Task<Result<Guid>> ReopenAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default) =>
        TransitionAsync(id, request.RowVersion, Actor.Reopener, WorkTaskAccess.PermEdit,
            (t, me) => t.Reopen(request.Note ?? string.Empty, me), "Đã mở lại công việc.", cancellationToken);

    public Task<Result<Guid>> DeleteAsync(Guid id, WorkTaskActionRequest request, CancellationToken cancellationToken = default) =>
        TransitionAsync(id, request.RowVersion, Actor.AssignerSide, WorkTaskAccess.PermDelete,
            (t, me) => t.SoftDelete(me), "Đã xoá công việc.", cancellationToken);

    public async Task<Result<Guid>> AddWorkLogAsync(Guid id, AddWorkLogRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermEdit, cancellationToken);
        if (denied is not null) return denied;
        var me = _access.UserId!.Value;

        var task = await LoadAsync(id, includeRelations: false, cancellationToken);
        if (task is null) return NotFound();
        // Nhật ký là "tôi đã làm gì" — chỉ người thực hiện ghi (V1).
        if (task.AssigneeUserId != me)
            return WorkTaskAccess.Forbidden("Chỉ người thực hiện được ghi nhật ký tiến độ.");

        var today = WorkTaskAccess.TodayVn;
        var logDate = WorkTaskAccess.ToDateOnly(request.LogDate) ?? today;

        var dayTotal = await _context.WorkTaskWorkLogs
            .Where(l => l.CreatedByUserId == me && l.LogDate == logDate)
            .SumAsync(l => (decimal?)l.Hours, cancellationToken) ?? 0m;
        if (dayTotal + request.Hours > 24)
            return Result<Guid>.Fail("VALIDATION_ERROR", $"Tổng giờ ghi nhận trong ngày {logDate:dd/MM/yyyy} vượt quá 24 giờ (đã ghi {dayTotal:0.##} giờ).");

        try
        {
            var log = task.AddWorkLog(logDate, request.Hours, request.ProgressPercent, request.Content,
                request.Difficulty, request.NextPlan, today, WorkTaskAccess.MaxBackfillDays, me);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(log.Id, "Đã ghi nhật ký tiến độ.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return WorkTaskAccess.ConcurrencyConflict();
        }
    }

    // =====================================================================
    // CAPABILITIES & PREVIEW
    // =====================================================================

    public async Task<WorkTaskCapabilitiesDto> GetCapabilitiesAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var caps = new WorkTaskCapabilitiesDto();
        var me = _access.UserId;
        if (!me.HasValue) return caps;

        var task = await LoadAsync(id, includeRelations: false, cancellationToken);
        if (task is null) return caps;

        var canEditPerm = await _access.HasPermissionAsync(WorkTaskAccess.PermEdit, cancellationToken);
        var canApprovePerm = await _access.HasPermissionAsync(WorkTaskAccess.PermApprove, cancellationToken);
        var canDeletePerm = await _access.HasPermissionAsync(WorkTaskAccess.PermDelete, cancellationToken);
        var isAssignee = task.AssigneeUserId == me;
        var isOwnerSide = await _access.IsOwnerSideAsync(task, cancellationToken);
        var isAssignerSide = await _access.IsAssignerSideAsync(task, cancellationToken);
        var canManage = await _access.CanManageAsync(task.LegalEntityId, cancellationToken);
        var s = task.Status;

        caps.CanEdit = canEditPerm && isOwnerSide && !task.IsClosed;
        caps.CanStart = canEditPerm && isAssignee && s == WorkTaskStatus.Todo;
        caps.CanBlock = canEditPerm && isAssignee && s is WorkTaskStatus.Todo or WorkTaskStatus.InProgress;
        caps.CanUnblock = canEditPerm && isOwnerSide && s == WorkTaskStatus.Blocked;
        caps.CanSubmit = canEditPerm && isAssignee && s is WorkTaskStatus.Todo or WorkTaskStatus.InProgress or WorkTaskStatus.Blocked;
        caps.CanLogWork = canEditPerm && isAssignee && !task.IsClosed;
        caps.CanReview = canApprovePerm && s == WorkTaskStatus.InReview && (task.ReviewerUserId == me || canManage);
        caps.CanApprove = canApprovePerm && s == WorkTaskStatus.PendingApproval && (task.ApproverUserId == me || canManage);
        caps.CanCancel = canEditPerm && isAssignerSide && !task.IsClosed;
        caps.CanReopen = canEditPerm && s == WorkTaskStatus.Done && (task.ApproverUserId == me || canManage);
        caps.CanDelete = canDeletePerm && isAssignerSide && s is WorkTaskStatus.Todo or WorkTaskStatus.Cancelled;
        return caps;
    }

    public async Task<Result<ResolvedReviewFlowDto>> PreviewReviewFlowAsync(Guid? assigneeUserId, Guid? orgUnitId, string? priority, CancellationToken cancellationToken = default)
    {
        if (!_access.UserId.HasValue)
            return Result<ResolvedReviewFlowDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var assigneeId = assigneeUserId ?? _access.UserId.Value;
        var ctx = await _access.GetUserContextAsync(assigneeId, cancellationToken);
        var flow = await ResolveFlowAsync(assigneeId, orgUnitId ?? ctx.OrgUnitId, ctx.LegalEntityId,
            priority ?? WorkTaskPriority.Normal, ctx.ManagerUserId, cancellationToken);

        var userIds = new[] { flow.ReviewerUserId, flow.ApproverUserId }.Where(x => x.HasValue).Select(x => x!.Value).ToList();
        var names = await _context.Users.Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName }).ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken);
        var ruleName = flow.RuleId.HasValue
            ? await _context.WorkTaskReviewRules.Where(r => r.Id == flow.RuleId).Select(r => r.Name).FirstOrDefaultAsync(cancellationToken)
            : null;

        return Result<ResolvedReviewFlowDto>.Ok(new ResolvedReviewFlowDto
        {
            RequiresReview = flow.RequiresReview,
            ReviewerUserId = flow.ReviewerUserId,
            ReviewerName = flow.ReviewerUserId.HasValue ? names.GetValueOrDefault(flow.ReviewerUserId.Value) : null,
            RequiresApproval = flow.RequiresApproval,
            ApproverUserId = flow.ApproverUserId,
            ApproverName = flow.ApproverUserId.HasValue ? names.GetValueOrDefault(flow.ApproverUserId.Value) : null,
            RuleId = flow.RuleId,
            RuleName = ruleName,
            Notes = flow.Notes.ToList()
        });
    }

    // =====================================================================
    // HELPERS
    // =====================================================================

    private enum Actor { Assignee, OwnerSide, AssignerSide, Reviewer, Approver, Reopener }

    private async Task<Result<Guid>> TransitionAsync(
        Guid id,
        string? rowVersion,
        Actor actor,
        string permission,
        Action<WorkTask, Guid> apply,
        string successMessage,
        CancellationToken ct)
    {
        var denied = await _access.EnsurePermissionAsync(permission, ct);
        if (denied is not null) return denied;
        var me = _access.UserId!.Value;

        var task = await LoadAsync(id, includeRelations: false, ct);
        if (task is null) return NotFound();
        if (!WorkTaskAccess.RowVersionMatches(task.RowVersion, rowVersion)) return WorkTaskAccess.ConcurrencyConflict();

        var allowed = actor switch
        {
            Actor.Assignee => task.AssigneeUserId == me,
            Actor.OwnerSide => await _access.IsOwnerSideAsync(task, ct),
            Actor.AssignerSide => await _access.IsAssignerSideAsync(task, ct),
            Actor.Reviewer => task.ReviewerUserId == me || await _access.CanManageAsync(task.LegalEntityId, ct),
            Actor.Approver or Actor.Reopener => task.ApproverUserId == me || await _access.CanManageAsync(task.LegalEntityId, ct),
            _ => false
        };
        if (!allowed)
        {
            return WorkTaskAccess.Forbidden(actor switch
            {
                Actor.Assignee => "Chỉ người thực hiện được thực hiện thao tác này.",
                Actor.Reviewer => "Bạn không phải người rà soát của công việc này.",
                Actor.Approver or Actor.Reopener => "Bạn không phải người phê duyệt của công việc này.",
                _ => "Bạn không có quyền thao tác trên công việc này."
            });
        }

        // Không tự rà soát / tự duyệt kể cả khi có quyền quản trị (R-REV-01).
        if (actor is Actor.Reviewer or Actor.Approver && task.AssigneeUserId == me)
            return Result<Guid>.Fail("SELF_REVIEW_NOT_ALLOWED", "Không thể tự rà soát / phê duyệt công việc của chính mình.");

        try
        {
            apply(task, me);
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(task.Id, successMessage);
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return WorkTaskAccess.ConcurrencyConflict();
        }
    }

    private async Task ApplyReviewFlowAsync(WorkTask task, SaveWorkTaskRequest request, WorkTaskUserContext assigneeContext, CancellationToken ct)
    {
        var me = _access.UserId;
        if (request.OverrideReviewFlow)
        {
            await EnsureActiveUserAsync(request.RequiresReview ? request.ReviewerUserId : null, "rà soát", ct);
            await EnsureActiveUserAsync(request.RequiresApproval ? request.ApproverUserId : null, "phê duyệt", ct);
            task.SetReviewFlow(request.RequiresReview, request.ReviewerUserId, request.RequiresApproval, request.ApproverUserId, me);
            return;
        }

        var flow = await ResolveFlowAsync(task.AssigneeUserId, task.OrgUnitId, task.LegalEntityId, task.Priority, assigneeContext.ManagerUserId, ct);
        task.SetReviewFlow(flow.RequiresReview, flow.ReviewerUserId, flow.RequiresApproval, flow.ApproverUserId, me);
        foreach (var note in flow.Notes)
            task.NoteSkippedStep(note, me);
    }

    private async Task<ResolvedReviewFlow> ResolveFlowAsync(Guid assigneeId, Guid? orgUnitId, Guid? legalEntityId, string priority, Guid? managerUserId, CancellationToken ct)
    {
        var rules = await _context.WorkTaskReviewRules
            .Where(r => r.IsActive && !r.IsDeleted
                        && (r.TargetType == ReviewRuleTargetType.Default
                            || (r.TargetType == ReviewRuleTargetType.User && r.TargetUserId == assigneeId)
                            || (r.TargetType == ReviewRuleTargetType.OrgUnit && r.TargetOrgUnitId == orgUnitId)))
            .ToListAsync(ct);
        return ReviewRuleResolver.Resolve(rules, assigneeId, orgUnitId, legalEntityId, priority, managerUserId);
    }

    private async Task EnsureActiveUserAsync(Guid? userId, string stepName, CancellationToken ct)
    {
        if (!userId.HasValue) return;
        if (!await _context.Users.AnyAsync(u => u.Id == userId.Value && u.IsActive, ct))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Người {stepName} không tồn tại hoặc đã ngừng hoạt động.");
    }

    private async Task<Result<Guid>?> ValidateRelationTypesAsync(IReadOnlyList<WorkTaskRelationInput> relations, CancellationToken ct)
    {
        if (relations.Count == 0) return null;

        var codes = relations.Select(r => r.EntityType).Distinct().ToList();
        var types = await _context.WorkTaskRelationEntityTypes
            .Where(t => codes.Contains(t.Code) && t.IsActive)
            .ToDictionaryAsync(t => t.Code, ct);

        foreach (var r in relations)
        {
            if (!types.TryGetValue(r.EntityType, out var type))
                return Result<Guid>.Fail("VALIDATION_ERROR", $"Loại đầu mối '{r.EntityType}' không hợp lệ.");
            if (r.Role != WorkTaskRelationRole.Related && !type.CanBeContact)
                return Result<Guid>.Fail("VALIDATION_ERROR", $"'{type.Name}' chỉ dùng làm liên kết tham chiếu, không làm đầu mối.");
            if (type.HasLookup && !r.EntityId.HasValue)
                return Result<Guid>.Fail("VALIDATION_ERROR", $"Đầu mối loại '{type.Name}' phải chọn từ danh sách trong hệ thống.");
            if (r.DisplayName.Length > 300)
                return Result<Guid>.Fail("VALIDATION_ERROR", "Tên đầu mối tối đa 300 ký tự.");
        }
        return null;
    }

    private async Task<Result<Guid>?> ValidateParentAsync(Guid? parentId, Guid? selfId, CancellationToken ct)
    {
        if (!parentId.HasValue) return null;
        if (parentId == selfId)
            return Result<Guid>.Fail("VALIDATION_ERROR", "Công việc không thể là việc cha của chính nó.");

        var parent = await _context.WorkTasks
            .Where(t => t.Id == parentId.Value && !t.IsDeleted)
            .Select(t => new { t.ParentTaskId })
            .FirstOrDefaultAsync(ct);
        if (parent is null)
            return Result<Guid>.Fail("VALIDATION_ERROR", "Công việc cha không tồn tại.");
        if (parent.ParentTaskId.HasValue)
            return Result<Guid>.Fail("VALIDATION_ERROR", "V1 chỉ hỗ trợ một cấp việc con — việc cha đã là việc con của việc khác.");
        return null;
    }

    private Task<WorkTask?> LoadAsync(Guid id, bool includeRelations, CancellationToken ct)
    {
        IQueryable<WorkTask> q = _context.WorkTasks;
        if (includeRelations) q = q.Include(t => t.Relations);
        return q.FirstOrDefaultAsync(t => t.Id == id && !t.IsDeleted, ct);
    }

    private static Result<Guid> NotFound() => Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy công việc.");
}
