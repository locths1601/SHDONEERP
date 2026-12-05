using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>
/// Quản lý máy chấm công (T08): khai báo, sửa, cấp lại khóa, ngừng / dùng lại. Quyền <c>ta.log.create</c> tại pháp nhân của thiết bị
/// (Q-PERM-1, TBD – default applied: chưa có mã quyền riêng cho thiết bị). Khóa API chỉ trả về một lần trong
/// <see cref="TaDeviceKeyIssuedDto"/>; hệ thống chỉ giữ hash. Lỗi chung: <c>NOT_FOUND</c>, <c>FORBIDDEN</c>,
/// <c>CONCURRENCY_CONFLICT</c>, <c>DUPLICATE_CODE</c> (số sê-ri đã có trong pháp nhân), <c>SERIAL_REQUIRED</c>,
/// <c>NAME_REQUIRED</c>, <c>BRANCH_NOT_FOUND</c> (chi nhánh không thuộc pháp nhân của thiết bị).
/// </summary>
public interface ITaLogsDeviceService
{
    Task<Result<TaDeviceKeyIssuedDto>> CreateAsync(CreateTaDeviceRequest request, CancellationToken ct = default);

    Task<Result> UpdateAsync(Guid deviceId, UpdateTaDeviceRequest request, CancellationToken ct = default);

    /// <summary>Cấp khóa mới; khóa cũ hết hiệu lực ngay khi lưu.</summary>
    Task<Result<TaDeviceKeyIssuedDto>> RegenerateKeyAsync(Guid deviceId, ChangeTaDeviceKeyRequest request, CancellationToken ct = default);

    Task<Result> SetActiveAsync(Guid deviceId, SetTaDeviceActiveRequest request, CancellationToken ct = default);
}

/// <summary>Thiết bị đã xác thực bằng khóa API.</summary>
public sealed record TaAuthenticatedDevice(Guid DeviceId, Guid LegalEntityId);

/// <summary>
/// Máy chấm công / middleware đẩy log (POST logs/device-push, T08). Không có phiên người dùng: thiết bị xác thực bằng khóa API
/// riêng (header <c>X-Device-Key</c>), so bằng hash; thiết bị lạ, khóa đã đổi hay thiết bị ngừng dùng đều bị từ chối như nhau.
/// Log được ghi qua <c>TaAttendanceLog.CreateFromDevice</c> + EF nên phát cùng sự kiện "log thay đổi" như T05 (tính lại công).
/// </summary>
public interface ITaLogsDevicePushService
{
    /// <summary>Thiết bị đang dùng có đúng khóa này; null khi không có (không nói lý do).</summary>
    Task<TaAuthenticatedDevice?> AuthenticateAsync(string? presentedKey, CancellationToken ct = default);

    /// <summary>
    /// Ghi các log của lô: mã chấm công tra trong pháp nhân của thiết bị như nhập tệp; log trùng (nhân viên, phút) chỉ bị bỏ qua.
    /// Lỗi cả lô: <c>UNAUTHORIZED</c> (thiết bị vừa bị ngừng / đổi khóa), <c>EMPTY_BATCH</c>, <c>TOO_MANY_LOGS</c>.
    /// </summary>
    Task<Result<TaDevicePushResultDto>> PushAsync(TaAuthenticatedDevice device, TaDevicePushRequest request, CancellationToken ct = default);
}
