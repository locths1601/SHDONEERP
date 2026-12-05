namespace ShdOneErp.Application.Modules.Ta.DTOs;

/// <summary>
/// Xuất log chấm công ra Excel (GET logs/export, T09): cùng bộ lọc với danh sách log (<see cref="TaAttendanceLogQuery"/>),
/// không phân trang, không sắp xếp tùy chọn (tệp xếp theo mã nhân viên rồi giờ log). Khoảng ngày bắt buộc: tên tệp mang nó.
/// </summary>
public class TaAttendanceLogExportQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? EmployeeId { get; set; }
    /// <summary>Từ ngày / đến ngày của giờ log (giờ địa phương), tính cả hai đầu. Bắt buộc cả hai.</summary>
    public DateOnly? FromDate { get; set; }
    public DateOnly? ToDate { get; set; }
    /// <summary>Device | Mobile | Web | Import | Explanation | Manual.</summary>
    public string? Source { get; set; }
    /// <summary>Active | Voided; bỏ trống = cả log đã hủy.</summary>
    public string? Status { get; set; }
    /// <summary>true = chỉ log ngoài vùng; false = chỉ log trong vùng; bỏ trống = tất cả.</summary>
    public bool? IsOutOfZone { get; set; }
}

/// <summary>
/// Kết quả đọc để xuất: <see cref="TotalCount"/> = số log khớp bộ lọc trong phạm vi được xuất; khi vượt giới hạn thì
/// <see cref="Rows"/> rỗng (thủ tục không trả dòng nào để tránh xuất nửa chừng).
/// </summary>
public sealed record TaAttendanceLogExportData(int TotalCount, IReadOnlyList<TaAttendanceLogRowDto> Rows);
