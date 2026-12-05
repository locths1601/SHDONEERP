using System.Text.Json.Serialization;

namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ------------------------------------------------------------------ Đọc

/// <summary>Danh sách kỳ công (GET api/v1/ta/periods).</summary>
public class TaPeriodQuery
{
    public Guid? LegalEntityId { get; set; }
    /// <summary>Open | EmployeeConfirming | ManagerApproving | Locked; bỏ trống = mọi trạng thái.</summary>
    public string? Status { get; set; }
    /// <summary>Kỳ có ngày nào trong năm này; bỏ trống = mọi năm.</summary>
    public int? Year { get; set; }
    /// <summary>Mã kỳ.</summary>
    public string? SearchTerm { get; set; }
    /// <summary>Code | FromDate | Status | LegalEntityName (whitelist trong SP); bỏ trống = kỳ mới nhất trước.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

/// <summary>Một kỳ công (sp_Ta_Period_GetPaged / sp_Ta_Period_GetById).</summary>
public class TaPeriodDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    public int DayCount { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? ConfirmationDueDate { get; set; }
    public DateTime? LockedAtUtc { get; set; }
    public Guid? LockedByUserId { get; set; }
    public string? LockedByName { get; set; }
    public string? ReopenReason { get; set; }
    /// <summary>Số ngày công (chưa xoá mềm) đã gắn vào kỳ và số nhân viên có các ngày đó.</summary>
    public int TimecardDayCount { get; set; }
    public int EmployeeCount { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    [JsonIgnore]
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>Dữ liệu nền để đề xuất kỳ kế tiếp (sp_Ta_Period_GetCreateContext).</summary>
public class TaPeriodCreateContextDto
{
    /// <summary>Ngày bắt đầu kỳ trong cài đặt pháp nhân (1–28); pháp nhân chưa có cài đặt → 1.</summary>
    public int PeriodStartDay { get; set; } = 1;
    /// <summary>Ngày cuối của kỳ muộn nhất đã có; NULL = pháp nhân chưa có kỳ nào.</summary>
    public DateTime? LatestToDate { get; set; }
}

/// <summary>Kỳ đề xuất cho form tạo kỳ: HR sửa được mọi trường trước khi lưu.</summary>
public class TaPeriodProposalDto
{
    public Guid LegalEntityId { get; set; }
    public string Code { get; set; } = string.Empty;
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    public int PeriodStartDay { get; set; }
}

/// <summary>Những gì còn chặn việc khóa kỳ (sp_Ta_Period_GetLockBlockers).</summary>
public class TaPeriodLockBlockersDto
{
    /// <summary>Đối tượng duyệt theo đơn vị của kỳ chưa ở trạng thái Approved (T35).</summary>
    public int PendingApprovalCount { get; set; }
    /// <summary>Xác nhận công đang khiếu nại, HR chưa xử lý (T34).</summary>
    public int OpenDisputeCount { get; set; }
    /// <summary>Nhân viên có ngày công (chưa xoá mềm) trong kỳ nhưng chưa thuộc đối tượng duyệt đơn vị nào (T35).</summary>
    public int EmployeesWithoutApprovalCount { get; set; }
}

// ------------------------------------------------------------------ Ghi

public class CreateTaPeriodRequest
{
    public Guid LegalEntityId { get; set; }
    public string Code { get; set; } = string.Empty;
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
}

public class TaPeriodCreatedDto
{
    public Guid Id { get; set; }
    /// <summary>Số ngày công đã tính trước khi có kỳ, vừa được gắn vào kỳ này.</summary>
    public int LinkedDayCount { get; set; }
}

/// <summary>
/// Chuyển trạng thái kỳ (POST api/v1/ta/periods/{id}/transition): <c>ToStatus</c> là trạng thái đích; mở lại kỳ đã khóa =
/// <c>ToStatus = Open</c> kèm <c>Reason</c>.
/// </summary>
public class TransitionTaPeriodRequest
{
    public string ToStatus { get; set; } = string.Empty;
    public string? Reason { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

/// <summary>Kỳ đã khóa chứa (một phần) khoảng ngày được hỏi — trả về bởi <c>ITaPeriodLockGuard</c>.</summary>
public sealed record TaLockedPeriod(Guid Id, string Code, DateOnly FromDate, DateOnly ToDate)
{
    /// <summary>Pháp nhân của kỳ (T31: dùng khi một thao tác chạm nhiều pháp nhân cùng lúc).</summary>
    public Guid LegalEntityId { get; init; }

    public bool Contains(DateOnly date) => FromDate <= date && date <= ToDate;
}
