using System.Text.Json.Serialization;

namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ------------------------------------------------------------------ Đọc

/// <summary>
/// Một đối tượng duyệt bảng công đơn vị (sp_Ta_PeriodApproval_GetList / _GetInbox / _GetById). <c>AssignedUserId</c> NULL = chưa
/// giao ai: người có quyền <c>ta.timecard.approve</c> của pháp nhân duyệt.
/// </summary>
public class TaPeriodApprovalDto
{
    public Guid Id { get; set; }
    public Guid PeriodId { get; set; }
    public string PeriodCode { get; set; } = string.Empty;
    public DateTime PeriodFromDate { get; set; }
    public DateTime PeriodToDate { get; set; }
    public string PeriodStatus { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid OrgUnitId { get; set; }
    public string OrgUnitCode { get; set; } = string.Empty;
    public string OrgUnitName { get; set; } = string.Empty;
    public string? ParentOrgUnitName { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? CurrentStep { get; set; }
    public Guid? AssignedUserId { get; set; }
    public string? AssignedUserName { get; set; }
    public bool AssignedToMe { get; set; }
    public int EmployeeCount { get; set; }
    public int ResetCount { get; set; }
    public string? Comment { get; set; }
    public DateTime? ApprovedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    [JsonIgnore]
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>Tổng công trong kỳ của một nhân viên thuộc đơn vị (sp_Ta_PeriodApproval_GetEmployees) — giá trị engine, chưa áp sửa tay.</summary>
public class TaPeriodApprovalEmployeeDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public Guid? UserId { get; set; }
    public int DayCount { get; set; }
    public decimal RecognizedCardCount { get; set; }
    public decimal WorkingCardCount { get; set; }
    public decimal LeavePaidCardCount { get; set; }
    public decimal LeaveUnpaidCardCount { get; set; }
    public decimal AbsentCardCount { get; set; }
    public decimal HolidayCardCount { get; set; }
    public int LateMinutes { get; set; }
    public int EarlyMinutes { get; set; }
    public int OtApprovedMinutes { get; set; }
}

// ------------------------------------------------------------------ Ghi

/// <summary>Duyệt / từ chối bảng công đơn vị; từ chối bắt buộc <c>Comment</c>.</summary>
public class TaPeriodApprovalDecisionRequest
{
    public string? Comment { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

/// <summary>HR gửi duyệt lại một đơn vị đã bị từ chối (đưa về chờ duyệt ở bước đầu).</summary>
public class TaPeriodApprovalResubmitRequest
{
    public string RowVersionBase64 { get; set; } = string.Empty;
}

/// <summary>Kết quả tạo / cập nhật đối tượng duyệt của kỳ.</summary>
public class TaPeriodApprovalSyncDto
{
    public int CreatedApprovalCount { get; set; }
    public int AddedEmployeeCount { get; set; }
    /// <summary>Đơn vị đã có quyết định mà có thêm nhân viên → về chờ duyệt.</summary>
    public int ResetApprovalCount { get; set; }
    /// <summary>Nhân viên có ngày công trong kỳ nhưng không xác định được đơn vị (chưa gán đơn vị) — vẫn chặn khóa kỳ.</summary>
    public int EmployeesWithoutUnitCount { get; set; }
}
