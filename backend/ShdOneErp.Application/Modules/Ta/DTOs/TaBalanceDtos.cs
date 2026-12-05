namespace ShdOneErp.Application.Modules.Ta.DTOs;

// =====================================================================================
// Quỹ phép (T21) — số dư
// =====================================================================================

/// <summary>Danh sách quỹ phép cho HR: mỗi dòng một nhân viên × loại nghỉ có trừ quỹ trong MỘT năm.</summary>
public class TaLeaveBalanceQuery
{
    public Guid? LegalEntityId { get; set; }
    /// <summary>Lọc theo đơn vị, gồm cả đơn vị con.</summary>
    public Guid? OrgUnitId { get; set; }
    public Guid? LeaveTypeId { get; set; }
    /// <summary>Bỏ trống = năm hiện tại theo giờ Việt Nam.</summary>
    public int? Year { get; set; }
    /// <summary>Mã / tên nhân viên.</summary>
    public string? SearchTerm { get; set; }
    /// <summary>
    /// EmployeeCode | EmployeeName | LegalEntityName | OrgUnitName | LeaveTypeName | EntitledDays | AvailableDays | UsedDays |
    /// PendingDays | RemainingDays (whitelist trong SP); bỏ trống = theo đơn vị, mã nhân viên rồi loại nghỉ.
    /// </summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

/// <summary>Quỹ phép của chính người đăng nhập — không nhận mã nhân viên.</summary>
public class MyTaLeaveBalanceQuery
{
    /// <summary>Bỏ trống = năm hiện tại theo giờ Việt Nam.</summary>
    public int? Year { get; set; }
}

/// <summary>
/// Quỹ của một nhân viên, một loại nghỉ, một năm. Mọi số tính bằng NGÀY (nghỉ theo giờ đã quy đổi theo phút chuẩn của ca, Q-BAL-2).
/// </summary>
public class TaLeaveBalanceRowDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public string? EmployeeStatus { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public Guid LeaveTypeId { get; set; }
    public string LeaveTypeCode { get; set; } = string.Empty;
    public string LeaveTypeName { get; set; } = string.Empty;
    public int Year { get; set; }
    /// <summary>Tổng quỹ HR khai báo cho cả năm.</summary>
    public decimal EntitledDays { get; set; }
    /// <summary>Phần quỹ đã tới tháng dùng được (dòng cả năm + dòng theo tháng đến tháng hiện tại, Q-BAL-3).</summary>
    public decimal AvailableDays { get; set; }
    /// <summary>Ngày nghỉ của đơn đã duyệt.</summary>
    public decimal UsedDays { get; set; }
    /// <summary>Ngày nghỉ của đơn đang chờ duyệt — đang giữ chỗ trong quỹ (Q-BAL-1).</summary>
    public decimal PendingDays { get; set; }
    /// <summary>Số ngày còn xin thêm được tại thời điểm xem.</summary>
    public decimal RemainingDays { get; set; }
}

// =====================================================================================
// Khai báo quỹ
// =====================================================================================

public class TaLeaveEntitlementQuery
{
    public Guid EmployeeId { get; set; }
    public Guid LeaveTypeId { get; set; }
    public int Year { get; set; }
}

public class TaLeaveEntitlementDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public Guid LegalEntityId { get; set; }
    public Guid LeaveTypeId { get; set; }
    public int Year { get; set; }
    /// <summary>NULL = cấp cho cả năm.</summary>
    public int? Month { get; set; }
    public decimal Days { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
    public string RowVersionBase64 => Convert.ToBase64String(RowVersion);
}

public class CreateTaLeaveEntitlementRequest
{
    public Guid EmployeeId { get; set; }
    public Guid LeaveTypeId { get; set; }
    public int Year { get; set; }
    /// <summary>NULL = cấp cho cả năm; 1–12 = cấp theo tháng (dùng được từ tháng đó).</summary>
    public int? Month { get; set; }
    public decimal Days { get; set; }
    public string? Note { get; set; }
}

/// <summary>Chỉ số ngày và ghi chú sửa được; nhân viên / loại nghỉ / năm / tháng là khóa của dòng.</summary>
public class UpdateTaLeaveEntitlementRequest
{
    public decimal Days { get; set; }
    public string? Note { get; set; }
    public string? RowVersionBase64 { get; set; }
}

/// <summary>Loại nghỉ CÓ TRỪ QUỸ mà người dùng được thấy ở màn quỹ phép (bộ lọc, form khai báo, sheet danh mục của file mẫu).</summary>
public class TaLeaveBalanceLeaveTypeDto
{
    public Guid Id { get; set; }
    /// <summary>NULL = loại nghỉ dùng chung tập đoàn.</summary>
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool IsActive { get; set; }
}

// =====================================================================================
// Nhập quỹ từ Excel / CSV
// =====================================================================================

public static class TaLeaveEntitlementImportActions
{
    /// <summary>Chưa có dòng khai báo cho (nhân viên, loại nghỉ, năm, tháng) → thêm mới.</summary>
    public const string Create = "Create";
    /// <summary>Đã có → ghi đè số ngày và ghi chú.</summary>
    public const string Update = "Update";
}

/// <summary>Kết quả đọc tệp: từng dòng kèm lỗi. Xem trước không ghi gì; chỉ lưu được khi <see cref="CanCommit"/>.</summary>
public class TaLeaveEntitlementImportPreviewDto
{
    public string FileName { get; set; } = string.Empty;
    public int TotalRows { get; set; }
    public int ValidRows { get; set; }
    public int ErrorRows { get; set; }
    public int ToCreate { get; set; }
    public int ToUpdate { get; set; }
    public int EmployeeCount { get; set; }
    public bool CanCommit { get; set; }
    public List<TaLeaveEntitlementImportRowDto> Rows { get; set; } = new();
}

public class TaLeaveEntitlementImportRowDto
{
    /// <summary>Số dòng trong tệp (dòng 1 là tiêu đề).</summary>
    public int RowNumber { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public Guid? EmployeeId { get; set; }
    public string? EmployeeName { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string LeaveTypeCode { get; set; } = string.Empty;
    public Guid? LeaveTypeId { get; set; }
    public string? LeaveTypeName { get; set; }
    /// <summary>Nội dung các ô đúng như trong tệp, để đối chiếu khi sai định dạng.</summary>
    public string YearText { get; set; } = string.Empty;
    public string MonthText { get; set; } = string.Empty;
    public string DaysText { get; set; } = string.Empty;
    public int? Year { get; set; }
    /// <summary>NULL = cả năm.</summary>
    public int? Month { get; set; }
    public decimal? Days { get; set; }
    public string? Note { get; set; }
    /// <summary><see cref="TaLeaveEntitlementImportActions"/>; null khi chưa xác định được khóa của dòng.</summary>
    public string? Action { get; set; }
    /// <summary>Số ngày đang khai báo (khi <see cref="Action"/> = Update).</summary>
    public decimal? CurrentDays { get; set; }
    public List<string> Errors { get; set; } = new();
    public bool IsValid => Errors.Count == 0;
}

public class TaLeaveEntitlementImportCommitResultDto
{
    public int Created { get; set; }
    public int Updated { get; set; }
    public int EmployeeCount { get; set; }
}
