namespace ShdOneErp.Application.Modules.Ta.DTOs;

// =====================================================================================
// Đơn công tác / làm việc từ xa (T22)
// =====================================================================================

/// <summary>Nội dung đơn công tác do NHÂN VIÊN tự lập — không có mã nhân viên: backend lấy từ tài khoản đăng nhập.</summary>
public class CreateMyTaMissionRequestRequest
{
    /// <summary>Domestic | Overseas | Wfh.</summary>
    public string MissionKind { get; set; } = "Domestic";
    /// <summary>Hour | HalfDay | Day | MultiDay.</summary>
    public string Unit { get; set; } = "Day";
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>AM | PM — chỉ khi Unit = HalfDay.</summary>
    public string? HalfDaySession { get; set; }
    /// <summary>"HH:mm" — chỉ khi Unit = Hour. Giờ kết thúc nhỏ hơn giờ bắt đầu = qua nửa đêm.</summary>
    public string? StartTime { get; set; }
    public string? EndTime { get; set; }
    public string? Location { get; set; }
    /// <summary>Mã quốc gia 2–3 chữ cái — bắt buộc khi MissionKind = Overseas.</summary>
    public string? CountryCode { get; set; }
    public string? Purpose { get; set; }
    public decimal? EstimatedCost { get; set; }
    /// <summary>Mã loại tiền 3 chữ cái — bắt buộc khi có EstimatedCost.</summary>
    public string? CurrencyCode { get; set; }
    public string? ContactName { get; set; }
    public string? ContactPhone { get; set; }
    public List<Guid>? AttachmentDocumentIds { get; set; }
    /// <summary>true = gửi duyệt ngay; false = lưu nháp.</summary>
    public bool Submit { get; set; } = true;
}

/// <summary>HR lập đơn thay nhân viên (quyền <c>ta.mission_request.create</c> tại pháp nhân của nhân viên).</summary>
public class CreateTaMissionRequestRequest : CreateMyTaMissionRequestRequest
{
    public Guid EmployeeId { get; set; }
}

public class TaMissionRequestResultDto
{
    public Guid Id { get; set; }
    public string Status { get; set; } = string.Empty;
    public int TotalMinutes { get; set; }
    /// <summary>Số ngày công có khoảng công tác.</summary>
    public int DayCount { get; set; }
    /// <summary>Tài khoản của người duyệt được giao; NULL khi đơn chuyển cho người có quyền duyệt hoặc còn là nháp.</summary>
    public Guid? ApproverUserId { get; set; }
}

public class TaMissionRequestQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? EmployeeId { get; set; }
    public string? MissionKind { get; set; }
    public string? Status { get; set; }
    /// <summary>Đơn có ngày công tác giao với khoảng [FromDate, ToDate].</summary>
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>FromDate | EmployeeName | EmployeeCode | MissionKind | Status | TotalMinutes | EstimatedCost | SubmittedAtUtc; bỏ trống = đơn mới nhất trước.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class TaMissionRequestListItemDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public string? Department { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string MissionKind { get; set; } = string.Empty;
    public string Unit { get; set; } = string.Empty;
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>Đầu khoảng đầu tiên / cuối khoảng cuối cùng (giờ địa phương) — để hiện giờ của đơn theo giờ, nửa ngày.</summary>
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }
    public int TotalMinutes { get; set; }
    public int DayCount { get; set; }
    public string? Location { get; set; }
    public string? CountryCode { get; set; }
    public string? Purpose { get; set; }
    public decimal? EstimatedCost { get; set; }
    public string? CurrencyCode { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? SubmittedAtUtc { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
    public Guid? DecidedByUserId { get; set; }
    public string? DecidedByName { get; set; }
    public string? DecisionNote { get; set; }
    public Guid? ApproverUserId { get; set; }
    public string? ApproverName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public class TaMissionRequestDetailDto : TaMissionRequestListItemDto
{
    public string? ContactName { get; set; }
    public string? ContactPhone { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public int AttachmentCount { get; set; }
    public bool IsMine { get; set; }
    public bool CanDecide { get; set; }
    public bool CanHrCancel { get; set; }
    public bool CanHrSubmit { get; set; }
    public List<TaMissionRequestIntervalDto> Intervals { get; set; } = new();
    public List<TaRequestHistoryDto> History { get; set; } = new();
}

public class TaMissionRequestIntervalDto
{
    public DateTime WorkDate { get; set; }
    public DateTime StartAt { get; set; }
    public DateTime EndAt { get; set; }
    public int Minutes { get; set; }
}

// =====================================================================================
// Dùng chung mọi loại đơn: "đơn của tôi" và tệp đính kèm của một đơn
// =====================================================================================

public class MyTaRequestQuery
{
    /// <summary>Leave | Mission | Ot | Explanation | LateEarly; bỏ trống = mọi loại đơn.</summary>
    public string? RequestType { get; set; }
    public string? Status { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

/// <summary>Một đơn của chính người đăng nhập, mọi loại đơn chung một bộ cột (sp_Ta_Request_GetMine).</summary>
public class MyTaRequestListItemDto
{
    /// <summary>Leave | Mission | Ot | Explanation | LateEarly.</summary>
    public string RequestType { get; set; } = string.Empty;
    public Guid Id { get; set; }
    /// <summary>Tóm tắt: tên loại nghỉ, loại công tác (Domestic | Overseas | Wfh), hoặc hình thức OT (Pay | CompOff) — client dịch nhãn.</summary>
    public string? Title { get; set; }
    /// <summary>Địa điểm công tác (đơn nghỉ: NULL).</summary>
    public string? Place { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>Đơn nghỉ: Day | HalfDay | Hour; đơn công tác: Hour | HalfDay | Day | MultiDay; đơn OT: TimeRange | ByHour.</summary>
    public string? Unit { get; set; }
    public string? HalfDaySession { get; set; }
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }
    public int TotalMinutes { get; set; }
    /// <summary>Số ngày quy đổi của đơn nghỉ; đơn công tác: NULL.</summary>
    public decimal? TotalDays { get; set; }
    /// <summary>Số ngày công có khoảng công tác; đơn nghỉ: NULL.</summary>
    public int? DayCount { get; set; }
    /// <summary>Đơn vào trễ / ra sớm: số phút được vào trễ / ra sớm mỗi ngày; loại đơn khác: NULL.</summary>
    public int? LateInMinutes { get; set; }
    public int? EarlyOutMinutes { get; set; }
    /// <summary>Lý do nghỉ / mục đích công tác.</summary>
    public string? Reason { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? SubmittedAtUtc { get; set; }
    public Guid? DecidedByUserId { get; set; }
    public string? DecidedByName { get; set; }
    public Guid? ApproverUserId { get; set; }
    public string? ApproverName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>Một tệp đính kèm của đơn (sp_Ta_Request_Attachment_GetList) — chỉ trả cho người xem được đơn.</summary>
public class TaRequestAttachmentFileDto
{
    public Guid DocumentId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
    public DateTime UploadedAtUtc { get; set; }
}
