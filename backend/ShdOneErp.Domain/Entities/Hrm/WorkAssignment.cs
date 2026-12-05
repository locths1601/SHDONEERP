using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

public class WorkAssignment : BaseEntity
{
    public Guid EmploymentId { get; private set; }
    public Guid EmployeeId { get; private set; }
    public Guid? BusinessUnitId { get; private set; }
    public Guid? BranchId { get; private set; }
    public Guid? OrgUnitId { get; private set; }
    public string DepartmentName { get; private set; } = string.Empty;
    public string? TeamName { get; private set; }
    public Guid? PositionId { get; private set; }
    public string PositionTitle { get; private set; } = string.Empty;
    public Guid? JobGradeId { get; private set; }
    public string? JobGrade { get; private set; }
    /// <summary>Chức vụ theo bộ phận (HRM-SETUP-001 mục 11). Thay dần PositionId (MasterData JOB_POSITION cũ).</summary>
    public Guid? OrgUnitPositionId { get; private set; }
    /// <summary>Chức danh (Hrm_Jobs).</summary>
    public Guid? JobId { get; private set; }
    /// <summary>Bậc trong thang áp dụng cho bộ phận (Hrm_Grades). Thay dần JobGradeId (MasterData JOB_GRADE cũ).</summary>
    public Guid? GradeId { get; private set; }

    /// <summary>Quyết định nhân sự đã tạo bản ghi này (HRM-EMP-001 E2) — để liên kết và hủy.</summary>
    public Guid? HrActionId { get; private set; }

    public void LinkHrAction(Guid hrActionId)
    {
        HrActionId = hrActionId;
    }
    public Guid? ReportingManagerEmployeeId { get; private set; }
    public bool IsPrimary { get; private set; } = true;
    public DateTime EffectiveFrom { get; private set; }
    public DateTime? EffectiveTo { get; private set; }
    public string? ChangeReason { get; private set; }

    private WorkAssignment() { }

    public WorkAssignment(
        Guid employmentId,
        Guid employeeId,
        Guid? businessUnitId,
        Guid? branchId,
        string departmentName,
        string? teamName,
        string positionTitle,
        string? jobGrade,
        Guid? reportingManagerEmployeeId,
        bool isPrimary,
        DateTime effectiveFrom,
        DateTime? effectiveTo = null,
        string? changeReason = null,
        Guid? orgUnitId = null,
        Guid? positionId = null,
        Guid? jobGradeId = null,
        Guid? orgUnitPositionId = null,
        Guid? jobId = null,
        Guid? gradeId = null)
    {
        if (employmentId == Guid.Empty)
            throw new BusinessRuleViolationException("EmploymentId không được để trống.");
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("EmployeeId không được để trống.");
        if (string.IsNullOrWhiteSpace(departmentName))
            throw new BusinessRuleViolationException("Tên phòng ban không được để trống.");
        if (string.IsNullOrWhiteSpace(positionTitle))
            throw new BusinessRuleViolationException("Chức danh/vị trí không được để trống.");
        if (effectiveTo.HasValue && effectiveTo.Value < effectiveFrom)
            throw new BusinessRuleViolationException("Ngày hết hiệu lực phân công không thể trước ngày bắt đầu.");
        if (reportingManagerEmployeeId.HasValue && reportingManagerEmployeeId.Value == employeeId)
            throw new BusinessRuleViolationException("Cán bộ quản lý trực tiếp không thể là chính bản thân nhân sự (Anti-cycle rule BR-HRM-007).");

        EmploymentId = employmentId;
        EmployeeId = employeeId;
        BusinessUnitId = businessUnitId;
        BranchId = branchId;
        OrgUnitId = orgUnitId;
        DepartmentName = departmentName.Trim();
        TeamName = string.IsNullOrWhiteSpace(teamName) ? null : teamName.Trim();
        PositionId = positionId;
        PositionTitle = positionTitle.Trim();
        JobGradeId = jobGradeId;
        JobGrade = string.IsNullOrWhiteSpace(jobGrade) ? null : jobGrade.Trim();
        ReportingManagerEmployeeId = reportingManagerEmployeeId;
        IsPrimary = isPrimary;
        EffectiveFrom = effectiveFrom.Date;
        EffectiveTo = effectiveTo?.Date;
        ChangeReason = string.IsNullOrWhiteSpace(changeReason) ? null : changeReason.Trim();
        OrgUnitPositionId = orgUnitPositionId;
        JobId = jobId;
        GradeId = gradeId;
    }

    public void UpdatePositionAndGrade(Guid? positionId, string positionTitle, Guid? jobGradeId, string? jobGrade)
    {
        if (string.IsNullOrWhiteSpace(positionTitle))
            throw new BusinessRuleViolationException("Chức danh/vị trí không được để trống.");

        PositionId = positionId;
        PositionTitle = positionTitle.Trim();
        JobGradeId = jobGradeId;
        JobGrade = string.IsNullOrWhiteSpace(jobGrade) ? null : jobGrade.Trim();
        MarkUpdated();
    }

    public void AssignOrgUnit(Guid? orgUnitId)
    {
        OrgUnitId = orgUnitId;
        MarkUpdated();
    }

    public void CloseAssignment(DateTime effectiveTo)
    {
        if (effectiveTo < EffectiveFrom)
            throw new BusinessRuleViolationException("Ngày kết thúc phân công không thể trước ngày bắt đầu hiệu lực.");
        EffectiveTo = effectiveTo.Date;
        IsPrimary = false;
        MarkUpdated();
    }

    /// <summary>
    /// Kết thúc phân công vào <paramref name="lastDay"/> (ngày làm việc cuối cùng) — GIỮ NGUYÊN cờ phân công chính
    /// để lịch sử vẫn biết đây từng là vị trí chính (khác <see cref="CloseAssignment"/> cũ).
    /// </summary>
    public void EndAt(DateTime lastDay)
    {
        if (lastDay.Date < EffectiveFrom)
            throw new BusinessRuleViolationException("ASSIGNMENT_END_BEFORE_START", "Ngày kết thúc phân công không thể trước ngày bắt đầu.");
        EffectiveTo = lastDay.Date;
        MarkUpdated();
    }

    /// <summary>Trả lại ngày kết thúc / cờ chính như trước (khi hủy hoặc đính chính quyết định).</summary>
    public void Restore(DateTime? effectiveTo, bool isPrimary)
    {
        EffectiveTo = effectiveTo?.Date;
        IsPrimary = isPrimary;
        MarkUpdated();
    }

    public void ChangeReportingManager(Guid? newManagerEmployeeId)
    {
        if (newManagerEmployeeId.HasValue && newManagerEmployeeId.Value == EmployeeId)
            throw new BusinessRuleViolationException("Không thể gán quản lý trực tiếp là chính bản thân nhân viên.");
        ReportingManagerEmployeeId = newManagerEmployeeId;
        MarkUpdated();
    }
}
