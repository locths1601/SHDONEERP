namespace ShdOneErp.Application.Modules.Ta.DTOs;

/// <summary>Danh sách hồ sơ chấm công: mỗi dòng một nhân viên (kể cả nhân viên chưa có hồ sơ), phân trang.</summary>
public class TaEmployeeTimeProfileQuery
{
    public Guid? LegalEntityId { get; set; }
    /// <summary>Lọc theo đơn vị, gồm cả đơn vị con.</summary>
    public Guid? OrgUnitId { get; set; }
    /// <summary>Mã / tên nhân viên hoặc mã chấm công.</summary>
    public string? SearchTerm { get; set; }
    /// <summary>
    /// EmployeeCode | EmployeeName | LegalEntityName | OrgUnitName | AttendanceCode | WebCheckInAllowed |
    /// MobileCheckInAllowed | IsAttendanceExempt (whitelist trong SP); bỏ trống = theo đơn vị rồi mã nhân viên.
    /// </summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class TaEmployeeTimeProfileRowDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    /// <summary>Trạng thái hồ sơ nhân sự (Active, Probation, OnLeave, Resigned) — nhân viên đã nghỉ vẫn giữ mã máy cho tới khi HR gỡ.</summary>
    public string? EmployeeStatus { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public string? JobTitle { get; set; }
    /// <summary>null = nhân viên chưa có hồ sơ chấm công (các cờ bên dưới mang giá trị mặc định "không").</summary>
    public Guid? ProfileId { get; set; }
    public string? AttendanceCode { get; set; }
    public bool MobileCheckInAllowed { get; set; }
    public bool WebCheckInAllowed { get; set; }
    public bool IsAttendanceExempt { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>
/// Lưu hồ sơ chấm công của một nhân viên (PUT logs/profiles/{employeeId}). Nhân viên chưa có hồ sơ thì lần lưu
/// đầu tiên tạo hồ sơ — khi đó <see cref="RowVersionBase64"/> để trống.
/// </summary>
public class SaveTaEmployeeTimeProfileRequest
{
    /// <summary>Mã của nhân viên trên máy chấm công; để trống = chưa khai báo.</summary>
    public string? AttendanceCode { get; set; }
    public bool MobileCheckInAllowed { get; set; }
    public bool WebCheckInAllowed { get; set; }
    public bool IsAttendanceExempt { get; set; }
    /// <summary>Phiên bản của hồ sơ đang sửa; trống khi nhân viên chưa có hồ sơ.</summary>
    public string? RowVersionBase64 { get; set; }
}
