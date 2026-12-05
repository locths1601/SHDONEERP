using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Crm;

// =====================================================================================
// CRM Phase A — Sprint A2: Cấu hình đa pipeline (FEAT-12) + cấu hình điều kiện stage (dữ liệu của FEAT-13)
// Đặc tả: docs/business/02_CRM/CRM_PHASE_A_SPECIFICATION.md (§6.2, §7 BR-CRM-018..024, §11.1)
// Bảng: migration 20261127_0071.
// =====================================================================================

public static class CrmPipelinePermissions
{
    public const string View = "crm.pipeline.view";
    public const string Configure = "crm.pipeline.configure";
    public const string Publish = "crm.pipeline.publish";
}

public static class CrmPipelineLimits
{
    public const int MaxActivePipelinesPerBusinessUnit = 10;
    public const int MaxStages = 20;
    public const int MaxRequirementsPerStage = 15;
    public const int MaxKeyFields = 5;
    public const int MaxGuidanceLength = 1000;
    public const int MaxCompiledTransitions = 500;
}

/// <summary>Allowlist trường tĩnh dùng được trong điều kiện stage (§11.3). Thêm trường = thay đổi code có review.</summary>
public static class CrmStaticFields
{
    public static readonly IReadOnlyList<string> Opportunity = new[]
    {
        "EstimatedValue", "ExpectedClosingDate", "IntakeId", "ProgramId", "OwningBranchId", "BrandCode"
    };

    public static readonly IReadOnlyList<string> Student = new[] { "FullName", "DateOfBirth", "PhoneE164", "Email" };

    public static readonly IReadOnlySet<string> All =
        new HashSet<string>(Opportunity.Concat(Student), StringComparer.OrdinalIgnoreCase);
}

// ------------------------------------------------------------------ pipeline header

public class CrmPipelineVersionSummaryDto
{
    public Guid Id { get; set; }
    public int VersionNo { get; set; }

    /// <summary>Draft | Submitted | Published | Superseded.</summary>
    public string Status { get; set; } = string.Empty;
    public string TransitionMode { get; set; } = "Free";
    public int StageCount { get; set; }
    public string? ChangeNote { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? SubmittedAtUtc { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public string? PublishedByName { get; set; }
}

public class CrmPipelineDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ObjectType { get; set; } = "Opportunity";
    public Guid ScopeLegalEntityId { get; set; }
    public Guid ScopeBusinessUnitId { get; set; }
    public string? ScopeBusinessUnitName { get; set; }
    public string? Description { get; set; }
    public bool IsDefaultForScope { get; set; }
    public int DisplayOrder { get; set; }

    /// <summary>Draft | Active | Retired.</summary>
    public string Status { get; set; } = "Draft";
    public Guid? CurrentPublishedVersionId { get; set; }
    public int? CurrentPublishedVersionNo { get; set; }

    /// <summary>Bản Draft/Submitted đang mở (tối đa 1).</summary>
    public Guid? OpenDraftVersionId { get; set; }
    public string? OpenDraftStatus { get; set; }

    public List<Guid> ProgramIds { get; set; } = new();
    public List<string> ProgramCodes { get; set; } = new();
    public List<CrmPipelineVersionSummaryDto> Versions { get; set; } = new();
    public CrmPipelineCapabilitiesDto Capabilities { get; set; } = new();
    public string? RowVersion { get; set; }
}

public class CrmPipelineCapabilitiesDto
{
    public bool CanConfigure { get; set; }
    public bool CanPublish { get; set; }
}

public class CreateCrmPipelineRequest
{
    /// <summary>A-Z, 0-9, _; 2–40 ký tự, bắt đầu bằng chữ. Không đổi được sau khi tạo.</summary>
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid BusinessUnitId { get; set; }
    public string? Description { get; set; }
    public List<Guid> ProgramIds { get; set; } = new();
    public bool IsDefaultForScope { get; set; }

    /// <summary>Free | Strict.</summary>
    public string TransitionMode { get; set; } = "Free";

    /// <summary>Mã mẫu từ GET /crm/pipeline-templates; null = 3 stage khởi đầu (Mới / Thành công / Thất bại).</summary>
    public string? TemplateCode { get; set; }
}

public class UpdateCrmPipelineRequest
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public List<Guid> ProgramIds { get; set; } = new();
    public bool IsDefaultForScope { get; set; }
    public int DisplayOrder { get; set; }
    public string? RowVersion { get; set; }
}

// ------------------------------------------------------------------ version document (toàn bộ cấu hình 1 phiên bản)

public class CrmPipelineStageDto
{
    public string StageCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? NameEn { get; set; }
    public int DisplayOrder { get; set; }

    /// <summary>Open | OnHold | Won | Lost.</summary>
    public string Category { get; set; } = "Open";
    public int DefaultProbability { get; set; }
    public string? ColorToken { get; set; }
    public string? GuidanceMarkdown { get; set; }
    public List<string> KeyFieldCodes { get; set; } = new();
    public int? RottingDays { get; set; }
    public bool IsInitial { get; set; }
}

public class CrmStageRequirementDto
{
    public string StageCode { get; set; } = string.Empty;

    /// <summary>Entry | Exit.</summary>
    public string Kind { get; set; } = "Entry";

    /// <summary>RequiredField | Checklist | RequiredActivity | RequiredParticipant | IntakeOpen | ConsentGranted.</summary>
    public string RequirementType { get; set; } = string.Empty;
    public string? FieldCode { get; set; }
    public Guid? ChecklistTemplateId { get; set; }
    public string? ActivityType { get; set; }
    public string? ActivityOutcome { get; set; }
    public int? MinCount { get; set; }

    /// <summary>Payer | LegalGuardian | DecisionMaker | Parent.</summary>
    public string? ParticipantRole { get; set; }
    public string? ConsentPurposeCode { get; set; }
    public bool IsBlocking { get; set; } = true;
    public string? Message { get; set; }
    public int DisplayOrder { get; set; }
}

public class CrmStageTransitionDto
{
    public string FromStageCode { get; set; } = string.Empty;
    public string ToStageCode { get; set; } = string.Empty;

    /// <summary>Để trống: hệ thống đặt MOVE_/WIN_/LOSE_&lt;TO&gt; theo loại stage đích.</summary>
    public string? ActionCode { get; set; }
    public bool RequiresComment { get; set; }
    public bool RequiresLostReason { get; set; }
    public List<string> PopupFieldCodes { get; set; } = new();
}

public class CrmPipelineVersionDocumentDto
{
    public Guid VersionId { get; set; }
    public Guid PipelineId { get; set; }
    public string PipelineCode { get; set; } = string.Empty;
    public string PipelineName { get; set; } = string.Empty;
    public int VersionNo { get; set; }
    public string Status { get; set; } = "Draft";

    /// <summary>Free | Strict.</summary>
    public string TransitionMode { get; set; } = "Free";
    public Guid? FormVersionId { get; set; }
    public string? ChangeNote { get; set; }

    /// <summary>true chỉ khi Draft và người xem có quyền cấu hình.</summary>
    public bool IsEditable { get; set; }
    public bool CanSubmit { get; set; }
    public bool CanPublish { get; set; }

    public List<CrmPipelineStageDto> Stages { get; set; } = new();
    public List<CrmStageRequirementDto> Requirements { get; set; } = new();
    public List<CrmStageTransitionDto> Transitions { get; set; } = new();
    public string? RowVersion { get; set; }
}

public class SaveCrmPipelineVersionRequest
{
    public string TransitionMode { get; set; } = "Free";
    public Guid? FormVersionId { get; set; }
    public string? ChangeNote { get; set; }
    public List<CrmPipelineStageDto> Stages { get; set; } = new();
    public List<CrmStageRequirementDto> Requirements { get; set; } = new();
    public List<CrmStageTransitionDto> Transitions { get; set; } = new();
    public string? RowVersion { get; set; }
}

public class CrmPipelineValidationIssueDto
{
    public string Code { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;

    /// <summary>Stage liên quan (để UI đánh dấu cạnh stage), null = lỗi cấp pipeline.</summary>
    public string? StageCode { get; set; }
}

public class CrmPipelineValidationResultDto
{
    public bool IsValid => Errors.Count == 0;
    public List<CrmPipelineValidationIssueDto> Errors { get; set; } = new();
    public List<CrmPipelineValidationIssueDto> Warnings { get; set; } = new();

    /// <summary>Số transition sẽ sinh ra khi biên dịch sang workflow.</summary>
    public int CompiledTransitionCount { get; set; }
}

public class CrmPipelineVersionActionRequest
{
    public string? Comment { get; set; }
    public string? RowVersion { get; set; }
}

public class CrmPipelineDiffLineDto
{
    /// <summary>Added | Removed | Changed.</summary>
    public string Change { get; set; } = string.Empty;

    /// <summary>Stage | Requirement | Transition | Setting.</summary>
    public string Area { get; set; } = string.Empty;
    public string? StageCode { get; set; }
    public string Description { get; set; } = string.Empty;
}

public class CrmPipelineDiffDto
{
    public Guid VersionId { get; set; }
    public int VersionNo { get; set; }
    public Guid? AgainstVersionId { get; set; }
    public int? AgainstVersionNo { get; set; }
    public List<CrmPipelineDiffLineDto> Lines { get; set; } = new();
}

public class CrmPipelineTemplateDto
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string SuggestedPipelineCode { get; set; } = string.Empty;
    public List<CrmPipelineStageDto> Stages { get; set; } = new();
    public List<CrmStageRequirementDto> Requirements { get; set; } = new();
}

public interface ICrmPipelineService
{
    Task<Result<IReadOnlyList<CrmPipelineDto>>> ListAsync(Guid? businessUnitId, string? status, CancellationToken ct = default);
    Task<Result<CrmPipelineDto>> GetAsync(Guid id, CancellationToken ct = default);
    Task<Result<CrmPipelineDto>> CreateAsync(CreateCrmPipelineRequest request, CancellationToken ct = default);
    Task<Result<CrmPipelineDto>> UpdateAsync(Guid id, UpdateCrmPipelineRequest request, CancellationToken ct = default);

    /// <summary>Tạo bản Draft mới sao chép từ bản đang chạy (A1 của FEAT-12). Lỗi nếu đã có Draft/Submitted.</summary>
    Task<Result<CrmPipelineVersionDocumentDto>> CreateDraftAsync(Guid pipelineId, CancellationToken ct = default);

    Task<Result<CrmPipelineVersionDocumentDto>> GetVersionAsync(Guid versionId, CancellationToken ct = default);
    Task<Result<CrmPipelineVersionDocumentDto>> SaveVersionAsync(Guid versionId, SaveCrmPipelineVersionRequest request, CancellationToken ct = default);

    /// <summary>Xóa bản Draft chưa gửi duyệt (không xóa được v1 của pipeline chưa từng xuất bản).</summary>
    Task<Result> DiscardDraftAsync(Guid versionId, CancellationToken ct = default);

    Task<Result<CrmPipelineValidationResultDto>> ValidateAsync(Guid versionId, CancellationToken ct = default);
    Task<Result<CrmPipelineVersionDocumentDto>> SubmitAsync(Guid versionId, CrmPipelineVersionActionRequest request, CancellationToken ct = default);
    Task<Result<CrmPipelineVersionDocumentDto>> RejectAsync(Guid versionId, CrmPipelineVersionActionRequest request, CancellationToken ct = default);
    Task<Result<CrmPipelineVersionDocumentDto>> PublishAsync(Guid versionId, CrmPipelineVersionActionRequest request, CancellationToken ct = default);
    Task<Result<CrmPipelineDiffDto>> DiffAsync(Guid versionId, Guid? againstVersionId, CancellationToken ct = default);

    IReadOnlyList<CrmPipelineTemplateDto> GetTemplates();
}
