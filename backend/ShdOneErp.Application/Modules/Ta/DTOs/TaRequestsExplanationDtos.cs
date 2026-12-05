namespace ShdOneErp.Application.Modules.Ta.DTOs;

// =====================================================================================
// Đơn giải trình công (T28)
// =====================================================================================

/// <summary>Nội dung đơn giải trình do NHÂN VIÊN tự lập — không có mã nhân viên: backend lấy từ tài khoản đăng nhập.</summary>
public class CreateMyTaExplanationRequest
{
    /// <summary>Ngày công cần giải trình (ngày bị thiếu chấm công).</summary>
    public DateTime WorkDate { get; set; }
    /// <summary>In | Out | Both — phía bị thiếu chấm công.</summary>
    public string MissingType { get; set; } = "Both";
    /// <summary>"HH:mm" — giờ vào đề xuất (In, Both), thuộc ngày giải trình.</summary>
    public string? ProposedInTime { get; set; }
    /// <summary>"HH:mm" — giờ ra đề xuất (Out, Both).</summary>
    public string? ProposedOutTime { get; set; }
    /// <summary>true = giờ ra thuộc ngày kế tiếp (ca qua đêm).</summary>
    public bool OutNextDay { get; set; }
    public string? Reason { get; set; }
    /// <summary>true = gửi duyệt ngay; false = lưu nháp.</summary>
    public bool Submit { get; set; } = true;
}

/// <summary>HR lập đơn thay nhân viên (quyền <c>ta.explanation.create</c> tại pháp nhân của nhân viên).</summary>
public class CreateTaExplanationRequest : CreateMyTaExplanationRequest
{
    public Guid EmployeeId { get; set; }
}

public class TaExplanationResultDto
{
    public Guid Id { get; set; }
    public string Status { get; set; } = string.Empty;
    /// <summary>Tài khoản của người duyệt được giao; NULL khi đơn chuyển cho người có quyền duyệt hoặc còn là nháp.</summary>
    public Guid? ApproverUserId { get; set; }
}

public class TaExplanationQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? EmployeeId { get; set; }
    public string? MissingType { get; set; }
    public string? Status { get; set; }
    /// <summary>Đơn có ngày giải trình trong khoảng [FromDate, ToDate].</summary>
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>WorkDate | EmployeeName | EmployeeCode | MissingType | Status | SubmittedAtUtc; bỏ trống = đơn mới nhất trước.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class TaExplanationListItemDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public string? Department { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public DateTime WorkDate { get; set; }
    public string MissingType { get; set; } = string.Empty;
    /// <summary>Giờ địa phương của pháp nhân.</summary>
    public DateTime? ProposedIn { get; set; }
    public DateTime? ProposedOut { get; set; }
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

/// <summary>Một log chấm công do đơn giải trình tạo ra (còn hiệu lực hoặc đã bị hủy).</summary>
public class TaExplanationLogDto
{
    public Guid Id { get; set; }
    public DateTime LogTime { get; set; }
    /// <summary>Active | Voided.</summary>
    public string Status { get; set; } = string.Empty;
    public string? VoidReason { get; set; }
}

public class TaExplanationDetailDto : TaExplanationListItemDto
{
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public bool IsMine { get; set; }
    public bool CanDecide { get; set; }
    public bool CanHrCancel { get; set; }
    public bool CanHrSubmit { get; set; }
    /// <summary>Log do đơn tạo ra khi được duyệt (giờ đã có log từ trước thì không tạo thêm).</summary>
    public List<TaExplanationLogDto> Logs { get; set; } = new();
    public List<TaRequestHistoryDto> History { get; set; } = new();
}
