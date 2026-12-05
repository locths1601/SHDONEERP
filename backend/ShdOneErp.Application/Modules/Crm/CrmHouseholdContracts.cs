using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Party360.Duplicates;
using ShdOneErp.Application.Modules.Privacy;
using ShdOneErp.Domain.Entities.Crm;

namespace ShdOneErp.Application.Modules.Crm;

// FEAT-23 (gia đình học sinh) + FEAT-22 phía CRM (đồng ý liên lạc trên lead / cơ hội). Sprint A5.

public class CrmParticipantDto
{
    public Guid Id { get; set; }
    public Guid LeadId { get; set; }
    public string? FullName { get; set; }
    public string? PhoneNumber { get; set; }
    public string? PhoneE164 { get; set; }
    public string? Email { get; set; }
    public string? ZaloPhoneE164 { get; set; }
    public DateTime? DateOfBirth { get; set; }
    public string? IdNumber { get; set; }
    public string RelationToStudent { get; set; } = "Self";
    public bool IsStudent { get; set; }
    public bool IsPrimaryContact { get; set; }
    public bool IsDecisionMaker { get; set; }
    public bool IsPayer { get; set; }
    public bool IsLegalGuardian { get; set; }
    public Guid? PartyId { get; set; }
    public string? PartyCode { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsPhoneMasked { get; set; }

    /// <summary>Học sinh dưới ngưỡng tuổi của pháp nhân (AS-A-07) — cần người giám hộ cho đồng ý rõ ràng.</summary>
    public bool IsMinor { get; set; }
    public int? Age { get; set; }
    public string? RowVersion { get; set; }

    /// <summary>RowVersion từ SP (map sang base64 ở read service).</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }
}

public class CrmHouseholdDto
{
    public Guid LeadId { get; set; }
    public string SubmitterRelation { get; set; } = "Self";
    public int MinorAgeThreshold { get; set; } = 16;
    public List<CrmParticipantDto> Participants { get; set; } = new();
    public bool CanEdit { get; set; }

    /// <summary>Cảnh báo nhóm (vd. chưa có tên học sinh — bắt buộc trước Won, BR-CRM-031).</summary>
    public List<string> Warnings { get; set; } = new();
}

public class SaveCrmParticipantRequest
{
    public string? FullName { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Email { get; set; }
    public string? ZaloPhone { get; set; }
    public DateTime? DateOfBirth { get; set; }
    public string? IdNumber { get; set; }
    public string RelationToStudent { get; set; } = "Other";
    public bool IsPrimaryContact { get; set; }
    public bool IsDecisionMaker { get; set; }
    public bool IsPayer { get; set; }
    public bool IsLegalGuardian { get; set; }
    public string? RowVersion { get; set; }
}

public class CrmParticipantSaveResultDto
{
    public CrmHouseholdDto Household { get; set; } = new();
    public Guid ParticipantId { get; set; }

    /// <summary>Cảnh báo trùng (quy tắc CRM_PARTICIPANT — không chặn).</summary>
    public List<string> DuplicateWarnings { get; set; } = new();
}

/// <summary>Trạng thái đồng ý theo mục đích × kênh cho một điểm liên lạc.</summary>
public class CrmConsentCellDto
{
    public string PurposeCode { get; set; } = string.Empty;

    /// <summary>null = mọi kênh.</summary>
    public string? Channel { get; set; }
    public string Status { get; set; } = "Unknown";
    public Guid? LastEventId { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
}

public class CrmConsentContactDto
{
    public Guid? ContactPointId { get; set; }
    public string ContactPointType { get; set; } = "Phone";
    public string ContactValue { get; set; } = string.Empty;
    public bool IsMasked { get; set; }
    public List<Guid> ParticipantIds { get; set; } = new();
    public string? ParticipantNames { get; set; }
    public List<CrmConsentCellDto> Cells { get; set; } = new();
}

public class CrmLeadConsentsDto
{
    public Guid LeadId { get; set; }
    public string ConsentSummary { get; set; } = "Unknown";
    public string? BrandCode { get; set; }
    public List<ConsentPurposeDto> Purposes { get; set; } = new();
    public List<CrmConsentContactDto> Contacts { get; set; } = new();
    public List<ConsentEventDto> Events { get; set; } = new();
    public bool CanManage { get; set; }
}

public class CrmConsentEvidenceDto
{
    public Guid DocumentId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
}

public class RecordCrmConsentRequest
{
    /// <summary>Người trong gia đình là chủ thể dữ liệu.</summary>
    public Guid ParticipantId { get; set; }

    /// <summary>Phone | Email — điểm liên lạc của chủ thể; học sinh không có SĐT/email thì dùng của người giám hộ.</summary>
    public string? ContactPointType { get; set; }
    public List<ConsentEventInput> Events { get; set; } = new();
}

// ---------------------------------------------------------------- Hiện thực hóa Party (FEAT-23, BR-CRM-032)

public static class CrmRealizeStatuses
{
    public const string Linked = "Linked";
    public const string WillCreate = "WillCreate";
    public const string NeedsDecision = "NeedsDecision";
    public const string Invalid = "Invalid";
    public const string Skipped = "Skipped";
}

public class CrmRealizeParticipantDto
{
    public Guid ParticipantId { get; set; }
    public string? FullName { get; set; }
    public string RelationToStudent { get; set; } = "Self";
    public bool IsStudent { get; set; }
    public bool IsLegalGuardian { get; set; }
    public bool IsPayer { get; set; }

    /// <summary>BR-CRM-032: học sinh, giám hộ, người chi trả bắt buộc có Party khi Won.</summary>
    public bool IsRequired { get; set; }

    /// <summary>Linked | WillCreate | NeedsDecision | Invalid | Skipped.</summary>
    public string Status { get; set; } = CrmRealizeStatuses.WillCreate;
    public Guid? PartyId { get; set; }
    public string? PartyCode { get; set; }
    public List<string> Issues { get; set; } = new();

    /// <summary>Party có sẵn khớp quy tắc CRM_CONVERT (đã che PII theo quyền).</summary>
    public List<DuplicateMatchDto> Candidates { get; set; } = new();
}

public class CrmRealizePreviewDto
{
    public Guid OpportunityId { get; set; }
    public Guid? StudentPartyId { get; set; }
    public List<CrmRealizeParticipantDto> Participants { get; set; } = new();

    /// <summary>Còn participant bắt buộc chưa đủ dữ liệu hoặc chưa xử lý trùng → chốt Won bị chặn.</summary>
    public bool IsBlocked => Participants.Any(p => p.IsRequired && p.Status is CrmRealizeStatuses.Invalid or CrmRealizeStatuses.NeedsDecision);
}

public class CrmRealizeDecisionDto
{
    public Guid ParticipantId { get; set; }

    /// <summary>UseExisting | CreateNew.</summary>
    public string Decision { get; set; } = "CreateNew";

    /// <summary>Party có sẵn (UseExisting) — phải nằm trong danh sách ứng viên.</summary>
    public Guid? PartyId { get; set; }
}

public class CrmRealizePartiesRequest
{
    public List<CrmRealizeDecisionDto> Decisions { get; set; } = new();

    /// <summary>Lý do khi tạo mới dù trùng (bắt buộc với quy tắc Chặn / quy tắc yêu cầu lý do).</summary>
    public string? Reason { get; set; }
    public string? RowVersion { get; set; }
}

public class CrmRealizeResultDto
{
    public Guid? StudentPartyId { get; set; }
    public int CreatedCount { get; set; }
    public int LinkedExistingCount { get; set; }
    public List<CrmRealizeParticipantDto> Participants { get; set; } = new();
}

/// <summary>Dữ kiện gia đình + đồng ý cho đánh giá điều kiện stage.</summary>
public sealed record CrmHouseholdGateFacts(
    IReadOnlyList<CrmLeadParticipant> Participants,
    IReadOnlySet<string> GrantedPurposes,
    DateTime? StudentDateOfBirth);

public interface ICrmHouseholdService
{
    Task<Result<CrmHouseholdDto>> GetAsync(Guid leadId, CancellationToken ct = default);
    Task<Result<CrmParticipantSaveResultDto>> AddParticipantAsync(Guid leadId, SaveCrmParticipantRequest request, CancellationToken ct = default);
    Task<Result<CrmParticipantSaveResultDto>> UpdateParticipantAsync(Guid leadId, Guid participantId, SaveCrmParticipantRequest request, CancellationToken ct = default);
    Task<Result<CrmHouseholdDto>> RemoveParticipantAsync(Guid leadId, Guid participantId, string? rowVersion, CancellationToken ct = default);

    Task<Result<CrmLeadConsentsDto>> GetConsentsAsync(Guid leadId, CancellationToken ct = default);
    Task<Result<CrmLeadConsentsDto>> RecordConsentsAsync(Guid leadId, RecordCrmConsentRequest request, CancellationToken ct = default);

    /// <summary>Tải ảnh / bản scan phiếu đồng ý giấy (PaperForm) → Doc_Documents; trả DocumentId để gửi kèm sự kiện.</summary>
    Task<Result<CrmConsentEvidenceDto>> UploadConsentEvidenceAsync(Guid leadId, Stream content, string fileName, string contentType, long length,
        CancellationToken ct = default);

    Task<Result<CrmRealizePreviewDto>> PreviewRealizeAsync(Guid opportunityId, CancellationToken ct = default);
    Task<Result<CrmRealizeResultDto>> RealizeAsync(Guid opportunityId, CrmRealizePartiesRequest request, CancellationToken ct = default);

    // ---- dùng nội bộ bởi lead / cơ hội / hợp nhất (không lưu) ----

    /// <summary>Tạo participant ban đầu cho lead mới theo người để lại thông tin (+ consents[] gắn liên hệ chính).</summary>
    Task<Result> StageInitialHouseholdAsync(CrmLead lead, CrmInitialHouseholdInput input, Guid? actorUserId, CancellationToken ct = default);

    /// <summary>Đồng bộ liên hệ chính khi sửa hồ sơ lead.</summary>
    Task SyncPrimaryContactAsync(CrmLead lead, CancellationToken ct = default);

    Task<CrmHouseholdGateFacts> GetGateFactsAsync(Guid leadId, string? brandCode, CancellationToken ct = default);

    /// <summary>Kế hoạch hiện thực hóa (không ghi) — dùng cho điều kiện Won.</summary>
    Task<CrmRealizePreviewDto> PlanRealizeAsync(Guid opportunityId, CancellationToken ct = default);

    /// <summary>Hiện thực hóa tự động khi Won (chỉ khi không cần quyết định) — thêm vào context, không lưu.</summary>
    Task<Result<CrmRealizeResultDto>> StageRealizeAsync(Guid opportunityId, CrmRealizePartiesRequest request, CancellationToken ct = default);

    /// <summary>Ghi consents[] gắn liên hệ chính của lead đã có (ingest trùng → touchpoint).</summary>
    Task<Result> StageConsentsForPrimaryAsync(CrmLead lead, IReadOnlyList<ConsentEventInput> consents, Guid? actorUserId, CancellationToken ct = default);
}

/// <summary>Thông tin gia đình khi tạo / nhập lead.</summary>
public class CrmInitialHouseholdInput
{
    public string? StudentName { get; set; }
    public DateTime? StudentDateOfBirth { get; set; }

    /// <summary>Quan hệ của người để lại thông tin khi là phụ huynh: Father | Mother | Guardian (mặc định Guardian).</summary>
    public string? SubmitterParentRelation { get; set; }
    public List<ConsentEventInput> Consents { get; set; } = new();
}

/// <summary>Read-side (stored procedure).</summary>
public interface ICrmHouseholdReadService
{
    Task<IReadOnlyList<CrmParticipantDto>> GetParticipantsAsync(Guid leadId, CancellationToken ct = default);
    Task<CrmLeadConsentReadModel> GetLeadConsentsAsync(Guid leadId, CancellationToken ct = default);
}

/// <summary>Điểm liên lạc của một người trong gia đình (dòng SP).</summary>
public class CrmConsentContactRow
{
    public Guid ParticipantId { get; set; }
    public string? ParticipantName { get; set; }
    public bool IsStudent { get; set; }
    public bool IsPrimaryContact { get; set; }
    public string RelationToStudent { get; set; } = "Other";
    public int DisplayOrder { get; set; }
    public string ContactPointType { get; set; } = "Phone";
    public string ContactValue { get; set; } = string.Empty;
    public Guid? ContactPointId { get; set; }
}

public sealed record CrmLeadConsentReadModel(
    IReadOnlyList<CrmConsentContactRow> Contacts,
    IReadOnlyList<ConsentStateDto> States,
    IReadOnlyList<ConsentEventDto> Events);
