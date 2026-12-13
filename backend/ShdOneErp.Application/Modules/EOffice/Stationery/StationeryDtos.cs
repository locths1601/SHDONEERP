using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Stationery;

// Hành chính — văn phòng phẩm (EO-13, EO-14). Đọc qua SP migration 20261213_0206.

public static class StationeryLegalEntityPurposes
{
    public const string Request = "Request";
    public const string Approve = "Approve";
    public const string Manage = "Manage";
    public const string Any = "Any";

    public static string Normalize(string? value) => value switch
    {
        Approve or Manage or Any => value,
        _ => Request,
    };
}

public sealed class StationeryLegalEntityOptionDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool IsHome { get; set; }
    public bool CanRequest { get; set; }
    public bool CanApprove { get; set; }
    public bool CanManage { get; set; }
}

public sealed class StationeryItemQuery
{
    public Guid? LegalEntityId { get; set; }
    public string? SearchTerm { get; set; }
    public string? GroupName { get; set; }
    /// <summary>Active | Inactive | All. Người không quản lý kho luôn chỉ thấy Active.</summary>
    public string? Status { get; set; } = "Active";
    public bool LowStockOnly { get; set; }
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 50;
}

public sealed class StationeryItemDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? GroupName { get; set; }
    public string Unit { get; set; } = string.Empty;
    public decimal UnitPrice { get; set; }
    public int MinStock { get; set; }
    public int OnHand { get; set; }
    public bool IsActive { get; set; }
    public bool IsLowStock { get; set; }
    /// <summary>Tổng số đang đề nghị chờ cấp.</summary>
    public int PendingQuantity { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
    public string? RowVersionBase64 => RowVersion.Length > 0 ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class StationeryGroupDto
{
    public string Name { get; set; } = string.Empty;
}

public sealed class StationeryMovementDto
{
    public Guid Id { get; set; }
    public string Kind { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public int BalanceAfter { get; set; }
    public decimal? UnitPrice { get; set; }
    public DateTime OccurredOn { get; set; }
    public string? Note { get; set; }
    public Guid? RequestId { get; set; }
    public string? RequesterName { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public sealed class SaveStationeryItemRequest
{
    public Guid LegalEntityId { get; set; }
    /// <summary>Chỉ dùng khi thêm mới; mã không đổi sau khi tạo (phiếu kho và đề nghị tham chiếu theo mã).</summary>
    public string? Code { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? GroupName { get; set; }
    public string Unit { get; set; } = string.Empty;
    public decimal UnitPrice { get; set; }
    public int MinStock { get; set; }
    public bool IsActive { get; set; } = true;
    public string? RowVersionBase64 { get; set; }

    public StationeryItemValues ToValues() => new(Name, GroupName, Unit, UnitPrice, MinStock, IsActive);
}

/// <summary>Nhập kho (HC-V02).</summary>
public sealed class StationeryReceiptRequest
{
    public int Quantity { get; set; }
    public decimal? UnitPrice { get; set; }
    public DateOnly? OccurredOn { get; set; }
    public string? Note { get; set; }
    public string? RowVersionBase64 { get; set; }
}

/// <summary>Kiểm kê: số đếm thực tế và lý do (HC-V02).</summary>
public sealed class StationeryAdjustmentRequest
{
    public int CountedQuantity { get; set; }
    public DateOnly? OccurredOn { get; set; }
    public string? Reason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class StationeryStockResultDto
{
    public int OnHand { get; set; }
    public int Delta { get; set; }
}

public static class StationeryRequestViews
{
    public const string Mine = "Mine";
    public const string All = "All";
}

public sealed class StationeryRequestQuery
{
    public string? View { get; set; } = StationeryRequestViews.Mine;
    public Guid? LegalEntityId { get; set; }
    public string? Status { get; set; }
    public string? SearchTerm { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public sealed class StationeryRequestListItemDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid RequesterUserId { get; set; }
    public string RequesterName { get; set; } = string.Empty;
    public string? RequesterEmployeeCode { get; set; }
    public string? RequesterOrgUnitName { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? Note { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
    public string? DecidedByName { get; set; }
    public string? DecisionNote { get; set; }
    public int LineCount { get; set; }
    public string? FirstItemName { get; set; }
    public bool HasShortage { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
    public string? RowVersionBase64 => RowVersion.Length > 0 ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class StationeryRequestLineDto
{
    public Guid Id { get; set; }
    public Guid ItemId { get; set; }
    public string ItemCode { get; set; } = string.Empty;
    public string ItemName { get; set; } = string.Empty;
    public string Unit { get; set; } = string.Empty;
    public int OnHand { get; set; }
    public bool ItemIsActive { get; set; }
    public int RequestedQuantity { get; set; }
    public int? IssuedQuantity { get; set; }
    public string? Note { get; set; }
    public int SortOrder { get; set; }
}

public sealed class StationeryRequestDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid RequesterUserId { get; set; }
    public string RequesterName { get; set; } = string.Empty;
    public string? RequesterEmployeeCode { get; set; }
    public string? RequesterOrgUnitName { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? Note { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
    public Guid? DecidedByUserId { get; set; }
    public string? DecidedByName { get; set; }
    public string? DecisionNote { get; set; }
    /// <summary>Người gọi có quyền duyệt cấp tại pháp nhân của đề nghị.</summary>
    public bool CanApprove { get; set; }
    public bool CanCancel { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
    public string? RowVersionBase64 => RowVersion.Length > 0 ? Convert.ToBase64String(RowVersion) : null;
    public List<StationeryRequestLineDto> Lines { get; set; } = new();
}

public sealed class StationeryRequestLineInputDto
{
    public Guid ItemId { get; set; }
    public int Quantity { get; set; }
    public string? Note { get; set; }
}

public sealed class CreateStationeryRequestRequest
{
    public Guid LegalEntityId { get; set; }
    public string? Note { get; set; }
    public List<StationeryRequestLineInputDto> Lines { get; set; } = new();
}

public sealed class CreateStationeryRequestResultDto
{
    public Guid Id { get; set; }
    /// <summary>Dòng xin nhiều hơn tồn hiện có — chỉ cảnh báo, đề nghị vẫn được gửi (HC-V03).</summary>
    public List<string> ShortageWarnings { get; set; } = new();
}

public sealed class StationeryIssueLineDto
{
    public Guid LineId { get; set; }
    public int IssuedQuantity { get; set; }
}

public sealed class IssueStationeryRequestRequest
{
    public List<StationeryIssueLineDto> Lines { get; set; } = new();
    public string? Note { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class DecideStationeryRequestRequest
{
    public string? Reason { get; set; }
    public string? RowVersionBase64 { get; set; }
}
