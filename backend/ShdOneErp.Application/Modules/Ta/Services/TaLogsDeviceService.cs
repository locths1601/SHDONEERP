using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Quản lý máy chấm công (TA_CORE_SPEC_V1 §3.3 TA-DEC-05, ticket T08). Khóa API sinh ở đây, trả về một lần, chỉ hash được lưu;
/// cấp lại khóa thay hash nên khóa cũ hết hiệu lực ngay. Quyền xét lại tại pháp nhân của thiết bị sau policy của endpoint.
/// </summary>
public class TaLogsDeviceService : ITaLogsDeviceService
{
    /// <summary>
    /// Q-PERM-1 (TBD – default applied): chưa có mã quyền riêng cho thiết bị nên dùng quyền thêm log — mô tả đã seed của
    /// <c>ta.log.create</c> gồm cả quản lý thiết bị và điểm chấm công.
    /// </summary>
    public const string ManagePermission = "ta.log.create";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public TaLogsDeviceService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    private Guid? UserId => _currentUser.UserId;

    public async Task<Result<TaDeviceKeyIssuedDto>> CreateAsync(CreateTaDeviceRequest r, CancellationToken ct = default)
    {
        if (r.LegalEntityId == Guid.Empty) return Result<TaDeviceKeyIssuedDto>.Fail("LEGAL_ENTITY_REQUIRED", "Phải chọn pháp nhân của thiết bị.");
        if (!await CanManageAsync(r.LegalEntityId, ct)) return Forbidden<TaDeviceKeyIssuedDto>();
        if (!await _context.LegalEntities.AsNoTracking().AnyAsync(l => l.Id == r.LegalEntityId, ct))
            return Result<TaDeviceKeyIssuedDto>.Fail("LEGAL_ENTITY_NOT_FOUND", "Không tìm thấy pháp nhân.");

        var invalid = await ValidateAsync(r.LegalEntityId, null, r.Serial, r.Name, r.BranchId, ct);
        if (invalid != null) return Result<TaDeviceKeyIssuedDto>.Fail(invalid.ErrorCode!, invalid.Message!);

        var device = new TaDevice(r.LegalEntityId, r.Serial!, r.Name!, r.BranchId, UserId);
        var key = TaDeviceApiKey.Generate();
        device.SetKeyHash(TaDeviceApiKey.Hash(key), UserId);
        _context.TaDevices.Add(device);
        var saved = await SaveAsync(device, ct);
        return saved ?? Result<TaDeviceKeyIssuedDto>.Ok(Issued(device, key),
            "Đã khai báo thiết bị. Hãy sao chép khóa API ngay: khóa chỉ hiện một lần.");
    }

    public async Task<Result> UpdateAsync(Guid deviceId, UpdateTaDeviceRequest r, CancellationToken ct = default)
    {
        var (device, error) = await LoadForChangeAsync(deviceId, r.RowVersionBase64, ct);
        if (device == null) return error!;

        var invalid = await ValidateAsync(device.LegalEntityId, device.Id, r.Serial, r.Name, r.BranchId, ct);
        if (invalid != null) return invalid;

        device.Update(r.Serial!, r.Name!, r.BranchId, UserId);
        var saved = await SaveAsync(device, ct);
        return saved != null ? Result.Fail(saved.ErrorCode!, saved.Message!) : Result.Ok("Đã lưu thiết bị.");
    }

    public async Task<Result<TaDeviceKeyIssuedDto>> RegenerateKeyAsync(Guid deviceId, ChangeTaDeviceKeyRequest r, CancellationToken ct = default)
    {
        var (device, error) = await LoadForChangeAsync(deviceId, r.RowVersionBase64, ct);
        if (device == null) return Result<TaDeviceKeyIssuedDto>.Fail(error!.ErrorCode!, error.Message!);

        var key = TaDeviceApiKey.Generate();
        device.SetKeyHash(TaDeviceApiKey.Hash(key), UserId);
        var saved = await SaveAsync(device, ct);
        return saved ?? Result<TaDeviceKeyIssuedDto>.Ok(Issued(device, key),
            "Đã tạo khóa mới; khóa cũ không còn dùng được. Hãy sao chép khóa ngay: khóa chỉ hiện một lần.");
    }

    public async Task<Result> SetActiveAsync(Guid deviceId, SetTaDeviceActiveRequest r, CancellationToken ct = default)
    {
        var (device, error) = await LoadForChangeAsync(deviceId, r.RowVersionBase64, ct);
        if (device == null) return error!;

        device.SetActive(r.IsActive, UserId);
        var saved = await SaveAsync(device, ct);
        if (saved != null) return Result.Fail(saved.ErrorCode!, saved.Message!);
        return Result.Ok(r.IsActive ? "Đã dùng lại thiết bị." : "Đã ngừng dùng thiết bị: log thiết bị này đẩy về sẽ bị từ chối.");
    }

    // ------------------------------------------------------------------ Helpers

    private Task<bool> CanManageAsync(Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissions, UserId, ManagePermission, legalEntityId, ct);

    private static Result<T> Forbidden<T>()
        => Result<T>.Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân của thiết bị này.");

    /// <summary>Thiết bị đang theo dõi, đã qua kiểm tra quyền và phiên bản; null kèm lỗi khi không được sửa.</summary>
    private async Task<(TaDevice? Device, Result? Error)> LoadForChangeAsync(Guid deviceId, string? rowVersionBase64, CancellationToken ct)
    {
        var device = await _context.TaDevices.FirstOrDefaultAsync(d => d.Id == deviceId, ct);
        if (device == null) return (null, Result.Fail("NOT_FOUND", "Không tìm thấy thiết bị."));
        // Quyền xét tại pháp nhân của thiết bị (fail-closed), không phải pháp nhân do trình duyệt gửi.
        if (!await CanManageAsync(device.LegalEntityId, ct))
            return (null, Result.Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân của thiết bị này."));
        if (!string.IsNullOrWhiteSpace(rowVersionBase64))
        {
            var conflict = TaRowVersion.Check(device.RowVersion, rowVersionBase64);
            if (conflict != null) return (null, conflict);
        }
        return (device, null);
    }

    private async Task<Result?> ValidateAsync(Guid legalEntityId, Guid? deviceId, string? serial, string? name, Guid? branchId, CancellationToken ct)
    {
        var s = TaDevice.Normalize(serial);
        var n = TaDevice.Normalize(name);
        if (s == null) return Result.Fail("SERIAL_REQUIRED", "Phải nhập số sê-ri của thiết bị.");
        if (n == null) return Result.Fail("NAME_REQUIRED", "Phải nhập tên thiết bị.");
        if (s.Length > TaDevice.SerialMaxLength) return Result.Fail("SERIAL_TOO_LONG", $"Số sê-ri tối đa {TaDevice.SerialMaxLength} ký tự.");
        if (n.Length > TaDevice.NameMaxLength) return Result.Fail("NAME_TOO_LONG", $"Tên thiết bị tối đa {TaDevice.NameMaxLength} ký tự.");

        if (branchId is { } b && !await _context.Branches.AsNoTracking().AnyAsync(x => x.Id == b && x.LegalEntityId == legalEntityId && !x.IsDeleted, ct))
            return Result.Fail("BRANCH_NOT_FOUND", "Chi nhánh không thuộc pháp nhân của thiết bị.");

        // Không phân biệt hoa thường như collation của cột; index UQ_Ta_Devices_Serial chặn hai lần lưu đồng thời.
        var upper = s.ToUpperInvariant();
        var taken = await _context.TaDevices.AsNoTracking()
            .AnyAsync(d => d.LegalEntityId == legalEntityId && d.Id != deviceId && d.Serial.ToUpper() == upper, ct);
        return taken ? DuplicateSerial(s) : null;
    }

    private static Result DuplicateSerial(string serial)
        => Result.Fail("DUPLICATE_CODE", $"Số sê-ri '{serial}' đã được khai báo cho một thiết bị khác của pháp nhân này.");

    /// <summary>null khi lưu được; ngược lại là lỗi để trả về (trùng sê-ri hoặc xung đột phiên bản).</summary>
    private async Task<Result<TaDeviceKeyIssuedDto>?> SaveAsync(TaDevice device, CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<TaDeviceKeyIssuedDto>.Fail("CONCURRENCY_CONFLICT", "Thiết bị vừa được người khác thay đổi. Vui lòng tải lại trang.");
        }
        catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
        {
            return Result<TaDeviceKeyIssuedDto>.Fail("DUPLICATE_CODE",
                $"Số sê-ri '{device.Serial}' vừa được khai báo cho một thiết bị khác của pháp nhân này.");
        }
    }

    private static TaDeviceKeyIssuedDto Issued(TaDevice device, string key)
        => new() { DeviceId = device.Id, ApiKey = key, HeaderName = TaDeviceApiKey.HeaderName };
}
