using System.Globalization;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Crm;

// CRM Phase A — Sprint A3. Bảng: Crm_Opportunities (0014 + 0071), Crm_ChecklistTemplates/Items, Crm_OpportunityChecklistItems (0071).

public class CrmOpportunity : BaseEntity
{
    public string OpportunityCode { get; private set; } = string.Empty;
    public Guid LeadId { get; private set; }

    /// <summary>Hợp nhất lead (FEAT-34): chuyển bản ghi sang lead giữ lại.</summary>
    public void MoveToLead(Guid survivorLeadId) => LeadId = survivorLeadId;

    public Guid? StudentPartyId { get; private set; }
    public Guid? TargetProductId { get; private set; }
    public Guid OwningLegalEntityId { get; private set; }
    public Guid OwningBusinessUnitId { get; private set; }
    public Guid? OwningBranchId { get; private set; }
    public Guid AssignedToUserId { get; private set; }

    /// <summary>Cột v1 (legacy) — giữ đồng bộ với StageCode cho tới khi bỏ cột (§5.2).</summary>
    public string Stage { get; private set; } = string.Empty;
    public decimal EstimatedValue { get; private set; }
    public int ProbabilityPercent { get; private set; }
    public DateTime? ExpectedClosingDate { get; private set; }
    public Guid? LostReasonId { get; private set; }
    public string? LostNotes { get; private set; }
    public DateTime? ClosedAtUtc { get; private set; }
    public Guid PipelineId { get; private set; }
    public Guid PipelineVersionId { get; private set; }
    public string StageCode { get; private set; } = string.Empty;
    public string StageCategory { get; private set; } = "Open";
    public DateTime? StageEnteredAtUtc { get; private set; }
    public Guid? ProgramId { get; private set; }
    public Guid? IntakeId { get; private set; }
    public Guid? WfInstanceId { get; private set; }
    public Guid? OriginOpportunityId { get; private set; }
    public bool IsProbabilityOverridden { get; private set; }
    public string? BrandCode { get; private set; }
    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private CrmOpportunity() { }

    public CrmOpportunity(string code, Guid leadId, Guid legalEntityId, Guid businessUnitId, Guid? branchId, Guid assignedToUserId,
        Guid pipelineId, Guid pipelineVersionId, Guid? programId, Guid? intakeId, decimal estimatedValue, DateTime? expectedClosingDate,
        string? brandCode, Guid? actorUserId)
    {
        if (estimatedValue < 0)
            throw new BusinessRuleViolationException("INVALID_ESTIMATED_VALUE", "Giá trị dự kiến không được âm.");
        OpportunityCode = code;
        LeadId = leadId;
        OwningLegalEntityId = legalEntityId;
        OwningBusinessUnitId = businessUnitId;
        OwningBranchId = branchId;
        AssignedToUserId = assignedToUserId;
        PipelineId = pipelineId;
        PipelineVersionId = pipelineVersionId;
        ProgramId = programId;
        IntakeId = intakeId;
        EstimatedValue = estimatedValue;
        ExpectedClosingDate = expectedClosingDate?.Date;
        BrandCode = string.IsNullOrWhiteSpace(brandCode) ? null : brandCode.Trim().ToUpperInvariant();
        CreatedByUserId = actorUserId;
    }

    public void AttachWorkflow(Guid wfInstanceId) => WfInstanceId = wfInstanceId;

    /// <summary>Bản chiếu stage từ Wf_Instances.CurrentState (cùng transaction).</summary>
    public void EnterStage(string stageCode, string category, int defaultProbability, Guid? actorUserId)
    {
        StageCode = stageCode;
        Stage = stageCode.Length > 50 ? stageCode[..50] : stageCode;
        StageCategory = category;
        StageEnteredAtUtc = DateTime.UtcNow;
        if (!IsProbabilityOverridden)
            ProbabilityPercent = defaultProbability;
        if (category is "Won" or "Lost")
        {
            ProbabilityPercent = category == "Won" ? 100 : 0;
            ClosedAtUtc = DateTime.UtcNow;
        }
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    /// <summary>FEAT-23: Party học sinh sau khi hiện thực hóa gia đình vào Party 360.</summary>
    public void SetStudentParty(Guid partyId, Guid? actorUserId)
    {
        StudentPartyId = partyId;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    /// <summary>
    /// CR-FND03-02 / FEAT-12 A2: chuyển cơ hội đang mở sang phiên bản pipeline mới của cùng pipeline (stage theo bảng ánh xạ).
    /// Giữ mốc vào stage khi mã stage không đổi.
    /// </summary>
    public void MigrateToVersion(Guid pipelineVersionId, string stageCode, string category, int defaultProbability, Guid? actorUserId)
    {
        if (StageCategory is "Won" or "Lost")
            throw new BusinessRuleViolationException("CRM_MIGRATE_CLOSED", $"Cơ hội {OpportunityCode} đã đóng, không chuyển phiên bản.");
        if (category is "Won" or "Lost")
            throw new BusinessRuleViolationException("CRM_MIGRATE_TERMINAL_TARGET", "Chỉ ánh xạ sang stage đang mở hoặc tạm dừng.");
        var stageChanged = !string.Equals(StageCode, stageCode, StringComparison.Ordinal);
        PipelineVersionId = pipelineVersionId;
        StageCode = stageCode;
        Stage = stageCode.Length > 50 ? stageCode[..50] : stageCode;
        StageCategory = category;
        if (stageChanged)
            StageEnteredAtUtc = DateTime.UtcNow;
        if (!IsProbabilityOverridden)
            ProbabilityPercent = defaultProbability;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void SetLost(Guid lostReasonId, string? notes)
    {
        LostReasonId = lostReasonId;
        LostNotes = string.IsNullOrWhiteSpace(notes) ? null : (notes.Trim().Length > 500 ? notes.Trim()[..500] : notes.Trim());
    }

    public void UpdateDetails(Guid? intakeId, decimal estimatedValue, DateTime? expectedClosingDate, Guid? branchId, string? brandCode,
        int? probabilityOverride, Guid? actorUserId)
    {
        if (estimatedValue < 0)
            throw new BusinessRuleViolationException("INVALID_ESTIMATED_VALUE", "Giá trị dự kiến không được âm.");
        if (probabilityOverride is < 0 or > 100)
            throw new BusinessRuleViolationException("INVALID_PROBABILITY", "Xác suất phải trong 0–100.");
        IntakeId = intakeId;
        EstimatedValue = estimatedValue;
        ExpectedClosingDate = expectedClosingDate?.Date;
        OwningBranchId = branchId;
        BrandCode = string.IsNullOrWhiteSpace(brandCode) ? null : brandCode.Trim().ToUpperInvariant();
        if (probabilityOverride.HasValue && StageCategory is not ("Won" or "Lost"))
        {
            ProbabilityPercent = probabilityOverride.Value;
            IsProbabilityOverridden = true;
        }
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    /// <summary>Áp một trường tĩnh từ popup chuyển stage (allowlist §11.3).</summary>
    public void ApplyStaticField(string fieldCode, object? value)
    {
        switch (fieldCode.ToLowerInvariant())
        {
            case "estimatedvalue":
                EstimatedValue = Convert.ToDecimal(value, CultureInfo.InvariantCulture);
                if (EstimatedValue < 0) throw new BusinessRuleViolationException("INVALID_ESTIMATED_VALUE", "Giá trị dự kiến không được âm.");
                break;
            case "expectedclosingdate":
                ExpectedClosingDate = value is null ? null : Convert.ToDateTime(value, CultureInfo.InvariantCulture).Date;
                break;
            case "intakeid":
                IntakeId = value is null ? null : Guid.Parse(value.ToString()!);
                break;
            case "owningbranchid":
                OwningBranchId = value is null ? null : Guid.Parse(value.ToString()!);
                break;
            case "brandcode":
                BrandCode = string.IsNullOrWhiteSpace(value?.ToString()) ? null : value!.ToString()!.Trim().ToUpperInvariant();
                break;
            default:
                throw new BusinessRuleViolationException("UNKNOWN_STATIC_FIELD", $"Trường '{fieldCode}' không cập nhật được từ cơ hội.");
        }
        MarkUpdated();
    }
}

public class CrmChecklistTemplate : BaseEntity
{
    public static class Statuses
    {
        public const string Draft = "Draft";
        public const string Published = "Published";
        public const string Retired = "Retired";
    }

    public string Code { get; private set; } = string.Empty;
    public int VersionNo { get; private set; } = 1;
    public string Name { get; private set; } = string.Empty;
    public Guid? ProgramId { get; private set; }
    public string Status { get; private set; } = Statuses.Draft;
    public DateTime? PublishedAtUtc { get; private set; }
    public Guid? PublishedByUserId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public ICollection<CrmChecklistTemplateItem> Items { get; private set; } = new List<CrmChecklistTemplateItem>();

    private CrmChecklistTemplate() { }

    public CrmChecklistTemplate(string code, int versionNo, string name, Guid? programId, Guid? actorUserId)
    {
        Code = code.Trim().ToUpperInvariant();
        VersionNo = versionNo;
        CreatedByUserId = actorUserId;
        Rename(name, programId, actorUserId);
    }

    public void Rename(string name, Guid? programId, Guid? actorUserId)
    {
        if (Status != Statuses.Draft)
            throw new BusinessRuleViolationException("CHECKLIST_NOT_EDITABLE", "Chỉ sửa được mẫu checklist ở trạng thái nháp.");
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_CHECKLIST_NAME", "Tên mẫu checklist không được để trống.");
        Name = name.Trim();
        ProgramId = programId;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void Publish(Guid? actorUserId)
    {
        if (Status != Statuses.Draft)
            throw new BusinessRuleViolationException("CHECKLIST_NOT_EDITABLE", "Chỉ xuất bản được mẫu checklist ở trạng thái nháp.");
        if (Items.Count == 0)
            throw new BusinessRuleViolationException("CHECKLIST_EMPTY", "Mẫu checklist phải có ít nhất một mục.");
        Status = Statuses.Published;
        PublishedAtUtc = DateTime.UtcNow;
        PublishedByUserId = actorUserId;
        MarkUpdated();
    }
}

public class CrmChecklistTemplateItem
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid TemplateId { get; private set; }
    public string ItemCode { get; private set; } = string.Empty;
    public string Label { get; private set; } = string.Empty;
    public string EvidenceType { get; private set; } = "Manual";
    public string? DocumentCode { get; private set; }
    public string? FieldCode { get; private set; }
    public bool IsMandatory { get; private set; } = true;
    public bool AllowWaive { get; private set; }
    public int DisplayOrder { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private CrmChecklistTemplateItem() { }

    public CrmChecklistTemplateItem(Guid templateId, string itemCode, string label, string evidenceType, string? documentCode,
        string? fieldCode, bool isMandatory, bool allowWaive, int displayOrder)
    {
        if (string.IsNullOrWhiteSpace(itemCode) || string.IsNullOrWhiteSpace(label))
            throw new BusinessRuleViolationException("INVALID_CHECKLIST_ITEM", "Mục checklist cần mã và nội dung.");
        if (evidenceType is not ("Manual" or "Document" or "Field"))
            throw new BusinessRuleViolationException("INVALID_EVIDENCE_TYPE", "Loại bằng chứng phải là Manual, Document hoặc Field.");
        if (evidenceType == "Document" && string.IsNullOrWhiteSpace(documentCode))
            throw new BusinessRuleViolationException("INVALID_CHECKLIST_ITEM", $"Mục {itemCode}: loại Document cần mã tài liệu.");
        if (evidenceType == "Field" && string.IsNullOrWhiteSpace(fieldCode))
            throw new BusinessRuleViolationException("INVALID_CHECKLIST_ITEM", $"Mục {itemCode}: loại Field cần mã trường.");
        TemplateId = templateId;
        ItemCode = itemCode.Trim().ToUpperInvariant();
        Label = label.Trim();
        EvidenceType = evidenceType;
        DocumentCode = string.IsNullOrWhiteSpace(documentCode) ? null : documentCode.Trim().ToUpperInvariant();
        FieldCode = string.IsNullOrWhiteSpace(fieldCode) ? null : fieldCode.Trim();
        IsMandatory = isMandatory;
        AllowWaive = allowWaive;
        DisplayOrder = displayOrder;
    }
}

public class CrmOpportunityChecklistItem
{
    public static class Statuses
    {
        public const string Pending = "Pending";
        public const string Done = "Done";
        public const string Waived = "Waived";
    }

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid OpportunityId { get; private set; }
    public Guid TemplateId { get; private set; }
    public string ItemCode { get; private set; } = string.Empty;
    public string Status { get; private set; } = Statuses.Pending;
    public Guid? DocumentId { get; private set; }
    public string? WaiveReason { get; private set; }
    public Guid? CompletedByUserId { get; private set; }
    public DateTime? CompletedAtUtc { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private CrmOpportunityChecklistItem() { }

    public CrmOpportunityChecklistItem(Guid opportunityId, Guid templateId, string itemCode)
    {
        OpportunityId = opportunityId;
        TemplateId = templateId;
        ItemCode = itemCode;
    }

    public void SetStatus(string status, string? waiveReason, Guid? actorUserId)
    {
        switch (status)
        {
            case Statuses.Pending:
                CompletedByUserId = null;
                CompletedAtUtc = null;
                WaiveReason = null;
                break;
            case Statuses.Done:
                WaiveReason = null;
                CompletedByUserId = actorUserId;
                CompletedAtUtc = DateTime.UtcNow;
                break;
            case Statuses.Waived:
                if (string.IsNullOrWhiteSpace(waiveReason))
                    throw new BusinessRuleViolationException("WAIVE_REASON_REQUIRED", "Miễn một mục checklist cần lý do.");
                WaiveReason = waiveReason.Trim().Length > 500 ? waiveReason.Trim()[..500] : waiveReason.Trim();
                CompletedByUserId = actorUserId;
                CompletedAtUtc = DateTime.UtcNow;
                break;
            default:
                throw new BusinessRuleViolationException("INVALID_CHECKLIST_STATUS", "Trạng thái phải là Pending, Done hoặc Waived.");
        }
        Status = status;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}
