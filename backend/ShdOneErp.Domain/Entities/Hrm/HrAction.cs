using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

public static class HrActionStatuses
{
    /// <summary>Đã gửi duyệt, chưa thay đổi hồ sơ.</summary>
    public const string Submitted = "Submitted";
    /// <summary>Đã áp dụng vào hồ sơ (phân công / hợp đồng / lương).</summary>
    public const string Applied = "Applied";
    public const string Rejected = "Rejected";
    /// <summary>Người lập rút lại trước khi duyệt.</summary>
    public const string Cancelled = "Cancelled";
    /// <summary>"Hủy thay đổi này" sau khi đã áp dụng — hồ sơ được trả lại như cũ.</summary>
    public const string Reverted = "Reverted";
    /// <summary>Đã được thay bằng quyết định đính chính.</summary>
    public const string Corrected = "Corrected";
}

/// <summary>
/// Quyết định nhân sự (HRM-ARC-002 mục 3.4). Mọi thay đổi quá trình công tác trong E2 đi qua một HrAction:
/// lập → (duyệt) → áp dụng; có thể hủy (trong ngày, khi là thay đổi mới nhất) hoặc đính chính (quyền riêng).
/// </summary>
public class HrAction : BaseEntity
{
    public Guid LegalEntityId { get; private set; }
    public Guid EmployeeId { get; private set; }
    public Guid EmploymentId { get; private set; }
    public Guid DecisionTypeId { get; private set; }
    public string SystemAction { get; private set; } = string.Empty;
    public DateTime EffectiveDate { get; private set; }
    public string? DecisionNumber { get; private set; }
    public string Status { get; private set; } = HrActionStatuses.Submitted;
    public string PayloadJson { get; private set; } = "{}";
    public string? BeforeJson { get; private set; }
    public string? UndoJson { get; private set; }
    public string Summary { get; private set; } = string.Empty;
    public string? Notes { get; private set; }
    public Guid? WorkflowInstanceId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? DecidedByUserId { get; private set; }
    public DateTime? DecidedAtUtc { get; private set; }
    public string? DecisionComment { get; private set; }
    public Guid? AppliedByUserId { get; private set; }
    public DateTime? AppliedAtUtc { get; private set; }
    public Guid? CancelledByUserId { get; private set; }
    public DateTime? CancelledAtUtc { get; private set; }
    public string? CancelReason { get; private set; }
    public bool IsCorrection { get; private set; }
    public Guid? CorrectsActionId { get; private set; }
    public Guid? BatchId { get; private set; }
    public bool IsCollectiveNumber { get; private set; }

    private HrAction() { }

    public HrAction(Guid legalEntityId, Guid employeeId, Guid employmentId, Guid decisionTypeId, string systemAction,
        DateTime effectiveDate, string? decisionNumber, string payloadJson, string summary, string? notes, Guid? createdByUserId,
        Guid? correctsActionId = null)
    {
        if (legalEntityId == Guid.Empty || employeeId == Guid.Empty || employmentId == Guid.Empty || decisionTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("HR_ACTION_INVALID", "Quyết định nhân sự thiếu thông tin nhân sự / quan hệ lao động / loại quyết định.");
        if (string.IsNullOrWhiteSpace(summary))
            throw new BusinessRuleViolationException("HR_ACTION_INVALID", "Quyết định nhân sự phải có câu tóm tắt.");

        LegalEntityId = legalEntityId;
        EmployeeId = employeeId;
        EmploymentId = employmentId;
        DecisionTypeId = decisionTypeId;
        SystemAction = systemAction;
        EffectiveDate = effectiveDate.Date;
        DecisionNumber = string.IsNullOrWhiteSpace(decisionNumber) ? null : decisionNumber.Trim();
        PayloadJson = payloadJson;
        Summary = Truncate(summary, 1000)!;
        Notes = Truncate(notes, 1000);
        CreatedByUserId = createdByUserId;
        CorrectsActionId = correctsActionId;
        IsCorrection = correctsActionId.HasValue;
        Status = HrActionStatuses.Submitted;
    }

    public bool IsPending => Status == HrActionStatuses.Submitted;
    public bool IsApplied => Status == HrActionStatuses.Applied;

    public void AttachToBatch(Guid batchId, bool isCollectiveNumber)
    {
        BatchId = batchId;
        IsCollectiveNumber = isCollectiveNumber;
        MarkUpdated();
    }

    public void AttachWorkflow(Guid workflowInstanceId)
    {
        WorkflowInstanceId = workflowInstanceId;
        MarkUpdated();
    }

    public void SetDecisionNumber(string decisionNumber)
    {
        DecisionNumber = decisionNumber.Trim();
        MarkUpdated();
    }

    /// <summary>Cập nhật lại câu tóm tắt khi áp dụng (giá trị hiện tại có thể đã khác lúc lập).</summary>
    public void SetSummary(string summary)
    {
        Summary = Truncate(summary, 1000)!;
        MarkUpdated();
    }

    public void MarkApplied(Guid? actorUserId, string beforeJson, string undoJson)
    {
        if (Status != HrActionStatuses.Submitted)
            throw new BusinessRuleViolationException("HR_ACTION_NOT_PENDING", "Quyết định không ở trạng thái chờ áp dụng.");
        Status = HrActionStatuses.Applied;
        AppliedByUserId = actorUserId;
        AppliedAtUtc = DateTime.UtcNow;
        BeforeJson = beforeJson;
        UndoJson = undoJson;
        MarkUpdated();
    }

    public void RecordDecision(Guid actorUserId, string? comment)
    {
        DecidedByUserId = actorUserId;
        DecidedAtUtc = DateTime.UtcNow;
        DecisionComment = Truncate(comment, 1000);
        MarkUpdated();
    }

    public void Reject(Guid actorUserId, string comment)
    {
        EnsurePending();
        RecordDecision(actorUserId, comment);
        Status = HrActionStatuses.Rejected;
    }

    public void CancelPending(Guid actorUserId, string? reason)
    {
        EnsurePending();
        Status = HrActionStatuses.Cancelled;
        CancelledByUserId = actorUserId;
        CancelledAtUtc = DateTime.UtcNow;
        CancelReason = Truncate(reason, 1000);
        MarkUpdated();
    }

    /// <summary>Hồ sơ đã được trả lại như trước khi áp dụng (hủy hoặc đính chính).</summary>
    public void MarkReverted(Guid actorUserId, string? reason, bool corrected)
    {
        if (Status != HrActionStatuses.Applied)
            throw new BusinessRuleViolationException("HR_ACTION_NOT_APPLIED", "Chỉ hủy / đính chính được quyết định đã áp dụng.");
        Status = corrected ? HrActionStatuses.Corrected : HrActionStatuses.Reverted;
        CancelledByUserId = actorUserId;
        CancelledAtUtc = DateTime.UtcNow;
        CancelReason = Truncate(reason, 1000);
        MarkUpdated();
    }

    private void EnsurePending()
    {
        if (Status != HrActionStatuses.Submitted)
            throw new BusinessRuleViolationException("HR_ACTION_NOT_PENDING", "Quyết định không còn chờ duyệt.");
    }

    private static string? Truncate(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var v = value.Trim();
        return v.Length > max ? v[..max] : v;
    }
}
