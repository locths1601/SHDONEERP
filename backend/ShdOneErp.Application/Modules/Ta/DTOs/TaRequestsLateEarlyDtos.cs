namespace ShdOneErp.Application.Modules.Ta.DTOs;

// =====================================================================================
// Đơn vào trễ / ra sớm (T27)
// =====================================================================================

/// <summary>Nội dung đơn vào trễ / ra sớm do NHÂN VIÊN tự lập — không có mã nhân viên: backend lấy từ tài khoản đăng nhập.</summary>
public class CreateMyTaLateEarlyRequestRequest
{
    /// <summary>Ngày đầu được áp dụng (tính cả ngày này).</summary>
    public DateTime FromDate { get; set; }
    /// <summary>Ngày cuối được áp dụng (tính cả ngày này).</summary>
    public DateTime ToDate { get; set; }
    /// <summary>Số phút được vào trễ mỗi ngày (0–480).</summary>
    public int LateInMinutes { get; set; }
    /// <summary>Số phút được ra sớm mỗi ngày (0–480). Tổng hai loại phút phải lớn hơn 0.</summary>
    public int EarlyOutMinutes { get; set; }
    /// <summary>ChildCare | Personal | Other.</summary>
    public string ReasonType { get; set; } = "Personal";
    /// <summary>Bắt buộc khi <see cref="ReasonType"/> = Other.</summary>
    public string? Reason { get; set; }
    /// <summary>true = gửi duyệt ngay; false = lưu nháp.</summary>
    public bool Submit { get; set; } = true;
}

/// <summary>HR lập đơn thay nhân viên (quyền <c>ta.late_early_request.create</c> tại pháp nhân của nhân viên).</summary>
public class CreateTaLateEarlyRequestRequest : CreateMyTaLateEarlyRequestRequest
{
    public Guid EmployeeId { get; set; }
}

public class TaLateEarlyResultDto
{
    public Guid Id { get; set; }
    public string Status { get; set; } = string.Empty;
    /// <summary>Tài khoản của người duyệt được giao; NULL khi đơn chuyển cho người có quyền duyệt hoặc còn là nháp.</summary>
    public Guid? ApproverUserId { get; set; }
}

public class TaLateEarlyQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? EmployeeId { get; set; }
    public string? ReasonType { get; set; }
    public string? Status { get; set; }
    /// <summary>Đơn có khoảng ngày giao với [FromDate, ToDate].</summary>
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>FromDate | EmployeeName | EmployeeCode | LateInMinutes | EarlyOutMinutes | Status | SubmittedAtUtc; bỏ trống = đơn mới nhất trước.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class TaLateEarlyListItemDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public string? Department { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    public int DayCount { get; set; }
    public int LateInMinutes { get; set; }
    public int EarlyOutMinutes { get; set; }
    public string ReasonType { get; set; } = string.Empty;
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

public class TaLateEarlyDetailDto : TaLateEarlyListItemDto
{
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public bool IsMine { get; set; }
    public bool CanDecide { get; set; }
    public bool CanHrCancel { get; set; }
    public bool CanHrSubmit { get; set; }
    public List<TaRequestHistoryDto> History { get; set; } = new();
}
