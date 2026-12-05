using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.WorkTasks.DTOs;
using ShdOneErp.Application.Modules.WorkTasks.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.WorkTasks;

namespace ShdOneErp.Application.Modules.WorkTasks.Services;

/// <summary>Cấu hình người rà soát & phê duyệt (mục 3.4) — quyền task.config.manage.</summary>
public class WorkTaskReviewRuleService : IWorkTaskReviewRuleService
{
    private readonly IShdOneErpDbContext _context;
    private readonly WorkTaskAccess _access;

    public WorkTaskReviewRuleService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _access = new WorkTaskAccess(context, currentUser, permissionResolver);
    }

    public async Task<Result<Guid>> CreateAsync(SaveReviewRuleRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermConfig, cancellationToken);
        if (denied is not null) return denied;

        var error = await ValidateReferencesAsync(request, null, cancellationToken);
        if (error is not null) return error;

        try
        {
            var rule = new WorkTaskReviewRule(_access.UserId);
            Apply(rule, request);
            _context.WorkTaskReviewRules.Add(rule);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(rule.Id, "Đã tạo quy tắc rà soát / phê duyệt.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result<Guid>> UpdateAsync(Guid id, SaveReviewRuleRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermConfig, cancellationToken);
        if (denied is not null) return denied;

        var rule = await _context.WorkTaskReviewRules.FirstOrDefaultAsync(r => r.Id == id && !r.IsDeleted, cancellationToken);
        if (rule is null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy quy tắc.");
        if (!WorkTaskAccess.RowVersionMatches(rule.RowVersion, request.RowVersion)) return WorkTaskAccess.ConcurrencyConflict();

        var error = await ValidateReferencesAsync(request, id, cancellationToken);
        if (error is not null) return error;

        try
        {
            Apply(rule, request);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(rule.Id, "Đã cập nhật quy tắc. Áp dụng cho công việc tạo mới từ thời điểm này.");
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

    public async Task<Result<Guid>> DeleteAsync(Guid id, string? rowVersion, CancellationToken cancellationToken = default)
    {
        var denied = await _access.EnsurePermissionAsync(WorkTaskAccess.PermConfig, cancellationToken);
        if (denied is not null) return denied;

        var rule = await _context.WorkTaskReviewRules.FirstOrDefaultAsync(r => r.Id == id && !r.IsDeleted, cancellationToken);
        if (rule is null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy quy tắc.");
        if (!WorkTaskAccess.RowVersionMatches(rule.RowVersion, rowVersion)) return WorkTaskAccess.ConcurrencyConflict();

        rule.SoftDelete(_access.UserId);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(rule.Id, "Đã xoá quy tắc. Công việc đã tạo giữ nguyên người rà soát / phê duyệt.");
        }
        catch (DbUpdateConcurrencyException)
        {
            return WorkTaskAccess.ConcurrencyConflict();
        }
    }

    private void Apply(WorkTaskReviewRule rule, SaveReviewRuleRequest r) =>
        rule.Update(r.Name, r.TargetType, r.TargetUserId, r.TargetOrgUnitId, r.LegalEntityId,
            r.ReviewMode, r.ReviewerUserId, r.ApprovalMode, r.ApproverUserId,
            string.IsNullOrWhiteSpace(r.MinPriority) ? null : r.MinPriority, r.IsActive, r.Note, _access.UserId);

    private async Task<Result<Guid>?> ValidateReferencesAsync(SaveReviewRuleRequest r, Guid? selfId, CancellationToken ct)
    {
        var userIds = new[]
        {
            r.TargetType == ReviewRuleTargetType.User ? r.TargetUserId : null,
            r.ReviewMode == ReviewerMode.SpecificUser ? r.ReviewerUserId : null,
            r.ApprovalMode == ReviewerMode.SpecificUser ? r.ApproverUserId : null
        }.Where(x => x.HasValue).Select(x => x!.Value).Distinct().ToList();

        var found = await _context.Users.CountAsync(u => userIds.Contains(u.Id) && u.IsActive, ct);
        if (found != userIds.Count)
            return Result<Guid>.Fail("VALIDATION_ERROR", "Có người dùng được chọn không tồn tại hoặc đã ngừng hoạt động.");

        if (r.TargetType == ReviewRuleTargetType.User && r.TargetUserId.HasValue
            && (r.ReviewerUserId == r.TargetUserId || r.ApproverUserId == r.TargetUserId))
            return Result<Guid>.Fail("SELF_REVIEW_NOT_ALLOWED", "Nhân viên không thể là người rà soát / phê duyệt của chính mình.");

        if (r.TargetType == ReviewRuleTargetType.OrgUnit && r.TargetOrgUnitId.HasValue
            && !await _context.OrgUnits.AnyAsync(o => o.Id == r.TargetOrgUnitId.Value, ct))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Phòng ban không tồn tại.");

        if (r.LegalEntityId.HasValue && !await _context.LegalEntities.AnyAsync(l => l.Id == r.LegalEntityId.Value, ct))
            return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        // Một đối tượng (cùng pháp nhân, cùng ngưỡng ưu tiên) chỉ một quy tắc hiệu lực — tránh giải mơ hồ.
        var minPriority = string.IsNullOrWhiteSpace(r.MinPriority) ? null : r.MinPriority;
        var duplicate = await _context.WorkTaskReviewRules.AnyAsync(x =>
            !x.IsDeleted && x.IsActive && r.IsActive && x.Id != selfId
            && x.TargetType == r.TargetType
            && x.TargetUserId == (r.TargetType == ReviewRuleTargetType.User ? r.TargetUserId : null)
            && x.TargetOrgUnitId == (r.TargetType == ReviewRuleTargetType.OrgUnit ? r.TargetOrgUnitId : null)
            && x.LegalEntityId == r.LegalEntityId
            && x.MinPriority == minPriority, ct);
        if (duplicate)
            return Result<Guid>.Fail("DUPLICATE_CODE", "Đã có quy tắc đang hiệu lực cho cùng đối tượng, pháp nhân và ngưỡng ưu tiên.");

        return null;
    }
}
