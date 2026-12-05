using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Accounts;
using ShdOneErp.Application.Modules.Identity.DTOs;
using ShdOneErp.Application.Modules.Identity.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Application.Modules.Identity.Accounts;

/// <summary>
/// Quản trị tài khoản (thiết kế 2026-11-27 §5.3–5.4). identity.user.* chỉ hiệu lực ở phạm vi Global;
/// thao tác lên tài khoản admin chỉ admin làm được; mật khẩu tạm chỉ trả về 1 lần và không ghi log / audit.
/// </summary>
public class UserAccountWriteService : IUserAccountWriteService
{
    private const int MaxBulk = 500;
    private const string EntityName = "Identity_User";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IIdentityAdminGuard _guard;
    private readonly IUserAccountLockService _locks;
    private readonly IEmployeeAccountLinkService _links;
    private readonly IPasswordHasher _hasher;
    private readonly IPermissionCacheInvalidator _cache;
    private readonly IUserGroupWriteService _groups;
    private readonly IAuditLogService? _audit;

    public UserAccountWriteService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IIdentityAdminGuard guard,
        IUserAccountLockService locks,
        IEmployeeAccountLinkService links,
        IPasswordHasher hasher,
        IPermissionCacheInvalidator cache,
        IUserGroupWriteService groups,
        IAuditLogService? audit = null)
    {
        _context = context;
        _currentUser = currentUser;
        _guard = guard;
        _locks = locks;
        _links = links;
        _hasher = hasher;
        _cache = cache;
        _groups = groups;
        _audit = audit;
    }

    public async Task<Result<CreateUserAccountResult>> CreateAsync(CreateUserAccountRequest request, CancellationToken ct = default)
    {
        if (!await _guard.HasGlobalAsync("identity.user.create", ct))
            return Result<CreateUserAccountResult>.Fail("FORBIDDEN", "Bạn không có quyền tạo tài khoản (cần quyền phạm vi toàn hệ thống).");

        var username = request.Username.Trim().ToLowerInvariant();
        var email = request.Email.Trim().ToLowerInvariant();
        if (await _context.Users.AnyAsync(u => u.Username == username || u.Email == email, ct))
            return Result<CreateUserAccountResult>.Fail("DUPLICATE_USER", $"Tên đăng nhập '{username}' hoặc email '{email}' đã có tài khoản.");

        string? temporary = null;
        var hash = string.Empty;
        if (request.PasswordMode == PasswordModes.Temporary)
        {
            temporary = TemporaryPassword.Generate();
            hash = _hasher.HashPassword(temporary);
        }

        User user;
        try
        {
            user = new User(username, email, hash, request.FullName, request.PhoneNumber, mustChangePassword: temporary != null);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<CreateUserAccountResult>.Fail(ex.Code ?? "VALIDATION_ERROR", ex.Message);
        }
        if (temporary != null) user.SetTemporaryPassword(hash, DateTime.UtcNow);
        user.SetCreatedBy(_currentUser.UserId);
        _context.Users.Add(user);

        if (request.EmployeeId is { } employeeId)
        {
            var link = await _links.LinkAsync(employeeId, user.Id, ct);
            if (!link.Success) return Result<CreateUserAccountResult>.Fail(link.ErrorCode!, link.Message!);
            await EnsureAllStaffAsync(user.Id, true, ct);
        }

        await _context.SaveChangesAsync(ct);
        await AuditAsync("USER_CREATED", user.Id, new { user.Username, user.Email, request.EmployeeId, request.PasswordMode }, ct);

        var result = new CreateUserAccountResult { UserId = user.Id, TemporaryPassword = temporary };
        foreach (var g in request.InitialGroups)
        {
            var assigned = await _groups.AssignMemberAsync(g.UserGroupId, new AssignUserGroupMemberRequest
            {
                UserId = user.Id,
                ScopeLegalEntityId = g.ScopeLegalEntityId,
                ScopeBusinessUnitId = g.ScopeBusinessUnitId,
                ScopeBranchId = g.ScopeBranchId,
            }, ct);
            if (!assigned.Success) result.Warnings.Add(assigned.Message ?? "Không gán được nhóm.");
        }

        return Result<CreateUserAccountResult>.Ok(result,
            result.Warnings.Count == 0 ? "Đã tạo tài khoản." : "Đã tạo tài khoản, một số nhóm chưa gán được.");
    }

    public async Task<Result> UpdateAsync(Guid id, UpdateUserAccountRequest request, CancellationToken ct = default)
    {
        if (!await _guard.HasGlobalAsync("identity.user.edit", ct))
            return Forbidden();
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null) return NotFound();

        if (!TryReadRowVersion(request.RowVersionBase64, out var version) || !version.SequenceEqual(user.RowVersion))
            return Result.Fail("CONCURRENCY_CONFLICT", "Tài khoản đã bị thay đổi bởi người khác. Vui lòng tải lại.");
        if (await _guard.IsAdministratorAsync(id, ct) && !await _guard.IsCurrentUserAdministratorAsync(ct))
            return Result.Fail("FORBIDDEN", "Chỉ Quản trị viên hệ thống mới được sửa tài khoản quản trị.");

        var email = request.Email.Trim().ToLowerInvariant();
        if (await _context.Users.AnyAsync(u => u.Id != id && u.Email == email, ct))
            return Result.Fail("DUPLICATE_USER", $"Email '{email}' đã thuộc tài khoản khác.");

        var before = new { user.Email, user.FullName, user.PhoneNumber };
        try { user.UpdateAccount(email, request.FullName, request.PhoneNumber); }
        catch (BusinessRuleViolationException ex) { return Result.Fail(ex.Code ?? "VALIDATION_ERROR", ex.Message); }

        try { await _context.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Result.Fail("CONCURRENCY_CONFLICT", "Tài khoản đã bị thay đổi bởi người khác. Vui lòng tải lại."); }

        await AuditAsync("USER_UPDATED", id, new { before, after = new { user.Email, user.FullName, user.PhoneNumber } }, ct);
        return Result.Ok("Đã cập nhật tài khoản.");
    }

    public async Task<Result> LockAsync(Guid id, LockUserRequest request, CancellationToken ct = default)
    {
        if (!await _guard.HasGlobalAsync("identity.user.manage", ct))
            return Forbidden();
        if (string.IsNullOrWhiteSpace(request.Reason))
            return Result.Fail("LOCK_REASON_REQUIRED", "Vui lòng nhập lý do khóa.");
        if (_currentUser.UserId == id)
            return Result.Fail("CANNOT_LOCK_SELF", "Không thể tự khóa tài khoản của chính mình.");

        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null) return NotFound();
        if (!user.IsActive && user.LockSource == UserLockSources.Admin) return Result.Ok("Tài khoản đã ở trạng thái khóa.");

        if (await _guard.IsAdministratorAsync(id, ct))
        {
            if (!await _guard.IsCurrentUserAdministratorAsync(ct))
                return Result.Fail("FORBIDDEN", "Chỉ Quản trị viên hệ thống mới được khóa tài khoản quản trị.");
            var otherActiveAdmins = await _context.UserGroupMembers.AnyAsync(m => m.UserId != id
                && m.UserGroup!.Code == IdentityGroupCodes.Administrators && m.UserGroup.IsActive && m.User!.IsActive, ct);
            if (!otherActiveAdmins)
                return Result.Fail("CANNOT_LOCK_LAST_ADMIN", "Không thể khóa Quản trị viên cuối cùng đang hoạt động.");
        }

        await _locks.LockAsync(user, request.Reason, UserLockSources.Admin, ct);
        await _context.SaveChangesAsync(ct);
        _cache.InvalidateUser(id);
        await AuditAsync("USER_LOCKED", id, new { reason = request.Reason.Trim() }, ct);
        return Result.Ok("Đã khóa tài khoản và đăng xuất mọi phiên.");
    }

    public async Task<Result> UnlockAsync(Guid id, CancellationToken ct = default)
    {
        if (!await _guard.HasGlobalAsync("identity.user.manage", ct))
            return Forbidden();
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null) return NotFound();
        if (await IsAdminMembershipAsync(id, ct) && !await _guard.IsCurrentUserAdministratorAsync(ct))
            return Result.Fail("FORBIDDEN", "Chỉ Quản trị viên hệ thống mới được mở khóa tài khoản quản trị.");

        user.Unlock(UserLockSources.Admin);
        await _context.SaveChangesAsync(ct);
        _cache.InvalidateUser(id);
        await AuditAsync("USER_UNLOCKED", id, null, ct);
        return Result.Ok("Đã mở khóa tài khoản.");
    }

    public async Task<Result<ResetPasswordResult>> ResetPasswordAsync(Guid id, CancellationToken ct = default)
    {
        if (!await _guard.HasGlobalAsync("identity.user.manage", ct))
            return Result<ResetPasswordResult>.Fail("FORBIDDEN", "Bạn không có quyền đặt lại mật khẩu.");
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null) return Result<ResetPasswordResult>.Fail("NOT_FOUND", "Không tìm thấy tài khoản.");
        if (await IsAdminMembershipAsync(id, ct) && !await _guard.IsCurrentUserAdministratorAsync(ct))
            return Result<ResetPasswordResult>.Fail("FORBIDDEN", "Chỉ Quản trị viên hệ thống mới được đặt lại mật khẩu tài khoản quản trị.");

        var temporary = TemporaryPassword.Generate();
        user.SetTemporaryPassword(_hasher.HashPassword(temporary), DateTime.UtcNow);
        await UserAccountLockService.RevokeAllAsync(_context, id, ct);
        await _context.SaveChangesAsync(ct);
        _cache.InvalidateUser(id);
        await AuditAsync("USER_PASSWORD_RESET", id, null, ct);
        return Result<ResetPasswordResult>.Ok(new ResetPasswordResult { TemporaryPassword = temporary },
            "Đã đặt lại mật khẩu. Người dùng phải đổi mật khẩu ở lần đăng nhập kế tiếp.");
    }

    public async Task<Result> SetEmployeeLinksAsync(Guid id, SetEmployeeLinksRequest request, CancellationToken ct = default)
    {
        if (!await _guard.HasGlobalAsync("identity.user.edit", ct))
            return Forbidden();
        if (!await _context.Users.AnyAsync(u => u.Id == id, ct)) return NotFound();

        var wanted = request.EmployeeIds.Distinct().ToHashSet();
        var current = (await _links.GetLinkedEmployeeIdsAsync(id, ct)).ToHashSet();

        foreach (var employeeId in wanted.Except(current))
        {
            var linked = await _links.LinkAsync(employeeId, id, ct);
            if (!linked.Success) return linked;
        }
        foreach (var employeeId in current.Except(wanted))
        {
            var unlinked = await _links.UnlinkAsync(employeeId, ct);
            if (!unlinked.Success) return unlinked;
        }
        await EnsureAllStaffAsync(id, wanted.Count > 0, ct);
        await _context.SaveChangesAsync(ct);
        _cache.InvalidateUser(id);

        await AuditAsync("USER_EMPLOYEE_LINKS", id, new { added = wanted.Except(current), removed = current.Except(wanted) }, ct);
        return Result.Ok(wanted.Count > 0 ? "Đã cập nhật hồ sơ nhân sự gắn với tài khoản." : "Đã bỏ gắn hồ sơ nhân sự.");
    }

    public async Task<Result<List<BulkCreateRowResult>>> BulkCreateAsync(BulkCreateAccountsRequest request, CancellationToken ct = default)
    {
        if (!await _guard.HasGlobalAsync("identity.user.create", ct))
            return Result<List<BulkCreateRowResult>>.Fail("FORBIDDEN", "Bạn không có quyền tạo tài khoản (cần quyền phạm vi toàn hệ thống).");
        var ids = request.EmployeeIds.Distinct().ToList();
        if (ids.Count == 0)
            return Result<List<BulkCreateRowResult>>.Fail("VALIDATION_ERROR", "Chưa chọn hồ sơ nào.");
        if (ids.Count > MaxBulk)
            return Result<List<BulkCreateRowResult>>.Fail("VALIDATION_ERROR", $"Mỗi lần tạo tối đa {MaxBulk} tài khoản.");

        var employees = await _context.Employees.Where(e => ids.Contains(e.Id)).ToListAsync(ct);
        var partyIds = employees.Select(e => e.PartyId).ToList();
        var names = await _context.Persons.Where(p => partyIds.Contains(p.PartyId))
            .Select(p => new { p.PartyId, p.FirstName, p.LastName }).ToListAsync(ct);
        var usernames = employees.Select(e => e.EmployeeCode.ToLowerInvariant()).ToList();
        var emails = employees.Where(e => e.WorkEmail != null).Select(e => e.WorkEmail!).ToList();
        var taken = await _context.Users.Where(u => usernames.Contains(u.Username) || emails.Contains(u.Email))
            .Select(u => new { u.Username, u.Email }).ToListAsync(ct);
        var takenUsernames = taken.Select(t => t.Username).ToHashSet();
        var takenEmails = taken.Select(t => t.Email).ToHashSet();

        var rows = new List<BulkCreateRowResult>();
        var createdIds = new List<Guid>();
        foreach (var id in ids)
        {
            var e = employees.FirstOrDefault(x => x.Id == id);
            var row = new BulkCreateRowResult { EmployeeId = id, EmployeeCode = e?.EmployeeCode };
            rows.Add(row);
            if (e is null || e.IsDeleted) { row.Reason = "Không tìm thấy hồ sơ nhân sự."; continue; }
            if (e.Status == EmployeeAccountLinkService.ResignedStatus) { row.Reason = "Hồ sơ đã nghỉ việc."; continue; }
            if (e.UserId.HasValue) { row.Reason = "Hồ sơ đã có tài khoản."; continue; }
            if (string.IsNullOrEmpty(e.WorkEmail)) { row.Reason = "Thiếu email công việc trên hồ sơ."; continue; }
            var username = e.EmployeeCode.ToLowerInvariant();
            if (takenUsernames.Contains(username)) { row.Reason = $"Tên đăng nhập '{username}' đã có tài khoản."; continue; }
            if (takenEmails.Contains(e.WorkEmail)) { row.Reason = $"Email '{e.WorkEmail}' đã có tài khoản."; continue; }

            var person = names.FirstOrDefault(n => n.PartyId == e.PartyId);
            var fullName = person is null ? e.EmployeeCode : $"{person.LastName} {person.FirstName}".Trim();
            var user = new User(username, e.WorkEmail, string.Empty, fullName);
            user.SetCreatedBy(_currentUser.UserId);
            _context.Users.Add(user);
            e.LinkUser(user.Id);
            await EnsureAllStaffAsync(user.Id, true, ct);

            takenUsernames.Add(username);
            takenEmails.Add(e.WorkEmail);
            row.Status = BulkCreateRowStatuses.Created;
            row.UserId = user.Id;
            row.Username = username;
            createdIds.Add(user.Id);
        }

        if (createdIds.Count > 0)
        {
            await _context.SaveChangesAsync(ct);
            await AuditAsync("USER_BULK_CREATED", Guid.Empty, new { count = createdIds.Count, users = createdIds }, ct);
        }
        return Result<List<BulkCreateRowResult>>.Ok(rows,
            $"Đã tạo {createdIds.Count} tài khoản, bỏ qua {rows.Count - createdIds.Count} hồ sơ.");
    }

    /// <summary>Nhóm ALL_STAFF = mọi tài khoản đã gắn hồ sơ nhân sự (job HRM cũng bổ sung; ở đây làm ngay).</summary>
    private Task EnsureAllStaffAsync(Guid userId, bool shouldBeMember, CancellationToken ct) =>
        EnsureAllStaffAsync(_context, userId, shouldBeMember, ct);

    public async Task<Result> RemoveExternalLoginAsync(Guid userId, Guid externalLoginId, CancellationToken ct = default)
    {
        if (!await _guard.HasGlobalAsync("identity.user.manage", ct))
            return Forbidden();
        var link = await _context.UserExternalLogins.FirstOrDefaultAsync(x => x.Id == externalLoginId && x.UserId == userId, ct);
        if (link is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy liên kết đăng nhập.");
        if (await _guard.IsAdministratorAsync(userId, ct) && !await _guard.IsCurrentUserAdministratorAsync(ct))
            return Result.Fail("FORBIDDEN", "Chỉ Quản trị viên hệ thống mới được gỡ liên kết đăng nhập của tài khoản quản trị.");

        _context.UserExternalLogins.Remove(link);
        // Cắt các phiên SSO đang mở (review đợt 3 Important 2) — phiên mật khẩu giữ nguyên
        var ssoTokens = await _context.RefreshTokens
            .Where(t => t.UserId == userId && t.RevokedAtUtc == null && t.LoginMethod == LoginMethods.Sso)
            .ToListAsync(ct);
        foreach (var token in ssoTokens) token.Revoke();
        await _context.SaveChangesAsync(ct);
        _cache.InvalidateUser(userId);
        await AuditAsync("USER_SSO_UNLINKED", userId, new { provider = link.Provider }, ct);
        return Result.Ok($"Đã gỡ liên kết {link.Provider}.");
    }

    /// <summary>Dùng chung với luồng SSO tự tạo tài khoản. Không SaveChanges.</summary>
    internal static async Task EnsureAllStaffAsync(IShdOneErpDbContext context, Guid userId, bool shouldBeMember, CancellationToken ct)
    {
        var groupId = await context.UserGroups.Where(g => g.Code == IdentityGroupCodes.AllStaff).Select(g => (Guid?)g.Id).FirstOrDefaultAsync(ct);
        if (groupId is null) return;
        var memberships = await context.UserGroupMembers.Where(m => m.UserGroupId == groupId && m.UserId == userId).ToListAsync(ct);
        if (shouldBeMember && memberships.Count == 0)
            context.UserGroupMembers.Add(new UserGroupMember(userId, groupId.Value));
        else if (!shouldBeMember && memberships.Count > 0)
            context.UserGroupMembers.RemoveRange(memberships);
    }

    /// <summary>Thành viên nhóm ADMINISTRATORS (kể cả khi đang bị khóa).</summary>
    private Task<bool> IsAdminMembershipAsync(Guid userId, CancellationToken ct) =>
        _context.UserGroupMembers.AnyAsync(m => m.UserId == userId && m.UserGroup!.Code == IdentityGroupCodes.Administrators, ct);

    private static bool TryReadRowVersion(string? base64, out byte[] bytes)
    {
        bytes = Array.Empty<byte>();
        if (string.IsNullOrWhiteSpace(base64)) return false;
        try { bytes = Convert.FromBase64String(base64); return true; }
        catch (FormatException) { return false; }
    }

    private async Task AuditAsync(string action, Guid userId, object? values, CancellationToken ct)
    {
        if (_audit is null) return;
        await _audit.LogAsync(new AuditLogEntry
        {
            Action = action,
            EntityName = EntityName,
            EntityId = userId.ToString(),
            NewValues = values is null ? null : JsonSerializer.Serialize(values),
            UserId = _currentUser.UserId,
            UserName = _currentUser.Username,
        }, ct);
    }

    private static Result Forbidden() => Result.Fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này (cần quyền phạm vi toàn hệ thống).");
    private static Result NotFound() => Result.Fail("NOT_FOUND", "Không tìm thấy tài khoản.");
}
