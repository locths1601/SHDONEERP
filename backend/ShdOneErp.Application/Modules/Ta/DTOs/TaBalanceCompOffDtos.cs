namespace ShdOneErp.Application.Modules.Ta.DTOs;

// =====================================================================================
// Sổ nghỉ bù (T26) — mọi số tính bằng PHÚT (phút OT đã nhân hệ số mức OT, Q-COMP-1 / A4)
// =====================================================================================

/// <summary>Danh sách số dư nghỉ bù cho HR: mỗi dòng một nhân viên có dòng sổ hoặc đơn nghỉ bù đang giữ chỗ.</summary>
public class TaCompOffBalanceQuery
{
    public Guid? LegalEntityId { get; set; }
    /// <summary>Lọc theo đơn vị, gồm cả đơn vị con.</summary>
    public Guid? OrgUnitId { get; set; }
    /// <summary>Mã / tên nhân viên.</summary>
    public string? SearchTerm { get; set; }
    /// <summary>Chỉ nhân viên có phút sắp hết hạn hoặc đã quá hạn.</summary>
    public bool ExpiringOnly { get; set; }
    /// <summary>
    /// EmployeeCode | EmployeeName | LegalEntityName | OrgUnitName | EarnedMinutes | UsedMinutes | AdjustedMinutes | BalanceMinutes |
    /// PendingMinutes | AvailableMinutes | ExpiringSoonMinutes | NextExpireDate (whitelist trong SP).
    /// </summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

/// <summary>Tổng sổ nghỉ bù của một nhân viên tại ngày xem.</summary>
public class TaCompOffBalanceRowDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public string? EmployeeStatus { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    /// <summary>Σ dòng OT (đã nhân hệ số).</summary>
    public int EarnedMinutes { get; set; }
    /// <summary>Σ phút đã dùng qua đơn nghỉ bù đã vào sổ (số dương).</summary>
    public int UsedMinutes { get; set; }
    /// <summary>Σ điều chỉnh của HR (+ / −).</summary>
    public int AdjustedMinutes { get; set; }
    /// <summary>Số dư = Σ mọi dòng sổ.</summary>
    public int BalanceMinutes { get; set; }
    /// <summary>Đơn nghỉ bù đang chờ duyệt, hoặc đã duyệt mà tính công chưa ghi vào sổ.</summary>
    public int PendingMinutes { get; set; }
    /// <summary>Còn xin được = số dư − giữ chỗ.</summary>
    public int AvailableMinutes { get; set; }
    /// <summary>Phút còn lại của các dòng hết hạn trong <see cref="TaCompOffDefaults.WarnDays"/> ngày tới (chỉ cảnh báo).</summary>
    public int ExpiringSoonMinutes { get; set; }
    /// <summary>Phút còn lại của các dòng đã quá hạn — v1 KHÔNG tự trừ (TA-DEC-02), chỉ cảnh báo.</summary>
    public int ExpiredMinutes { get; set; }
    public DateTime? NextExpireDate { get; set; }
}

/// <summary>Một dòng sổ kèm phần còn lại (dùng trước hết hạn trước) và trạng thái hạn.</summary>
public class TaCompOffEntryDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public Guid LegalEntityId { get; set; }
    public DateTime EntryDate { get; set; }
    public int Minutes { get; set; }
    /// <summary>Ot | LeaveUse | Adjust | Expire.</summary>
    public string SourceType { get; set; } = string.Empty;
    public Guid? SourceId { get; set; }
    /// <summary>Loại nghỉ của đơn (dòng LeaveUse).</summary>
    public string? LeaveTypeName { get; set; }
    public DateTime? ExpireDate { get; set; }
    public int RemainingMinutes { get; set; }
    /// <summary>Expired | ExpiringSoon | null.</summary>
    public string? ExpiryState { get; set; }
    public string? Note { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

/// <summary>Sổ của một nhân viên: tổng + các dòng, mới nhất trước.</summary>
public class TaCompOffLedgerDto
{
    public TaCompOffBalanceRowDto Summary { get; set; } = new();
    public IReadOnlyList<TaCompOffEntryDto> Entries { get; set; } = Array.Empty<TaCompOffEntryDto>();
}

/// <summary>HR điều chỉnh sổ nghỉ bù (quyền <c>ta.leave_balance.edit</c>): số phút + / − khác 0, ghi chú bắt buộc.</summary>
public class CreateTaCompOffAdjustmentRequest
{
    public Guid EmployeeId { get; set; }
    public int Minutes { get; set; }
    /// <summary>Bỏ trống = hôm nay theo giờ Việt Nam.</summary>
    public DateTime? EntryDate { get; set; }
    public string? Note { get; set; }
}

public static class TaCompOffDefaults
{
    /// <summary>TBD – default applied: dòng còn phút và hết hạn trong 30 ngày tới được gắn cờ "sắp hết hạn".</summary>
    public const int WarnDays = 30;
}
