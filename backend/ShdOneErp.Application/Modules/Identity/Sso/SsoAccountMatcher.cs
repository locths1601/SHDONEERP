using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Accounts;
using ShdOneErp.Application.Modules.Identity.Accounts;
using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Application.Modules.Identity.Sso;

/// <summary>
/// Khớp định danh SSO đã kiểm với tài khoản (thiết kế §5.6), dừng ở bước đầu tiên khớp:
/// (0) đang đăng nhập tự liên kết → (1) liên kết sẵn có → (2) hồ sơ nhân sự đang làm việc có WorkEmail = email
/// → (3) từ chối. Không bao giờ khớp theo Identity_Users.Email (admin gõ tay, chưa xác minh).
/// Tài khoản bị khóa ở bất kỳ bước nào → từ chối, không mở khóa, không tạo tài khoản mới.
/// </summary>
public sealed class SsoAccountMatcher : ISsoAccountMatcher
{
    private readonly IShdOneErpDbContext _context;
    private readonly IEmployeeAccountLinkService _links;
    private readonly IPermissionCacheInvalidator _cache;

    public SsoAccountMatcher(IShdOneErpDbContext context, IEmployeeAccountLinkService links, IPermissionCacheInvalidator cache)
    {
        _context = context;
        _links = links;
        _cache = cache;
    }

    public async Task<Result<SsoMatchResult>> MatchAsync(SsoIdentity identity, Guid? linkUserId, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var existing = await _context.UserExternalLogins
            .FirstOrDefaultAsync(x => x.Provider == identity.Provider && x.ProviderSubject == identity.Subject, ct);

        if (linkUserId is { } currentUserId)
            return await LinkToCurrentUserAsync(identity, currentUserId, existing, now, ct);

        // (1) Đã liên kết
        if (existing is not null)
        {
            var linked = await _context.Users.FirstOrDefaultAsync(u => u.Id == existing.UserId, ct);
            if (linked is null || !linked.IsActive) return Inactive();
            existing.MarkUsed(now);
            await _context.SaveChangesAsync(ct);
            return Ok(linked.Id, created: false, linkedNow: false);
        }

        // (2) Hồ sơ nhân sự đang làm việc có email công việc trùng
        var email = identity.Email?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(email)) return NoMatch();
        var profiles = await _context.Employees
            .Where(e => !e.IsDeleted && e.Status != EmployeeAccountLinkService.ResignedStatus && e.WorkEmail == email)
            .ToListAsync(ct);
        if (profiles.Count != 1) return NoMatch();
        var profile = profiles[0];

        if (profile.UserId is { } profileUserId)
        {
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == profileUserId, ct);
            if (user is null || !user.IsActive) return Inactive();
            if (await IsAdministratorAsync(user.Id, ct))
                return Fail(SsoErrorCodes.AdminMustLink,
                    "Tài khoản quản trị không tự liên kết SSO. Hãy đăng nhập bằng mật khẩu rồi liên kết trong Tài khoản của tôi.");
            if (await HasOtherSubjectAsync(user.Id, identity, ct)) return ProviderAlreadyLinked(identity.Provider);
            _context.UserExternalLogins.Add(NewLink(user.Id, identity, email, now));
            await _context.SaveChangesAsync(ct);
            return Ok(user.Id, created: false, linkedNow: true);
        }

        // Hồ sơ chưa có tài khoản → tạo tài khoản không mật khẩu (username = mã NV), gắn hồ sơ, ALL_STAFF, liên kết
        var username = profile.EmployeeCode.Trim().ToLowerInvariant();
        if (await _context.Users.AnyAsync(u => u.Username == username || u.Email == email, ct))
            return Fail(SsoErrorCodes.NoMatch,
                $"Đã có tài khoản trùng tên đăng nhập '{username}' hoặc email này nhưng chưa gắn hồ sơ — liên hệ quản trị hệ thống.");

        var person = await _context.Persons.Where(p => p.PartyId == profile.PartyId)
            .Select(p => new { p.FirstName, p.LastName }).FirstOrDefaultAsync(ct);
        var fullName = person is null ? profile.EmployeeCode : $"{person.LastName} {person.FirstName}".Trim();
        var newUser = new User(username, email, string.Empty, fullName);
        _context.Users.Add(newUser);
        var linkResult = await _links.LinkAsync(profile.Id, newUser.Id, ct);
        if (!linkResult.Success) return Fail(linkResult.ErrorCode ?? SsoErrorCodes.NoMatch, linkResult.Message ?? "Không gắn được hồ sơ.");
        await UserAccountWriteService.EnsureAllStaffAsync(_context, newUser.Id, true, ct);
        _context.UserExternalLogins.Add(NewLink(newUser.Id, identity, email, now));
        newUser.RecordLogin();
        await _context.SaveChangesAsync(ct);
        _cache.InvalidateUser(newUser.Id);
        return Ok(newUser.Id, created: true, linkedNow: true);
    }

    /// <summary>(0) Người dùng đang đăng nhập (mật khẩu) liên kết subject vào chính tài khoản của mình — cả admin.</summary>
    private async Task<Result<SsoMatchResult>> LinkToCurrentUserAsync(SsoIdentity identity, Guid userId, UserExternalLogin? existing, DateTime now, CancellationToken ct)
    {
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null || !user.IsActive) return Inactive();
        if (existing is not null)
        {
            if (existing.UserId != userId)
                return Fail(SsoErrorCodes.LinkedToOther, $"Tài khoản {identity.Provider} này đã liên kết với một người dùng khác.");
            return Ok(userId, created: false, linkedNow: false);
        }
        if (await HasOtherSubjectAsync(userId, identity, ct)) return ProviderAlreadyLinked(identity.Provider);
        _context.UserExternalLogins.Add(NewLink(userId, identity, identity.Email, now));
        await _context.SaveChangesAsync(ct);
        return Ok(userId, created: false, linkedNow: true);
    }

    private Task<bool> HasOtherSubjectAsync(Guid userId, SsoIdentity identity, CancellationToken ct) =>
        _context.UserExternalLogins.AnyAsync(x => x.UserId == userId && x.Provider == identity.Provider && x.ProviderSubject != identity.Subject, ct);

    private Task<bool> IsAdministratorAsync(Guid userId, CancellationToken ct) =>
        _context.UserGroupMembers.AnyAsync(m => m.UserId == userId && m.UserGroup!.Code == IdentityGroupCodes.Administrators, ct);

    private static UserExternalLogin NewLink(Guid userId, SsoIdentity identity, string? email, DateTime now)
    {
        var link = new UserExternalLogin(userId, identity.Provider, identity.Subject, email, now);
        link.MarkUsed(now);
        return link;
    }

    private static Result<SsoMatchResult> Ok(Guid userId, bool created, bool linkedNow) =>
        Result<SsoMatchResult>.Ok(new SsoMatchResult { UserId = userId, Created = created, Linked = linkedNow });

    private static Result<SsoMatchResult> Fail(string code, string message) => Result<SsoMatchResult>.Fail(code, message);

    private static Result<SsoMatchResult> Inactive() =>
        Fail(SsoErrorCodes.UserInactive, "Tài khoản người dùng đã bị khóa hoặc tạm ngưng.");

    private static Result<SsoMatchResult> NoMatch() =>
        Fail(SsoErrorCodes.NoMatch, "Email chưa gắn hồ sơ nhân sự đang làm việc — liên hệ bộ phận Nhân sự.");

    private static Result<SsoMatchResult> ProviderAlreadyLinked(string provider) =>
        Fail(SsoErrorCodes.ProviderAlreadyLinked, $"Tài khoản này đã liên kết một tài khoản {provider} khác — liên hệ quản trị hệ thống để gỡ liên kết cũ.");
}
