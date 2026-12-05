using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.WorkTasks.DTOs;
using ShdOneErp.Application.Modules.WorkTasks.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.WorkTasks;

namespace ShdOneErp.Application.Modules.WorkTasks.Services;

/// <summary>
/// Công việc định kỳ (mục 3.3): quản lý mẫu lặp & sinh lần xuất hiện.
///   R-REC-01 sinh trước GenerateAheadDays ngày (job nền + khi mở "Hôm nay").
///   R-REC-02 idempotent — đã có (RecurrenceId, OccurrenceDate, Session) thì bỏ qua; unique index là chốt chặn cuối.
///   R-REC-04 sửa mẫu chỉ ảnh hưởng lần sinh sau.
///   R-REC-06 đầu mối của mẫu được sao chép sang từng lần sinh.
/// </summary>
public class WorkTaskRecurrenceService : IWorkTaskRecurrenceService
{
    private const int MaxPreviewDays = 62;
    /// <summary>Không sinh bù quá khứ xa hơn số ngày này (tránh bùng nổ khi mẫu bị bỏ lâu).</summary>
    private const int MaxCatchUpDays = 7;

    private readonly IShdOneErpDbContext _context;
    private readonly WorkTaskAccess _access;

    public WorkTaskRecurrenceService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _access = new WorkTaskAccess(context, currentUser, permissionResolver);
    }

    public async Task<Result<Guid>> CreateAsync(SaveRecurrenceRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermCreate, cancellationToken);
        if (denied is not null) return denied;
        var me = _access.UserId!.Value;

        var assigneeId = request.AssigneeUserId ?? me;
        var ctx = await _access.GetUserContextAsync(assigneeId, cancellationToken);
        var assignError = await _access.CheckCanAssignAsync(assigneeId, ctx, cancellationToken);
        if (assignError is not null) return Result<Guid>.Fail("FORBIDDEN", assignError);

        var relationError = await ValidateRelationTypesAsync(request, cancellationToken);
        if (relationError is not null) return relationError;

        try
        {
            var recurrence = new WorkTaskRecurrence(assigneeId, me);
            Apply(recurrence, request, assigneeId, ctx, me);
            _context.WorkTaskRecurrences.Add(recurrence);
            await _context.SaveChangesAsync(cancellationToken);

            await GenerateAsync(new[] { recurrence }, WorkTaskAccess.TodayVn, cancellationToken);
            return Result<Guid>.Ok(recurrence.Id, "Đã tạo công việc định kỳ.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result<Guid>> UpdateAsync(Guid id, SaveRecurrenceRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermEdit, cancellationToken);
        if (denied is not null) return denied;
        var me = _access.UserId!.Value;

        var recurrence = await LoadAsync(id, cancellationToken);
        if (recurrence is null) return NotFound();
        if (!WorkTaskAccess.RowVersionMatches(recurrence.RowVersion, request.RowVersion)) return WorkTaskAccess.ConcurrencyConflict();
        if (!await CanControlAsync(recurrence, cancellationToken)) return WorkTaskAccess.Forbidden();

        var assigneeId = request.AssigneeUserId ?? recurrence.AssigneeUserId;
        var ctx = await _access.GetUserContextAsync(assigneeId, cancellationToken);
        if (assigneeId != recurrence.AssigneeUserId)
        {
            var assignError = await _access.CheckCanAssignAsync(assigneeId, ctx, cancellationToken);
            if (assignError is not null) return Result<Guid>.Fail("FORBIDDEN", assignError);
        }

        var relationError = await ValidateRelationTypesAsync(request, cancellationToken);
        if (relationError is not null) return relationError;

        try
        {
            Apply(recurrence, request, assigneeId, ctx, me);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(recurrence.Id, "Đã cập nhật công việc định kỳ. Thay đổi áp dụng cho các lần sinh tiếp theo.");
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

    public async Task<Result<Guid>> SetActiveAsync(Guid id, bool isActive, string? rowVersion, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermEdit, cancellationToken);
        if (denied is not null) return denied;

        var recurrence = await LoadAsync(id, cancellationToken);
        if (recurrence is null) return NotFound();
        if (!WorkTaskAccess.RowVersionMatches(recurrence.RowVersion, rowVersion)) return WorkTaskAccess.ConcurrencyConflict();
        if (!await CanControlAsync(recurrence, cancellationToken)) return WorkTaskAccess.Forbidden();

        if (isActive)
        {
            // Tiếp tục: không sinh bù khoảng đã tạm dừng.
            recurrence.MarkGeneratedThrough(WorkTaskAccess.TodayVn.AddDays(-1));
            recurrence.Resume(_access.UserId);
        }
        else
        {
            recurrence.Pause(_access.UserId);
        }

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return WorkTaskAccess.ConcurrencyConflict();
        }

        if (isActive)
            await GenerateAsync(new[] { recurrence }, WorkTaskAccess.TodayVn, cancellationToken);

        return Result<Guid>.Ok(recurrence.Id, isActive ? "Đã tiếp tục công việc định kỳ." : "Đã tạm dừng công việc định kỳ.");
    }

    public async Task<Result<Guid>> DeleteAsync(Guid id, string? rowVersion, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermDelete, cancellationToken);
        if (denied is not null) return denied;

        var recurrence = await LoadAsync(id, cancellationToken);
        if (recurrence is null) return NotFound();
        if (!WorkTaskAccess.RowVersionMatches(recurrence.RowVersion, rowVersion)) return WorkTaskAccess.ConcurrencyConflict();
        if (!await CanControlAsync(recurrence, cancellationToken)) return WorkTaskAccess.Forbidden();

        recurrence.SoftDelete(_access.UserId);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(recurrence.Id, "Đã xoá mẫu định kỳ. Các công việc đã sinh vẫn được giữ nguyên.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return WorkTaskAccess.ConcurrencyConflict();
        }
    }

    public Result<IReadOnlyList<RecurrencePreviewItemDto>> Preview(SaveRecurrenceRequest request, int days)
    {
        try
        {
            var r = new WorkTaskRecurrence(request.AssigneeUserId ?? Guid.NewGuid(), null);
            var start = WorkTaskAccess.ToDateOnly(request.StartDate);
            r.SetSchedule(request.Frequency, request.Sessions ?? new List<string>(), request.DaysOfWeek, request.DaysOfMonth,
                request.WorkingDaysOnly, start, WorkTaskAccess.ToDateOnly(request.EndDate), Math.Clamp(request.GenerateAheadDays, 0, WorkTaskRecurrence.MaxGenerateAheadDays), null);

            var from = start > WorkTaskAccess.TodayVn ? start : WorkTaskAccess.TodayVn;
            var to = from.AddDays(Math.Clamp(days, 1, MaxPreviewDays) - 1);
            var items = r.GetOccurrences(from, to)
                .Select(o => new RecurrencePreviewItemDto { Date = o.Date.ToDateTime(TimeOnly.MinValue), Session = o.Session })
                .ToList();
            return Result<IReadOnlyList<RecurrencePreviewItemDto>>.Ok(items);
        }
        catch (DomainException ex)
        {
            return Result<IReadOnlyList<RecurrencePreviewItemDto>>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result<RecurrenceGenerationResultDto>> GenerateForRecurrenceAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermCreate, cancellationToken);
        if (denied is not null) return Result<RecurrenceGenerationResultDto>.Fail(denied.ErrorCode!, denied.Message!);

        var recurrence = await LoadAsync(id, cancellationToken);
        if (recurrence is null) return Result<RecurrenceGenerationResultDto>.Fail("NOT_FOUND", "Không tìm thấy mẫu định kỳ.");
        if (!await CanControlAsync(recurrence, cancellationToken))
            return Result<RecurrenceGenerationResultDto>.Fail("FORBIDDEN", "Bạn không có quyền thao tác trên mẫu định kỳ này.");
        if (!recurrence.IsActive)
            return Result<RecurrenceGenerationResultDto>.Fail("INVALID_STATE", "Mẫu đang tạm dừng — hãy tiếp tục trước khi sinh công việc.");

        var result = await GenerateAsync(new[] { recurrence }, WorkTaskAccess.TodayVn, cancellationToken);
        return Result<RecurrenceGenerationResultDto>.Ok(result, $"Đã sinh {result.CreatedCount} công việc.");
    }

    public async Task<RecurrenceGenerationResultDto> GenerateForCurrentUserAsync(CancellationToken cancellationToken = default)
    {
        var me = _access.UserId;
        var today = WorkTaskAccess.TodayVn;
        if (!me.HasValue) return new RecurrenceGenerationResultDto { ThroughDate = today.ToDateTime(TimeOnly.MinValue) };

        var due = await DueQuery(today).Where(r => r.AssigneeUserId == me.Value).ToListAsync(cancellationToken);
        return await GenerateAsync(due, today, cancellationToken);
    }

    public async Task<RecurrenceGenerationResultDto> GenerateAllDueAsync(CancellationToken cancellationToken = default)
    {
        var today = WorkTaskAccess.TodayVn;
        var due = await DueQuery(today).ToListAsync(cancellationToken);
        return await GenerateAsync(due, today, cancellationToken);
    }

    // =====================================================================
    // SINH LẦN XUẤT HIỆN
    // =====================================================================

    private IQueryable<WorkTaskRecurrence> DueQuery(DateOnly today) =>
        _context.WorkTaskRecurrences
            .Include(r => r.Relations)
            .Where(r => r.IsActive && !r.IsDeleted
                        && r.StartDate <= today.AddDays(WorkTaskRecurrence.MaxGenerateAheadDays)
                        && (r.EndDate == null || r.EndDate >= today)
                        && (r.LastGeneratedDate == null || r.LastGeneratedDate < today.AddDays(r.GenerateAheadDays)));

    private async Task<RecurrenceGenerationResultDto> GenerateAsync(IReadOnlyCollection<WorkTaskRecurrence> recurrences, DateOnly today, CancellationToken ct)
    {
        var created = 0;
        var maxThrough = today;
        var activeUserIds = await _context.Users.Where(u => u.IsActive).Select(u => u.Id).ToListAsync(ct);
        var activeUsers = activeUserIds.ToHashSet();

        foreach (var r in recurrences)
        {
            if (!r.IsActive || r.IsDeleted) continue;
            // Người thực hiện đã nghỉ/khóa tài khoản: không sinh tiếp (tránh việc "mồ côi").
            if (!activeUsers.Contains(r.AssigneeUserId)) continue;

            var through = today.AddDays(r.GenerateAheadDays);
            var from = r.LastGeneratedDate?.AddDays(1) ?? r.StartDate;
            var floor = today.AddDays(-MaxCatchUpDays);
            if (from < floor) from = floor;
            if (through > maxThrough) maxThrough = through;
            if (from > through)
                continue;

            var occurrences = r.GetOccurrences(from, through);
            if (occurrences.Count > 0)
            {
                var fromDate = occurrences[0].Date;
                var existing = await _context.WorkTasks
                    .Where(t => t.RecurrenceId == r.Id && t.OccurrenceDate >= fromDate && t.OccurrenceDate <= through)
                    .Select(t => new { t.OccurrenceDate, t.Session })
                    .ToListAsync(ct);
                var existingKeys = existing.Select(e => $"{e.OccurrenceDate:yyyyMMdd}|{e.Session}").ToHashSet();

                var ctx = await _access.GetUserContextAsync(r.AssigneeUserId, ct);
                var rules = await LoadRulesAsync(r.AssigneeUserId, r.OrgUnitId ?? ctx.OrgUnitId, ct);

                foreach (var occ in occurrences)
                {
                    if (!existingKeys.Add($"{occ.Date:yyyyMMdd}|{occ.Session}")) continue;
                    var task = BuildOccurrence(r, occ, ctx, rules);
                    _context.WorkTasks.Add(task);
                    created++;
                }
            }

            r.MarkGeneratedThrough(through);
        }

        if (recurrences.Count > 0)
        {
            try
            {
                await _context.SaveChangesAsync(ct);
            }
            catch (DbUpdateException)
            {
                // Hai tiến trình sinh đồng thời: unique index UQ_Task_Tasks_Occurrence chặn bản trùng.
                // Lần chạy sau sẽ sinh phần còn thiếu (idempotent).
                return new RecurrenceGenerationResultDto { RecurrenceCount = recurrences.Count, CreatedCount = 0, ThroughDate = maxThrough.ToDateTime(TimeOnly.MinValue) };
            }
        }

        return new RecurrenceGenerationResultDto
        {
            RecurrenceCount = recurrences.Count,
            CreatedCount = created,
            ThroughDate = maxThrough.ToDateTime(TimeOnly.MinValue)
        };
    }

    private static WorkTask BuildOccurrence(WorkTaskRecurrence r, RecurrenceOccurrence occ, WorkTaskUserContext ctx, IReadOnlyList<WorkTaskReviewRule> rules)
    {
        var actor = r.CreatedByUserId;
        var task = new WorkTask(WorkTaskAccess.NewTaskCode(occ.Date), r.Title, r.AssigneeUserId, occ.Date, actor);
        var due = r.DueAfterDays.HasValue ? occ.Date.AddDays(r.DueAfterDays.Value) : occ.Date;
        task.UpdateDetails(r.Title, r.Description, r.Priority, occ.Session, occ.Date, due, r.EstimatedHours,
            r.OrgUnitId ?? ctx.OrgUnitId, r.LegalEntityId ?? ctx.LegalEntityId, null, actor);
        task.MarkAsRecurringOccurrence(r.Id, occ.Date);

        var resolved = ReviewRuleResolver.Resolve(rules, r.AssigneeUserId, task.OrgUnitId, task.LegalEntityId, task.Priority, ctx.ManagerUserId);
        var requiresReview = r.RequiresReviewOverride ?? resolved.RequiresReview;
        var reviewer = r.RequiresReviewOverride.HasValue ? r.ReviewerUserId : resolved.ReviewerUserId;
        var requiresApproval = r.RequiresApprovalOverride ?? resolved.RequiresApproval;
        var approver = r.RequiresApprovalOverride.HasValue ? r.ApproverUserId : resolved.ApproverUserId;

        // Không tự rà soát/duyệt — nếu mẫu cấu hình trùng người thực hiện thì bỏ bước đó.
        if (reviewer == r.AssigneeUserId) { requiresReview = false; reviewer = null; }
        if (approver == r.AssigneeUserId) { requiresApproval = false; approver = null; }
        task.SetReviewFlow(requiresReview && reviewer.HasValue, reviewer, requiresApproval && approver.HasValue, approver, actor);

        task.ReplaceRelations(r.Relations.OrderBy(x => x.DisplayOrder).Select(x => x.ToInput()).ToList(), actor);
        return task;
    }

    // =====================================================================
    // HELPERS
    // =====================================================================

    private void Apply(WorkTaskRecurrence recurrence, SaveRecurrenceRequest request, Guid assigneeId, WorkTaskUserContext ctx, Guid me)
    {
        recurrence.Update(request.Title, request.Description, request.Priority, request.EstimatedHours, request.DueAfterDays,
            assigneeId, request.OrgUnitId ?? ctx.OrgUnitId, ctx.LegalEntityId, me);
        recurrence.SetSchedule(request.Frequency, request.Sessions ?? new List<string>(), request.DaysOfWeek, request.DaysOfMonth,
            request.WorkingDaysOnly, WorkTaskAccess.ToDateOnly(request.StartDate), WorkTaskAccess.ToDateOnly(request.EndDate),
            request.GenerateAheadDays, me);

        if (request.RequiresReview == true && request.ReviewerUserId == assigneeId)
            throw new BusinessRuleViolationException("SELF_REVIEW_NOT_ALLOWED", "Người thực hiện không thể tự rà soát công việc của mình.");
        if (request.RequiresApproval == true && request.ApproverUserId == assigneeId)
            throw new BusinessRuleViolationException("SELF_REVIEW_NOT_ALLOWED", "Người thực hiện không thể tự phê duyệt công việc của mình.");
        recurrence.SetReviewOverride(request.RequiresReview, request.ReviewerUserId, request.RequiresApproval, request.ApproverUserId, me);
        recurrence.ReplaceRelations(WorkTaskAccess.ToRelationInputs(request.Relations), me);
    }

    private async Task<bool> CanControlAsync(WorkTaskRecurrence r, CancellationToken ct)
    {
        var me = _access.UserId;
        if (!me.HasValue) return false;
        if (r.AssigneeUserId == me || r.CreatedByUserId == me) return true;
        if (await _access.CanManageAsync(r.LegalEntityId, ct)) return true;
        return await _access.IsManagerOfAsync(me.Value, r.AssigneeUserId, ct);
    }

    private async Task<IReadOnlyList<WorkTaskReviewRule>> LoadRulesAsync(Guid assigneeId, Guid? orgUnitId, CancellationToken ct) =>
        await _context.WorkTaskReviewRules
            .Where(x => x.IsActive && !x.IsDeleted
                        && (x.TargetType == ReviewRuleTargetType.Default
                            || (x.TargetType == ReviewRuleTargetType.User && x.TargetUserId == assigneeId)
                            || (x.TargetType == ReviewRuleTargetType.OrgUnit && x.TargetOrgUnitId == orgUnitId)))
            .ToListAsync(ct);

    private async Task<Result<Guid>?> ValidateRelationTypesAsync(SaveRecurrenceRequest request, CancellationToken ct)
    {
        var relations = WorkTaskAccess.ToRelationInputs(request.Relations);
        if (relations.Count == 0) return null;
        var codes = relations.Select(r => r.EntityType).Distinct().ToList();
        var types = await _context.WorkTaskRelationEntityTypes.Where(t => codes.Contains(t.Code) && t.IsActive).ToDictionaryAsync(t => t.Code, ct);
        foreach (var r in relations)
        {
            if (!types.TryGetValue(r.EntityType, out var type))
                return Result<Guid>.Fail("VALIDATION_ERROR", $"Loại đầu mối '{r.EntityType}' không hợp lệ.");
            if (r.Role != WorkTaskRelationRole.Related && !type.CanBeContact)
                return Result<Guid>.Fail("VALIDATION_ERROR", $"'{type.Name}' chỉ dùng làm liên kết tham chiếu, không làm đầu mối.");
            if (type.HasLookup && !r.EntityId.HasValue)
                return Result<Guid>.Fail("VALIDATION_ERROR", $"Đầu mối loại '{type.Name}' phải chọn từ danh sách trong hệ thống.");
        }
        return null;
    }

    private Task<WorkTaskRecurrence?> LoadAsync(Guid id, CancellationToken ct) =>
        _context.WorkTaskRecurrences.Include(r => r.Relations).FirstOrDefaultAsync(r => r.Id == id && !r.IsDeleted, ct);

    private static Result<Guid> NotFound() => Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy mẫu công việc định kỳ.");
}
