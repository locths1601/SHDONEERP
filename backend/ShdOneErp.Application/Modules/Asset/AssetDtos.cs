namespace ShdOneErp.Application.Modules.Asset;

// =========================================================================
// Read / Query DTOs
// =========================================================================

public class AssetCategoryDto
{
    public Guid Id { get; set; }
    public Guid? ParentCategoryId { get; set; }
    public string? ParentCategoryName { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string AccountingClass { get; set; } = string.Empty;
    public string TrackingMode { get; set; } = string.Empty;
    public string CodePrefix { get; set; } = string.Empty;
    public int? DefaultUsefulLifeMonths { get; set; }
    public bool RequireHandoverConfirmation { get; set; }
    public bool IsActive { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class AssetListQuery
{
    public string? SearchTerm { get; set; }
    public Guid? LegalEntityId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? CategoryId { get; set; }
    public string? Status { get; set; }
    public string? TrackingMode { get; set; }
    public Guid? CustodianEmployeeId { get; set; }
    public bool OverdueOnly { get; set; }
    public string? SortBy { get; set; } = "CreatedAtUtc";
    public string? SortOrder { get; set; } = "DESC";
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class AssetListItemDto
{
    public Guid Id { get; set; }
    public Guid OwnerLegalEntityId { get; set; }
    public string OwnerLegalEntityName { get; set; } = string.Empty;
    public string? OwnerLegalEntityCode { get; set; }
    public Guid? ManagingBranchId { get; set; }
    public string? ManagingBranchName { get; set; }
    public Guid CategoryId { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public string CategoryCodePrefix { get; set; } = string.Empty;
    public string AssetCode { get; set; } = string.Empty;
    public string BarcodeValue { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? ModelName { get; set; }
    public string? Manufacturer { get; set; }
    public string? SerialNumber { get; set; }
    public string TrackingMode { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string Condition { get; set; } = string.Empty;
    public int TotalQty { get; set; }
    public int AvailableQty { get; set; }
    public int AllocatedQty { get; set; }
    public int MaintenanceQty { get; set; }
    public string? CurrentCustodianType { get; set; }
    public Guid? CurrentCustodianEmployeeId { get; set; }
    public string? CurrentCustodianEmployeeCode { get; set; }
    public string? CurrentCustodianEmployeeName { get; set; }
    public Guid? CurrentOrgUnitId { get; set; }
    public string? CurrentOrgUnitName { get; set; }
    public string? CurrentLocationText { get; set; }
    public bool CustodyConfirmed { get; set; }
    public DateTime? AllocatedAtUtc { get; set; }
    public DateTime? DueReturnDate { get; set; }
    public DateTime? PurchaseDate { get; set; }
    public decimal? OriginalCost { get; set; }
    public decimal? NetBookValue { get; set; }
    public DateTime? WarrantyEndDate { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class AssetAllocationItemDto
{
    public Guid Id { get; set; }
    public Guid AssetId { get; set; }
    public string CustodianType { get; set; } = string.Empty;
    public Guid? CustodianEmployeeId { get; set; }
    public string? CustodianEmployeeCode { get; set; }
    public string? CustodianEmployeeName { get; set; }
    public Guid? CustodianOrgUnitId { get; set; }
    public string? CustodianOrgUnitName { get; set; }
    public string? LocationName { get; set; }
    public string AllocationType { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public DateTime AllocatedAtUtc { get; set; }
    public DateTime? ExpectedReturnDate { get; set; }
    public string Status { get; set; } = string.Empty;
    public string ConfirmationStatus { get; set; } = string.Empty;
    public DateTime? ConfirmedAtUtc { get; set; }
    public string? DisputeReason { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class AssetTransactionItemDto
{
    public Guid Id { get; set; }
    public string TransactionNo { get; set; } = string.Empty;
    public string TransactionType { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public string? FromCustodianType { get; set; }
    public string? FromEmployeeCode { get; set; }
    public string? FromEmployeeName { get; set; }
    public string? FromOrgUnitName { get; set; }
    public string? ToCustodianType { get; set; }
    public string? ToEmployeeCode { get; set; }
    public string? ToEmployeeName { get; set; }
    public string? ToOrgUnitName { get; set; }
    public string? ConditionBefore { get; set; }
    public string? ConditionAfter { get; set; }
    public string ConfirmationStatus { get; set; } = string.Empty;
    public DateTime? ConfirmedAtUtc { get; set; }
    public string? ConfirmationNote { get; set; }
    public decimal? CompensationAmount { get; set; }
    public string? Note { get; set; }
    public string? PerformedByName { get; set; }
    public DateTime PerformedAtUtc { get; set; }
}

public class AssetDetailDto : AssetListItemDto
{
    public string AccountingClass { get; set; } = string.Empty;
    public bool RequireHandoverConfirmation { get; set; }
    public Guid? ParentAssetId { get; set; }
    public string? ParentAssetCode { get; set; }
    public string? ParentAssetName { get; set; }
    public DateTime? InServiceDate { get; set; }
    public string? InvoiceNumber { get; set; }
    public int? UsefulLifeMonths { get; set; }
    public string? Notes { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public List<AssetAllocationItemDto> ActiveAllocations { get; set; } = new();
    public List<AssetTransactionItemDto> Transactions { get; set; } = new();
}

public class AssetDashboardSummaryDto
{
    public int TotalAssets { get; set; }
    public int InStockCount { get; set; }
    public int AllocatedCount { get; set; }
    public int OnLoanCount { get; set; }
    public int OverdueLoanCount { get; set; }
    public int InMaintenanceCount { get; set; }
    public int PendingConfirmationCount { get; set; }
    public int PendingClearanceCount { get; set; }
    public decimal? TotalOriginalCost { get; set; }
    public decimal? TotalNetBookValue { get; set; }
}

public class MyAssetAllocationDto
{
    public Guid AllocationId { get; set; }
    public Guid AssetId { get; set; }
    public string AssetCode { get; set; } = string.Empty;
    public string BarcodeValue { get; set; } = string.Empty;
    public string AssetName { get; set; } = string.Empty;
    public string? ModelName { get; set; }
    public string? SerialNumber { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public string Condition { get; set; } = string.Empty;
    public string LegalEntityName { get; set; } = string.Empty;
    public string AllocationType { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public DateTime AllocatedAtUtc { get; set; }
    public DateTime? ExpectedReturnDate { get; set; }
    public string AllocationStatus { get; set; } = string.Empty;
    public string ConfirmationStatus { get; set; } = string.Empty;
    public DateTime? ConfirmedAtUtc { get; set; }
    public string? DisputeReason { get; set; }
    public string? TransactionNo { get; set; }
    public string? HandoverNote { get; set; }
    public string? HandoverByName { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class MyAssetTransactionDto
{
    public Guid Id { get; set; }
    public string TransactionNo { get; set; } = string.Empty;
    public string TransactionType { get; set; } = string.Empty;
    public string AssetCode { get; set; } = string.Empty;
    public string AssetName { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public string? ConditionAfter { get; set; }
    public string ConfirmationStatus { get; set; } = string.Empty;
    public DateTime? ConfirmedAtUtc { get; set; }
    public string? Note { get; set; }
    public DateTime PerformedAtUtc { get; set; }
}

public class MyAssetsOverviewDto
{
    public bool HasEmployeeProfile { get; set; }
    public Guid? EmployeeId { get; set; }
    public string? EmployeeCode { get; set; }
    public string? EmployeeName { get; set; }
    public Guid? DefaultLegalEntityId { get; set; }
    public List<MyAssetAllocationDto> Allocations { get; set; } = new();
    public List<MyAssetTransactionDto> RecentTransactions { get; set; } = new();
    public List<MyAssetRequestDto> MyRequests { get; set; } = new();
}

public class MyAssetRequestDto
{
    public Guid Id { get; set; }
    public string RequestNo { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string RequestType { get; set; } = string.Empty;
    public Guid TargetEmployeeId { get; set; }
    public string TargetEmployeeCode { get; set; } = string.Empty;
    public string TargetEmployeeName { get; set; } = string.Empty;
    public DateTime? NeededByDate { get; set; }
    public DateTime? ReturnByDate { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string? RejectionReason { get; set; }
    public int TotalRequestedQty { get; set; }
    public int TotalFulfilledQty { get; set; }
    public string CategoriesSummary { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class AssetRequestListQuery
{
    public string? SearchTerm { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? Status { get; set; }
    public string? RequestType { get; set; }
    public Guid? TargetEmployeeId { get; set; }
    public bool PendingOnly { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class AssetRequestListItemDto
{
    public Guid Id { get; set; }
    public string RequestNo { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }
    public string RequestType { get; set; } = string.Empty;
    public Guid RequesterEmployeeId { get; set; }
    public string RequesterEmployeeCode { get; set; } = string.Empty;
    public string RequesterEmployeeName { get; set; } = string.Empty;
    public Guid TargetEmployeeId { get; set; }
    public string TargetEmployeeCode { get; set; } = string.Empty;
    public string TargetEmployeeName { get; set; } = string.Empty;
    public Guid? TargetOrgUnitId { get; set; }
    public string? TargetOrgUnitName { get; set; }
    public DateTime? NeededByDate { get; set; }
    public DateTime? ReturnByDate { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime? SubmittedAtUtc { get; set; }
    public string? ApprovedByName { get; set; }
    public DateTime? ApprovedAtUtc { get; set; }
    public int TotalRequestedQty { get; set; }
    public int TotalFulfilledQty { get; set; }
    public string CategoriesSummary { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class AssetRequestItemDto
{
    public Guid Id { get; set; }
    public Guid RequestId { get; set; }
    public Guid CategoryId { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public string TrackingMode { get; set; } = string.Empty;
    public string? PreferredModelName { get; set; }
    public int RequestedQty { get; set; }
    public int FulfilledQty { get; set; }
    public string? Notes { get; set; }
    public int AvailableInStockQty { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class AssetRequestAllocationDto
{
    public Guid AllocationId { get; set; }
    public Guid AssetId { get; set; }
    public string AssetCode { get; set; } = string.Empty;
    public string AssetName { get; set; } = string.Empty;
    public string? SerialNumber { get; set; }
    public int Quantity { get; set; }
    public DateTime AllocatedAtUtc { get; set; }
    public string AllocationStatus { get; set; } = string.Empty;
    public string ConfirmationStatus { get; set; } = string.Empty;
    public string? TransactionNo { get; set; }
}

public class AssetRequestDetailDto : AssetRequestListItemDto
{
    public string? ApprovalNote { get; set; }
    public string? RejectedByName { get; set; }
    public DateTime? RejectedAtUtc { get; set; }
    public string? RejectionReason { get; set; }
    public string? CancelledByName { get; set; }
    public DateTime? CancelledAtUtc { get; set; }
    public string? CancelReason { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public List<AssetRequestItemDto> Items { get; set; } = new();
    public List<AssetRequestAllocationDto> Allocations { get; set; } = new();
}

public class AssetClearanceQuery
{
    public string? SearchTerm { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? ClearanceStatus { get; set; }
    public Guid? OffboardingCaseId { get; set; }
    public bool OpenOnly { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class AssetClearanceItemDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid OffboardingCaseId { get; set; }
    public string OffboardingCaseNumber { get; set; } = string.Empty;
    public string OffboardingStatus { get; set; } = string.Empty;
    public DateTime LastWorkingDay { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public Guid AllocationId { get; set; }
    public int AllocatedQuantity { get; set; }
    public Guid AssetId { get; set; }
    public string AssetCode { get; set; } = string.Empty;
    public string AssetName { get; set; } = string.Empty;
    public string? SerialNumber { get; set; }
    public string ClearanceStatus { get; set; } = string.Empty;
    public string? ResolutionNote { get; set; }
    public decimal? CompensationAmount { get; set; }
    public string? ResolvedByName { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

// =========================================================================
// Write / Command DTOs
// =========================================================================

public class SaveAssetCategoryRequest
{
    public Guid? ParentCategoryId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string AccountingClass { get; set; } = "ToolEquipment";
    public string TrackingMode { get; set; } = "Serialized";
    public string CodePrefix { get; set; } = "AST";
    public int? DefaultUsefulLifeMonths { get; set; }
    public bool RequireHandoverConfirmation { get; set; } = true;
    public bool IsActive { get; set; } = true;
    public string? RowVersionBase64 { get; set; }
}

public class CreateAssetRequest
{
    public Guid OwnerLegalEntityId { get; set; }
    public Guid? ManagingBranchId { get; set; }
    public Guid CategoryId { get; set; }
    public Guid? ParentAssetId { get; set; }
    public string? AssetCode { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? ModelName { get; set; }
    public string? Manufacturer { get; set; }
    public string? SerialNumber { get; set; }
    public string Condition { get; set; } = "New";
    public int TotalQty { get; set; } = 1;
    public string? CurrentLocationText { get; set; }
    public DateTime? PurchaseDate { get; set; }
    public DateTime? InServiceDate { get; set; }
    public string? InvoiceNumber { get; set; }
    public decimal OriginalCost { get; set; }
    public int? UsefulLifeMonths { get; set; }
    public DateTime? WarrantyEndDate { get; set; }
    public string? Notes { get; set; }
}

public class UpdateAssetRequest
{
    public Guid? ManagingBranchId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? ModelName { get; set; }
    public string? Manufacturer { get; set; }
    public string? SerialNumber { get; set; }
    public string Condition { get; set; } = "Good";
    public string? CurrentLocationText { get; set; }
    public DateTime? PurchaseDate { get; set; }
    public DateTime? InServiceDate { get; set; }
    public string? InvoiceNumber { get; set; }
    public decimal? OriginalCost { get; set; }
    public decimal? NetBookValue { get; set; }
    public int? UsefulLifeMonths { get; set; }
    public DateTime? WarrantyEndDate { get; set; }
    public string? Notes { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class AllocateAssetRequest
{
    public Guid AssetId { get; set; }
    public string CustodianType { get; set; } = "Employee";
    public Guid? CustodianEmployeeId { get; set; }
    public Guid? CustodianOrgUnitId { get; set; }
    public string? LocationName { get; set; }
    public string AllocationType { get; set; } = "Assigned";
    public int Quantity { get; set; } = 1;
    public DateTime? ExpectedReturnDate { get; set; }
    public string? ConditionAtHandover { get; set; }
    public string? Note { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class ReturnAssetRequest
{
    public Guid AllocationId { get; set; }
    public int Quantity { get; set; } = 1;
    public string ReturnCondition { get; set; } = "Good";
    public bool MoveToMaintenance { get; set; }
    public bool MarkAsLost { get; set; }
    public decimal? CompensationAmount { get; set; }
    public string? Note { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class TransferAssetRequest
{
    public Guid AllocationId { get; set; }
    public string ToCustodianType { get; set; } = "Employee";
    public Guid? ToEmployeeId { get; set; }
    public Guid? ToOrgUnitId { get; set; }
    public string? ToLocationName { get; set; }
    public int Quantity { get; set; } = 1;
    public string? Note { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class ChangeAssetStatusRequest
{
    public string TargetStatus { get; set; } = string.Empty;
    public string? Condition { get; set; }
    public string? Note { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class ConfirmMyAssetRequest
{
    public string? Note { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class DisputeMyAssetRequest
{
    public string Reason { get; set; } = string.Empty;
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class ResolveClearanceRequest
{
    public string ResolutionStatus { get; set; } = "ReturnedGood";
    public decimal? CompensationAmount { get; set; }
    public string? Note { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class AssetOperationResultDto
{
    public Guid AssetId { get; set; }
    public Guid TransactionId { get; set; }
    public string TransactionNo { get; set; } = string.Empty;
    public Guid? AllocationId { get; set; }
    public bool RequiresConfirmation { get; set; }
}

public class SyncClearanceResultDto
{
    public int CreatedCount { get; set; }
}

public class CreateAssetRequestItemInput
{
    public Guid CategoryId { get; set; }
    public string? PreferredModelName { get; set; }
    public int RequestedQty { get; set; } = 1;
    public string? Notes { get; set; }
}

public class CreateAssetRequestDto
{
    public Guid? LegalEntityId { get; set; }
    public Guid? BranchId { get; set; }
    public string RequestType { get; set; } = "NewAllocation";
    public Guid? TargetEmployeeId { get; set; }
    public Guid? TargetOrgUnitId { get; set; }
    public DateTime? NeededByDate { get; set; }
    public DateTime? ReturnByDate { get; set; }
    public string Reason { get; set; } = string.Empty;
    public bool SubmitImmediately { get; set; } = true;
    public List<CreateAssetRequestItemInput> Items { get; set; } = new();
}

public class DecideAssetRequestDto
{
    public string? Note { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class FulfillAssetRequestDto
{
    public Guid RequestItemId { get; set; }
    public Guid AssetId { get; set; }
    public int Quantity { get; set; } = 1;
    public string? ConditionAtHandover { get; set; }
    public string? Note { get; set; }
    public string AssetRowVersionBase64 { get; set; } = string.Empty;
    public string RequestRowVersionBase64 { get; set; } = string.Empty;
}
