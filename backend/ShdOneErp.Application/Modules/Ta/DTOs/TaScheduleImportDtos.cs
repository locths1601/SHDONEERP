namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ------------------------------------------------------------------ Nhập đổi ca theo ngày từ Excel (T10)

/// <summary>Việc sẽ làm với một dòng hợp lệ của tệp nhập đổi ca.</summary>
public static class TaDailyOverrideImportActions
{
    /// <summary>Ngày chưa có đổi ca → thêm mới.</summary>
    public const string Create = "Create";
    /// <summary>Ngày đã có đổi ca → ghi đè, nguồn chuyển thành Import.</summary>
    public const string Update = "Update";
}

/// <summary>
/// Kết quả đọc tệp nhập đổi ca: từng dòng kèm lỗi (nếu có) và tổng số ngày sẽ thêm / ghi đè.
/// Xem trước không ghi gì; tệp chỉ lưu được khi <see cref="CanCommit"/> (không còn dòng lỗi).
/// </summary>
public class TaDailyOverrideImportPreviewDto
{
    public string FileName { get; set; } = string.Empty;
    public int TotalRows { get; set; }
    public int ValidRows { get; set; }
    public int ErrorRows { get; set; }
    public int ToCreate { get; set; }
    public int ToUpdate { get; set; }
    /// <summary>Số nhân viên khác nhau trong tệp (tối đa 200).</summary>
    public int EmployeeCount { get; set; }
    /// <summary>Ngày nhỏ nhất / lớn nhất đọc được trong tệp (khoảng tối đa 62 ngày).</summary>
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public bool CanCommit { get; set; }
    public List<TaDailyOverrideImportRowDto> Rows { get; set; } = new();
}

public class TaDailyOverrideImportRowDto
{
    /// <summary>Số dòng trong tệp (dòng 1 là tiêu đề).</summary>
    public int RowNumber { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public Guid? EmployeeId { get; set; }
    public string? EmployeeName { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    /// <summary>Nội dung ô ngày đúng như trong tệp (để người dùng đối chiếu khi ngày sai định dạng).</summary>
    public string DateText { get; set; } = string.Empty;
    public DateTime? WorkDate { get; set; }
    public string PatternCode { get; set; } = string.Empty;
    public Guid? DailyPatternId { get; set; }
    public string? DailyPatternName { get; set; }
    /// <summary>Mã ca của mẫu ngày; null = ngày nghỉ.</summary>
    public string? ShiftCode { get; set; }
    public string? Reason { get; set; }
    /// <summary><see cref="TaDailyOverrideImportActions"/>; null khi chưa xác định được nhân viên hoặc ngày.</summary>
    public string? Action { get; set; }
    /// <summary>Mẫu ngày và nguồn của đổi ca đang có ở ngày này (khi <see cref="Action"/> = Update).</summary>
    public string? CurrentPatternCode { get; set; }
    public string? CurrentSource { get; set; }
    public List<string> Errors { get; set; } = new();
    public bool IsValid => Errors.Count == 0;
}

/// <summary>Kết quả lưu tệp nhập đổi ca; số ngày thêm / ghi đè / chưa lưu và kết quả từng lô ở lớp cha (T37).</summary>
public class TaDailyOverrideImportCommitResultDto : TaDailyOverrideWriteResult
{
    public int EmployeeCount { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
}

/// <summary>
/// Nhập đổi ca bằng lưới trên màn hình (T39): các ô người dùng đã sửa, mỗi ô một dòng — cùng kiểm tra và cùng cách lưu
/// với nhập từ tệp. <see cref="TaDailyOverrideImportRowDto.RowNumber"/> của kết quả = vị trí (đếm từ 0) của dòng trong
/// <see cref="Rows"/>, để trình duyệt gắn lỗi về đúng ô đã gửi.
/// </summary>
public class TaDailyOverrideImportRowsRequest
{
    public List<TaDailyOverrideImportRowInput?> Rows { get; set; } = new();
}

/// <summary>Một ô của lưới nhập đổi ca: nhân viên × ngày × mã mẫu ngày.</summary>
public class TaDailyOverrideImportRowInput
{
    public string? EmployeeCode { get; set; }
    /// <summary>"yyyy-MM-dd".</summary>
    public string? WorkDate { get; set; }
    public string? PatternCode { get; set; }
    public string? Reason { get; set; }
}

/// <summary>Mẫu ngày người nhập được dùng (sheet "Mẫu ngày" của file mẫu) — sp_Ta_Schedule_ImportPattern_GetList.</summary>
public class TaDailyOverrideImportPatternDto
{
    public Guid Id { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? ShiftCode { get; set; }
    public string? ShiftName { get; set; }
    public int? StartOffsetMinutes { get; set; }
    public int? EndOffsetMinutes { get; set; }
}
