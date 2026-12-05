using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

public class EmploymentEvent
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid EmployeeId { get; private set; }
    public Guid? EmploymentId { get; private set; }
    public string EventCode { get; private set; } = string.Empty; // HIRED, PROBATION_PASSED, TRANSFERRED, PROMOTED, DEMOTED, MANAGER_CHANGED, COMPENSATION_CHANGED, TERMINATED, REHIRED
    public DateTime EffectiveDate { get; private set; }
    public string? DecisionNumber { get; private set; }
    public string? OldSnapshotJson { get; private set; }
    public string? NewSnapshotJson { get; private set; }
    public string? Reason { get; private set; }
    public Guid? ActorUserId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    /// <summary>Quyết định nhân sự sinh ra sự kiện này (E2). Null = sự kiện cũ / tiếp nhận / nghỉ việc.</summary>
    public Guid? HrActionId { get; private set; }

    private EmploymentEvent() { }

    public EmploymentEvent(
        Guid employeeId,
        Guid? employmentId,
        string eventCode,
        DateTime effectiveDate,
        string? decisionNumber = null,
        string? oldSnapshotJson = null,
        string? newSnapshotJson = null,
        string? reason = null,
        Guid? actorUserId = null,
        Guid? hrActionId = null)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("EmployeeId không được để trống.");
        if (string.IsNullOrWhiteSpace(eventCode))
            throw new BusinessRuleViolationException("Mã loại sự kiện biến động (EventCode) không được để trống.");

        Id = Guid.NewGuid();
        EmployeeId = employeeId;
        EmploymentId = employmentId;
        EventCode = eventCode.Trim().ToUpperInvariant();
        EffectiveDate = effectiveDate.Date;
        DecisionNumber = string.IsNullOrWhiteSpace(decisionNumber) ? null : decisionNumber.Trim();
        OldSnapshotJson = oldSnapshotJson;
        NewSnapshotJson = newSnapshotJson;
        Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
        ActorUserId = actorUserId;
        CreatedAtUtc = DateTime.UtcNow;
        HrActionId = hrActionId;
    }
}

public class KpiCommitment : BaseEntity
{
    public Guid EmploymentId { get; private set; }
    public string Period { get; private set; } = string.Empty; // 2026-Q1, 2026-Q2, 2026-M11...
    public string TargetMetric { get; private set; } = string.Empty;
    public decimal TargetValue { get; private set; }
    public decimal? ActualValue { get; private set; }
    public decimal Weight { get; private set; } = 1.0m;
    public string Status { get; private set; } = "Committed"; // Committed, Evaluated, Closed
    public string? Notes { get; private set; }

    private KpiCommitment() { }

    public KpiCommitment(
        Guid employmentId,
        string period,
        string targetMetric,
        decimal targetValue,
        decimal weight = 1.0m,
        string status = "Committed",
        string? notes = null)
    {
        if (employmentId == Guid.Empty)
            throw new BusinessRuleViolationException("EmploymentId không được để trống.");
        if (string.IsNullOrWhiteSpace(period))
            throw new BusinessRuleViolationException("Kỳ đánh giá KPI không được để trống.");
        if (string.IsNullOrWhiteSpace(targetMetric))
            throw new BusinessRuleViolationException("Chỉ tiêu cam kết không được để trống.");

        EmploymentId = employmentId;
        Period = period.Trim();
        TargetMetric = targetMetric.Trim();
        TargetValue = targetValue;
        Weight = weight;
        Status = string.IsNullOrWhiteSpace(status) ? "Committed" : status.Trim();
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
    }

    public void RecordEvaluation(decimal actualValue, string status = "Evaluated", string? notes = null)
    {
        ActualValue = actualValue;
        Status = string.IsNullOrWhiteSpace(status) ? "Evaluated" : status.Trim();
        if (!string.IsNullOrWhiteSpace(notes))
            Notes = notes.Trim();
        MarkUpdated();
    }
}
