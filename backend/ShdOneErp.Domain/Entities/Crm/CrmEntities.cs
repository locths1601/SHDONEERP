using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Crm;

// CRM Phase A — Sprint A1. Bảng: migration 0014 (Crm_Leads, Crm_LeadTouchpoints, Crm_ConsultationLogs),
// 0071 (Crm_Programs, Crm_ProgramProducts, Crm_Intakes), 0079 (cột workflow lead).

public class CrmProgram : BaseEntity
{
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string CountryCode { get; private set; } = string.Empty;
    public string ProgramType { get; private set; } = string.Empty;
    public Guid OwningBusinessUnitId { get; private set; }
    public Guid? DefaultPipelineId { get; private set; }
    public bool RequiresIntake { get; private set; } = true;
    public int DisplayOrder { get; private set; }
    public string Status { get; private set; } = "Active";
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public ICollection<CrmProgramProduct> Products { get; private set; } = new List<CrmProgramProduct>();

    private CrmProgram() { }

    public CrmProgram(string code, string name, string countryCode, string programType, Guid owningBusinessUnitId,
        bool requiresIntake, int displayOrder, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("INVALID_PROGRAM_CODE", "Mã chương trình không được để trống.");
        Code = code.Trim().ToUpperInvariant();
        CreatedByUserId = actorUserId;
        Update(name, countryCode, programType, owningBusinessUnitId, requiresIntake, displayOrder, "Active", actorUserId);
    }

    public void Update(string name, string countryCode, string programType, Guid owningBusinessUnitId,
        bool requiresIntake, int displayOrder, string status, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_PROGRAM_NAME", "Tên chương trình không được để trống.");
        if (status is not ("Active" or "Inactive"))
            throw new BusinessRuleViolationException("INVALID_PROGRAM_STATUS", "Trạng thái chương trình phải là Active hoặc Inactive.");

        Name = name.Trim();
        CountryCode = countryCode.Trim().ToUpperInvariant();
        ProgramType = programType.Trim();
        OwningBusinessUnitId = owningBusinessUnitId;
        RequiresIntake = requiresIntake;
        DisplayOrder = displayOrder;
        Status = status;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

public class CrmProgramProduct
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid ProgramId { get; private set; }
    public Guid ProductId { get; private set; }
    public bool IsDefault { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private CrmProgramProduct() { }

    public CrmProgramProduct(Guid programId, Guid productId, bool isDefault = false)
    {
        ProgramId = programId;
        ProductId = productId;
        IsDefault = isDefault;
    }
}

public class CrmIntake : BaseEntity
{
    public static class Statuses
    {
        public const string Planned = "Planned";
        public const string Open = "Open";
        public const string Closed = "Closed";
        public const string Archived = "Archived";

        public static readonly IReadOnlyList<string> All = new[] { Planned, Open, Closed, Archived };
        public static readonly IReadOnlyList<string> Selectable = new[] { Planned, Open };
    }

    public Guid ProgramId { get; private set; }
    public Guid IntakeTermItemId { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public DateTime StartDate { get; private set; }
    public DateTime? ApplicationDeadline { get; private set; }
    public DateTime? DocumentDeadline { get; private set; }
    public DateTime? VisaDeadline { get; private set; }
    public int? Capacity { get; private set; }
    public string Status { get; private set; } = Statuses.Planned;
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private CrmIntake() { }

    public CrmIntake(Guid programId, Guid intakeTermItemId, string code, string name, DateTime startDate,
        DateTime? applicationDeadline, DateTime? documentDeadline, DateTime? visaDeadline, int? capacity, Guid? actorUserId)
    {
        ProgramId = programId;
        Code = code.Trim().ToUpperInvariant();
        CreatedByUserId = actorUserId;
        Update(intakeTermItemId, name, startDate, applicationDeadline, documentDeadline, visaDeadline, capacity, actorUserId);
    }

    public void Update(Guid intakeTermItemId, string name, DateTime startDate, DateTime? applicationDeadline,
        DateTime? documentDeadline, DateTime? visaDeadline, int? capacity, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_INTAKE_NAME", "Tên kỳ nhập học không được để trống.");
        if (applicationDeadline.HasValue && applicationDeadline.Value.Date > startDate.Date)
            throw new BusinessRuleViolationException("INVALID_INTAKE_DEADLINE", "Hạn nộp đơn phải trước hoặc bằng ngày khai giảng.");
        if (capacity is <= 0)
            throw new BusinessRuleViolationException("INVALID_INTAKE_CAPACITY", "Chỉ tiêu phải lớn hơn 0.");

        IntakeTermItemId = intakeTermItemId;
        Name = name.Trim();
        StartDate = startDate.Date;
        ApplicationDeadline = applicationDeadline?.Date;
        DocumentDeadline = documentDeadline?.Date;
        VisaDeadline = visaDeadline?.Date;
        Capacity = capacity;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    /// <summary>Planned → Open → Closed → Archived; cho mở lại Closed → Open (gia hạn tuyển).</summary>
    public void ChangeStatus(string status, Guid? actorUserId)
    {
        var allowed = (Status, status) switch
        {
            (Statuses.Planned, Statuses.Open) => true,
            (Statuses.Planned, Statuses.Archived) => true,
            (Statuses.Open, Statuses.Closed) => true,
            (Statuses.Closed, Statuses.Open) => true,
            (Statuses.Closed, Statuses.Archived) => true,
            _ => false
        };
        if (!allowed)
            throw new BusinessRuleViolationException("INVALID_INTAKE_STATUS_TRANSITION",
                $"Không thể chuyển kỳ nhập học từ '{Status}' sang '{status}'.");

        Status = status;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

public class CrmLead : BaseEntity
{
    public string LeadCode { get; private set; } = string.Empty;
    public string FullName { get; private set; } = string.Empty;
    public string PhoneNumber { get; private set; } = string.Empty;
    public string? PhoneE164 { get; private set; }
    public string? Email { get; private set; }
    public string? TargetProgram { get; private set; }
    public string? TargetCountry { get; private set; }
    public Guid? ProgramId { get; private set; }
    public string PriorityTier { get; private set; } = "Warm";
    public int LeadScore { get; private set; }
    public string Status { get; private set; } = "New";
    public Guid? CampaignId { get; private set; }
    public Guid? ReferralPartyId { get; private set; }
    public string? ReferralCode { get; private set; }
    public Guid ScopeLegalEntityId { get; private set; }
    public Guid ScopeBusinessUnitId { get; private set; }
    public Guid? ScopeBranchId { get; private set; }
    public Guid? AssignedToUserId { get; private set; }
    public DateTime? AssignedAtUtc { get; private set; }
    public DateTime? SlaDeadlineUtc { get; private set; }
    public bool IsSlaBreached { get; private set; }
    public DateTime? FirstContactedAtUtc { get; private set; }
    public DateTime? LastInteractedAtUtc { get; private set; }
    public int TouchpointCount { get; private set; } = 1;
    public bool IsRecycled { get; private set; }
    public Guid? OriginalLeadId { get; private set; }
    public string SubmitterRelation { get; private set; } = "Self";
    public string ConsentSummary { get; private set; } = "Unknown";
    public Guid? MergedIntoLeadId { get; private set; }
    public string? BrandCode { get; private set; }
    public Guid? WfInstanceId { get; private set; }

    /// <summary>Phase B (FEAT-15): chính sách SLA áp cho lần giao hiện tại.</summary>
    public Guid? SlaPolicyId { get; private set; }

    /// <summary>Phase B: khách tương tác lại (ingest trùng / tin đến) — huy hiệu "Mới tương tác lại" tới khi người phụ trách ghi nhật ký.</summary>
    public DateTime? ReinteractedAtUtc { get; private set; }
    public Guid? LostReasonId { get; private set; }
    public string? LostNotes { get; private set; }
    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private CrmLead() { }

    public CrmLead(
        string leadCode, string fullName, string phoneNumber, string phoneE164, string? email,
        Guid legalEntityId, Guid businessUnitId, Guid? branchId, string submitterRelation,
        Guid? programId, string? targetProgram, Guid? campaignId, string? referralCode, string? brandCode,
        string priorityTier, Guid? actorUserId, Guid? originalLeadId = null)
    {
        LeadCode = leadCode;
        PhoneNumber = phoneNumber.Trim();
        PhoneE164 = phoneE164;
        ScopeLegalEntityId = legalEntityId;
        ScopeBusinessUnitId = businessUnitId;
        CampaignId = campaignId;
        ReferralCode = string.IsNullOrWhiteSpace(referralCode) ? null : referralCode.Trim();
        OriginalLeadId = originalLeadId;
        IsRecycled = originalLeadId.HasValue;
        CreatedByUserId = actorUserId;
        LastInteractedAtUtc = DateTime.UtcNow;
        Status = "New";
        UpdateProfile(fullName, email, submitterRelation, programId, targetProgram, priorityTier, branchId, brandCode, actorUserId);
    }

    public void UpdateProfile(string fullName, string? email, string submitterRelation, Guid? programId, string? targetProgram,
        string priorityTier, Guid? branchId, string? brandCode, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(fullName))
            throw new BusinessRuleViolationException("INVALID_LEAD_NAME", "Họ tên không được để trống.");
        if (submitterRelation is not ("Self" or "Parent" or "Other"))
            throw new BusinessRuleViolationException("INVALID_SUBMITTER_RELATION", "Người liên hệ phải là Self, Parent hoặc Other.");
        if (priorityTier is not ("Hot" or "Warm" or "Cold"))
            throw new BusinessRuleViolationException("INVALID_PRIORITY_TIER", "Mức ưu tiên phải là Hot, Warm hoặc Cold.");

        FullName = fullName.Trim();
        Email = string.IsNullOrWhiteSpace(email) ? null : email.Trim().ToLowerInvariant();
        SubmitterRelation = submitterRelation;
        ProgramId = programId;
        TargetProgram = string.IsNullOrWhiteSpace(targetProgram) ? null : targetProgram.Trim();
        PriorityTier = priorityTier;
        ScopeBranchId = branchId;
        BrandCode = string.IsNullOrWhiteSpace(brandCode) ? null : brandCode.Trim().ToUpperInvariant();
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void AttachWorkflow(Guid wfInstanceId) => WfInstanceId = wfInstanceId;

    /// <summary>Bản chiếu trạng thái từ Wf_Instances.CurrentState (cập nhật cùng transaction).</summary>
    public void ApplyStatus(string status, Guid? actorUserId)
    {
        Status = status;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void AssignTo(Guid userId, Guid? actorUserId)
    {
        AssignedToUserId = userId;
        AssignedAtUtc = DateTime.UtcNow;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    /// <summary>FEAT-15: đặt hạn SLA phản hồi cho lần giao hiện tại.</summary>
    public void SetSla(DateTime deadlineUtc, Guid? policyId)
    {
        SlaDeadlineUtc = deadlineUtc;
        SlaPolicyId = policyId;
        IsSlaBreached = false;
        MarkUpdated();
    }

    public void MarkSlaBreached()
    {
        IsSlaBreached = true;
        MarkUpdated();
    }

    /// <summary>Thu hồi (BR-CRM-006): bỏ người phụ trách và SLA; trạng thái do workflow RECLAIM đặt.</summary>
    public void ReleaseAssignment(Guid? actorUserId)
    {
        AssignedToUserId = null;
        AssignedAtUtc = null;
        SlaDeadlineUtc = null;
        SlaPolicyId = null;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void MarkReinteracted(DateTime atUtc)
    {
        ReinteractedAtUtc = atUtc;
        MarkUpdated();
    }

    public void RecordContact(DateTime atUtc)
    {
        ReinteractedAtUtc = null;
        FirstContactedAtUtc ??= atUtc;
        LastInteractedAtUtc = atUtc;
        MarkUpdated();
    }

    public void RecordRepeatTouch(DateTime atUtc)
    {
        TouchpointCount += 1;
        LastInteractedAtUtc = atUtc;
        MarkUpdated();
    }

    /// <summary>Bản chiếu tóm tắt đồng ý (FEAT-22), cập nhật cùng transaction với sự kiện đồng ý.</summary>
    public void SetConsentSummary(string summary)
    {
        if (summary is not ("Granted" or "Partial" or "Unknown" or "Withdrawn"))
            throw new BusinessRuleViolationException("CRM_INVALID_CONSENT_SUMMARY", "Tóm tắt đồng ý không hợp lệ.");
        if (ConsentSummary == summary) return;
        ConsentSummary = summary;
        MarkUpdated();
    }

    public void SetLostReason(Guid? lostReasonId, string? notes)
    {
        LostReasonId = lostReasonId;
        LostNotes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        MarkUpdated();
    }

    /// <summary>Hợp nhất (FEAT-34): đổi số điện thoại giữ lại theo lựa chọn của người hợp nhất.</summary>
    public void ChangePhone(string phoneNumber, string phoneE164, Guid? actorUserId)
    {
        PhoneNumber = phoneNumber.Trim();
        PhoneE164 = phoneE164;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    /// <summary>Hợp nhất: cộng dồn touchpoint và lấy mốc tương tác mới nhất của các lead bị hợp nhất.</summary>
    public void AbsorbActivity(int touchpointCount, DateTime? lastInteractedAtUtc, DateTime? firstContactedAtUtc)
    {
        TouchpointCount += Math.Max(0, touchpointCount);
        if (lastInteractedAtUtc is { } last && (LastInteractedAtUtc is null || last > LastInteractedAtUtc))
            LastInteractedAtUtc = last;
        if (firstContactedAtUtc is { } first && (FirstContactedAtUtc is null || first < FirstContactedAtUtc))
            FirstContactedAtUtc = first;
        MarkUpdated();
    }

    /// <summary>Lead bị hợp nhất: trỏ về lead giữ lại và xóa mềm (không còn trong danh sách / tìm trùng).</summary>
    public void MarkMergedInto(Guid survivorLeadId, Guid? actorUserId)
    {
        if (survivorLeadId == Id)
            throw new BusinessRuleViolationException("CRM_MERGE_SELF", "Không thể hợp nhất lead vào chính nó.");
        if (MergedIntoLeadId is not null)
            throw new BusinessRuleViolationException("CRM_MERGE_ALREADY_MERGED", $"Lead {LeadCode} đã được hợp nhất trước đó.");
        MergedIntoLeadId = survivorLeadId;
        IsDeleted = true;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

/// <summary>
/// Người trong gia đình của lead (FEAT-23, Crm_LeadParticipants). Cơ hội dùng participant của lead gốc.
/// Quy tắc nhóm (BR-CRM-031: đúng 1 học sinh, đúng 1 liên hệ chính, tối đa 1 Father / 1 Mother) kiểm ở CrmHouseholdRules.
/// </summary>
public class CrmLeadParticipant : BaseEntity
{
    public static class Relations
    {
        public const string Self = "Self";
        public const string Father = "Father";
        public const string Mother = "Mother";
        public const string Guardian = "Guardian";
        public const string Sibling = "Sibling";
        public const string Relative = "Relative";
        public const string Other = "Other";

        public static readonly IReadOnlyList<string> All = new[] { Self, Father, Mother, Guardian, Sibling, Relative, Other };

        /// <summary>Quan hệ được tính là "phụ huynh" cho điều kiện RequiredParticipant Parent.</summary>
        public static bool IsParent(string relation) => relation is Father or Mother or Guardian;
    }

    public Guid LeadId { get; private set; }
    public string? FullName { get; private set; }
    public string? PhoneNumber { get; private set; }
    public string? PhoneE164 { get; private set; }
    public string? Email { get; private set; }
    public string? ZaloPhoneE164 { get; private set; }
    public DateTime? DateOfBirth { get; private set; }

    /// <summary>CCCD / hộ chiếu — dùng cho quy tắc trùng CRM_CONVERT_ID khi tạo hồ sơ Party (AS-A-33).</summary>
    public string? IdNumber { get; private set; }
    public string RelationToStudent { get; private set; } = Relations.Self;
    public bool IsStudent { get; private set; }
    public bool IsPrimaryContact { get; private set; }
    public bool IsDecisionMaker { get; private set; }
    public bool IsPayer { get; private set; }
    public bool IsLegalGuardian { get; private set; }
    public Guid? PartyId { get; private set; }
    public int DisplayOrder { get; private set; }
    public bool IsDeleted { get; private set; }

    /// <summary>Hợp nhất lead: participant trùng số điện thoại được gộp vào participant của lead giữ lại.</summary>
    public Guid? MergedIntoParticipantId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private CrmLeadParticipant() { }

    public CrmLeadParticipant(Guid leadId, CrmParticipantData data, int displayOrder, Guid? actorUserId)
    {
        LeadId = leadId;
        DisplayOrder = displayOrder;
        CreatedByUserId = actorUserId;
        Update(data, actorUserId);
    }

    public void Update(CrmParticipantData d, Guid? actorUserId)
    {
        if (!Relations.All.Contains(d.RelationToStudent))
            throw new BusinessRuleViolationException("CRM_INVALID_RELATION", $"Quan hệ phải là: {string.Join(", ", Relations.All)}.");
        if (d.IsStudent && d.RelationToStudent != Relations.Self)
            throw new BusinessRuleViolationException("CRM_INVALID_RELATION", "Học sinh phải có quan hệ Self.");
        if (!d.IsStudent && d.RelationToStudent == Relations.Self)
            throw new BusinessRuleViolationException("CRM_INVALID_RELATION", "Chỉ học sinh mới có quan hệ Self.");
        if (!d.IsStudent && string.IsNullOrWhiteSpace(d.FullName))
            throw new BusinessRuleViolationException("CRM_PARTICIPANT_NAME_REQUIRED", "Nhập họ tên người trong gia đình.");
        if (d.IsPrimaryContact && string.IsNullOrWhiteSpace(d.PhoneE164))
            throw new BusinessRuleViolationException("CRM_PARTICIPANT_PHONE_REQUIRED", "Người liên hệ chính phải có số điện thoại.");
        if (d.DateOfBirth is { } dob && dob.Date > DateTime.UtcNow.Date)
            throw new BusinessRuleViolationException("CRM_INVALID_DOB", "Ngày sinh không được ở tương lai.");

        FullName = Clean(d.FullName, 200);
        PhoneNumber = Clean(d.PhoneNumber, 30);
        PhoneE164 = Clean(d.PhoneE164, 20);
        Email = Clean(d.Email, 200)?.ToLowerInvariant();
        ZaloPhoneE164 = Clean(d.ZaloPhoneE164, 20);
        DateOfBirth = d.DateOfBirth?.Date;
        IdNumber = Clean(d.IdNumber, 30);
        RelationToStudent = d.RelationToStudent;
        IsStudent = d.IsStudent;
        IsPrimaryContact = d.IsPrimaryContact;
        IsDecisionMaker = d.IsDecisionMaker;
        IsPayer = d.IsPayer;
        IsLegalGuardian = d.IsLegalGuardian;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void SetPrimaryContact(bool value)
    {
        if (value && string.IsNullOrWhiteSpace(PhoneE164))
            throw new BusinessRuleViolationException("CRM_PARTICIPANT_PHONE_REQUIRED", "Người liên hệ chính phải có số điện thoại.");
        IsPrimaryContact = value;
        MarkUpdated();
    }

    /// <summary>Đồng bộ từ hồ sơ lead (người để lại thông tin = liên hệ chính).</summary>
    public void SyncContact(string fullName, string? email, string? phoneNumber, string? phoneE164)
    {
        FullName = Clean(fullName, 200);
        Email = Clean(email, 200)?.ToLowerInvariant();
        if (!string.IsNullOrWhiteSpace(phoneE164))
        {
            PhoneNumber = Clean(phoneNumber, 30);
            PhoneE164 = phoneE164;
        }
        MarkUpdated();
    }

    public void LinkParty(Guid partyId, Guid? actorUserId)
    {
        PartyId = partyId;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void MoveToLead(Guid survivorLeadId, int displayOrder)
    {
        LeadId = survivorLeadId;
        DisplayOrder = displayOrder;
        MarkUpdated();
    }

    /// <summary>Gỡ khỏi gia đình (xóa mềm) — giữ bản ghi vì sự kiện đồng ý tham chiếu participant.</summary>
    public void Remove(Guid? actorUserId, Guid? mergedIntoParticipantId = null)
    {
        IsDeleted = true;
        IsPrimaryContact = false;
        MergedIntoParticipantId = mergedIntoParticipantId;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public string? DisplayName => string.IsNullOrWhiteSpace(FullName) ? null : FullName;

    private static string? Clean(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var v = value.Trim();
        return v.Length > max ? v[..max] : v;
    }
}

public sealed record CrmParticipantData(
    string? FullName,
    string? PhoneNumber,
    string? PhoneE164,
    string? Email,
    string? ZaloPhoneE164,
    DateTime? DateOfBirth,
    string? IdNumber,
    string RelationToStudent,
    bool IsStudent,
    bool IsPrimaryContact,
    bool IsDecisionMaker,
    bool IsPayer,
    bool IsLegalGuardian);

/// <summary>Nhật ký hợp nhất lead (FEAT-34) — chỉ ghi thêm.</summary>
public class CrmLeadMerge
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid SurvivorLeadId { get; private set; }
    public Guid MergedLeadId { get; private set; }
    public string FieldChoicesJson { get; private set; } = "{}";
    public string MovedCountsJson { get; private set; } = "{}";
    public string Reason { get; private set; } = string.Empty;
    public Guid? ActorUserId { get; private set; }
    public DateTime MergedAtUtc { get; private set; } = DateTime.UtcNow;

    private CrmLeadMerge() { }

    public CrmLeadMerge(Guid survivorLeadId, Guid mergedLeadId, string fieldChoicesJson, string movedCountsJson, string reason, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(reason))
            throw new BusinessRuleViolationException("CRM_MERGE_REASON_REQUIRED", "Nhập lý do hợp nhất.");
        SurvivorLeadId = survivorLeadId;
        MergedLeadId = mergedLeadId;
        FieldChoicesJson = fieldChoicesJson;
        MovedCountsJson = movedCountsJson;
        Reason = reason.Trim();
        ActorUserId = actorUserId;
    }
}

/// <summary>Liên kết hai lead (FEAT-34): cùng người ở khối khác (AS-A-11) hoặc nghi trùng trong cùng khối.</summary>
public class CrmLeadLink
{
    public static class LinkTypes
    {
        public const string SamePersonOtherBu = "SamePersonOtherBU";
        public const string PossibleDuplicate = "PossibleDuplicate";
        public const string Sibling = "Sibling";
    }

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid LeadId { get; private set; }
    public Guid LinkedLeadId { get; private set; }
    public string LinkType { get; private set; } = LinkTypes.SamePersonOtherBu;

    /// <summary>"System" hoặc Id người dùng.</summary>
    public string CreatedBy { get; private set; } = "System";
    public string? RuleCodes { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private CrmLeadLink() { }

    public CrmLeadLink(Guid leadId, Guid linkedLeadId, string linkType, string createdBy, IEnumerable<string>? ruleCodes = null)
    {
        if (leadId == linkedLeadId)
            throw new BusinessRuleViolationException("CRM_LINK_SELF", "Không liên kết lead với chính nó.");
        LeadId = leadId;
        LinkedLeadId = linkedLeadId;
        LinkType = linkType;
        CreatedBy = createdBy;
        var codes = string.Join(",", ruleCodes ?? Array.Empty<string>());
        RuleCodes = string.IsNullOrEmpty(codes) ? null : codes;
    }

    /// <summary>Chuyển liên kết khi lead bị hợp nhất.</summary>
    public void Repoint(Guid fromLeadId, Guid toLeadId)
    {
        if (LeadId == fromLeadId) LeadId = toLeadId;
        if (LinkedLeadId == fromLeadId) LinkedLeadId = toLeadId;
    }
}

public class CrmLeadTouchpoint
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid LeadId { get; private set; }

    /// <summary>Hợp nhất lead (FEAT-34): chuyển bản ghi sang lead giữ lại.</summary>
    public void MoveToLead(Guid survivorLeadId) => LeadId = survivorLeadId;

    public string? UtmSource { get; private set; }
    public string? UtmMedium { get; private set; }
    public string? UtmCampaign { get; private set; }
    public string? UtmContent { get; private set; }
    public string? LandingPageUrl { get; private set; }
    public string? FormPayloadJson { get; private set; }
    public DateTime IngestedAtUtc { get; private set; } = DateTime.UtcNow;
    public bool IsDeleted { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public Guid? CreatedByUserId { get; private set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private CrmLeadTouchpoint() { }

    public CrmLeadTouchpoint(Guid leadId, string? utmSource, string? utmMedium, string? utmCampaign, string? utmContent,
        string? landingPageUrl, string? formPayloadJson, Guid? actorUserId)
    {
        LeadId = leadId;
        UtmSource = Trim(utmSource, 100);
        UtmMedium = Trim(utmMedium, 100);
        UtmCampaign = Trim(utmCampaign, 100);
        UtmContent = Trim(utmContent, 100);
        LandingPageUrl = Trim(landingPageUrl, 500);
        FormPayloadJson = formPayloadJson;
        CreatedByUserId = actorUserId;
    }

    private static string? Trim(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var v = value.Trim();
        return v.Length > max ? v[..max] : v;
    }
}

public class CrmConsultationLog : BaseEntity
{
    public static readonly IReadOnlyList<string> Channels = new[] { "PhoneCall", "Zalo", "Meeting", "Zoom", "OfficeVisit" };
    public static readonly IReadOnlyList<string> Outcomes = new[]
    {
        "Connected_Interested", "Connected_Busy", "Connected_NotInterested", "WrongNumber", "NoAnswer"
    };

    /// <summary>FEAT-27 (B6): ghi chú nội bộ / hẹn gọi lại — không phải liên hệ với khách, không dừng SLA, không đổi trạng thái lead.</summary>
    public const string NoteChannel = "Note";
    public const string NoteOutcome = "Note";

    public Guid LeadId { get; private set; }

    /// <summary>Hợp nhất lead (FEAT-34): chuyển bản ghi sang lead giữ lại.</summary>
    public void MoveToLead(Guid survivorLeadId) => LeadId = survivorLeadId;

    public Guid? OpportunityId { get; private set; }
    public Guid CounselorUserId { get; private set; }
    public string Channel { get; private set; } = "PhoneCall";
    public string CallOutcome { get; private set; } = string.Empty;
    public string Notes { get; private set; } = string.Empty;
    public DateTime? FollowUpDateUtc { get; private set; }
    public int? DurationSeconds { get; private set; }
    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }

    private CrmConsultationLog() { }

    public CrmConsultationLog(Guid leadId, Guid counselorUserId, string channel, string callOutcome, string notes,
        DateTime? followUpDateUtc, int? durationSeconds)
    {
        var isNote = channel == NoteChannel;
        if (!isNote && !Channels.Contains(channel))
            throw new BusinessRuleViolationException("INVALID_CHANNEL", $"Kênh phải là: {string.Join(", ", Channels)}, hoặc Note (ghi chú).");
        if (isNote) callOutcome = NoteOutcome;
        else if (!Outcomes.Contains(callOutcome))
            throw new BusinessRuleViolationException("INVALID_OUTCOME", $"Kết quả phải là: {string.Join(", ", Outcomes)}.");
        if (string.IsNullOrWhiteSpace(notes))
            throw new BusinessRuleViolationException("INVALID_NOTES", "Nội dung trao đổi không được để trống.");
        if (durationSeconds is < 0)
            throw new BusinessRuleViolationException("INVALID_DURATION", "Thời lượng không hợp lệ.");

        LeadId = leadId;
        CounselorUserId = counselorUserId;
        Channel = channel;
        CallOutcome = callOutcome;
        Notes = notes.Trim();
        FollowUpDateUtc = followUpDateUtc;
        DurationSeconds = durationSeconds;
        CreatedByUserId = counselorUserId;
    }

    /// <summary>Kết quả có nghĩa là đã nói chuyện được với khách (điều kiện LOG_CONTACT).</summary>
    public bool IsConnected => !IsNote && (CallOutcome.StartsWith("Connected", StringComparison.Ordinal) || Channel is "Meeting" or "OfficeVisit" or "Zoom");

    public bool IsNote => Channel == NoteChannel;
}

/// <summary>Danh mục lý do thất bại (Crm_LostReasons, migration 0014/0071). Chỉ đọc ở A1.</summary>
public class CrmLostReason
{
    public Guid Id { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public string Category { get; private set; } = string.Empty;
    public string ReasonText { get; private set; } = string.Empty;
    public bool IsActive { get; private set; }
    public int OrderIndex { get; private set; }
    public bool IsDeleted { get; private set; }
    public Guid? PipelineId { get; private set; }

    private CrmLostReason() { }

    public CrmLostReason(string code, string category, string reasonText, int orderIndex = 0)
    {
        Id = Guid.NewGuid();
        Code = code;
        Category = category;
        ReasonText = reasonText;
        OrderIndex = orderIndex;
        IsActive = true;
    }
}

/// <summary>Chiến dịch marketing (Crm_Campaigns, migration 0014). Chỉ đọc ở A1 để tra theo mã khi nhập lead.</summary>
public class CrmCampaign
{
    public Guid Id { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string Status { get; private set; } = "Active";
    public bool IsDeleted { get; private set; }

    private CrmCampaign() { }

    public CrmCampaign(string code, string name)
    {
        Id = Guid.NewGuid();
        Code = code;
        Name = name;
    }
}
