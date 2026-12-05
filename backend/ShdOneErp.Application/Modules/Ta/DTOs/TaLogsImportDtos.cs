namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ------------------------------------------------------------------ Nhập log chấm công từ tệp (T06)

/// <summary>Kết quả của một dòng trong tệp log. Chỉ <see cref="Accepted"/> được ghi thành log; các kết quả khác bị bỏ qua, không làm hỏng cả tệp.</summary>
public static class TaLogImportRowResults
{
    /// <summary>Khớp được nhân viên, sẽ thành log.</summary>
    public const string Accepted = "Accepted";
    /// <summary>Nhân viên đã có log còn hiệu lực đúng phút đó, hoặc trùng một dòng phía trên của tệp.</summary>
    public const string Duplicate = "Duplicate";
    /// <summary>Mã chấm công không thuộc nhân viên nào của pháp nhân đã chọn.</summary>
    public const string UnknownCode = "UnknownCode";
    /// <summary>Giờ chấm công nằm ngoài thời gian làm việc của nhân viên (trước ngày vào làm / sau ngày nghỉ việc).</summary>
    public const string OutsideEmployment = "OutsideEmployment";
    /// <summary>Thiếu mã, thiếu hoặc sai định dạng thời gian, hoặc ngày chưa tới.</summary>
    public const string Invalid = "Invalid";
    /// <summary>Ngày của log thuộc kỳ công đã khóa của pháp nhân (T31) — log không được thêm vào kỳ đã khóa.</summary>
    public const string PeriodLocked = "PeriodLocked";

    public static readonly IReadOnlyList<string> All = new[] { Accepted, Duplicate, UnknownCode, OutsideEmployment, Invalid, PeriodLocked };
}

public class TaLogImportRowDto
{
    /// <summary>Số dòng trong tệp (dòng 1 là tiêu đề).</summary>
    public int RowNumber { get; set; }
    /// <summary>Mã trên máy chấm công đúng như trong tệp.</summary>
    public string AttendanceCode { get; set; } = string.Empty;
    /// <summary>Nội dung ô thời gian đúng như trong tệp (để đối chiếu khi sai định dạng).</summary>
    public string TimeText { get; set; } = string.Empty;
    /// <summary>Giờ địa phương của pháp nhân, đã cắt về phút; null khi không đọc được.</summary>
    public DateTime? LogTime { get; set; }
    public Guid? EmployeeId { get; set; }
    public string? EmployeeCode { get; set; }
    public string? EmployeeName { get; set; }
    /// <summary><see cref="TaLogImportRowResults"/>.</summary>
    public string Result { get; set; } = TaLogImportRowResults.Invalid;
    /// <summary>Lý do bị bỏ qua; null với dòng được nhận.</summary>
    public string? Message { get; set; }
}

/// <summary>Số dòng theo từng kết quả.</summary>
public class TaLogImportCounts
{
    public int TotalRows { get; set; }
    public int AcceptedRows { get; set; }
    public int DuplicateRows { get; set; }
    public int UnknownCodeRows { get; set; }
    public int OutsideEmploymentRows { get; set; }
    public int InvalidRows { get; set; }
    /// <summary>Dòng thuộc kỳ công đã khóa (T31).</summary>
    public int PeriodLockedRows { get; set; }
    /// <summary>Tổng số dòng bị bỏ qua.</summary>
    public int RejectedRows => TotalRows - AcceptedRows;
}

/// <summary>Kết quả đọc tệp log: từng dòng kèm kết quả. Xem trước không ghi gì; lưu được khi còn ít nhất một dòng được nhận.</summary>
public class TaLogImportPreviewDto : TaLogImportCounts
{
    public string FileName { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    /// <summary>Số nhân viên khớp được trong các dòng được nhận.</summary>
    public int EmployeeCount { get; set; }
    /// <summary>Ngày nhỏ nhất / lớn nhất của các dòng được nhận.</summary>
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public bool CanCommit { get; set; }
    public List<TaLogImportRowDto> Rows { get; set; } = new();
}

/// <summary>Kết quả lưu tệp log: một đợt nhập và số dòng đã thành log / bị bỏ qua.</summary>
public class TaLogImportCommitResultDto : TaLogImportCounts
{
    public Guid BatchId { get; set; }
    public int EmployeeCount { get; set; }
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
}

/// <summary>Một dòng bị bỏ qua, lưu trong <c>Ta_LogImportBatches.ErrorsJson</c> (tối đa <c>TaLogsImportService.MaxStoredErrors</c> dòng mỗi đợt).</summary>
public class TaLogImportBatchErrorDto
{
    public int Row { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Time { get; set; } = string.Empty;
    public string Result { get; set; } = string.Empty;
    public string? Message { get; set; }
}

/// <summary>Lịch sử nhập log (GET logs/import/batches), mới nhất trước.</summary>
public class TaLogImportBatchQuery
{
    public Guid? LegalEntityId { get; set; }
    /// <summary>CreatedAtUtc | FileName | LegalEntityName | TotalRows | AcceptedRows | RejectedRows (whitelist trong SP).</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class TaLogImportBatchRowDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string FileName { get; set; } = string.Empty;
    public int TotalRows { get; set; }
    public int AcceptedRows { get; set; }
    public int RejectedRows { get; set; }
    public string Status { get; set; } = string.Empty;
    /// <summary>JSON mảng <see cref="TaLogImportBatchErrorDto"/> (khóa viết thường); null khi không dòng nào bị bỏ qua.</summary>
    public string? ErrorsJson { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}
