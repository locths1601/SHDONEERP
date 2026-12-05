using ShdOneErp.Application.Common.Interfaces;

namespace ShdOneErp.Application.Modules.Ta.Shared;

/// <summary>Kiểm tra quyền TA theo pháp nhân ở tầng service (policy của endpoint chỉ là cổng ngoài).</summary>
public static class TaPermissions
{
    /// <summary>
    /// Fail-closed: chưa đăng nhập → không có quyền. Có <paramref name="legalEntityId"/> → cần quyền tại pháp nhân đó;
    /// <c>null</c> (mục / lịch dùng chung tập đoàn) → cần quyền ở phạm vi toàn hệ thống (Global).
    /// </summary>
    public static Task<bool> HasAsync(IPermissionResolver permissionResolver, Guid? userId, string permissionCode, Guid? legalEntityId,
        CancellationToken ct = default)
    {
        if (!userId.HasValue) return Task.FromResult(false);
        return legalEntityId.HasValue
            ? permissionResolver.HasPermissionAsync(userId.Value, permissionCode, legalEntityId.Value, cancellationToken: ct)
            : permissionResolver.HasGlobalPermissionAsync(userId.Value, permissionCode, ct);
    }
}
