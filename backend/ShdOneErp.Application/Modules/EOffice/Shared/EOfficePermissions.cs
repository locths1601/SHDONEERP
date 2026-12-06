using ShdOneErp.Application.Common.Interfaces;

namespace ShdOneErp.Application.Modules.EOffice.Shared;

/// <summary>
/// Mã quyền Văn phòng số (rule 40, seed ở migration 20261206_0184) và kiểm tra quyền theo pháp nhân ở tầng service.
/// Policy của endpoint chỉ là cổng ngoài; service luôn kiểm tra lại quyền tại đúng pháp nhân của bản ghi.
/// </summary>
public static class EOfficePermissions
{
    public const string Module = "EOFFICE";

    public const string SettingManage = "eoffice.setting.manage";

    public const string NewsfeedView = "eoffice.newsfeed_post.view";
    public const string NewsfeedCreate = "eoffice.newsfeed_post.create";
    public const string NewsfeedApprove = "eoffice.newsfeed_post.approve";
    public const string NewsfeedManage = "eoffice.newsfeed_post.manage";

    /// <summary>
    /// Fail-closed: chưa đăng nhập → không có quyền. Có <paramref name="legalEntityId"/> → cần quyền tại pháp nhân đó;
    /// <c>null</c> → cần quyền ở phạm vi toàn hệ thống (Global).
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
