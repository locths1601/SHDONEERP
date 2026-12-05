namespace ShdOneErp.Application.Modules.Ta.DTOs;

// =====================================================================================
// Cấp duyệt bổ sung theo điều kiện (TA-DEC-04, ticket T29)
// =====================================================================================

/// <summary>Lọc danh sách quy tắc (sp_Ta_ApprovalLevelRule_GetPaged).</summary>
public class TaApprovalLevelRuleQuery
{
    public Guid? LegalEntityId { get; set; }
    /// <summary>Leave | Mission | Ot | LateEarly | Explanation; bỏ trống = mọi loại.</summary>
    public string? RequestType { get; set; }
    /// <summary>true = đang dùng, false = ngừng dùng, bỏ trống = tất cả.</summary>
    public bool? IsActive { get; set; }
    /// <summary>Tìm theo tên / mã người duyệt, ghi chú.</summary>
    public string? SearchTerm { get; set; }
    /// <summary>LegalEntityName | RequestType | SortOrder | ApproverName | UpdatedAtUtc; bỏ trống = pháp nhân, loại đơn, thứ tự cấp.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 50;
}

public class TaApprovalLevelRuleListItemDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string RequestType { get; set; } = string.Empty;
    public string ConditionType { get; set; } = string.Empty;
    public decimal? Threshold { get; set; }
    public Guid? ApproverEmployeeId { get; set; }
    public string? ApproverEmployeeCode { get; set; }
    public string? ApproverName { get; set; }
    /// <summary>Người duyệt đã chọn nhưng không còn tài khoản hoạt động → cấp này sẽ chuyển cho người có quyền duyệt thay.</summary>
    public bool ApproverHasNoAccount { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public string? Note { get; set; }
    /// <summary>Người dùng có <c>ta.setup.manage</c> tại pháp nhân của quy tắc.</summary>
    public bool CanManage { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>Tạo (POST) hoặc sửa (PUT, cần <see cref="RowVersionBase64"/>) một quy tắc. Pháp nhân không đổi được sau khi tạo.</summary>
public class SaveTaApprovalLevelRuleRequest
{
    public Guid LegalEntityId { get; set; }
    public string? RequestType { get; set; }
    public string? ConditionType { get; set; }
    /// <summary>Số ngày (LeaveDaysAbove) hoặc số giờ trong tháng (OtMonthHoursAbove); điều kiện khác bỏ qua.</summary>
    public decimal? Threshold { get; set; }
    /// <summary>Nhân viên duyệt cấp này; bỏ trống = người có quyền duyệt thay của pháp nhân.</summary>
    public Guid? ApproverEmployeeId { get; set; }
    public int SortOrder { get; set; } = 1;
    public bool IsActive { get; set; } = true;
    public string? Note { get; set; }
    public string? RowVersionBase64 { get; set; }
}

