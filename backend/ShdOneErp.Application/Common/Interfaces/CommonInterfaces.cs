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

/// <summary>
/// Tham số cho một lần gọi stored procedure khi một object ẩn danh là chưa đủ: thêm danh sách GUID truyền bằng
/// tham số kiểu bảng <c>dbo.GuidList</c>. Truyền vào đối số <c>parameters</c> của mọi phương thức
/// <see cref="ISpExecutor"/>; các lời gọi dùng object ẩn danh như cũ không đổi.
/// </summary>
public sealed class SpParameters
{
    private readonly Dictionary<string, IReadOnlyList<Guid>> _guidLists = new(StringComparer.OrdinalIgnoreCase);

    /// <param name="values">Các tham số vô hướng, viết như khi gọi trực tiếp (thường là object ẩn danh).</param>
    public SpParameters(object? values = null) => Values = values;

    public object? Values { get; }

    /// <summary>Các danh sách GUID theo tên tham số (đã loại trùng, giữ thứ tự xuất hiện đầu tiên).</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<Guid>> GuidLists => _guidLists;

    /// <summary>
    /// Truyền <paramref name="ids"/> cho tham số <c>@name dbo.GuidList READONLY</c>. <c>null</c> hoặc rỗng = bảng không có dòng.
    /// Giá trị trùng được bỏ vì kiểu bảng có khóa chính.
    /// </summary>
    public SpParameters AddGuidList(string name, IEnumerable<Guid>? ids)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new ArgumentException("Tên tham số không được rỗng.", nameof(name));
        _guidLists[name.TrimStart('@')] = (ids ?? Enumerable.Empty<Guid>()).Distinct().ToList();
        return this;
    }

    /// <summary>Thời gian chờ riêng của lần gọi này; <c>null</c> = mặc định của trình điều khiển (30 giây).</summary>
    public TimeSpan? CommandTimeout { get; private set; }

    /// <summary>
    /// Đặt thời gian chờ lệnh cho riêng lần gọi này (phải lớn hơn 0). Trình điều khiển tính theo giây nguyên nên
    /// phần lẻ được làm tròn lên.
    /// </summary>
    public SpParameters WithTimeout(TimeSpan timeout)
    {
        if (timeout <= TimeSpan.Zero)
            throw new ArgumentOutOfRangeException(nameof(timeout), timeout, "Thời gian chờ phải lớn hơn 0.");
        CommandTimeout = timeout;
        return this;
    }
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
