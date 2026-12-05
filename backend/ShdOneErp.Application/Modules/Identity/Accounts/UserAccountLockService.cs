using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Application.Modules.Identity.Accounts;

public class UserAccountLockService : IUserAccountLockService
{
    private const string ResignedStatus = "Resigned";
    private readonly IShdOneErpDbContext _context;
    private readonly IPermissionCacheInvalidator _cache;

    public UserAccountLockService(IShdOneErpDbContext context, IPermissionCacheInvalidator cache)
    {
        _context = context;
        _cache = cache;
    }

    public async Task LockAsync(User user, string reason, string source, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        user.Lock(reason, source, now);
        await RevokeRefreshTokensAsync(user.Id, null, ct);
        _cache.InvalidateUser(user.Id);
    }

    public async Task<bool> LockForHrmAsync(Guid userId, Guid leavingEmployeeId, string reason, CancellationToken ct = default)
    {
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null || !user.IsActive) return false;

        var stillLinkedAndWorking = await _context.Employees.AnyAsync(e => e.UserId == userId && e.Id != leavingEmployeeId
            && !e.IsDeleted && e.Status != ResignedStatus, ct);
        if (stillLinkedAndWorking) return false;

        await LockAsync(user, reason, UserLockSources.Hrm, ct);
        return true;
    }

    public async Task<bool> UnlockForHrmAsync(Guid userId, CancellationToken ct = default)
    {
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null || user.IsActive) return false;
        var reopened = user.Unlock(UserLockSources.Hrm);
        if (reopened) _cache.InvalidateUser(userId);
        return reopened;
    }

    /// <summary>Thu hồi mọi refresh token còn hiệu lực của user (trừ token có hash <paramref name="exceptTokenHash"/>).</summary>
    internal async Task RevokeRefreshTokensAsync(Guid userId, string? exceptTokenHash, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var tokens = await _context.RefreshTokens
            .Where(t => t.UserId == userId && t.RevokedAtUtc == null && t.ExpiresAtUtc > now)
            .ToListAsync(ct);
        foreach (var token in tokens.Where(t => t.TokenHash != exceptTokenHash))
            token.Revoke();
    }

    /// <summary>Dùng khi không có DI (test / dịch vụ cũ): không xóa cache quyền (cache tự hết hạn sau 60 giây).</summary>
    public static UserAccountLockService WithoutCache(IShdOneErpDbContext context) => new(context, NoopCache.Instance);

    public static Task RevokeAllAsync(IShdOneErpDbContext context, Guid userId, CancellationToken ct) =>
        new UserAccountLockService(context, NoopCache.Instance).RevokeRefreshTokensAsync(userId, null, ct);

    private sealed class NoopCache : IPermissionCacheInvalidator
    {
        public static readonly NoopCache Instance = new();
        public void InvalidateUser(Guid userId) { }
        public void InvalidateAll() { }
    }
}
