using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Application.Modules.Identity.Accounts;

/// <summary>Đọc tài khoản qua SP (Rule 15). SP tự fail-closed theo @CurrentUserId.</summary>
public interface IUserAccountReadService
{
    Task<PagedResult<UserAccountListItemDto>> GetPagedAsync(UserAccountFilterQuery query, CancellationToken ct = default);
    Task<UserAccountDetailDto?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<UserLookupItemDto>> LookupAsync(string? searchTerm, int top, CancellationToken ct = default);
    Task<PagedResult<BulkCandidateDto>> GetBulkCandidatesAsync(BulkCandidateQuery query, CancellationToken ct = default);
    Task<EmployeeAccountInfoDto?> GetEmployeeAccountInfoAsync(Guid employeeId, CancellationToken ct = default);
    /// <summary>Liên kết SSO của người đang đăng nhập.</summary>
    Task<IReadOnlyList<UserExternalLoginDto>> GetMyExternalLoginsAsync(CancellationToken ct = default);
}

public interface IUserAccountWriteService
{
    Task<Result<CreateUserAccountResult>> CreateAsync(CreateUserAccountRequest request, CancellationToken ct = default);
    Task<Result> UpdateAsync(Guid id, UpdateUserAccountRequest request, CancellationToken ct = default);
    Task<Result> LockAsync(Guid id, LockUserRequest request, CancellationToken ct = default);
    Task<Result> UnlockAsync(Guid id, CancellationToken ct = default);
    Task<Result<ResetPasswordResult>> ResetPasswordAsync(Guid id, CancellationToken ct = default);
    /// <summary>Gỡ liên kết SSO (identity.user.manage; liên kết của admin chỉ admin gỡ).</summary>
    Task<Result> RemoveExternalLoginAsync(Guid userId, Guid externalLoginId, CancellationToken ct = default);
    Task<Result> SetEmployeeLinksAsync(Guid id, SetEmployeeLinksRequest request, CancellationToken ct = default);
    Task<Result<List<BulkCreateRowResult>>> BulkCreateAsync(BulkCreateAccountsRequest request, CancellationToken ct = default);
}

/// <summary>Một cửa khóa / mở tài khoản cho cả admin lẫn HRM. Không gọi SaveChanges — người gọi lưu.</summary>
public interface IUserAccountLockService
{
    /// <summary>Khóa, thu hồi refresh token còn hiệu lực, xóa cache quyền.</summary>
    Task LockAsync(User user, string reason, string source, CancellationToken ct = default);

    /// <summary>
    /// HRM khóa khi nhân viên nghỉ: bỏ qua (false) nếu tài khoản còn gắn hồ sơ khác đang làm việc
    /// (chưa xóa, chưa nghỉ), hoặc tài khoản không tồn tại / đã khóa.
    /// </summary>
    Task<bool> LockForHrmAsync(Guid userId, Guid leavingEmployeeId, string reason, CancellationToken ct = default);

    /// <summary>HRM mở lại (hủy nghỉ việc): không mở tài khoản do admin khóa.</summary>
    Task<bool> UnlockForHrmAsync(Guid userId, CancellationToken ct = default);
}

/// <summary>Kiểm quyền quản trị dựa trên DB (không tin cờ isAdmin trong token có thể đã cũ).</summary>
public interface IIdentityAdminGuard
{
    Task<bool> IsAdministratorAsync(Guid userId, CancellationToken ct = default);
    Task<bool> IsCurrentUserAdministratorAsync(CancellationToken ct = default);
    /// <summary>Người dùng hiện tại có mã quyền ở phạm vi Global (admin = mọi quyền).</summary>
    Task<bool> HasGlobalAsync(string permissionCode, CancellationToken ct = default);
}
