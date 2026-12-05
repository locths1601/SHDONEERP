using ShdOneErp.Application.Modules.HrmSetup.DTOs;

namespace ShdOneErp.Application.Modules.Hrm.Actions;

// =====================================================================================
// HRM-EMP-001 E2 — Ghi nhận thay đổi quá trình công tác qua quyết định nhân sự (HrAction).
// =====================================================================================

// ---------------------------------------------------------------- Loại quyết định (S4)

public class DecisionTypeDto : HrmScopedSetupItemDto
{
    public string Category { get; set; } = string.Empty;
    public string SystemAction { get; set; } = string.Empty;
    public string LegalDocumentMode { get; set; } = string.Empty;
    public string DecisionNumberMode { get; set; } = string.Empty;
    public string ApprovalMode { get; set; } = string.Empty;
    public string? NumberingPattern { get; set; }
    public int? AllowBackdateDays { get; set; }
    public bool IsQuickAction { get; set; }
    public string? Icon { get; set; }
    /// <summary>Cấu hình hiệu lực cho pháp nhân đang lọc (ghi đè → chung).</summary>
    public string EffectiveLegalDocumentMode { get; set; } = string.Empty;
    public string EffectiveDecisionNumberMode { get; set; } = string.Empty;
    public string EffectiveApprovalMode { get; set; } = string.Empty;
    public Guid? OverrideId { get; set; }
    public string? OverrideLegalDocumentMode { get; set; }
    public string? OverrideDecisionNumberMode { get; set; }
    public string? OverrideApprovalMode { get; set; }
    public byte[]? OverrideRowVersion { get; set; }
    public string? OverrideRowVersionBase64 => OverrideRowVersion != null ? Convert.ToBase64String(OverrideRowVersion) : null;
    public int UsageCount { get; set; }
    public bool IsSupported => ShdOneErp.Domain.Entities.Hrm.Setup.HrSystemActions.Supported.Contains(SystemAction);
}

public interface IDecisionTypeAttributes
{
    string Category { get; }
    string LegalDocumentMode { get; }
    string DecisionNumberMode { get; }
    string? NumberingPattern { get; }
    string ApprovalMode { get; }
    int? AllowBackdateDays { get; }
    bool IsQuickAction { get; }
    string? Icon { get; }
}

public class CreateDecisionTypeRequest : CreateScopedHrmSetupItemRequest, IDecisionTypeAttributes
{
    public string Category { get; set; } = "Movement";
    public string SystemAction { get; set; } = "TRANSFER";
    public string LegalDocumentMode { get; set; } = "None";
    public string DecisionNumberMode { get; set; } = "Optional";
    public string? NumberingPattern { get; set; }
    public string ApprovalMode { get; set; } = "ApplyImmediately";
    public int? AllowBackdateDays { get; set; }
    public bool IsQuickAction { get; set; } = true;
    public string? Icon { get; set; }
}

public class UpdateDecisionTypeRequest : UpdateHrmSetupItemRequest, IDecisionTypeAttributes
{
    public string Category { get; set; } = "Movement";
    public string LegalDocumentMode { get; set; } = "None";
    public string DecisionNumberMode { get; set; } = "Optional";
    public string? NumberingPattern { get; set; }
    public string ApprovalMode { get; set; } = "ApplyImmediately";
    public int? AllowBackdateDays { get; set; }
    public bool IsQuickAction { get; set; } = true;
    public string? Icon { get; set; }
}

/// <summary>Pháp nhân tự chỉnh 3 cấu hình; giá trị null = theo cấu hình chung. Cả 3 null = bỏ ghi đè.</summary>
public class SetDecisionTypeOverrideRequest
{
    public Guid LegalEntityId { get; set; }
    public string? LegalDocumentMode { get; set; }
    public string? DecisionNumberMode { get; set; }
    public string? ApprovalMode { get; set; }
}

public class HrmLegalEntitySettingDto
{
    public Guid LegalEntityId { get; set; }
    public bool RequireAmendmentOnCompensationChange { get; set; } = true;
    /// <summary>Báo "HĐ sắp hết hạn" trước N ngày (E3). Null khi lưu = giữ nguyên.</summary>
    public int? ContractExpiryWarningDays { get; set; }
    /// <summary>Báo "Sắp hết thử việc" trước N ngày (E3). Null khi lưu = giữ nguyên.</summary>
    public int? ProbationEndWarningDays { get; set; }
}

// ---------------------------------------------------------------- Payload của một thay đổi

public class AllowanceInput
{
    /// <summary>Khoản trong danh mục khoản lương / phụ cấp (E3). Bỏ trống = phụ cấp nhập tự do (dữ liệu cũ).</summary>
    public Guid? PayComponentTypeId { get; set; }
    public string Name { get; set; } = string.Empty;
    /// <summary>Số tiền (khoản cố định) — với khoản % thì hệ thống tự quy đổi.</summary>
    public decimal Amount { get; set; }
    /// <summary>% lương cơ bản (khoản tính theo %).</summary>
    public decimal? Percent { get; set; }
    /// <summary>Chỉ đọc: khoản có tính BHXH (trả về trong ảnh chụp).</summary>
    public bool IsInsurable { get; set; }
    /// <summary>Chỉ đọc: Fixed / PercentOfBase (trả về trong ảnh chụp).</summary>
    public string? CalculationMethod { get; set; }
}

public class CompensationInput
{
    public decimal BaseSalary { get; set; }
    public List<AllowanceInput> Allowances { get; set; } = new();
    public string Currency { get; set; } = "VND";
    /// <summary>Lương đóng BHXH do HR sửa. Bỏ trống = theo số hệ thống tự tính (DEC-EMP-08).</summary>
    public decimal? InsuranceSalary { get; set; }
    /// <summary>Bắt buộc khi <see cref="InsuranceSalary"/> khác số tự tính.</summary>
    public string? InsuranceSalaryReason { get; set; }
}

public class NewContractInput
{
    /// <summary>Bỏ trống = tự sinh theo mẫu đánh số của loại HĐ (E3).</summary>
    public string ContractNumber { get; set; } = string.Empty;
    /// <summary>Đã ký (mặc định) hay "Chưa ký" — HĐ chưa ký đánh dấu đã ký sau ở tab Pháp lý.</summary>
    public bool IsSigned { get; set; } = true;
    /// <summary>Mã loại hợp đồng (danh mục S1) hoặc mã cũ (DefinitePeriod / IndefinitePeriod).</summary>
    public string ContractType { get; set; } = "DefinitePeriod";
    public DateTime? SignDate { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string? SignerRepresentativeName { get; set; }
}

public class AmendmentInput
{
    /// <summary>Bỏ trống = tự sinh PL01, PL02… theo hợp đồng.</summary>
    public string? AmendmentNumber { get; set; }
    public DateTime? SignDate { get; set; }
}

/// <summary>Giá trị MỚI người dùng nhập. Ô nào không gửi (null) thì giữ như hiện tại.</summary>
public class HrActionChanges
{
    public Guid? OrgUnitId { get; set; }
    public Guid? OrgUnitPositionId { get; set; }
    public Guid? JobId { get; set; }
    public Guid? GradeId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? ReportingManagerEmployeeId { get; set; }
    /// <summary>Lý do khi chức vụ mới đã đủ định biên (DEC-ORG-04).</summary>
    public string? OverQuotaReason { get; set; }
    /// <summary>Thôi kiêm nhiệm: phân công kiêm nhiệm cần kết thúc.</summary>
    public Guid? EndAssignmentId { get; set; }
    public CompensationInput? Compensation { get; set; }
    public NewContractInput? Contract { get; set; }
    /// <summary>Loại "Tùy chọn": người dùng tick "Kèm phụ lục HĐ".</summary>
    public bool IncludeAmendment { get; set; }
    public AmendmentInput? Amendment { get; set; }
}

public class CreateHrActionRequest
{
    public Guid DecisionTypeId { get; set; }
    /// <summary>Bỏ trống = quan hệ lao động chính đang hiệu lực.</summary>
    public Guid? EmploymentId { get; set; }
    public DateTime EffectiveDate { get; set; }
    public string? DecisionNumber { get; set; }
    public string? Notes { get; set; }
    public HrActionChanges Changes { get; set; } = new();
}

public class CorrectHrActionRequest : CreateHrActionRequest
{
    /// <summary>Lý do đính chính (bắt buộc).</summary>
    public string Reason { get; set; } = string.Empty;
}

public class DecideHrActionRequest
{
    public string? Comment { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class HrActionResultDto
{
    public Guid Id { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? DecisionNumber { get; set; }
    public string Summary { get; set; } = string.Empty;
    /// <summary>Cảnh báo không chặn lưu (thời hạn theo loại HĐ ⚖️, khoản phụ cấp ngoài chức vụ áp dụng…).</summary>
    public List<string> Warnings { get; set; } = new();
}

// ---------------------------------------------------------------- Ngữ cảnh màn "Ghi nhận thay đổi"

/// <summary>Ảnh chụp thông tin công tác — dùng cho cột "Hiện tại" và cũ → mới trên dòng thời gian.</summary>
public class WorkSnapshot
{
    public Guid? AssignmentId { get; set; }
    public DateTime? AssignmentFrom { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public Guid? OrgUnitPositionId { get; set; }
    public string? PositionName { get; set; }
    public Guid? JobId { get; set; }
    public string? JobName { get; set; }
    public Guid? GradeId { get; set; }
    public string? GradeName { get; set; }
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }
    public Guid? ManagerEmployeeId { get; set; }
    public string? ManagerName { get; set; }
    public string? EmploymentStatus { get; set; }
    public Guid? ContractId { get; set; }
    public string? ContractNumber { get; set; }
    public string? ContractType { get; set; }
    public DateTime? ContractFrom { get; set; }
    public DateTime? ContractTo { get; set; }
    /// <summary>Lương — bị xóa khỏi kết quả nếu người xem không có quyền xem lương.</summary>
    public decimal? BaseSalary { get; set; }
    public List<AllowanceInput>? Allowances { get; set; }
    /// <summary>Lương đóng BHXH (E3).</summary>
    public decimal? InsuranceSalary { get; set; }
}

public class ConcurrentAssignmentDto
{
    public Guid AssignmentId { get; set; }
    public string OrgUnitName { get; set; } = string.Empty;
    public string PositionName { get; set; } = string.Empty;
    public DateTime EffectiveFrom { get; set; }
}

public class DecisionTypeOptionDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string SystemAction { get; set; } = string.Empty;
    public string LegalDocumentMode { get; set; } = string.Empty;
    public string DecisionNumberMode { get; set; } = string.Empty;
    public string ApprovalMode { get; set; } = string.Empty;
    public int? AllowBackdateDays { get; set; }
    public bool IsQuickAction { get; set; }
    public string? Icon { get; set; }
    public bool IsSupported { get; set; }
    /// <summary>Số quyết định dự kiến nếu loại này tự sinh số.</summary>
    public string? NextDecisionNumber { get; set; }
}

public class HrActionContextDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public Guid EmploymentId { get; set; }
    public string EmploymentStatus { get; set; } = string.Empty;
    public DateTime EmploymentStartDate { get; set; }
    public WorkSnapshot Current { get; set; } = new();
    public List<ConcurrentAssignmentDto> ConcurrentAssignments { get; set; } = new();
    public string? NextAmendmentNumber { get; set; }
    public bool RequireAmendmentOnCompensationChange { get; set; } = true;
    public bool CanViewCompensation { get; set; }
    public bool CanCorrect { get; set; }
    /// <summary>Ngày hiệu lực sớm nhất được chọn (sau thay đổi đã áp dụng gần nhất).</summary>
    public DateTime? MinEffectiveDate { get; set; }
    public HrActionPendingInfo? PendingAction { get; set; }
    public List<DecisionTypeOptionDto> DecisionTypes { get; set; } = new();
}

public class HrActionPendingInfo
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public DateTime EffectiveDate { get; set; }
}

// ---------------------------------------------------------------- Dòng thời gian & hộp chờ duyệt

public class HrTimelineItemDto
{
    /// <summary>Action = quyết định nhân sự; Event = sự kiện sổ cái cũ (tiếp nhận, nghỉ việc...).</summary>
    public string Kind { get; set; } = string.Empty;
    public Guid Id { get; set; }
    public Guid? EmploymentId { get; set; }
    public DateTime EffectiveDate { get; set; }
    public string Status { get; set; } = string.Empty;
    public string SystemAction { get; set; } = string.Empty;
    public Guid? DecisionTypeId { get; set; }
    public string? DecisionTypeCode { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Icon { get; set; }
    public string? Category { get; set; }
    public string? DecisionNumber { get; set; }
    public string Summary { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public string? PayloadJson { get; set; }
    public string? BeforeJson { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public Guid? DecidedByUserId { get; set; }
    public string? DecidedByName { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
    public string? DecisionComment { get; set; }
    public DateTime? AppliedAtUtc { get; set; }
    public DateTime? CancelledAtUtc { get; set; }
    public string? CancelReason { get; set; }
    public string? CancelledByName { get; set; }
    public bool IsCorrection { get; set; }
    public Guid? CorrectsActionId { get; set; }
    public Guid? WorkflowInstanceId { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;

    // Do tầng ứng dụng tính theo người xem
    public bool CanApprove { get; set; }
    public bool CanCancel { get; set; }
    public bool CanCorrect { get; set; }
    /// <summary>Lý do không hủy được (để hiện tooltip), vd. "Đã có thay đổi sau".</summary>
    public string? CancelBlockedReason { get; set; }
}

public class HrPendingActionDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public DateTime EffectiveDate { get; set; }
    public string? DecisionNumber { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Icon { get; set; }
    public string Summary { get; set; } = string.Empty;
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
    public bool CanApprove { get; set; }
}
