using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>Nhân viên gắn với tài khoản đang đăng nhập (dùng cho mọi thao tác tự phục vụ của TA).</summary>
public sealed record TaCurrentEmployee(Guid EmployeeId, Guid LegalEntityId, Guid UserId);

/// <summary>
/// Suy ra nhân viên từ người đang đăng nhập. Mọi endpoint "của tôi" trong TA phải lấy EmployeeId từ đây,
/// không nhận EmployeeId từ request.
/// </summary>
public interface ITaCurrentEmployeeResolver
{
    /// <summary>Lỗi <c>UNAUTHORIZED</c> khi chưa đăng nhập; <c>NO_EMPLOYEE_PROFILE</c> khi tài khoản chưa gắn hồ sơ nhân viên.</summary>
    Task<Result<TaCurrentEmployee>> ResolveAsync(CancellationToken ct = default);
}
