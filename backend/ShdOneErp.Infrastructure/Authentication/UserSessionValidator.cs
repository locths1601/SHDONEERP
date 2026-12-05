using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using ShdOneErp.Application.Common.Interfaces;

namespace ShdOneErp.Infrastructure.Authentication;

/// <summary>
/// Kiểm tra phiên ở mọi request có JWT (review 27/11 Critical #1): tài khoản phải còn hoạt động và token phải được
/// phát hành sau lần đổi / đặt lại mật khẩu gần nhất. Cache ngắn theo user; <see cref="PermissionResolver.InvalidateUser"/>
/// xóa luôn cache này (khóa / mở / đặt lại mật khẩu có hiệu lực ngay).
/// </summary>
public class UserSessionValidator
{
    private static readonly TimeSpan CacheDuration = TimeSpan.FromSeconds(30);
    private readonly IShdOneErpDbContext _context;
    private readonly IMemoryCache _cache;

    public UserSessionValidator(IShdOneErpDbContext context, IMemoryCache cache)
    {
        _context = context;
        _cache = cache;
    }

    public static string CacheKey(Guid userId) => $"auth:session:{userId}";

    private sealed record SessionState(bool Exists, bool IsActive, DateTime? PasswordChangedAtUtc);

    /// <param name="issuedAtUtc">Thời điểm phát hành token (claim iat, làm tròn giây); null = không rõ.</param>
    public async Task<bool> IsValidAsync(Guid userId, DateTime? issuedAtUtc, CancellationToken ct = default)
    {
        if (!_cache.TryGetValue(CacheKey(userId), out SessionState? state) || state is null)
        {
            var row = await _context.Users.AsNoTracking().Where(u => u.Id == userId)
                .Select(u => new { u.IsActive, u.PasswordChangedAtUtc }).FirstOrDefaultAsync(ct);
            state = row is null ? new SessionState(false, false, null) : new SessionState(true, row.IsActive, row.PasswordChangedAtUtc);
            _cache.Set(CacheKey(userId), state, CacheDuration);
        }

        if (!state.Exists || !state.IsActive) return false;
        if (state.PasswordChangedAtUtc is not { } changed) return true;
        if (issuedAtUtc is not { } issued) return false;

        // iat chỉ có độ chính xác giây — so sánh ở mức giây để token cấp ngay sau khi đổi mật khẩu vẫn hợp lệ
        var changedSecond = new DateTime(changed.Ticks - changed.Ticks % TimeSpan.TicksPerSecond, DateTimeKind.Utc);
        return issued.ToUniversalTime() >= changedSecond;
    }
}
