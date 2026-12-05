using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Crm;

// =====================================================================================
// CRM Phase A — Sprint A1: Chương trình & kỳ nhập học (FEAT-28) + lõi lead v1
// Đặc tả: docs/business/02_CRM/CRM_PHASE_A_SPECIFICATION.md (§1.3, §6.1)
// =====================================================================================

public static class CrmPermissions
{
    public const string ProgramView = "crm.program.view";
    public const string ProgramManage = "crm.program.manage";
    public const string LeadView = "crm.lead.view";
    public const string LeadCreate = "crm.lead.create";
    public const string LeadEdit = "crm.lead.edit";
    public const string LeadAssign = "crm.lead.assign";

    /// <summary>Làm việc với lead được giao cho chính mình (thay cho scope "Self" mà GBAC không có).</summary>
    public const string LeadOwn = "crm.lead.own";

    public const string ConsultationView = "crm.consultation.view";
    public const string ConsultationCreate = "crm.consultation.create";
    public const string PiiView = "party.pii.view";
}

public static class CrmLeadStatuses
{
    public const string New = "New";
    public const string Assigned = "Assigned";
    public const string Contacted = "Contacted";
    public const string Qualified = "Qualified";
    public const string Disqualified = "Disqualified";
    public const string Lost = "Lost";
    public const string Recycled = "Recycled";
    public const string Converted = "Converted";
}

/// <summary>Hành động vòng đời lead (workflow hệ thống CRM_LEAD_LIFECYCLE, AS-A-02).</summary>
public static class CrmLeadActions
{
    public const string Assign = "ASSIGN";
    public const string Reclaim = "RECLAIM";
    public const string LogContact = "LOG_CONTACT";
    public const string Qualify = "QUALIFY";
    public const string Disqualify = "DISQUALIFY";
    public const string MarkLost = "MARK_LOST";
    public const string Recycle = "RECYCLE";
    public const string Convert = "CONVERT";

    /// <summary>Hành động người dùng gọi qua POST /leads/{id}/actions.</summary>
    public static readonly IReadOnlySet<string> UserInvocable = new HashSet<string> { Qualify, Disqualify, MarkLost, Recycle };
}

// ------------------------------------------------------------------ Chương trình & kỳ

public class CrmProgramDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string CountryCode { get; set; } = string.Empty;
    public string ProgramType { get; set; } = string.Empty;
    public Guid OwningBusinessUnitId { get; set; }
    public string? OwningBusinessUnitName { get; set; }
    public Guid? DefaultPipelineId { get; set; }
    public bool RequiresIntake { get; set; }
    public int DisplayOrder { get; set; }
    public string Status { get; set; } = "Active";
    public int OpenIntakeCount { get; set; }
    public List<Guid> ProductIds { get; set; } = new();
    public string? RowVersion { get; set; }
}

public class SaveCrmProgramRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string CountryCode { get; set; } = string.Empty;
    public string ProgramType { get; set; } = string.Empty;
    public Guid OwningBusinessUnitId { get; set; }
    public bool RequiresIntake { get; set; } = true;
    public int DisplayOrder { get; set; }

    /// <summary>Active | Inactive.</summary>
    public string Status { get; set; } = "Active";

    public List<Guid> ProductIds { get; set; } = new();

    /// <summary>Base64, bắt buộc khi cập nhật.</summary>
    public string? RowVersion { get; set; }
}

public class CrmIntakeDto
{
    public Guid Id { get; set; }
    public Guid ProgramId { get; set; }
    public string ProgramCode { get; set; } = string.Empty;
    public Guid IntakeTermItemId { get; set; }
    public string? IntakeTermName { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public DateTime StartDate { get; set; }
    public DateTime? ApplicationDeadline { get; set; }
    public DateTime? DocumentDeadline { get; set; }
    public DateTime? VisaDeadline { get; set; }
    public int? Capacity { get; set; }

    /// <summary>Planned | Open | Closed | Archived.</summary>
    public string Status { get; set; } = "Planned";

    public string? RowVersion { get; set; }
}

public class SaveCrmIntakeRequest
{
    /// <summary>Mục của danh mục STUDENT_INTAKE_TERM.</summary>
    public Guid IntakeTermItemId { get; set; }

    /// <summary>Để trống khi tạo: hệ thống sinh &lt;ProgramCode&gt;_&lt;YYYY&gt;_&lt;MM&gt; theo StartDate.</summary>
    public string? Code { get; set; }

    public string Name { get; set; } = string.Empty;
    public DateTime StartDate { get; set; }
    public DateTime? ApplicationDeadline { get; set; }
    public DateTime? DocumentDeadline { get; set; }
    public DateTime? VisaDeadline { get; set; }
    public int? Capacity { get; set; }
    public string? RowVersion { get; set; }
}

public class ChangeCrmIntakeStatusRequest
{
    public string Status { get; set; } = string.Empty;
    public string? RowVersion { get; set; }
}

public interface ICrmProgramService
{
    Task<Result<IReadOnlyList<CrmProgramDto>>> ListProgramsAsync(string? status, Guid? businessUnitId, CancellationToken ct = default);
    Task<Result<CrmProgramDto>> GetProgramAsync(Guid id, CancellationToken ct = default);
    Task<Result<CrmProgramDto>> CreateProgramAsync(SaveCrmProgramRequest request, CancellationToken ct = default);
    Task<Result<CrmProgramDto>> UpdateProgramAsync(Guid id, SaveCrmProgramRequest request, CancellationToken ct = default);

    /// <param name="selectableOnly">true = chỉ kỳ Planned/Open (dùng khi chọn cho lead/cơ hội).</param>
    Task<Result<IReadOnlyList<CrmIntakeDto>>> ListIntakesAsync(Guid programId, bool selectableOnly, CancellationToken ct = default);
    Task<Result<CrmIntakeDto>> CreateIntakeAsync(Guid programId, SaveCrmIntakeRequest request, CancellationToken ct = default);
    Task<Result<CrmIntakeDto>> UpdateIntakeAsync(Guid intakeId, SaveCrmIntakeRequest request, CancellationToken ct = default);
    Task<Result<CrmIntakeDto>> ChangeIntakeStatusAsync(Guid intakeId, ChangeCrmIntakeStatusRequest request, CancellationToken ct = default);

    /// <summary>BR-CRM-017: đóng các kỳ Open/Planned đã qua ApplicationDeadline. Trả số kỳ đã đóng.</summary>
    Task<int> CloseExpiredIntakesAsync(DateOnly today, CancellationToken ct = default);
}

// ------------------------------------------------------------------ Lead

public class CrmLeadQuery
{
    public string? SearchTerm { get; set; }
    public string? Status { get; set; }
    public Guid? ProgramId { get; set; }
    public Guid? AssignedToUserId { get; set; }

    /// <summary>true = chỉ lead giao cho tôi.</summary>
    public bool Mine { get; set; }

    /// <summary>true = chỉ lead chưa có người phụ trách.</summary>
    public bool Unassigned { get; set; }

    public Guid? BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }

    // FEAT-26 / FEAT-34 (A4) — bộ lọc saved view
    /// <summary>Hot | Warm | Cold.</summary>
    public string? PriorityTier { get; set; }

    /// <summary>Lead thuộc chi nhánh mà người xem là thành viên nhóm quyền.</summary>
    public bool MyBranches { get; set; }
    public int? CreatedWithinDays { get; set; }

    /// <summary>Chỉ lead có liên kết nghi trùng chưa xử lý.</summary>
    public bool PossibleDuplicateOnly { get; set; }

    /// <summary>Chỉ lead đang mở (New / Assigned / Contacted / Qualified).</summary>
    public bool OpenOnly { get; set; }

    /// <summary>FEAT-15 (B2): Running | Breached — lead đang chờ phản hồi lần đầu.</summary>
    public string? SlaState { get; set; }

    /// <summary>Chỉ lead "Mới tương tác lại" (khách quay lại, chưa ghi nhật ký).</summary>
    public bool ReinteractedOnly { get; set; }

    /// <summary>CreatedAt | LastInteractedAt | FullName | LeadCode | SlaDeadline.</summary>
    public string? SortBy { get; set; }

    /// <summary>asc | desc.</summary>
    public string? SortOrder { get; set; }

    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class CrmLeadListItemDto
{
    public Guid Id { get; set; }
    public string LeadCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;

    /// <summary>Đã che theo BR-CRM-015 nếu người xem không phụ trách và không có quyền PII.</summary>
    public string? Phone { get; set; }
    public bool IsPhoneMasked { get; set; }

    /// <summary>Số lead nghi trùng còn liên kết (FEAT-34).</summary>
    public int PossibleDuplicateCount { get; set; }
    public string? Email { get; set; }
    public string Status { get; set; } = string.Empty;
    public string PriorityTier { get; set; } = "Warm";
    public Guid? ProgramId { get; set; }
    public string? ProgramCode { get; set; }
    public string? ProgramName { get; set; }
    public string? TargetProgram { get; set; }
    public Guid? AssignedToUserId { get; set; }
    public string? AssignedToName { get; set; }
    public Guid? ScopeBusinessUnitId { get; set; }
    public string? ScopeBusinessUnitName { get; set; }
    public Guid? ScopeBranchId { get; set; }
    public string? ScopeBranchName { get; set; }
    public int TouchpointCount { get; set; }
    public DateTime? LastInteractedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }

    // FEAT-15 (B2)
    public DateTime? AssignedAtUtc { get; set; }
    public DateTime? SlaDeadlineUtc { get; set; }
    public bool IsSlaBreached { get; set; }

    /// <summary>Running | Breached | null (không chạy SLA).</summary>
    public string? SlaState { get; set; }
    public DateTime? ReinteractedAtUtc { get; set; }
}

public class CrmLeadTouchpointDto
{
    public Guid Id { get; set; }
    public string? UtmSource { get; set; }
    public string? UtmMedium { get; set; }
    public string? UtmCampaign { get; set; }
    public string? LandingPageUrl { get; set; }
    public DateTime IngestedAtUtc { get; set; }
}

public class CrmConsultationLogDto
{
    public Guid Id { get; set; }
    public Guid LeadId { get; set; }
    public Guid CounselorUserId { get; set; }
    public string? CounselorName { get; set; }
    public string Channel { get; set; } = string.Empty;
    public string CallOutcome { get; set; } = string.Empty;
    public string Notes { get; set; } = string.Empty;
    public DateTime? FollowUpDateUtc { get; set; }
    public int? DurationSeconds { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class CrmLeadHistoryDto
{
    public string Action { get; set; } = string.Empty;
    public string FromState { get; set; } = string.Empty;
    public string ToState { get; set; } = string.Empty;
    public Guid ActorUserId { get; set; }
    public string? ActorName { get; set; }
    public string? Comments { get; set; }
    public DateTime OccurredAtUtc { get; set; }
}

public class CrmLeadAvailableActionDto
{
    public string Action { get; set; } = string.Empty;
    public string ToState { get; set; } = string.Empty;
    public bool RequiresComment { get; set; }
    public bool RequiresLostReason { get; set; }
}

public class CrmLeadCapabilitiesDto
{
    public bool CanEdit { get; set; }
    public bool CanAssign { get; set; }
    public bool CanLogConsultation { get; set; }
    public bool CanViewPii { get; set; }
}

public class CrmLeadDetailDto : CrmLeadListItemDto
{
    public string? PhoneE164 { get; set; }
    public string SubmitterRelation { get; set; } = "Self";
    public string ConsentSummary { get; set; } = "Unknown";
    public string? BrandCode { get; set; }
    public Guid? ScopeLegalEntityId { get; set; }
    public string? ScopeLegalEntityName { get; set; }
    public Guid? CampaignId { get; set; }
    public string? CampaignName { get; set; }
    public string? ReferralCode { get; set; }
    public DateTime? FirstContactedAtUtc { get; set; }
    public bool IsRecycled { get; set; }
    public Guid? OriginalLeadId { get; set; }
    public Guid? WfInstanceId { get; set; }
    public string? RowVersion { get; set; }

    public List<CrmLeadTouchpointDto> Touchpoints { get; set; } = new();
    public List<CrmConsultationLogDto> ConsultationLogs { get; set; } = new();
    public List<CrmLeadHistoryDto> History { get; set; } = new();
    public List<CrmLeadAvailableActionDto> AvailableActions { get; set; } = new();
    public CrmLeadCapabilitiesDto Capabilities { get; set; } = new();
}

public class CreateCrmLeadRequest
{
    public string FullName { get; set; } = string.Empty;
    public string PhoneNumber { get; set; } = string.Empty;
    public string? Email { get; set; }

    /// <summary>Self | Parent | Other.</summary>
    public string SubmitterRelation { get; set; } = "Self";

    public Guid? ProgramId { get; set; }
    public string? TargetProgram { get; set; }
    public Guid LegalEntityId { get; set; }
    public Guid BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? CampaignId { get; set; }
    public string? ReferralCode { get; set; }
    public string? BrandCode { get; set; }

    /// <summary>Hot | Warm | Cold.</summary>
    public string PriorityTier { get; set; } = "Warm";

    /// <summary>Null = giao cho người tạo (trừ khi LeaveUnassigned).</summary>
    public Guid? AssignToUserId { get; set; }
    public bool LeaveUnassigned { get; set; }

    /// <summary>
    /// Lý do vẫn tạo khi quy tắc trùng chặn (FEAT-34). Chỉ có hiệu lực với người có quyền vượt của quy tắc
    /// (mặc định crm.duplicate.override); ghi Party_DuplicateDecisions (OverrideBlock).
    /// </summary>
    public string? DuplicateOverrideReason { get; set; }

    // ---- FEAT-23 / FEAT-22 (A5) ----

    /// <summary>Họ tên học sinh khi người để lại thông tin là phụ huynh / người khác (để trống được, bắt buộc trước Won).</summary>
    public string? StudentName { get; set; }
    public DateTime? StudentDateOfBirth { get; set; }

    /// <summary>Phụ huynh để lại thông tin là: Father | Mother | Guardian.</summary>
    public string? SubmitterParentRelation { get; set; }

    /// <summary>Khối consents[] (§6.7): gắn với người liên hệ chính. Không gửi → trạng thái Unknown (không phải đồng ý).</summary>
    public List<ShdOneErp.Application.Modules.Privacy.ConsentEventInput> Consents { get; set; } = new();
}

public class IngestCrmLeadRequest
{
    public string FullName { get; set; } = string.Empty;
    public string PhoneNumber { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string SubmitterRelation { get; set; } = "Self";

    /// <summary>Mã chương trình (Crm_Programs.Code), ví dụ KR_D41.</summary>
    public string? ProgramCode { get; set; }

    /// <summary>Chuỗi thô từ form, lưu vào TargetProgram.</summary>
    public string? ProgramOfInterest { get; set; }

    public Guid BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }
    public string? CampaignCode { get; set; }
    public string? ReferralCode { get; set; }
    public string? BrandCode { get; set; }
    public string? UtmSource { get; set; }
    public string? UtmMedium { get; set; }
    public string? UtmCampaign { get; set; }
    public string? UtmContent { get; set; }
    public string? LandingPageUrl { get; set; }

    // ---- FEAT-23 / FEAT-22 (A5) ----

    /// <summary>Họ tên học sinh khi người để lại thông tin là phụ huynh / người khác (để trống được, bắt buộc trước Won).</summary>
    public string? StudentName { get; set; }
    public DateTime? StudentDateOfBirth { get; set; }

    /// <summary>Phụ huynh để lại thông tin là: Father | Mother | Guardian.</summary>
    public string? SubmitterParentRelation { get; set; }

    /// <summary>Khối consents[] (§6.7): gắn với người liên hệ chính. Không gửi → trạng thái Unknown (không phải đồng ý).</summary>
    public List<ShdOneErp.Application.Modules.Privacy.ConsentEventInput> Consents { get; set; } = new();
}

public class IngestCrmLeadResult
{
    public Guid LeadId { get; set; }
    public string LeadCode { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public bool IsDuplicate { get; set; }
    public bool IsRecycled { get; set; }
    public Guid? AssignedToUserId { get; set; }

    /// <summary>Tạo lead mới nhưng khớp quy tắc cảnh báo trùng trong cùng khối (đã liên kết PossibleDuplicate).</summary>
    public bool IsPossibleDuplicate { get; set; }

    /// <summary>Đã liên kết với lead cùng người ở khối khác (AS-A-11).</summary>
    public bool LinkedOtherBusinessUnit { get; set; }
}

public class UpdateCrmLeadRequest
{
    public string FullName { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string SubmitterRelation { get; set; } = "Self";
    public Guid? ProgramId { get; set; }
    public string? TargetProgram { get; set; }
    public string PriorityTier { get; set; } = "Warm";
    public Guid? BranchId { get; set; }
    public string? BrandCode { get; set; }
    public string? RowVersion { get; set; }
}

public class AssignCrmLeadRequest
{
    public Guid AssignToUserId { get; set; }
    public string? Reason { get; set; }
    public string? RowVersion { get; set; }
}

public class CrmLeadActionRequest
{
    /// <summary>QUALIFY | DISQUALIFY | MARK_LOST | RECYCLE.</summary>
    public string Action { get; set; } = string.Empty;
    public string? Comment { get; set; }
    public Guid? LostReasonId { get; set; }
    public string? RowVersion { get; set; }
}

public class CreateConsultationLogRequest
{
    /// <summary>PhoneCall | Zalo | Meeting | Zoom | OfficeVisit.</summary>
    public string Channel { get; set; } = "PhoneCall";

    /// <summary>Connected_Interested | Connected_Busy | Connected_NotInterested | WrongNumber | NoAnswer.</summary>
    public string CallOutcome { get; set; } = string.Empty;

    public string Notes { get; set; } = string.Empty;
    public DateTime? FollowUpDateUtc { get; set; }
    public int? DurationSeconds { get; set; }
}

public class CrmAssignableUserDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? Email { get; set; }
}

public class CrmLostReasonDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string ReasonText { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
}

public interface ICrmLeadReadService
{
    Task<PagedResult<CrmLeadListItemDto>> GetPagedAsync(CrmLeadQuery query, CancellationToken ct = default);

    /// <summary>Null nếu không tồn tại hoặc ngoài phạm vi xem.</summary>
    Task<CrmLeadDetailDto?> GetByIdAsync(Guid id, CancellationToken ct = default);

    Task<IReadOnlyList<CrmAssignableUserDto>> GetAssignableUsersAsync(Guid businessUnitId, Guid? branchId, CancellationToken ct = default);
    Task<IReadOnlyList<CrmLostReasonDto>> GetLostReasonsAsync(CancellationToken ct = default);
}

public interface ICrmLeadService
{
    Task<Result<CrmLeadDetailDto>> CreateAsync(CreateCrmLeadRequest request, CancellationToken ct = default);
    Task<Result<IngestCrmLeadResult>> IngestAsync(IngestCrmLeadRequest request, CancellationToken ct = default);
    Task<Result<CrmLeadDetailDto>> UpdateAsync(Guid id, UpdateCrmLeadRequest request, CancellationToken ct = default);
    Task<Result<CrmLeadDetailDto>> AssignAsync(Guid id, AssignCrmLeadRequest request, CancellationToken ct = default);
    Task<Result<CrmLeadDetailDto>> ExecuteActionAsync(Guid id, CrmLeadActionRequest request, CancellationToken ct = default);
    Task<Result<CrmConsultationLogDto>> AddConsultationLogAsync(Guid leadId, CreateConsultationLogRequest request, CancellationToken ct = default);

    /// <summary>Bổ sung khả năng thao tác, hành động khả dụng, che PII cho chi tiết đọc từ SP.</summary>
    Task<CrmLeadDetailDto> DecorateAsync(CrmLeadDetailDto detail, CancellationToken ct = default);

    /// <summary>Che số điện thoại các dòng danh sách theo BR-CRM-015.</summary>
    Task MaskListAsync(IEnumerable<CrmLeadListItemDto> rows, CancellationToken ct = default);
}
