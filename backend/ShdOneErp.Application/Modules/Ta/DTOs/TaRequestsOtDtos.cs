namespace ShdOneErp.Application.Modules.Ta.DTOs;

// =====================================================================================
// Đơn làm thêm giờ (T24)
// =====================================================================================

/// <summary>Nội dung đơn OT do NHÂN VIÊN tự lập — không có mã nhân viên: backend lấy từ tài khoản đăng nhập.</summary>
public class CreateMyTaOtRequestRequest
{
    /// <summary>Ngày làm thêm (ngày công mà giờ làm thêm thuộc về).</summary>
    public DateTime WorkDate { get; set; }
    /// <summary>TimeRange | ByHour.</summary>
    public string Mode { get; set; } = "TimeRange";
    /// <summary>"HH:mm" — chỉ khi Mode = TimeRange. Giờ kết thúc nhỏ hơn giờ bắt đầu = qua nửa đêm.</summary>
    public string? StartTime { get; set; }
    public string? EndTime { get; set; }
    /// <summary>Số giờ làm thêm trước giờ làm — chỉ khi Mode = ByHour.</summary>
    public decimal? BeforeNonOtHours { get; set; }
    /// <summary>Số giờ làm thêm giữa giờ làm (giờ nghỉ giữa ca) — chỉ khi Mode = ByHour.</summary>
    public decimal? CenterNonOtHours { get; set; }
    /// <summary>Số giờ làm thêm sau giờ làm — chỉ khi Mode = ByHour.</summary>
    public decimal? AfterNonOtHours { get; set; }
    /// <summary>Pay | CompOff (nghỉ bù chỉ khi pháp nhân bật).</summary>
    public string Compensation { get; set; } = "Pay";
    public string? Reason { get; set; }
    /// <summary>true = gửi duyệt ngay; false = lưu nháp.</summary>
    public bool Submit { get; set; } = true;
}

/// <summary>HR lập đơn thay nhân viên (quyền <c>ta.ot_request.create</c> tại pháp nhân của nhân viên).</summary>
public class CreateTaOtRequestRequest : CreateMyTaOtRequestRequest
{
    public Guid EmployeeId { get; set; }
}

public class TaOtRequestResultDto
{
    public Guid Id { get; set; }
    public string Status { get; set; } = string.Empty;
    /// <summary>Số phút xin làm thêm.</summary>
    public int RequestedMinutes { get; set; }
    public bool IsLateRegistration { get; set; }
    /// <summary>Tài khoản của người duyệt được giao; NULL khi đơn chuyển cho người có quyền duyệt hoặc còn là nháp.</summary>
    public Guid? ApproverUserId { get; set; }
}

/// <summary>Lựa chọn khi lập đơn OT cho một nhân viên: nghỉ bù có được chọn không, được đăng ký bổ sung tới ngày nào.</summary>
public class TaOtRequestOptionsDto
{
    /// <summary>FALSE khi không xác định được nhân viên (hoặc HR không có quyền lập thay nhân viên đó).</summary>
    public bool Available { get; set; }
    public bool CompOffEnabled { get; set; }
    /// <summary>Số ngày được đăng ký sau ngày làm thêm (0 = phải đăng ký trước hoặc trong ngày).</summary>
    public int LateRegistrationDays { get; set; }
    /// <summary>Hôm nay theo giờ Việt Nam.</summary>
    public DateTime Today { get; set; }
    /// <summary>Ngày làm thêm sớm nhất còn đăng ký được = hôm nay − <see cref="LateRegistrationDays"/>.</summary>
    public DateTime EarliestWorkDate { get; set; }
}

public class TaOtRequestQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? EmployeeId { get; set; }
    public string? Mode { get; set; }
    public string? Compensation { get; set; }
    public string? Status { get; set; }
    /// <summary>Đơn có ngày làm thêm trong khoảng [FromDate, ToDate].</summary>
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>WorkDate | EmployeeName | EmployeeCode | RequestedMinutes | Compensation | Status | SubmittedAtUtc; bỏ trống = đơn mới nhất trước.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class TaOtRequestListItemDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public string? Department { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public DateTime WorkDate { get; set; }
    public string Mode { get; set; } = string.Empty;
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }
    public decimal? BeforeNonOtHours { get; set; }
    public decimal? CenterNonOtHours { get; set; }
    public decimal? AfterNonOtHours { get; set; }
    public int RequestedMinutes { get; set; }
    public string Compensation { get; set; } = string.Empty;
    public bool IsLateRegistration { get; set; }
    public string? Reason { get; set; }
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

public class TaOtRequestDetailDto : TaOtRequestListItemDto
{
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public bool IsMine { get; set; }
    public bool CanDecide { get; set; }
    public bool CanHrCancel { get; set; }
    public bool CanHrSubmit { get; set; }
    /// <summary>
    /// Lũy kế tháng (Q-OT-3: không chặn trần OT, chỉ hiển thị): các đơn OT KHÁC của cùng nhân viên có ngày làm thêm từ
    /// <see cref="MonthFromDate"/> (ngày 1 của tháng) tới ngày làm thêm của đơn này — số phút đã duyệt và đang chờ duyệt.
    /// </summary>
    public DateTime MonthFromDate { get; set; }
    public int MonthApprovedMinutes { get; set; }
    public int MonthPendingMinutes { get; set; }
    public List<TaRequestHistoryDto> History { get; set; } = new();
}
