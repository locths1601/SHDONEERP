using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

/// <summary>Trạng thái quan hệ lao động. "Đang hiệu lực" gồm Đang làm việc, Thử việc và Tạm hoãn (HRM-EMP-001 E1).</summary>
public static class EmploymentStatuses
{
    public const string Active = "Active";
    public const string Probation = "Probation";
    public const string OnLeave = "OnLeave";
    public const string Terminated = "Terminated";

    /// <summary>
    /// Các trạng thái được coi là quan hệ lao động còn hiệu lực.
    /// Kiểu IReadOnlyList (không phải mảng) để Contains trong truy vấn EF dịch được thành IN (...);
    /// với mảng, C# 14 chọn overload ReadOnlySpan mà EF Core 8 không dịch được.
    /// </summary>
    public static readonly IReadOnlyList<string> Effective = new[] { Active, Probation, OnLeave };

    public static bool IsEffective(string? status) => status is not null && Effective.Contains(status);
}

public class Employment : BaseEntity
{
    public Guid EmployeeId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public string? EmploymentCode { get; private set; }
    public string EmploymentType { get; private set; } = "FullTime"; // FullTime, PartTime, Probation, Contractor
    public string Status { get; private set; } = "Active";           // Active, Probation, OnLeave, Terminated
    public DateTime StartDate { get; private set; }
    public DateTime? EndDate { get; private set; }
    public DateTime? ProbationEndDate { get; private set; }
    public string? TerminationReason { get; private set; }
    /// <summary>E5: lý do nghỉ theo danh mục, được tái tuyển dụng, hồ sơ nghỉ việc đã ghi nhận.</summary>
    public Guid? TerminationReasonId { get; private set; }
    public bool? RehireEligible { get; private set; }
    public Guid? OffboardingCaseId { get; private set; }
    public bool IsPrimary { get; private set; } = true;

    public bool IsEffective => EmploymentStatuses.IsEffective(Status);

    // Navigation collections
    private readonly List<WorkAssignment> _assignments = new();
    public IReadOnlyCollection<WorkAssignment> Assignments => _assignments.AsReadOnly();

    private readonly List<EmploymentContract> _contracts = new();
    public IReadOnlyCollection<EmploymentContract> Contracts => _contracts.AsReadOnly();

    private readonly List<CompensationPackage> _compensationPackages = new();
    public IReadOnlyCollection<CompensationPackage> CompensationPackages => _compensationPackages.AsReadOnly();

    private readonly List<KpiCommitment> _kpiCommitments = new();
    public IReadOnlyCollection<KpiCommitment> KpiCommitments => _kpiCommitments.AsReadOnly();

    private Employment() { }

    public Employment(
        Guid employeeId,
        Guid legalEntityId,
        string? employmentCode,
        string employmentType,
        string status,
        DateTime startDate,
        DateTime? endDate = null,
        DateTime? probationEndDate = null,
        bool isPrimary = true)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("EmployeeId không được để trống.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("LegalEntityId không được để trống.");
        if (endDate.HasValue && endDate.Value < startDate)
            throw new BusinessRuleViolationException("Ngày kết thúc không thể trước ngày bắt đầu công tác.");

        EmployeeId = employeeId;
        LegalEntityId = legalEntityId;
        EmploymentCode = string.IsNullOrWhiteSpace(employmentCode) ? null : employmentCode.Trim();
        EmploymentType = string.IsNullOrWhiteSpace(employmentType) ? "FullTime" : employmentType.Trim();
        Status = string.IsNullOrWhiteSpace(status) ? "Active" : status.Trim();
        StartDate = startDate.Date;
        EndDate = endDate?.Date;
        ProbationEndDate = probationEndDate?.Date;
        IsPrimary = isPrimary;
    }

    public void UpdateStatus(string newStatus)
    {
        if (string.IsNullOrWhiteSpace(newStatus))
            throw new BusinessRuleViolationException("Trạng thái quan hệ lao động không được rỗng.");
        Status = newStatus.Trim();
        MarkUpdated();
    }

    public void SetPrimary(bool isPrimary)
    {
        IsPrimary = isPrimary;
        MarkUpdated();
    }

    /// <summary>
    /// Ghi nhận nghỉ việc với <paramref name="endDate"/> là ngày làm việc cuối.
    /// Truyền <paramref name="today"/>: nếu ngày làm việc cuối chưa qua thì quan hệ lao động vẫn hiệu lực đến hết ngày đó —
    /// trạng thái chuyển "Terminated" khi qua ngày (<see cref="CompleteTermination"/>, do job nền gọi).
    /// </summary>
    public void Terminate(DateTime endDate, string reason, DateTime? today = null)
    {
        if (endDate < StartDate)
            throw new BusinessRuleViolationException("Ngày chấm dứt quan hệ lao động không thể trước ngày bắt đầu.");
        if (string.IsNullOrWhiteSpace(reason))
            throw new BusinessRuleViolationException("Lý do thôi việc/chấm dứt công tác không được để trống.");

        EndDate = endDate.Date;
        TerminationReason = reason.Trim();
        if (today.HasValue && EndDate.Value >= today.Value.Date)
        {
            MarkUpdated();
            return;
        }
        CompleteTermination();
    }

    public void SetTerminationDetails(Guid? reasonId, bool? rehireEligible, Guid? offboardingCaseId)
    {
        TerminationReasonId = reasonId;
        RehireEligible = rehireEligible;
        OffboardingCaseId = offboardingCaseId;
        MarkUpdated();
    }

    /// <summary>
    /// Hủy nghỉ việc (trước ngày làm việc cuối): bỏ ngày kết thúc và lý do; trạng thái trả về <paramref name="restoreStatus"/>.
    /// </summary>
    public void ReinstateTermination(string restoreStatus, bool wasPrimary)
    {
        EndDate = null;
        TerminationReason = null;
        TerminationReasonId = null;
        RehireEligible = null;
        OffboardingCaseId = null;
        Status = restoreStatus;
        IsPrimary = wasPrimary;
        MarkUpdated();
    }

    /// <summary>Đã có ngày làm việc cuối (đã ghi nhận nghỉ việc) nhưng chưa qua ngày đó.</summary>
    public bool IsTerminationScheduled => EndDate.HasValue && TerminationReason != null && Status != EmploymentStatuses.Terminated;

    public void CompleteTermination()
    {
        Status = EmploymentStatuses.Terminated;
        IsPrimary = false;
        MarkUpdated();
    }
}
