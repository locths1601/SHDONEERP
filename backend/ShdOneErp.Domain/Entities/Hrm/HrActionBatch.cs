using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

public static class HrActionBatchModes
{
    public const string BulkSelection = "BulkSelection";
    public const string OrgRestructuring = "OrgRestructuring";
    public const string ExcelMatrix = "ExcelMatrix";

    public static readonly string[] All = [BulkSelection, OrgRestructuring, ExcelMatrix];
}

public static class HrActionBatchNumberingModes
{
    public const string PerAction = "PerAction";
    public const string Collective = "Collective";

    public static readonly string[] All = [PerAction, Collective];
}

public static class HrActionBatchStatuses
{
    public const string Submitted = "Submitted";
    public const string Applied = "Applied";
    public const string PartiallyApplied = "PartiallyApplied";
    public const string Cancelled = "Cancelled";
    public const string Rejected = "Rejected";
}

/// <summary>
/// Đợt biến động nhân sự hàng loạt (Phương án 3):
/// nhóm nhiều HrAction cá nhân (mỗi nhân sự vẫn có HrAction & WorkAssignment riêng theo DEC-EMP-10),
/// hỗ trợ Điều chuyển/Thăng chức hàng loạt, Tái cơ cấu đơn vị, Excel Ma trận và 1 Số Quyết định tập thể.
/// </summary>
public class HrActionBatch : BaseEntity
{
    public string BatchCode { get; private set; } = string.Empty;
    public string Title { get; private set; } = string.Empty;
    public Guid? LegalEntityId { get; private set; }
    public Guid DecisionTypeId { get; private set; }
    public string SystemAction { get; private set; } = string.Empty;
    public string Mode { get; private set; } = HrActionBatchModes.BulkSelection;
    public string NumberingMode { get; private set; } = HrActionBatchNumberingModes.PerAction;
    public string? CollectiveDecisionNumber { get; private set; }
    public DateTime EffectiveDate { get; private set; }
    public string? Notes { get; private set; }
    public Guid? SourceOrgUnitId { get; private set; }
    public Guid? TargetOrgUnitId { get; private set; }
    public Guid? TargetOrgUnitPositionId { get; private set; }
    public Guid? TargetManagerEmployeeId { get; private set; }
    public string Status { get; private set; } = HrActionBatchStatuses.Submitted;
    public int TotalRequested { get; private set; }
    public int CreatedActionCount { get; private set; }
    public int AppliedCount { get; private set; }
    public int FailedCount { get; private set; }
    public decimal? EstimatedPayrollDelta { get; private set; }
    public Guid? CreatedByUserId { get; private set; }

    private HrActionBatch() { }

    public HrActionBatch(
        string batchCode,
        string title,
        Guid? legalEntityId,
        Guid decisionTypeId,
        string systemAction,
        string mode,
        string numberingMode,
        string? collectiveDecisionNumber,
        DateTime effectiveDate,
        string? notes,
        Guid? sourceOrgUnitId,
        Guid? targetOrgUnitId,
        Guid? targetOrgUnitPositionId,
        Guid? targetManagerEmployeeId,
        int totalRequested,
        decimal? estimatedPayrollDelta,
        Guid? createdByUserId)
    {
        if (string.IsNullOrWhiteSpace(batchCode))
            throw new BusinessRuleViolationException("BATCH_INVALID", "Mã đợt biến động không được để trống.");
        if (string.IsNullOrWhiteSpace(title))
            throw new BusinessRuleViolationException("BATCH_INVALID", "Tiêu đề đợt biến động không được để trống.");
        if (decisionTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("BATCH_INVALID", "Loại quyết định không hợp lệ.");

        BatchCode = batchCode.Trim().ToUpperInvariant();
        Title = title.Trim().Length > 300 ? title.Trim()[..300] : title.Trim();
        LegalEntityId = legalEntityId;
        DecisionTypeId = decisionTypeId;
        SystemAction = systemAction;
        Mode = HrActionBatchModes.All.Contains(mode) ? mode : HrActionBatchModes.BulkSelection;
        NumberingMode = HrActionBatchNumberingModes.All.Contains(numberingMode) ? numberingMode : HrActionBatchNumberingModes.PerAction;
        CollectiveDecisionNumber = string.IsNullOrWhiteSpace(collectiveDecisionNumber) ? null : collectiveDecisionNumber.Trim();
        EffectiveDate = effectiveDate.Date;
        Notes = string.IsNullOrWhiteSpace(notes) ? null : (notes.Trim().Length > 1000 ? notes.Trim()[..1000] : notes.Trim());
        SourceOrgUnitId = sourceOrgUnitId;
        TargetOrgUnitId = targetOrgUnitId;
        TargetOrgUnitPositionId = targetOrgUnitPositionId;
        TargetManagerEmployeeId = targetManagerEmployeeId;
        TotalRequested = totalRequested;
        EstimatedPayrollDelta = estimatedPayrollDelta;
        CreatedByUserId = createdByUserId;
        Status = HrActionBatchStatuses.Submitted;
    }

    public void SetCollectiveDecisionNumber(string decisionNumber)
    {
        CollectiveDecisionNumber = decisionNumber.Trim();
        MarkUpdated();
    }

    public void UpdateProgress(int createdActionCount, int appliedCount, int failedCount, int rejectedCount, int cancelledCount)
    {
        CreatedActionCount = createdActionCount;
        AppliedCount = appliedCount;
        FailedCount = failedCount;

        if (createdActionCount > 0 && cancelledCount + rejectedCount == createdActionCount)
        {
            Status = rejectedCount > 0 ? HrActionBatchStatuses.Rejected : HrActionBatchStatuses.Cancelled;
        }
        else if (createdActionCount > 0 && appliedCount == createdActionCount)
        {
            Status = HrActionBatchStatuses.Applied;
        }
        else if (appliedCount > 0)
        {
            Status = HrActionBatchStatuses.PartiallyApplied;
        }
        else
        {
            Status = HrActionBatchStatuses.Submitted;
        }
        MarkUpdated();
    }
}
