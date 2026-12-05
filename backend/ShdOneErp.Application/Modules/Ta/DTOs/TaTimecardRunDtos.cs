namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ------------------------------------------------------------------ Tính lại nền + danh sách lần chạy — T17

/// <summary>
/// HR yêu cầu tính lại nền cho MỘT pháp nhân trong khoảng ngày (tối đa 62 ngày). Phạm vi, chọn MỘT trong ba:
/// danh sách nhân viên (<see cref="EmployeeIds"/>), một đơn vị kèm đơn vị con (<see cref="OrgUnitId"/>), hoặc bỏ trống cả hai = cả pháp nhân.
/// </summary>
public class StartTaCalcRunRequest
{
    public Guid LegalEntityId { get; set; }
    public List<Guid>? EmployeeIds { get; set; }
    public Guid? OrgUnitId { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
}

/// <summary>Lọc danh sách lần chạy; mới nhất trước.</summary>
public class TaCalcRunQuery
{
    public Guid? LegalEntityId { get; set; }
    /// <summary>Queued | Running | Succeeded | Failed | Skipped; trống = mọi trạng thái.</summary>
    public string? Status { get; set; }
    /// <summary>Manual | Nightly | RequestApproved | LogChanged; trống = mọi nguồn.</summary>
    public string? Trigger { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

/// <summary>Một dòng của danh sách lần chạy (<c>sp_Ta_CalcRun_GetPaged</c>).</summary>
public class TaCalcRunListItemDto
{
    public Guid Id { get; set; }
    public string Trigger { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>Phạm vi: Employees (danh sách), OrgUnit (đơn vị + đơn vị con) hoặc LegalEntity (cả pháp nhân).</summary>
    public string ScopeKind { get; set; } = string.Empty;
    /// <summary>Số nhân viên trong danh sách được chọn (chỉ khi <see cref="ScopeKind"/> = Employees).</summary>
    public int? ScopeEmployeeCount { get; set; }
    public Guid? ScopeOrgUnitId { get; set; }
    public string? ScopeOrgUnitName { get; set; }
    /// <summary>Số nhân viên / ngày công đã tính và lưu tới lúc này (tăng sau mỗi lô khi đang chạy).</summary>
    public int EmployeeCount { get; set; }
    public int DayRowCount { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? StartedAtUtc { get; set; }
    public DateTime? FinishedAtUtc { get; set; }
    public int? DurationMs { get; set; }
    /// <summary>NULL = lần chạy của hệ thống (đêm / sự kiện), chạy dưới tài khoản dịch vụ tính công.</summary>
    public Guid? RequestedByUserId { get; set; }
    public string? RequestedByName { get; set; }
    public string? ErrorCode { get; set; }
    /// <summary>Thông điệp lỗi để hiển thị cho HR (không chứa chi tiết kỹ thuật).</summary>
    public string? ErrorMessage { get; set; }
    /// <summary>Lô bị lỗi (đếm từ 1) và tổng số lô — các lô trước đó đã được lưu.</summary>
    public int? FailedBatch { get; set; }
    public int? BatchCount { get; set; }
}
