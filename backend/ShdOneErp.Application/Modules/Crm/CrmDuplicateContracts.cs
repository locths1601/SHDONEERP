using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>Quyền FEAT-34 (đã seed ở migration 0071).</summary>
public static class CrmDuplicatePermissions
{
    public const string LeadMerge = "crm.lead.merge";
    public const string DuplicateOverride = "crm.duplicate.override";
}

/// <summary>Ứng viên lead để đánh giá trùng (đọc từ DB, không phụ thuộc EF — dễ kiểm thử).</summary>
public sealed record CrmLeadDuplicateCandidate(
    Guid LeadId,
    string LeadCode,
    Guid LegalEntityId,
    Guid BusinessUnitId,
    Guid? BranchId,
    string Status,
    string? PhoneE164,
    string? Email,
    Guid? AssignedToUserId,
    DateTime CreatedAtUtc,
    DateTime? LastInteractedAtUtc);

public class CrmDuplicateCheckRequest
{
    /// <summary>CRM_LEAD_CREATE (mặc định) | CRM_LEAD_INGEST.</summary>
    public string Context { get; set; } = "CRM_LEAD_CREATE";
    public Guid BusinessUnitId { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Email { get; set; }

    /// <summary>Bỏ qua chính lead đang sửa.</summary>
    public Guid? ExcludeLeadId { get; set; }
}

public class CrmDuplicateMatchDto
{
    /// <summary>Null khi người dùng không được xem lead này (lead khối khác hoặc ngoài phạm vi): chỉ hiện khối + người phụ trách.</summary>
    public Guid? LeadId { get; set; }
    public string? LeadCode { get; set; }
    public string? FullName { get; set; }
    public string? Status { get; set; }
    public Guid BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public string? AssignedToName { get; set; }
    public DateTime? LastInteractedAtUtc { get; set; }

    /// <summary>CrmLead (cùng khối) | CrmLeadOtherBU.</summary>
    public string Group { get; set; } = string.Empty;

    /// <summary>Block | Warn.</summary>
    public string Action { get; set; } = string.Empty;
    public List<string> RuleCodes { get; set; } = new();
    public List<string> MatchedFields { get; set; } = new();
    public bool CanView { get; set; }
}

public class CrmDuplicateCheckResultDto
{
    /// <summary>Mức mạnh nhất trong cùng khối: Off | Warn | Block.</summary>
    public string SameBusinessUnitAction { get; set; } = "Off";
    public bool HasOtherBusinessUnitMatch { get; set; }

    /// <summary>Có thể tạo lead dù bị chặn (có quyền vượt + nhập lý do).</summary>
    public bool CanOverrideBlock { get; set; }
    public List<CrmDuplicateMatchDto> Matches { get; set; } = new();
}

/// <summary>Gợi ý trùng / liên kết hiển thị trên trang lead.</summary>
public class CrmLeadDuplicateHintDto
{
    public Guid? LeadId { get; set; }
    public string? LeadCode { get; set; }
    public string? FullName { get; set; }
    public string? Status { get; set; }
    public string? BusinessUnitName { get; set; }
    public string? AssignedToName { get; set; }

    /// <summary>SamePersonOtherBU | PossibleDuplicate | SamePhoneOrEmail.</summary>
    public string Kind { get; set; } = string.Empty;
    public List<string> MatchedFields { get; set; } = new();
    public bool CanView { get; set; }

    /// <summary>Hiện nút hợp nhất (cùng khối, xem được, người dùng có crm.lead.merge).</summary>
    public bool CanMerge { get; set; }
}

public class CrmLeadMergeRequest
{
    public Guid SurvivorId { get; set; }
    public List<Guid> MergedIds { get; set; } = new();

    /// <summary>
    /// Trường → Id lead lấy giá trị. Trường hỗ trợ: FullName, Phone, Email, Program, PriorityTier, SubmitterRelation.
    /// Thiếu trường = giữ giá trị lead giữ lại.
    /// </summary>
    public Dictionary<string, Guid> FieldChoices { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public string Reason { get; set; } = string.Empty;
}

public class CrmLeadMergePreviewRequest
{
    public List<Guid> LeadIds { get; set; } = new();
    public Guid? SurvivorId { get; set; }
}

public class CrmLeadMergeCandidateDto
{
    public Guid Id { get; set; }
    public string LeadCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public bool IsPhoneMasked { get; set; }
    public string? Email { get; set; }
    public Guid? ProgramId { get; set; }
    public string? ProgramName { get; set; }
    public string? TargetProgram { get; set; }
    public string PriorityTier { get; set; } = "Warm";
    public string SubmitterRelation { get; set; } = "Self";
    public string Status { get; set; } = string.Empty;
    public string? AssignedToName { get; set; }
    public int TouchpointCount { get; set; }
    public int ConsultationLogCount { get; set; }
    public int OpportunityCount { get; set; }
    public int OpenOpportunityCount { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? LastInteractedAtUtc { get; set; }
}

public class CrmLeadMergePreviewDto
{
    public List<CrmLeadMergeCandidateDto> Leads { get; set; } = new();

    /// <summary>Lead nên giữ lại (lead đã Converted, nếu không thì lead có nhiều tương tác / cũ nhất).</summary>
    public Guid SuggestedSurvivorId { get; set; }

    /// <summary>Mặc định theo đặc tả: giá trị mới nhất không rỗng.</summary>
    public Dictionary<string, Guid> DefaultFieldChoices { get; set; } = new();

    /// <summary>Lỗi chặn hợp nhất (mã + thông điệp). Rỗng = hợp nhất được.</summary>
    public List<CrmMergeIssueDto> Errors { get; set; } = new();
}

public class CrmMergeIssueDto
{
    public string Code { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
}

public class CrmLeadMergeResultDto
{
    public Guid SurvivorId { get; set; }
    public string SurvivorCode { get; set; } = string.Empty;
    public List<string> MergedCodes { get; set; } = new();
    public int MovedTouchpoints { get; set; }
    public int MovedConsultationLogs { get; set; }
    public int MovedOpportunities { get; set; }
    public int MovedParticipants { get; set; }
}

public interface ICrmDuplicateService
{
    /// <summary>Đánh giá quy tắc trùng (dùng nội bộ khi tạo / nhập lead).</summary>
    Task<CrmDuplicateOutcome> EvaluateAsync(string context, Guid legalEntityId, Guid businessUnitId,
        string? phoneE164, string? email, Guid? excludeLeadId, CancellationToken ct = default);

    Task<bool> CanOverrideAsync(CrmDuplicateOutcome outcome, Guid legalEntityId, Guid businessUnitId, Guid? branchId, CancellationToken ct);

    /// <summary>Kiểm tra trùng trước khi tạo / nhập lead (API cho form tạo lead).</summary>
    Task<Result<CrmDuplicateCheckResultDto>> CheckAsync(CrmDuplicateCheckRequest request, CancellationToken ct = default);

    /// <summary>Lead nghi trùng / cùng người ở khối khác của một lead.</summary>
    Task<Result<IReadOnlyList<CrmLeadDuplicateHintDto>>> GetLeadDuplicatesAsync(Guid leadId, CancellationToken ct = default);

    Task<Result<CrmLeadMergePreviewDto>> PreviewMergeAsync(CrmLeadMergePreviewRequest request, CancellationToken ct = default);
    Task<Result<CrmLeadMergeResultDto>> MergeAsync(CrmLeadMergeRequest request, CancellationToken ct = default);
}
