using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;

namespace ShdOneErp.Application.Modules.Identity.Accounts;

public class IdentityAdminGuard : IIdentityAdminGuard
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public IdentityAdminGuard(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    public Task<bool> IsAdministratorAsync(Guid userId, CancellationToken ct = default) =>
        _context.UserGroupMembers.AnyAsync(m => m.UserId == userId
            && m.UserGroup!.Code == IdentityGroupCodes.Administrators && m.UserGroup.IsActive
            && m.User!.IsActive, ct);

    public Task<bool> IsCurrentUserAdministratorAsync(CancellationToken ct = default) =>
        _currentUser.UserId is { } id ? IsAdministratorAsync(id, ct) : Task.FromResult(false);

    public async Task<bool> HasGlobalAsync(string permissionCode, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } id) return false;
        if (await IsAdministratorAsync(id, ct)) return true;
        return await _permissionResolver.HasGlobalPermissionAsync(id, permissionCode, ct);
    }
}
