using System.Data;
using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Common.Interfaces;

public interface ISpExecutor
{
    Task<PagedResult<T>> ExecuteStoredProcedurePagedAsync<T>(
        string procedureName,
        object? parameters = null,
        string totalCountParamName = "TotalCount",
        CancellationToken cancellationToken = default);

    Task<T?> ExecuteStoredProcedureSingleAsync<T>(
        string procedureName,
        object? parameters = null,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<T>> ExecuteStoredProcedureListAsync<T>(
        string procedureName,
        object? parameters = null,
        CancellationToken cancellationToken = default);

    Task<TResult> ExecuteStoredProcedureMultipleAsync<TResult>(
        string procedureName,
        Func<IMultipleResultReader, Task<TResult>> mapFunc,
        object? parameters = null,
        CancellationToken cancellationToken = default);
}

public interface IMultipleResultReader
{
    Task<T?> ReadFirstOrDefaultAsync<T>();
    Task<IReadOnlyList<T>> ReadListAsync<T>();
}

public interface IUnitOfWork
{
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}

public interface ICurrentUser
{
    Guid? UserId { get; }
    string? Username { get; }
    string? Email { get; }
    bool IsAuthenticated { get; }
    bool IsAdmin { get; }
    IReadOnlyList<string> Permissions { get; }
    IReadOnlyList<Guid> AllowedLegalEntityIds { get; }
}

public interface IPasswordHasher
{
    string HashPassword(string password);
    bool VerifyPassword(string password, string passwordHash);
}

public interface ITokenService
{
    string GenerateAccessToken(Guid userId, string username, string email, IEnumerable<string> permissions, bool isAdmin, bool passwordChangeRequired = false);
    string GenerateRefreshToken();
    string HashToken(string token);
}

public interface IPermissionResolver
{
    Task<IReadOnlyList<EffectivePermissionDto>> GetUserPermissionsAsync(Guid userId, CancellationToken cancellationToken = default);
    Task<bool> HasGlobalPermissionAsync(Guid userId, string permissionCode, CancellationToken cancellationToken = default);

    /// <summary>
    /// Kiểm tra user có được cấp mã quyền ở BẤT KỲ scope nào hay không.
    ///
    /// Dùng cho cổng phân quyền ở tầng endpoint (policy handler): cổng này chỉ quyết định
    /// "user có được phép gọi endpoint này không", còn việc thu hẹp theo pháp nhân /
    /// đơn vị kinh doanh / cơ sở được thực hiện ở tầng service bằng
    /// <see cref="HasPermissionAsync"/> với scope cụ thể.
    ///
    /// Không dùng <see cref="HasPermissionAsync"/> cho mục đích này: khi không truyền
    /// scope, hàm đó chỉ khớp grant Global, khiến user có nhóm scoped
    /// (LegalEntity / BusinessUnit / Branch) bị từ chối ở mọi endpoint.
    /// </summary>
    Task<bool> HasAnyScopePermissionAsync(Guid userId, string permissionCode, CancellationToken cancellationToken = default);

    Task<bool> HasPermissionAsync(
        Guid userId,
        string permissionCode,
        Guid? legalEntityId = null,
        Guid? businessUnitId = null,
        Guid? branchId = null,
        CancellationToken cancellationToken = default);
}

public class EffectivePermissionDto
{
    public string PermissionCode { get; set; } = string.Empty;
    public string ScopeType { get; set; } = "Global";
    public Guid? ScopeLegalEntityId { get; set; }
    public Guid? ScopeBusinessUnitId { get; set; }
    public Guid? ScopeBranchId { get; set; }
}

public interface IPermissionCacheInvalidator
{
    void InvalidateUser(Guid userId);
    void InvalidateAll();
}
