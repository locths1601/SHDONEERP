using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Asset;

public static class AssetTrackingModes
{
    public const string Serialized = "Serialized";
    public const string QuantityPooled = "QuantityPooled";
    public const string SeatLicense = "SeatLicense";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Serialized, QuantityPooled, SeatLicense
    };
}

public static class AssetAccountingClasses
{
    public const string FixedAsset = "FixedAsset";
    public const string ToolEquipment = "ToolEquipment";
    public const string IntangibleLicense = "IntangibleLicense";
    public const string ConsumableReusable = "ConsumableReusable";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        FixedAsset, ToolEquipment, IntangibleLicense, ConsumableReusable
    };
}

public static class AssetStatuses
{
    public const string Draft = "Draft";
    public const string InStock = "InStock";
    public const string Reserved = "Reserved";
    public const string Allocated = "Allocated";
    public const string OnLoan = "OnLoan";
    public const string InMaintenance = "InMaintenance";
    public const string PendingDisposal = "PendingDisposal";
    public const string Disposed = "Disposed";
    public const string Lost = "Lost";
    public const string WrittenOff = "WrittenOff";

    public static readonly IReadOnlySet<string> BlockedForAllocation = new HashSet<string>(StringComparer.Ordinal)
    {
        PendingDisposal, Disposed, Lost, WrittenOff
    };
}

public static class AssetConditions
{
    public const string New = "New";
    public const string Good = "Good";
    public const string Fair = "Fair";
    public const string Damaged = "Damaged";
    public const string Unusable = "Unusable";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        New, Good, Fair, Damaged, Unusable
    };
}

public static class AssetCustodianTypes
{
    public const string Employee = "Employee";
    public const string OrgUnit = "OrgUnit";
    public const string LocationRoom = "LocationRoom";
    public const string Warehouse = "Warehouse";

    public static readonly IReadOnlySet<string> Allocatable = new HashSet<string>(StringComparer.Ordinal)
    {
        Employee, OrgUnit, LocationRoom
    };
}

public static class AssetAllocationTypes
{
    public const string Assigned = "Assigned";
    public const string TemporaryLoan = "TemporaryLoan";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        Assigned, TemporaryLoan
    };
}

public static class AssetAllocationStatuses
{
    public const string Active = "Active";
    public const string PartiallyReturned = "PartiallyReturned";
    public const string Returned = "Returned";
    public const string Lost = "Lost";
    public const string Disposed = "Disposed";
}

public static class AssetConfirmationStatuses
{
    public const string NotRequired = "NotRequired";
    public const string Pending = "Pending";
    public const string Confirmed = "Confirmed";
    public const string Disputed = "Disputed";
    public const string Cancelled = "Cancelled";
}

public static class AssetTransactionTypes
{
    public const string StockIn = "StockIn";
    public const string Allocate = "Allocate";
    public const string LoanOut = "LoanOut";
    public const string Return = "Return";
    public const string Transfer = "Transfer";
    public const string ReportLost = "ReportLost";
    public const string MaintenanceOut = "MaintenanceOut";
    public const string MaintenanceIn = "MaintenanceIn";
    public const string Dispose = "Dispose";
}

public static class AssetClearanceStatuses
{
    public const string PendingReturn = "PendingReturn";
    public const string ReturnedGood = "ReturnedGood";
    public const string ReturnedDamaged = "ReturnedDamaged";
    public const string Compensated = "Compensated";
    public const string Waived = "Waived";
    public const string Cancelled = "Cancelled";
}

public static class AssetRequestTypes
{
    public const string NewAllocation = "NewAllocation";
    public const string TemporaryLoan = "TemporaryLoan";
    public const string Replacement = "Replacement";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        NewAllocation, TemporaryLoan, Replacement
    };
}

public static class AssetRequestStatuses
{
    public const string Draft = "Draft";
    public const string Submitted = "Submitted";
    public const string Approved = "Approved";
    public const string PartiallyFulfilled = "PartiallyFulfilled";
    public const string Fulfilled = "Fulfilled";
    public const string Rejected = "Rejected";
    public const string Cancelled = "Cancelled";
}

public class AssetCategory : BaseEntity
{
    public Guid? ParentCategoryId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string AccountingClass { get; set; } = AssetAccountingClasses.ToolEquipment;
    public string TrackingMode { get; set; } = AssetTrackingModes.Serialized;
    public string CodePrefix { get; set; } = "AST";
    public int? DefaultUsefulLifeMonths { get; set; }
    public bool RequireHandoverConfirmation { get; set; } = true;
    public bool IsActive { get; set; } = true;
}

public class AssetItem : BaseEntity
{
    public Guid OwnerLegalEntityId { get; set; }
    public Guid? ManagingBranchId { get; set; }
    public Guid CategoryId { get; set; }
    public Guid? ParentAssetId { get; set; }
    public string AssetCode { get; set; } = string.Empty;
    public string BarcodeValue { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? ModelName { get; set; }
    public string? Manufacturer { get; set; }
    public string? SerialNumber { get; set; }
    public string TrackingMode { get; set; } = AssetTrackingModes.Serialized;
    public string Status { get; set; } = AssetStatuses.InStock;
    public string Condition { get; set; } = AssetConditions.New;
    public int TotalQty { get; set; } = 1;
    public int AvailableQty { get; set; } = 1;
    public int AllocatedQty { get; set; }
    public int MaintenanceQty { get; set; }
    public string? CurrentCustodianType { get; set; }
    public Guid? CurrentCustodianEmployeeId { get; set; }
    public Guid? CurrentOrgUnitId { get; set; }
    public string? CurrentLocationText { get; set; }
    public bool CustodyConfirmed { get; set; }
    public DateTime? AllocatedAtUtc { get; set; }
    public DateTime? DueReturnDate { get; set; }
    public DateTime? PurchaseDate { get; set; }
    public DateTime? InServiceDate { get; set; }
    public string? InvoiceNumber { get; set; }
    public decimal OriginalCost { get; set; }
    public decimal NetBookValue { get; set; }
    public int? UsefulLifeMonths { get; set; }
    public DateTime? WarrantyEndDate { get; set; }
    public string? Notes { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }

    public void RecalculateAggregateStatus(string? preferredAllocationType = null)
    {
        if (Status is AssetStatuses.Disposed or AssetStatuses.WrittenOff or AssetStatuses.PendingDisposal)
            return;

        if (TrackingMode == AssetTrackingModes.Serialized)
        {
            if (Status == AssetStatuses.Lost) return;
            if (MaintenanceQty > 0) Status = AssetStatuses.InMaintenance;
            else if (AllocatedQty > 0) Status = preferredAllocationType == AssetAllocationTypes.TemporaryLoan ? AssetStatuses.OnLoan : AssetStatuses.Allocated;
            else Status = AssetStatuses.InStock;
            return;
        }

        if (AllocatedQty > 0) Status = preferredAllocationType == AssetAllocationTypes.TemporaryLoan && AvailableQty == 0 ? AssetStatuses.OnLoan : AssetStatuses.Allocated;
        else if (MaintenanceQty > 0 && AvailableQty == 0) Status = AssetStatuses.InMaintenance;
        else Status = AssetStatuses.InStock;
    }
}

public class AssetAllocation : BaseEntity
{
    public Guid AssetId { get; set; }
    public Guid LegalEntityId { get; set; }
    public string CustodianType { get; set; } = AssetCustodianTypes.Employee;
    public Guid? CustodianEmployeeId { get; set; }
    public Guid? CustodianOrgUnitId { get; set; }
    public string? LocationName { get; set; }
    public string AllocationType { get; set; } = AssetAllocationTypes.Assigned;
    public int Quantity { get; set; } = 1;
    public DateTime AllocatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? ExpectedReturnDate { get; set; }
    public string Status { get; set; } = AssetAllocationStatuses.Active;
    public Guid? RequestId { get; set; }
    public Guid? HandoverTransactionId { get; set; }
    public string ConfirmationStatus { get; set; } = AssetConfirmationStatuses.Pending;
    public DateTime? ConfirmedAtUtc { get; set; }
    public Guid? ConfirmedByUserId { get; set; }
    public string? DisputeReason { get; set; }
}

public class AssetTransaction : BaseEntity
{
    public string TransactionNo { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public Guid AssetId { get; set; }
    public Guid? AllocationId { get; set; }
    public Guid? RequestId { get; set; }
    public string TransactionType { get; set; } = AssetTransactionTypes.StockIn;
    public int Quantity { get; set; } = 1;
    public string? FromCustodianType { get; set; }
    public Guid? FromEmployeeId { get; set; }
    public Guid? FromOrgUnitId { get; set; }
    public Guid? FromBranchId { get; set; }
    public string? ToCustodianType { get; set; }
    public Guid? ToEmployeeId { get; set; }
    public Guid? ToOrgUnitId { get; set; }
    public Guid? ToBranchId { get; set; }
    public string? ConditionBefore { get; set; }
    public string? ConditionAfter { get; set; }
    public string ConfirmationStatus { get; set; } = AssetConfirmationStatuses.NotRequired;
    public Guid? ConfirmedByUserId { get; set; }
    public DateTime? ConfirmedAtUtc { get; set; }
    public string? ConfirmationNote { get; set; }
    public decimal? CompensationAmount { get; set; }
    public string? Note { get; set; }
    public string? BeforeSnapshotJson { get; set; }
    public string? AfterSnapshotJson { get; set; }
    public Guid? PerformedByUserId { get; set; }
    public DateTime PerformedAtUtc { get; set; } = DateTime.UtcNow;
}

public class EmployeeAssetClearance : BaseEntity
{
    public Guid LegalEntityId { get; set; }
    public Guid OffboardingCaseId { get; set; }
    public Guid EmployeeId { get; set; }
    public Guid AllocationId { get; set; }
    public Guid AssetId { get; set; }
    public string ClearanceStatus { get; set; } = AssetClearanceStatuses.PendingReturn;
    public string? ResolutionNote { get; set; }
    public decimal? CompensationAmount { get; set; }
    public Guid? ResolvedByUserId { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
}

public class AssetRequest : BaseEntity
{
    public string RequestNo { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public Guid? BranchId { get; set; }
    public string RequestType { get; set; } = AssetRequestTypes.NewAllocation;
    public Guid RequesterEmployeeId { get; set; }
    public Guid TargetEmployeeId { get; set; }
    public Guid? TargetOrgUnitId { get; set; }
    public DateTime? NeededByDate { get; set; }
    public DateTime? ReturnByDate { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Status { get; set; } = AssetRequestStatuses.Draft;
    public DateTime? SubmittedAtUtc { get; set; }
    public Guid? ApprovedByUserId { get; set; }
    public DateTime? ApprovedAtUtc { get; set; }
    public string? ApprovalNote { get; set; }
    public Guid? RejectedByUserId { get; set; }
    public DateTime? RejectedAtUtc { get; set; }
    public string? RejectionReason { get; set; }
    public Guid? CancelledByUserId { get; set; }
    public DateTime? CancelledAtUtc { get; set; }
    public string? CancelReason { get; set; }
    public Guid? CreatedByUserId { get; set; }

    public List<AssetRequestItem> Items { get; set; } = new();
}

public class AssetRequestItem : BaseEntity
{
    public Guid RequestId { get; set; }
    public Guid CategoryId { get; set; }
    public string? PreferredModelName { get; set; }
    public int RequestedQty { get; set; } = 1;
    public int FulfilledQty { get; set; }
    public string? Notes { get; set; }
}
