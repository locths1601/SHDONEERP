namespace ShdOneErp.Application.Modules.Ta.DTOs;

/// <summary>Danh sách log chấm công, phân trang (GET logs). Mặc định: log mới nhất trước.</summary>
public class TaAttendanceLogQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? EmployeeId { get; set; }
    /// <summary>Từ ngày / đến ngày của giờ log (giờ địa phương), tính cả hai đầu.</summary>
    public DateOnly? FromDate { get; set; }
    public DateOnly? ToDate { get; set; }
    /// <summary>Device | Mobile | Web | Import | Explanation | Manual.</summary>
    public string? Source { get; set; }
    /// <summary>Active | Voided; bỏ trống = cả log đã hủy.</summary>
    public string? Status { get; set; }
    /// <summary>true = chỉ log ngoài vùng; false = chỉ log trong vùng; bỏ trống = tất cả.</summary>
    public bool? IsOutOfZone { get; set; }
    /// <summary>
    /// LogTime | EmployeeCode | EmployeeName | LegalEntityName | Source | Status | CreatedAtUtc (whitelist trong SP);
    /// bỏ trống = giờ log mới nhất trước.
    /// </summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class TaAttendanceLogRowDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    /// <summary>Giờ địa phương của pháp nhân, tới phút.</summary>
    public DateTime LogTime { get; set; }
    public string Source { get; set; } = string.Empty;
    public Guid? DeviceId { get; set; }
    public string? DeviceName { get; set; }
    public bool IsOutOfZone { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? VoidReason { get; set; }
    public DateTime? VoidedAtUtc { get; set; }
    public Guid? VoidedByUserId { get; set; }
    public string? VoidedByName { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

/// <summary>HR thêm một log chấm công bằng tay (POST logs).</summary>
public class AddTaManualLogRequest
{
    public Guid EmployeeId { get; set; }
    /// <summary>
    /// Giờ chấm công theo giờ địa phương của pháp nhân, KHÔNG kèm múi giờ (vd. <c>2026-12-01T08:03:00</c>).
    /// Giây bị bỏ: log lưu tới phút.
    /// </summary>
    public DateTime LogTime { get; set; }
}

/// <summary>Hủy (void) một log chấm công (POST logs/{id}/void). Log không bị xóa: dòng còn nguyên với trạng thái "Voided".</summary>
public class VoidTaAttendanceLogRequest
{
    public string? Reason { get; set; }
}
