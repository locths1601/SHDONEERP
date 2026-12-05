using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Privacy;

// CR-PRV-01 — module PRIVACY (platform). CRM gọi qua IPrivacyConsentLedger; API riêng ở /api/v1/privacy.

public static class PrivacyPermissions
{
    /// <summary>Quản lý mục đích, thông báo bảo mật, tra cứu theo điểm liên lạc / chủ thể.</summary>
    public const string Admin = "privacy.consent.admin";

    /// <summary>Xuất bằng chứng đồng ý của một chủ thể.</summary>
    public const string Export = "privacy.consent.export";

    // Quyền CRM dùng cho màn lead / cơ hội (đã seed ở 0071)
    public const string CrmConsentView = "crm.consent.view";
    public const string CrmConsentManage = "crm.consent.manage";
}

/// <summary>Một sự kiện đồng ý gửi kèm khi thu thập (form web, ingest, nhập tay) — khối consents[] của đặc tả §6.7.</summary>
public class ConsentEventInput
{
    public string PurposeCode { get; set; } = string.Empty;

    /// <summary>Grant | Withdraw | Deny.</summary>
    public string Action { get; set; } = "Grant";

    /// <summary>Phone | Email | Zalo | Sms; null = mọi kênh.</summary>
    public string? Channel { get; set; }

    /// <summary>null = mọi thương hiệu (mục đích RequiresBrand thì lấy theo thương hiệu của lead).</summary>
    public string? BrandCode { get; set; }

    /// <summary>WebForm | PaperForm | VerbalCall | InPerson | Import | SelfService | Unsubscribe.</summary>
    public string CaptureMethod { get; set; } = "VerbalCall";

    public Guid? PrivacyNoticeId { get; set; }
    public string? PrivacyNoticeCode { get; set; }
    public int? PrivacyNoticeVersion { get; set; }

    public string? Note { get; set; }
    public string? SourceUrl { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }

    /// <summary>Nhật ký cuộc gọi chứa lời đồng ý (VerbalCall).</summary>
    public Guid? ConsultationLogId { get; set; }

    /// <summary>Ảnh / bản scan (PaperForm bắt buộc) — Doc_Documents.</summary>
    public Guid? EvidenceDocumentId { get; set; }

    /// <summary>Người giám hộ (participant IsLegalGuardian) khi chủ thể là học sinh dưới ngưỡng tuổi.</summary>
    public Guid? GuardianParticipantId { get; set; }

    public DateTime? OccurredAtUtc { get; set; }
}

/// <summary>Chủ thể + điểm liên lạc của một lần ghi (do module gọi xác định).</summary>
public sealed record ConsentSubject(
    string SubjectType,
    Guid SubjectId,
    Guid LegalEntityId,
    string ContactPointType,
    string ContactValue,
    bool IsMinor,
    IReadOnlySet<Guid> ValidGuardianIds,
    string? DefaultBrandCode);

public class ConsentCheckResultDto
{
    public bool Allowed { get; set; }

    /// <summary>Granted | Withdrawn | Denied | Unknown. Unknown không bao giờ là đồng ý (BR-CRM-033).</summary>
    public string Status { get; set; } = "Unknown";
    public Guid? EventId { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
}

public class ConsentPurposeDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? LegalBasisNote { get; set; }
    public bool RequiresExplicitConsent { get; set; }
    public bool RequiresBrand { get; set; }
    public bool IsActive { get; set; }
    public int DisplayOrder { get; set; }
    public string? RowVersion { get; set; }

    /// <summary>RowVersion từ SP (map sang base64 ở read service).</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }
}

public class SaveConsentPurposeRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? LegalBasisNote { get; set; }
    public bool RequiresExplicitConsent { get; set; } = true;
    public bool RequiresBrand { get; set; }
    public bool IsActive { get; set; } = true;
    public int DisplayOrder { get; set; }
    public string? RowVersion { get; set; }
}

public class PrivacyNoticeDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string? BrandCode { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public int VersionNo { get; set; }
    public string Language { get; set; } = "vi";
    public string Title { get; set; } = string.Empty;
    public string ContentMarkdown { get; set; } = string.Empty;
    public string ContentHash { get; set; } = string.Empty;
    public DateTime? EffectiveFrom { get; set; }
    public string Status { get; set; } = "Draft";
    public DateTime? PublishedAtUtc { get; set; }
    public string? PublishedByName { get; set; }
    public int EventCount { get; set; }
    public string? RowVersion { get; set; }

    /// <summary>RowVersion từ SP (map sang base64 ở read service).</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }
}

public class SavePrivacyNoticeRequest
{
    /// <summary>Tạo mới: mã + pháp nhân (+ thương hiệu). Bản nháp kế tiếp của mã đã có: để hệ thống tự tăng phiên bản.</summary>
    public string Code { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string? BrandCode { get; set; }
    public string Language { get; set; } = "vi";
    public string Title { get; set; } = string.Empty;
    public string ContentMarkdown { get; set; } = string.Empty;
    public DateTime? EffectiveFrom { get; set; }
    public string? RowVersion { get; set; }
}

public class ConsentStateDto
{
    public Guid ContactPointId { get; set; }
    public string ContactPointType { get; set; } = string.Empty;
    public string ContactValue { get; set; } = string.Empty;
    public string PurposeCode { get; set; } = string.Empty;
    public string? PurposeName { get; set; }
    public string? Channel { get; set; }
    public string? BrandCode { get; set; }
    public string Status { get; set; } = "Unknown";
    public Guid LastEventId { get; set; }
    public DateTime LastEventAtUtc { get; set; }
}

public class ConsentEventDto
{
    public Guid Id { get; set; }
    public Guid ContactPointId { get; set; }
    public string ContactPointType { get; set; } = string.Empty;
    public string ContactValue { get; set; } = string.Empty;
    public string SubjectType { get; set; } = string.Empty;
    public Guid SubjectId { get; set; }
    public string? SubjectName { get; set; }
    public string PurposeCode { get; set; } = string.Empty;
    public string? PurposeName { get; set; }
    public string? Channel { get; set; }
    public string? BrandCode { get; set; }
    public string Action { get; set; } = string.Empty;
    public string CaptureMethod { get; set; } = string.Empty;
    public string EvidenceStrength { get; set; } = "Normal";
    public Guid? PrivacyNoticeId { get; set; }
    public string? PrivacyNoticeCode { get; set; }
    public int? PrivacyNoticeVersion { get; set; }
    public string? EvidenceJson { get; set; }
    public Guid? EvidenceDocumentId { get; set; }
    public Guid? GuardianParticipantId { get; set; }
    public string? GuardianName { get; set; }
    public Guid? CapturedByUserId { get; set; }
    public string? CapturedByName { get; set; }
    public DateTime OccurredAtUtc { get; set; }
}

/// <summary>Tra cứu theo điểm liên lạc (quản trị) — trạng thái hiện hành + lịch sử.</summary>
public class ContactPointConsentsDto
{
    public Guid? ContactPointId { get; set; }
    public string ContactPointType { get; set; } = string.Empty;
    public string ContactValue { get; set; } = string.Empty;
    public List<ConsentStateDto> States { get; set; } = new();
    public List<ConsentEventDto> Events { get; set; } = new();
}

public class ConsentReconciliationRowDto
{
    /// <summary>ConsentSummary | Source.</summary>
    public string Dimension { get; set; } = string.Empty;
    public string Key { get; set; } = string.Empty;
    public string? Label { get; set; }
    public int LeadCount { get; set; }
    public int GrantedCount { get; set; }
    public int PartialCount { get; set; }
    public int UnknownCount { get; set; }
    public int WithdrawnCount { get; set; }
}

public class ConsentReconciliationQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
}

/// <summary>Ghi sự kiện trực tiếp (quản trị, chủ thể Party hoặc participant).</summary>
public class RecordConsentEventsRequest
{
    public string SubjectType { get; set; } = "Party";
    public Guid SubjectId { get; set; }
    public Guid LegalEntityId { get; set; }

    /// <summary>Phone | Email.</summary>
    public string ContactPointType { get; set; } = "Phone";
    public string ContactValue { get; set; } = string.Empty;
    public List<ConsentEventInput> Events { get; set; } = new();
}

public class PrivacySettingDto
{
    public Guid? LegalEntityId { get; set; }
    public int MinorAgeThreshold { get; set; }
}

/// <summary>Lõi sổ đồng ý: kiểm tra + thêm sự kiện + cập nhật bản chiếu trạng thái (KHÔNG SaveChanges).</summary>
public interface IPrivacyConsentLedger
{
    /// <summary>
    /// Thêm sự kiện vào DbContext (lưu cùng transaction với nghiệp vụ gọi). Lỗi → DbContext không bị thay đổi.
    /// Mã lỗi: PRIVACY_PURPOSE_NOT_FOUND, PRIVACY_BRAND_REQUIRED, PRIVACY_NOTICE_REQUIRED, PRIVACY_EVIDENCE_REQUIRED,
    /// PRIVACY_GUARDIAN_REQUIRED, VALIDATION_ERROR.
    /// </summary>
    Task<Result<IReadOnlyList<Guid>>> StageEventsAsync(ConsentSubject subject, IReadOnlyList<ConsentEventInput> inputs, Guid? actorUserId, CancellationToken ct = default);

    /// <summary>Tra trạng thái hiện hành (đọc DB, gồm cả thay đổi chưa lưu trong context).</summary>
    Task<ConsentCheckResultDto> CheckAsync(string contactPointType, string contactValue, string purposeCode, string? channel, string? brandCode, CancellationToken ct = default);

    /// <summary>Ngưỡng tuổi cần người giám hộ của pháp nhân (AS-A-07, mặc định 16).</summary>
    Task<int> GetMinorAgeThresholdAsync(Guid legalEntityId, CancellationToken ct = default);

    /// <summary>Trạng thái hiện hành (đã lưu + đang chờ trong context) của các điểm liên lạc.</summary>
    Task<IReadOnlyList<ShdOneErp.Domain.Entities.Privacy.PrvConsentState>> GetStatesAsync(IReadOnlyCollection<Guid> contactPointIds, CancellationToken ct = default);

    /// <summary>Tìm Id điểm liên lạc đã có (không tạo mới).</summary>
    Task<Guid?> FindContactPointAsync(string contactPointType, string contactValue, CancellationToken ct = default);

    /// <summary>Gắn thêm chủ thể mới cho trạng thái hiện hành của một điểm liên lạc (participant → Party khi chốt), không chép lịch sử.</summary>
    Task StageSubjectLinkAsync(Guid contactPointId, string fromSubjectType, Guid fromSubjectId, string toSubjectType, Guid toSubjectId,
        Guid legalEntityId, Guid? actorUserId, CancellationToken ct = default);
}

public interface IPrivacyAdminService
{
    Task<Result<ConsentPurposeDto>> CreatePurposeAsync(SaveConsentPurposeRequest request, CancellationToken ct = default);
    Task<Result<ConsentPurposeDto>> UpdatePurposeAsync(Guid id, SaveConsentPurposeRequest request, CancellationToken ct = default);
    Task<Result<PrivacyNoticeDto>> CreateNoticeAsync(SavePrivacyNoticeRequest request, CancellationToken ct = default);
    Task<Result<PrivacyNoticeDto>> UpdateNoticeAsync(Guid id, SavePrivacyNoticeRequest request, CancellationToken ct = default);
    Task<Result<PrivacyNoticeDto>> PublishNoticeAsync(Guid id, string? rowVersion, CancellationToken ct = default);
    Task<Result<PrivacySettingDto>> SetMinorAgeThresholdAsync(PrivacySettingDto request, CancellationToken ct = default);
    Task<Result<IReadOnlyList<Guid>>> RecordEventsAsync(RecordConsentEventsRequest request, CancellationToken ct = default);
}

/// <summary>Read-side (stored procedure).</summary>
public interface IPrivacyReadService
{
    Task<IReadOnlyList<ConsentPurposeDto>> GetPurposesAsync(bool includeInactive, CancellationToken ct = default);
    Task<IReadOnlyList<PrivacyNoticeDto>> GetNoticesAsync(Guid? legalEntityId, string? status, CancellationToken ct = default);
    Task<ContactPointConsentsDto> GetByContactPointAsync(string contactPointType, string contactValue, CancellationToken ct = default);
    Task<IReadOnlyList<ConsentEventDto>> GetBySubjectAsync(string subjectType, Guid subjectId, CancellationToken ct = default);
    Task<ConsentCheckResultDto> CheckAsync(string contactPointType, string contactValue, string purposeCode, string? channel, string? brandCode, CancellationToken ct = default);
    Task<IReadOnlyList<ConsentReconciliationRowDto>> GetReconciliationAsync(ConsentReconciliationQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<PrivacySettingDto>> GetSettingsAsync(CancellationToken ct = default);
}
