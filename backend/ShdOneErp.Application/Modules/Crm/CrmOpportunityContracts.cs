using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Crm;

// =====================================================================================
// CRM Phase A — Sprint A3: Stage gating (FEAT-13), checklist, chuyển lead → cơ hội, simulator.
// Đặc tả: docs/business/02_CRM/CRM_PHASE_A_SPECIFICATION.md (§6.3, BR-CRM-025..028, §13.4)
// =====================================================================================

public static class CrmOpportunityPermissions
{
    public const string View = "crm.opportunity.view";
    public const string Create = "crm.opportunity.create";
    public const string Edit = "crm.opportunity.edit";
    public const string Close = "crm.opportunity.close";
    public const string Win = "crm.opportunity.win";
    public const string StageOverride = "crm.stage.override";
    public const string ChecklistManage = "crm.checklist.manage";
}

/// <summary>Kết quả đánh giá một điều kiện stage.</summary>
public static class CrmGateStatuses
{
    public const string Pass = "Pass";
    public const string Fail = "Fail";

    /// <summary>Điều kiện chưa đánh giá được ở giai đoạn này (RequiredParticipant, ConsentGranted cần A5) — không chặn.</summary>
    public const string Skipped = "Skipped";
}

public class CrmGateRequirementResultDto
{
    public string StageCode { get; set; } = string.Empty;

    /// <summary>Entry | Exit.</summary>
    public string Kind { get; set; } = string.Empty;
    public string RequirementType { get; set; } = string.Empty;

    /// <summary>Pass | Fail | Skipped.</summary>
    public string Status { get; set; } = string.Empty;
    public bool IsBlocking { get; set; }
    public string Message { get; set; } = string.Empty;

    /// <summary>Với RequiredField: mã trường để popup cho nhập ngay.</summary>
    public string? FieldCode { get; set; }

    /// <summary>Kiểu nhập gợi ý cho popup: Number | Date | Text | Intake | Branch.</summary>
    public string? FieldInputType { get; set; }

    /// <summary>Với Checklist: mẫu checklist để popup hiển thị các mục chưa xong.</summary>
    public Guid? ChecklistTemplateId { get; set; }
}

public class CrmStageGatePreviewDto
{
    public string FromStageCode { get; set; } = string.Empty;
    public string ToStageCode { get; set; } = string.Empty;
    public string ToStageName { get; set; } = string.Empty;
    public string ToCategory { get; set; } = string.Empty;

    /// <summary>Bước chuyển có tồn tại trong phiên bản pipeline của cơ hội (Strict có thể không cho).</summary>
    public bool IsTransitionAllowed { get; set; }
    public bool RequiresComment { get; set; }
    public bool RequiresLostReason { get; set; }
    public List<string> PopupFieldCodes { get; set; } = new();
    public List<CrmGateRequirementResultDto> Requirements { get; set; } = new();

    public bool HasBlockingFailures => Requirements.Any(r => r.IsBlocking && r.Status == CrmGateStatuses.Fail);

    /// <summary>true khi người dùng có quyền chuyển (edit / win / close theo stage đích).</summary>
    public bool CanMove { get; set; }

    /// <summary>true khi người dùng có crm.stage.override trong phạm vi cơ hội.</summary>
    public bool CanOverride { get; set; }
}

public class CrmStageGateOverrideDto
{
    /// <summary>Tối thiểu 20 ký tự (BR-CRM-027).</summary>
    public string Reason { get; set; } = string.Empty;
}

public class CrmChecklistUpdateDto
{
    public Guid TemplateId { get; set; }
    public string ItemCode { get; set; } = string.Empty;

    /// <summary>Pending | Done | Waived.</summary>
    public string Status { get; set; } = "Done";
    public string? WaiveReason { get; set; }

    /// <summary>RowVersion của cơ hội — chỉ dùng khi gọi endpoint cập nhật một mục checklist riêng lẻ.</summary>
    public string? RowVersion { get; set; }
}

public class CrmStageTransitionRequest
{
    public string ToStageCode { get; set; } = string.Empty;
    public string? RowVersion { get; set; }

    /// <summary>Giá trị nhập trong popup. Khóa = mã trường tĩnh (EstimatedValue, ExpectedClosingDate, IntakeId, OwningBranchId, BrandCode) hoặc fieldCode của biểu mẫu pipeline.</summary>
    public Dictionary<string, object?> FieldValues { get; set; } = new();
    public List<CrmChecklistUpdateDto> ChecklistUpdates { get; set; } = new();
    public Guid? LostReasonId { get; set; }
    public string? Comment { get; set; }
    public CrmStageGateOverrideDto? GateOverride { get; set; }
}

public class CrmStageTransitionPreviewRequest
{
    public string ToStageCode { get; set; } = string.Empty;
    public Dictionary<string, object?> FieldValues { get; set; } = new();
}

// ------------------------------------------------------------------ cơ hội

public class CrmOpportunityStageDto
{
    public string StageCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public int DefaultProbability { get; set; }
    public int DisplayOrder { get; set; }
    public string? ColorToken { get; set; }
    public string? GuidanceMarkdown { get; set; }
    public List<string> KeyFieldCodes { get; set; } = new();
    public bool IsCurrent { get; set; }
}

public class CrmOpportunityChecklistItemDto
{
    public Guid TemplateId { get; set; }
    public string TemplateCode { get; set; } = string.Empty;
    public string TemplateName { get; set; } = string.Empty;
    public string ItemCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string EvidenceType { get; set; } = string.Empty;
    public string? DocumentCode { get; set; }
    public bool IsMandatory { get; set; }
    public bool AllowWaive { get; set; }

    /// <summary>Pending | Done | Waived.</summary>
    public string Status { get; set; } = "Pending";
    public string? WaiveReason { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
    public string? CompletedByName { get; set; }
}

public class CrmOpportunityHistoryDto
{
    public string Action { get; set; } = string.Empty;
    public string FromState { get; set; } = string.Empty;
    public string ToState { get; set; } = string.Empty;
    public string? ActorName { get; set; }
    public string? Comments { get; set; }
    public DateTime OccurredAtUtc { get; set; }

    /// <summary>true nếu bước chuyển này vượt điều kiện (BR-CRM-027).</summary>
    public bool GateOverridden { get; set; }
    public string? OverrideReason { get; set; }
}

public class CrmOpportunityCapabilitiesDto
{
    public bool CanEdit { get; set; }
    public bool CanWin { get; set; }
    public bool CanClose { get; set; }
    public bool CanOverride { get; set; }
}

public class CrmOpportunityDto
{
    public Guid Id { get; set; }
    public string OpportunityCode { get; set; } = string.Empty;
    public Guid LeadId { get; set; }
    public string LeadCode { get; set; } = string.Empty;
    public string StudentName { get; set; } = string.Empty;
    public Guid? StudentPartyId { get; set; }
    public Guid PipelineId { get; set; }
    public string PipelineCode { get; set; } = string.Empty;
    public string PipelineName { get; set; } = string.Empty;
    public Guid PipelineVersionId { get; set; }
    public int PipelineVersionNo { get; set; }
    public string StageCode { get; set; } = string.Empty;
    public string StageCategory { get; set; } = string.Empty;
    public DateTime? StageEnteredAtUtc { get; set; }
    public Guid? ProgramId { get; set; }
    public string? ProgramName { get; set; }
    public Guid? IntakeId { get; set; }
    public string? IntakeName { get; set; }
    public string? IntakeStatus { get; set; }
    public decimal EstimatedValue { get; set; }
    public int ProbabilityPercent { get; set; }
    public DateTime? ExpectedClosingDate { get; set; }
    public Guid AssignedToUserId { get; set; }
    public string? AssignedToName { get; set; }
    public Guid OwningLegalEntityId { get; set; }
    public Guid OwningBusinessUnitId { get; set; }
    public string? OwningBusinessUnitName { get; set; }
    public Guid? OwningBranchId { get; set; }
    public string? BrandCode { get; set; }
    public Guid? LostReasonId { get; set; }
    public string? LostReasonText { get; set; }
    public string? LostNotes { get; set; }
    public DateTime? ClosedAtUtc { get; set; }

    /// <summary>Mã biểu mẫu SYS-FORM của phiên bản pipeline (null = không có trường tùy biến).</summary>
    public string? FormCode { get; set; }

    /// <summary>Huy hiệu "Vượt điều kiện": stage hiện tại được vào bằng override và còn điều kiện chặn chưa đạt.</summary>
    public bool HasOpenOverride { get; set; }

    public List<CrmOpportunityStageDto> Stages { get; set; } = new();
    public List<CrmOpportunityChecklistItemDto> Checklist { get; set; } = new();
    public List<CrmOpportunityHistoryDto> History { get; set; } = new();
    public CrmOpportunityCapabilitiesDto Capabilities { get; set; } = new();
    public string? RowVersion { get; set; }
}

public class CrmOpportunityListItemDto
{
    public Guid Id { get; set; }
    public string OpportunityCode { get; set; } = string.Empty;
    public string StudentName { get; set; } = string.Empty;
    public string PipelineName { get; set; } = string.Empty;
    public string StageCode { get; set; } = string.Empty;
    public string StageName { get; set; } = string.Empty;
    public string StageCategory { get; set; } = string.Empty;
    public decimal EstimatedValue { get; set; }
    public string? AssignedToName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class ConvertCrmLeadRequest
{
    /// <summary>Null = pipeline mặc định của chương trình, rồi pipeline mặc định của khối.</summary>
    public Guid? PipelineId { get; set; }
    public Guid ProgramId { get; set; }
    public Guid? IntakeId { get; set; }
    public decimal EstimatedValue { get; set; }
    public DateTime? ExpectedClosingDate { get; set; }
    public string? Comment { get; set; }
    public string? RowVersion { get; set; }
}

public class UpdateCrmOpportunityRequest
{
    public Guid? IntakeId { get; set; }
    public decimal EstimatedValue { get; set; }
    public DateTime? ExpectedClosingDate { get; set; }
    public Guid? OwningBranchId { get; set; }
    public string? BrandCode { get; set; }

    /// <summary>Null = dùng xác suất mặc định của stage.</summary>
    public int? ProbabilityOverride { get; set; }

    /// <summary>Giá trị trường tùy biến (fieldCode của biểu mẫu pipeline).</summary>
    public Dictionary<string, object?> CustomFields { get; set; } = new();
    public string? RowVersion { get; set; }
}

// ------------------------------------------------------------------ checklist template

public class CrmChecklistTemplateItemDto
{
    public string ItemCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;

    /// <summary>Manual | Document | Field.</summary>
    public string EvidenceType { get; set; } = "Manual";
    public string? DocumentCode { get; set; }
    public string? FieldCode { get; set; }
    public bool IsMandatory { get; set; } = true;
    public bool AllowWaive { get; set; }
    public int DisplayOrder { get; set; }
}

public class CrmChecklistTemplateDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public int VersionNo { get; set; }
    public string Name { get; set; } = string.Empty;
    public Guid? ProgramId { get; set; }

    /// <summary>Draft | Published | Retired.</summary>
    public string Status { get; set; } = "Draft";
    public List<CrmChecklistTemplateItemDto> Items { get; set; } = new();
    public string? RowVersion { get; set; }
}

public class SaveCrmChecklistTemplateRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid? ProgramId { get; set; }
    public List<CrmChecklistTemplateItemDto> Items { get; set; } = new();
    public string? RowVersion { get; set; }
}

// ------------------------------------------------------------------ simulator

public class CrmPipelineSimulateRequest
{
    /// <summary>Cơ hội thật (chỉ đọc) để chạy thử; null = chỉ dùng SampleValues.</summary>
    public Guid? OpportunityId { get; set; }
    public string FromStageCode { get; set; } = string.Empty;
    public string ToStageCode { get; set; } = string.Empty;
    public Dictionary<string, object?> SampleValues { get; set; } = new();
}

public interface ICrmOpportunityService
{
    Task<Result<CrmOpportunityDto>> ConvertLeadAsync(Guid leadId, ConvertCrmLeadRequest request, CancellationToken ct = default);
    Task<Result<CrmOpportunityDto>> GetAsync(Guid id, CancellationToken ct = default);
    Task<Result<IReadOnlyList<CrmOpportunityListItemDto>>> ListByLeadAsync(Guid leadId, CancellationToken ct = default);
    Task<Result<CrmOpportunityDto>> UpdateAsync(Guid id, UpdateCrmOpportunityRequest request, CancellationToken ct = default);
    Task<Result<CrmStageGatePreviewDto>> PreviewTransitionAsync(Guid id, CrmStageTransitionPreviewRequest request, CancellationToken ct = default);
    Task<Result<CrmOpportunityDto>> TransitionAsync(Guid id, CrmStageTransitionRequest request, CancellationToken ct = default);
    Task<Result<CrmOpportunityDto>> UpdateChecklistItemAsync(Guid id, CrmChecklistUpdateDto request, string? rowVersion, CancellationToken ct = default);
    Task<Result<CrmStageGatePreviewDto>> SimulateAsync(Guid pipelineVersionId, CrmPipelineSimulateRequest request, CancellationToken ct = default);

    /// <summary>Chạy thử chuyển phiên bản (FEAT-12 A2): cơ hội có trượt điều kiện Entry của stage đích ở phiên bản mới không.</summary>
    Task<bool> WouldFailEntryAsync(Guid opportunityId, CrmPipelineVersionDocumentDto targetVersion, string stageCode, CancellationToken ct = default);
}

public interface ICrmChecklistTemplateService
{
    Task<Result<IReadOnlyList<CrmChecklistTemplateDto>>> ListAsync(string? status, CancellationToken ct = default);
    Task<Result<CrmChecklistTemplateDto>> GetAsync(Guid id, CancellationToken ct = default);
    Task<Result<CrmChecklistTemplateDto>> CreateAsync(SaveCrmChecklistTemplateRequest request, CancellationToken ct = default);
    Task<Result<CrmChecklistTemplateDto>> UpdateAsync(Guid id, SaveCrmChecklistTemplateRequest request, CancellationToken ct = default);

    /// <summary>Draft → Published (bất biến). Sửa bản đã xuất bản = tạo version mới (VersionNo + 1) ở Draft.</summary>
    Task<Result<CrmChecklistTemplateDto>> PublishAsync(Guid id, string? rowVersion, CancellationToken ct = default);
    Task<Result<CrmChecklistTemplateDto>> CreateNewVersionAsync(Guid id, CancellationToken ct = default);
}
