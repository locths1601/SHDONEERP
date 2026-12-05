using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.Accounts;
using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Application.Modules.Identity.AccessMatrix;

/// <summary>
/// Lưu lô thay đổi ma trận nhóm × quyền (thiết kế 2026-11-27 §5.5): tất cả hoặc không gì, kiểm RowVersion từng nhóm
/// (chạm UpdatedAtUtc để version đổi), nhóm ADMINISTRATORS chỉ đọc, mã identity.* chỉ admin (DB) thêm / bỏ.
/// </summary>
public class AccessMatrixWriteService : IAccessMatrixWriteService
{
    public const int MaxChanges = 5000;
    private const string IdentityPrefix = "identity.";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionCacheInvalidator _cache;
    private readonly IIdentityAdminGuard _guard;

    public AccessMatrixWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionCacheInvalidator cache, IIdentityAdminGuard guard)
    {
        _context = context;
        _currentUser = currentUser;
        _cache = cache;
        _guard = guard;
    }

    public async Task<Result<SaveAccessMatrixResult>> SaveAsync(SaveAccessMatrixRequest request, CancellationToken ct = default)
    {
        if (!await _guard.HasGlobalAsync("identity.permission.assign", ct))
            return Fail("FORBIDDEN", "Bạn không có quyền phân bổ quyền cho nhóm (cần quyền phạm vi toàn hệ thống).");

        // Gộp trùng: thay đổi cuối cùng cho cùng ô thắng
        var changes = request.Changes
            .GroupBy(c => (c.UserGroupId, c.PermissionId))
            .Select(g => g.Last())
            .ToList();
        if (changes.Count == 0)
            return Fail("VALIDATION_ERROR", "Không có thay đổi nào để lưu.");
        if (changes.Count > MaxChanges)
            return Fail("VALIDATION_ERROR", $"Mỗi lần lưu tối đa {MaxChanges} thay đổi.");

        var groupIds = changes.Select(c => c.UserGroupId).Distinct().ToList();
        var permissionIds = changes.Select(c => c.PermissionId).Distinct().ToList();
        var groups = await _context.UserGroups.Where(g => groupIds.Contains(g.Id)).ToListAsync(ct);
        var permissions = await _context.Permissions.Where(p => permissionIds.Contains(p.Id)).Select(p => new { p.Id, p.Code }).ToListAsync(ct);
        if (groups.Count != groupIds.Count || permissions.Count != permissionIds.Count)
            return Fail("NOT_FOUND", "Có nhóm hoặc mã quyền không còn tồn tại. Vui lòng tải lại ma trận.");
        if (groups.Any(g => g.Code == IdentityGroupCodes.Administrators))
            return Fail("CANNOT_MODIFY_ADMIN_PERMISSIONS", "Nhóm ADMINISTRATORS tự động có mọi quyền, không chỉnh trong ma trận.");

        foreach (var group in groups)
        {
            var provided = request.GroupVersions.FirstOrDefault(v => v.UserGroupId == group.Id);
            if (provided is null || !TryRead(provided.RowVersionBase64, out var bytes) || !bytes.SequenceEqual(group.RowVersion))
                return Fail("CONCURRENCY_CONFLICT", $"Nhóm \"{group.Name}\" vừa được người khác chỉnh. Tải lại ma trận để xem bản mới nhất.");
        }

        var existing = await _context.UserGroupPermissions.Where(gp => groupIds.Contains(gp.UserGroupId)).ToListAsync(ct);
        var existingKeys = existing.Select(gp => (gp.UserGroupId, gp.PermissionId)).ToHashSet();
        var effective = changes.Where(c => c.Granted != existingKeys.Contains((c.UserGroupId, c.PermissionId))).ToList();

        var identityIds = permissions.Where(p => p.Code.StartsWith(IdentityPrefix)).Select(p => p.Id).ToHashSet();
        if (effective.Any(c => identityIds.Contains(c.PermissionId)) && !await _guard.IsCurrentUserAdministratorAsync(ct))
            return Fail("FORBIDDEN", "Chỉ Quản trị viên hệ thống mới được cấp hoặc thu hồi quyền quản trị tài khoản / phân quyền (identity.*).");

        if (effective.Count == 0)
            return Result<SaveAccessMatrixResult>.Ok(new SaveAccessMatrixResult(), "Không có gì thay đổi.");

        var added = 0;
        var removed = 0;
        foreach (var change in effective)
        {
            if (change.Granted)
            {
                _context.UserGroupPermissions.Add(new UserGroupPermission(change.UserGroupId, change.PermissionId));
                added++;
            }
            else
            {
                _context.UserGroupPermissions.Remove(existing.First(gp => gp.UserGroupId == change.UserGroupId && gp.PermissionId == change.PermissionId));
                removed++;
            }
        }
        var touched = effective.Select(c => c.UserGroupId).ToHashSet();
        foreach (var group in groups.Where(g => touched.Contains(g.Id)))
            group.MarkUpdated();

        try { await _context.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException)
        {
            return Fail("CONCURRENCY_CONFLICT", "Nhóm vừa được người khác chỉnh. Tải lại ma trận để xem bản mới nhất.");
        }

        var memberIds = await _context.UserGroupMembers.Where(m => touched.Contains(m.UserGroupId)).Select(m => m.UserId).Distinct().ToListAsync(ct);
        foreach (var userId in memberIds)
            _cache.InvalidateUser(userId);

        return Result<SaveAccessMatrixResult>.Ok(new SaveAccessMatrixResult { Added = added, Removed = removed },
            $"Đã lưu: cấp {added}, thu hồi {removed} quyền. Người dùng cần tải lại trang để thấy menu mới.");
    }

    private static bool TryRead(string? base64, out byte[] bytes)
    {
        bytes = Array.Empty<byte>();
        if (base64 is null) return false;
        try { bytes = Convert.FromBase64String(base64); return true; }
        catch (FormatException) { return false; }
    }

    private static Result<SaveAccessMatrixResult> Fail(string code, string message) => Result<SaveAccessMatrixResult>.Fail(code, message);
}
