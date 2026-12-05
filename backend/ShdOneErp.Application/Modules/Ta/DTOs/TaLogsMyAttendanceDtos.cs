namespace ShdOneErp.Application.Modules.Ta.DTOs;

/// <summary>Kết quả một lần tự chấm công trên web (POST me/ta/check-in).</summary>
public class TaWebCheckInResultDto
{
    public Guid LogId { get; set; }
    /// <summary>Giờ địa phương của pháp nhân, tới phút.</summary>
    public DateTime LogTime { get; set; }
}

/// <summary>
/// "Công của tôi" (GET me/ta/attendance): lịch, công đã tính và log của CHÍNH người đăng nhập trong một khoảng ngày.
/// Không có mã nhân viên: nhân viên suy ra từ tài khoản. Bỏ trống cả hai ngày = tháng hiện tại (giờ Việt Nam).
/// </summary>
public class MyTaAttendanceQuery
{
    public const int MaxDays = 62;

    /// <summary>Từ ngày / đến ngày, tính cả hai đầu; tối đa <see cref="MaxDays"/> ngày. Nhập thì nhập cả hai.</summary>
    public DateOnly? FromDate { get; set; }
    public DateOnly? ToDate { get; set; }
}

public class MyTaAttendanceDto
{
    /// <summary>Hôm nay theo giờ địa phương của pháp nhân (trình duyệt không tự tính — múi giờ máy người dùng có thể khác).</summary>
    public DateOnly Today { get; set; }
    /// <summary>Giờ địa phương của pháp nhân lúc đọc, tới phút.</summary>
    public DateTime Now { get; set; }
    public DateOnly FromDate { get; set; }
    public DateOnly ToDate { get; set; }
    /// <summary>null = tài khoản chưa gắn hồ sơ nhân sự (khi đó <see cref="Days"/> và <see cref="Logs"/> rỗng).</summary>
    public MyTaAttendanceEmployeeDto? Employee { get; set; }
    public IReadOnlyList<MyTaAttendanceDayDto> Days { get; set; } = Array.Empty<MyTaAttendanceDayDto>();
    /// <summary>Log trong khoảng ngày, kể cả log đã hủy, giờ tăng dần.</summary>
    public IReadOnlyList<MyTaAttendanceLogDto> Logs { get; set; } = Array.Empty<MyTaAttendanceLogDto>();
}

public class MyTaAttendanceEmployeeDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    /// <summary>Đã có hồ sơ chấm công (chưa có = không được check-in web / điện thoại).</summary>
    public bool HasProfile { get; set; }
    public bool WebCheckInAllowed { get; set; }
    public bool IsAttendanceExempt { get; set; }
}

/// <summary>Một ngày: lịch đã resolve (như màn lịch làm việc) + giá trị hiệu lực của bảng công nếu ngày đã được tính.</summary>
public class MyTaAttendanceDayDto
{
    public DateTime WorkDate { get; set; }
    public bool HasEmployment { get; set; }
    /// <summary>Workday | Weekend | Holiday; null = chưa có lịch.</summary>
    public string? DayType { get; set; }
    public string? ShiftCode { get; set; }
    public string? ShiftName { get; set; }
    /// <summary>Giờ ca (không gồm khoảng OT), phút tính từ 00:00 của ngày; có thể lớn hơn 1440 với ca qua đêm.</summary>
    public int? StartOffsetMinutes { get; set; }
    public int? EndOffsetMinutes { get; set; }
    public string? HolidayName { get; set; }
    public bool IsCompensatoryWorkingDay { get; set; }
    /// <summary>Đã có dòng bảng công cho ngày này.</summary>
    public bool IsCalculated { get; set; }
    public string? CalculationStatus { get; set; }
    public DateTime? FirstIn { get; set; }
    public DateTime? LastOut { get; set; }
    /// <summary>Công được hưởng (sau sửa tay nếu có).</summary>
    public decimal? RecognizedCardCount { get; set; }
    public int? LateMinutes { get; set; }
    public int? EarlyMinutes { get; set; }
}

public class MyTaAttendanceLogDto
{
    public Guid Id { get; set; }
    /// <summary>Giờ địa phương của pháp nhân, tới phút.</summary>
    public DateTime LogTime { get; set; }
    public string Source { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public bool IsOutOfZone { get; set; }
    public string? DeviceName { get; set; }
    public string? VoidReason { get; set; }
}
