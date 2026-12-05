namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ------------------------------------------------------------------ Thiết bị chấm công (T08)

/// <summary>Danh sách thiết bị chấm công, phân trang.</summary>
public class TaDeviceQuery
{
    public Guid? LegalEntityId { get; set; }
    /// <summary>Tên hoặc số sê-ri.</summary>
    public string? SearchTerm { get; set; }
    /// <summary>null = mọi trạng thái.</summary>
    public bool? IsActive { get; set; }
    /// <summary>Name | Serial | LegalEntityName | BranchName | LastSeenAtUtc | IsActive | CreatedAtUtc (whitelist trong SP); bỏ trống = theo tên.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

/// <summary>Một thiết bị trong danh sách. Không bao giờ chứa khóa hay hash của khóa — chỉ biết thiết bị đã có khóa hay chưa.</summary>
public class TaDeviceRowDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }
    public string Serial { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool HasApiKey { get; set; }
    public DateTime? LastSeenAtUtc { get; set; }
    public bool IsActive { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>Khai báo thiết bị mới (POST logs/devices). Pháp nhân không đổi được sau khi tạo.</summary>
public class CreateTaDeviceRequest
{
    public Guid LegalEntityId { get; set; }
    public Guid? BranchId { get; set; }
    public string? Serial { get; set; }
    public string? Name { get; set; }
}

/// <summary>Sửa thông tin thiết bị (PUT logs/devices/{id}). Không đụng tới khóa.</summary>
public class UpdateTaDeviceRequest
{
    public Guid? BranchId { get; set; }
    public string? Serial { get; set; }
    public string? Name { get; set; }
    public string? RowVersionBase64 { get; set; }
}

/// <summary>Tạo lại khóa (POST logs/devices/{id}/regenerate-key): khóa cũ hết hiệu lực ngay.</summary>
public class ChangeTaDeviceKeyRequest
{
    public string? RowVersionBase64 { get; set; }
}

/// <summary>Ngừng dùng / dùng lại thiết bị (POST logs/devices/{id}/status). Thiết bị ngừng dùng bị từ chối khi đẩy log.</summary>
public class SetTaDeviceActiveRequest
{
    public bool IsActive { get; set; }
    public string? RowVersionBase64 { get; set; }
}

/// <summary>
/// Khóa vừa cấp — trả về DUY NHẤT một lần, ngay sau khi tạo thiết bị hoặc tạo lại khóa. Hệ thống không lưu khóa gốc nên không thể
/// hiện lại; mất khóa thì tạo lại khóa mới.
/// </summary>
public class TaDeviceKeyIssuedDto
{
    public Guid DeviceId { get; set; }
    public string ApiKey { get; set; } = string.Empty;
    /// <summary>Header máy / middleware gửi khóa.</summary>
    public string HeaderName { get; set; } = string.Empty;
}

// ------------------------------------------------------------------ Máy đẩy log (POST logs/device-push)

/// <summary>Một lô log máy đẩy về. Thiết bị (và pháp nhân) lấy từ khóa API, không lấy từ nội dung.</summary>
public class TaDevicePushRequest
{
    public List<TaDevicePushLogDto>? Logs { get; set; }
}

public class TaDevicePushLogDto
{
    /// <summary>Mã của nhân viên trên máy chấm công (như cột "Mã chấm công" của tệp nhập).</summary>
    public string? AttendanceCode { get; set; }
    /// <summary>
    /// ISO 8601: <c>yyyy-MM-ddTHH:mm[:ss]</c> (giờ địa phương của pháp nhân) hoặc kèm múi giờ (<c>Z</c>, <c>+07:00</c>) — khi đó đổi
    /// sang giờ địa phương của pháp nhân. Giây bị bỏ.
    /// </summary>
    public string? Time { get; set; }
}

/// <summary>
/// Kết quả một lần đẩy: số log nhận theo từng kết quả (như nhập tệp). Log đã có (cùng nhân viên, cùng phút) chỉ được đếm là trùng —
/// đẩy lại cùng một lô là an toàn. <see cref="Skipped"/> liệt kê tối đa <c>MaxReportedSkips</c> log không được nhận.
/// </summary>
public class TaDevicePushResultDto : TaLogImportCounts
{
    public List<TaDevicePushSkippedDto> Skipped { get; set; } = new();
}

public class TaDevicePushSkippedDto
{
    /// <summary>Vị trí của log trong lô, đếm từ 1.</summary>
    public int Index { get; set; }
    public string AttendanceCode { get; set; } = string.Empty;
    public string Time { get; set; } = string.Empty;
    /// <summary><see cref="TaLogImportRowResults"/>.</summary>
    public string Result { get; set; } = string.Empty;
    public string? Message { get; set; }
}
