using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Crm;

// CRM Phase A — Sprint A2. Bảng tạo ở migration 20261127_0071.

public class CrmPipeline : BaseEntity
{
    public static class Statuses
    {
        public const string Draft = "Draft";
        public const string Active = "Active";
        public const string Retired = "Retired";
    }

    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string ObjectType { get; private set; } = "Opportunity";
    public Guid ScopeLegalEntityId { get; private set; }
    public Guid ScopeBusinessUnitId { get; private set; }
    public string? Description { get; private set; }
    public bool IsDefaultForScope { get; private set; }
    public int DisplayOrder { get; private set; }
    public string Status { get; private set; } = Statuses.Draft;
    public Guid? CurrentPublishedVersionId { get; private set; }
    public Guid? WfDefinitionId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public ICollection<CrmPipelineProgram> Programs { get; private set; } = new List<CrmPipelineProgram>();

    private CrmPipeline() { }

    public CrmPipeline(string code, string name, Guid legalEntityId, Guid businessUnitId, string? description,
        bool isDefaultForScope, Guid? actorUserId)
    {
        Code = code.Trim().ToUpperInvariant();
        ScopeLegalEntityId = legalEntityId;
        ScopeBusinessUnitId = businessUnitId;
        CreatedByUserId = actorUserId;
        Update(name, description, isDefaultForScope, 0, actorUserId);
    }

    public void Update(string name, string? description, bool isDefaultForScope, int displayOrder, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_PIPELINE_NAME", "Tên pipeline không được để trống.");
        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        IsDefaultForScope = isDefaultForScope;
        DisplayOrder = displayOrder;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void MarkPublished(Guid versionId, Guid wfDefinitionId, Guid? actorUserId)
    {
        CurrentPublishedVersionId = versionId;
        WfDefinitionId = wfDefinitionId;
        Status = Statuses.Active;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

public class CrmPipelineProgram
{
    public Guid PipelineId { get; private set; }
    public Guid ProgramId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private CrmPipelineProgram() { }

    public CrmPipelineProgram(Guid pipelineId, Guid programId)
    {
        PipelineId = pipelineId;
        ProgramId = programId;
    }
}

public class CrmPipelineVersion : BaseEntity
{
    public static class Statuses
    {
        public const string Draft = "Draft";
        public const string Submitted = "Submitted";
        public const string Published = "Published";
        public const string Superseded = "Superseded";
    }

    public static class Modes
    {
        public const string Free = "Free";
        public const string Strict = "Strict";
    }

    public Guid PipelineId { get; private set; }
    public int VersionNo { get; private set; }
    public string Status { get; private set; } = Statuses.Draft;
    public string TransitionMode { get; private set; } = Modes.Free;
    public Guid? FormVersionId { get; private set; }
    public Guid? WfDefinitionVersionId { get; private set; }
    public string? ChangeNote { get; private set; }
    public DateTime? SubmittedAtUtc { get; private set; }
    public Guid? SubmittedByUserId { get; private set; }
    public DateTime? PublishedAtUtc { get; private set; }
    public Guid? PublishedByUserId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public ICollection<CrmPipelineStage> Stages { get; private set; } = new List<CrmPipelineStage>();
    public ICollection<CrmStageRequirement> Requirements { get; private set; } = new List<CrmStageRequirement>();
    public ICollection<CrmStageTransition> Transitions { get; private set; } = new List<CrmStageTransition>();

    private CrmPipelineVersion() { }

    public CrmPipelineVersion(Guid pipelineId, int versionNo, string transitionMode, Guid? formVersionId, string? changeNote, Guid? actorUserId)
    {
        PipelineId = pipelineId;
        VersionNo = versionNo;
        CreatedByUserId = actorUserId;
        SetSettings(transitionMode, formVersionId, changeNote, actorUserId);
    }

    public bool IsEditable => Status == Statuses.Draft;

    public void SetSettings(string transitionMode, Guid? formVersionId, string? changeNote, Guid? actorUserId)
    {
        EnsureEditable();
        if (transitionMode is not (Modes.Free or Modes.Strict))
            throw new BusinessRuleViolationException("INVALID_TRANSITION_MODE", "Chế độ chuyển stage phải là Free hoặc Strict.");
        TransitionMode = transitionMode;
        FormVersionId = formVersionId;
        ChangeNote = string.IsNullOrWhiteSpace(changeNote) ? null : changeNote.Trim();
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void Submit(Guid? actorUserId)
    {
        if (Status != Statuses.Draft)
            throw new BusinessRuleViolationException("INVALID_VERSION_STATUS", "Chỉ gửi duyệt được bản nháp.");
        Status = Statuses.Submitted;
        SubmittedAtUtc = DateTime.UtcNow;
        SubmittedByUserId = actorUserId;
        MarkUpdated();
    }

    public void Reject(Guid? actorUserId)
    {
        if (Status != Statuses.Submitted)
            throw new BusinessRuleViolationException("INVALID_VERSION_STATUS", "Chỉ từ chối được bản đang chờ xuất bản.");
        Status = Statuses.Draft;
        SubmittedAtUtc = null;
        SubmittedByUserId = null;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void Publish(Guid wfDefinitionVersionId, Guid? actorUserId)
    {
        if (Status != Statuses.Submitted)
            throw new BusinessRuleViolationException("INVALID_VERSION_STATUS", "Chỉ xuất bản được bản đang chờ xuất bản.");
        Status = Statuses.Published;
        WfDefinitionVersionId = wfDefinitionVersionId;
        PublishedAtUtc = DateTime.UtcNow;
        PublishedByUserId = actorUserId;
        MarkUpdated();
    }

    /// <summary>Ghi chú kèm thao tác gửi duyệt / từ chối (được phép cả khi không còn là bản nháp).</summary>
    public void SetChangeNoteOnSubmit(string note)
    {
        var trimmed = note.Trim();
        ChangeNote = trimmed.Length > 1000 ? trimmed[..1000] : trimmed;
        MarkUpdated();
    }

    public void Supersede()
    {
        Status = Statuses.Superseded;
        MarkUpdated();
    }

    public void Touch(Guid? actorUserId)
    {
        EnsureEditable();
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    private void EnsureEditable()
    {
        if (Status != Statuses.Draft)
            throw new BusinessRuleViolationException("VERSION_NOT_EDITABLE", "Chỉ sửa được bản nháp; phiên bản đã gửi duyệt/xuất bản là bất biến.");
    }
}

public class CrmPipelineStage
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid PipelineVersionId { get; private set; }
    public string StageCode { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? NameEn { get; private set; }
    public int DisplayOrder { get; private set; }
    public string Category { get; private set; } = "Open";
    public int DefaultProbability { get; private set; }
    public string? ColorToken { get; private set; }
    public string? GuidanceMarkdown { get; private set; }

    /// <summary>JSON array (tối đa 5 mã trường).</summary>
    public string? KeyFieldCodes { get; private set; }
    public int? RottingDays { get; private set; }
    public bool IsInitial { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private CrmPipelineStage() { }

    public CrmPipelineStage(Guid pipelineVersionId, string stageCode, string name, string? nameEn, int displayOrder, string category,
        int defaultProbability, string? colorToken, string? guidanceMarkdown, string? keyFieldCodesJson, int? rottingDays, bool isInitial)
    {
        PipelineVersionId = pipelineVersionId;
        StageCode = stageCode.Trim().ToUpperInvariant();
        Name = name.Trim();
        NameEn = string.IsNullOrWhiteSpace(nameEn) ? null : nameEn.Trim();
        DisplayOrder = displayOrder;
        Category = category;
        DefaultProbability = defaultProbability;
        ColorToken = string.IsNullOrWhiteSpace(colorToken) ? null : colorToken.Trim();
        GuidanceMarkdown = string.IsNullOrWhiteSpace(guidanceMarkdown) ? null : guidanceMarkdown;
        KeyFieldCodes = keyFieldCodesJson;
        RottingDays = rottingDays;
        IsInitial = isInitial;
    }
}

public class CrmStageRequirement
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid PipelineVersionId { get; private set; }
    public string StageCode { get; private set; } = string.Empty;
    public string Kind { get; private set; } = "Entry";
    public string RequirementType { get; private set; } = string.Empty;
    public string? FieldCode { get; private set; }
    public Guid? ChecklistTemplateId { get; private set; }
    public string? ActivityType { get; private set; }
    public string? ActivityOutcome { get; private set; }
    public int? MinCount { get; private set; }
    public string? ParticipantRole { get; private set; }
    public string? ConsentPurposeCode { get; private set; }
    public bool IsBlocking { get; private set; } = true;
    public string? Message { get; private set; }
    public int DisplayOrder { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private CrmStageRequirement() { }

    public CrmStageRequirement(Guid pipelineVersionId, string stageCode, string kind, string requirementType, string? fieldCode,
        Guid? checklistTemplateId, string? activityType, string? activityOutcome, int? minCount, string? participantRole,
        string? consentPurposeCode, bool isBlocking, string? message, int displayOrder)
    {
        PipelineVersionId = pipelineVersionId;
        StageCode = stageCode.Trim().ToUpperInvariant();
        Kind = kind;
        RequirementType = requirementType;
        FieldCode = string.IsNullOrWhiteSpace(fieldCode) ? null : fieldCode.Trim();
        ChecklistTemplateId = checklistTemplateId;
        ActivityType = string.IsNullOrWhiteSpace(activityType) ? null : activityType.Trim();
        ActivityOutcome = string.IsNullOrWhiteSpace(activityOutcome) ? null : activityOutcome.Trim();
        MinCount = minCount;
        ParticipantRole = string.IsNullOrWhiteSpace(participantRole) ? null : participantRole.Trim();
        ConsentPurposeCode = string.IsNullOrWhiteSpace(consentPurposeCode) ? null : consentPurposeCode.Trim().ToUpperInvariant();
        IsBlocking = isBlocking;
        Message = string.IsNullOrWhiteSpace(message) ? null : message.Trim();
        DisplayOrder = displayOrder;
    }
}

public class CrmStageTransition
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid PipelineVersionId { get; private set; }
    public string FromStageCode { get; private set; } = string.Empty;
    public string ToStageCode { get; private set; } = string.Empty;
    public string ActionCode { get; private set; } = string.Empty;
    public bool RequiresComment { get; private set; }
    public bool RequiresLostReason { get; private set; }

    /// <summary>JSON array mã trường hiện trong popup chuyển stage.</summary>
    public string? PopupFieldCodes { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private CrmStageTransition() { }

    public CrmStageTransition(Guid pipelineVersionId, string fromStageCode, string toStageCode, string actionCode,
        bool requiresComment, bool requiresLostReason, string? popupFieldCodesJson)
    {
        PipelineVersionId = pipelineVersionId;
        FromStageCode = fromStageCode.Trim().ToUpperInvariant();
        ToStageCode = toStageCode.Trim().ToUpperInvariant();
        ActionCode = actionCode.Trim().ToUpperInvariant();
        RequiresComment = requiresComment;
        RequiresLostReason = requiresLostReason;
        PopupFieldCodes = popupFieldCodesJson;
    }
}
