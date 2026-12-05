using System.Security.Cryptography;
using System.Text;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Privacy;

// CR-PRV-01 — module PRIVACY (platform). Bảng: migration 0089 (Prv_*). CRM là nơi dùng đầu tiên (FEAT-22).
// Sự kiện đồng ý là append-only (BR-CRM-033): không có phương thức sửa / xóa; DB chặn UPDATE / DELETE bằng trigger.

public static class PrvChannels
{
    public const string Phone = "Phone";
    public const string Email = "Email";
    public const string Zalo = "Zalo";
    public const string Sms = "Sms";

    /// <summary>Kênh của sự kiện đồng ý (null = mọi kênh).</summary>
    public static readonly IReadOnlySet<string> All = new HashSet<string> { Phone, Email, Zalo, Sms };

    /// <summary>Loại điểm liên lạc (khóa nhận diện độc lập với Lead / Party).</summary>
    public static readonly IReadOnlySet<string> ContactPointTypes = new HashSet<string> { Phone, Email };
}

public static class PrvConsentActions
{
    public const string Grant = "Grant";
    public const string Withdraw = "Withdraw";
    public const string Deny = "Deny";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { Grant, Withdraw, Deny };
}

public static class PrvConsentStatuses
{
    public const string Granted = "Granted";
    public const string Withdrawn = "Withdrawn";
    public const string Denied = "Denied";
    public const string Unknown = "Unknown";

    public static string FromAction(string action) => action switch
    {
        PrvConsentActions.Grant => Granted,
        PrvConsentActions.Withdraw => Withdrawn,
        PrvConsentActions.Deny => Denied,
        _ => Unknown
    };
}

public static class PrvCaptureMethods
{
    public const string WebForm = "WebForm";
    public const string PaperForm = "PaperForm";
    public const string VerbalCall = "VerbalCall";
    public const string InPerson = "InPerson";
    public const string Import = "Import";
    public const string SelfService = "SelfService";
    public const string Unsubscribe = "Unsubscribe";

    /// <summary>Gắn thêm chủ thể (participant → Party khi chốt cơ hội): sao trạng thái hiện hành, không chép lịch sử.</summary>
    public const string SubjectLink = "SubjectLink";

    public static readonly IReadOnlySet<string> All = new HashSet<string>
    {
        WebForm, PaperForm, VerbalCall, InPerson, Import, SelfService, Unsubscribe, SubjectLink
    };

    /// <summary>Cách thu người dùng chọn được khi ghi tay.</summary>
    public static readonly IReadOnlySet<string> Manual = new HashSet<string> { PaperForm, VerbalCall, InPerson, Import };

    /// <summary>Bằng chứng yếu (TBD-CRM-08): Phase B có thể chặn marketing hàng loạt với bằng chứng Low.</summary>
    public static string EvidenceStrength(string method) => method == VerbalCall ? "Low" : "Normal";
}

public static class PrvSubjectTypes
{
    public const string CrmLeadParticipant = "CrmLeadParticipant";
    public const string Party = "Party";

    public static readonly IReadOnlySet<string> All = new HashSet<string> { CrmLeadParticipant, Party };
}

/// <summary>Mục đích xử lý dữ liệu (pháp chế quản lý — dữ liệu cấu hình, không phải code).</summary>
public class PrvConsentPurpose : BaseEntity
{
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public string? LegalBasisNote { get; private set; }
    public bool RequiresExplicitConsent { get; private set; } = true;

    /// <summary>Đồng ý theo từng thương hiệu (MARKETING_SAME_BRAND): sự kiện phải có BrandCode.</summary>
    public bool RequiresBrand { get; private set; }
    public bool IsActive { get; private set; } = true;
    public int DisplayOrder { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private PrvConsentPurpose() { }

    public PrvConsentPurpose(string code, string name, string? description, string? legalBasisNote, bool requiresExplicitConsent,
        bool requiresBrand, int displayOrder, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(code) || !global::System.Text.RegularExpressions.Regex.IsMatch(code.Trim().ToUpperInvariant(), "^[A-Z][A-Z0-9_]{1,49}$"))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_PURPOSE_CODE", "Mã mục đích chỉ gồm chữ in hoa, số, gạch dưới (2–50 ký tự).");
        Code = code.Trim().ToUpperInvariant();
        CreatedByUserId = actorUserId;
        Update(name, description, legalBasisNote, requiresExplicitConsent, requiresBrand, displayOrder, true, actorUserId);
    }

    public void Update(string name, string? description, string? legalBasisNote, bool requiresExplicitConsent, bool requiresBrand,
        int displayOrder, bool isActive, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_PURPOSE_NAME", "Tên mục đích không được để trống.");
        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        LegalBasisNote = string.IsNullOrWhiteSpace(legalBasisNote) ? null : legalBasisNote.Trim();
        RequiresExplicitConsent = requiresExplicitConsent;
        RequiresBrand = requiresBrand;
        DisplayOrder = displayOrder;
        IsActive = isActive;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

/// <summary>Thông báo bảo mật có phiên bản; bất biến sau Publish. Mỗi sự kiện đồng ý tham chiếu đúng phiên bản khách đã thấy.</summary>
public class PrvPrivacyNotice : BaseEntity
{
    public static class Statuses
    {
        public const string Draft = "Draft";
        public const string Published = "Published";
        public const string Retired = "Retired";
    }

    public string Code { get; private set; } = string.Empty;
    public string? BrandCode { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public int VersionNo { get; private set; }
    public string Language { get; private set; } = "vi";
    public string Title { get; private set; } = string.Empty;
    public string ContentMarkdown { get; private set; } = string.Empty;
    public string ContentHash { get; private set; } = string.Empty;
    public DateTime? EffectiveFrom { get; private set; }
    public string Status { get; private set; } = Statuses.Draft;
    public DateTime? PublishedAtUtc { get; private set; }
    public Guid? PublishedByUserId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private PrvPrivacyNotice() { }

    public PrvPrivacyNotice(string code, Guid legalEntityId, string? brandCode, int versionNo, string language, string title,
        string contentMarkdown, DateTime? effectiveFrom, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_NOTICE_CODE", "Mã thông báo bảo mật không được để trống.");
        if (versionNo < 1)
            throw new BusinessRuleViolationException("PRIVACY_INVALID_NOTICE_VERSION", "Số phiên bản phải từ 1.");
        Code = code.Trim().ToUpperInvariant();
        LegalEntityId = legalEntityId;
        BrandCode = string.IsNullOrWhiteSpace(brandCode) ? null : brandCode.Trim().ToUpperInvariant();
        VersionNo = versionNo;
        CreatedByUserId = actorUserId;
        UpdateDraft(language, title, contentMarkdown, effectiveFrom, actorUserId);
    }

    public void UpdateDraft(string language, string title, string contentMarkdown, DateTime? effectiveFrom, Guid? actorUserId)
    {
        if (Status != Statuses.Draft)
            throw new BusinessRuleViolationException("PRIVACY_NOTICE_IMMUTABLE", "Thông báo đã xuất bản là bất biến; tạo phiên bản mới để sửa.");
        if (string.IsNullOrWhiteSpace(title))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_NOTICE_TITLE", "Nhập tiêu đề thông báo.");
        if (string.IsNullOrWhiteSpace(contentMarkdown))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_NOTICE_CONTENT", "Nhập nội dung thông báo.");
        Language = string.IsNullOrWhiteSpace(language) ? "vi" : language.Trim().ToLowerInvariant();
        Title = title.Trim();
        ContentMarkdown = contentMarkdown.Trim();
        ContentHash = Sha256(ContentMarkdown);
        EffectiveFrom = effectiveFrom?.Date;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void Publish(Guid? actorUserId)
    {
        if (Status != Statuses.Draft)
            throw new BusinessRuleViolationException("PRIVACY_NOTICE_NOT_DRAFT", "Chỉ xuất bản được bản nháp.");
        Status = Statuses.Published;
        PublishedAtUtc = DateTime.UtcNow;
        PublishedByUserId = actorUserId;
        EffectiveFrom ??= DateTime.UtcNow.Date;
        MarkUpdated();
    }

    public void Retire(Guid? actorUserId)
    {
        if (Status != Statuses.Published)
            throw new BusinessRuleViolationException("PRIVACY_NOTICE_NOT_PUBLISHED", "Chỉ ngừng được thông báo đang xuất bản.");
        Status = Statuses.Retired;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public static string Sha256(string content) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(content))).ToLowerInvariant();
}

/// <summary>Điểm liên lạc (SĐT E.164 / email chuẩn hóa) — khóa nhận diện đồng ý, độc lập với Lead / Party.</summary>
public class PrvContactPoint
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string ChannelType { get; private set; } = PrvChannels.Phone;
    public string NormalizedValue { get; private set; } = string.Empty;
    public string ValueHash { get; private set; } = string.Empty;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private PrvContactPoint() { }

    public PrvContactPoint(string channelType, string normalizedValue)
    {
        if (!PrvChannels.ContactPointTypes.Contains(channelType))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_CONTACT_POINT", "Điểm liên lạc phải là Phone hoặc Email.");
        if (string.IsNullOrWhiteSpace(normalizedValue))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_CONTACT_POINT", "Giá trị điểm liên lạc không được để trống.");
        ChannelType = channelType;
        NormalizedValue = Normalize(channelType, normalizedValue);
        ValueHash = PrvPrivacyNotice.Sha256($"{ChannelType}:{NormalizedValue}");
    }

    public static string Normalize(string channelType, string value) =>
        channelType == PrvChannels.Email ? value.Trim().ToLowerInvariant() : value.Trim();
}

/// <summary>Sự kiện đồng ý — append-only (BR-CRM-033). Không có setter công khai, không có phương thức sửa.</summary>
public class PrvConsentEvent
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid ContactPointId { get; private set; }
    public string SubjectType { get; private set; } = PrvSubjectTypes.CrmLeadParticipant;
    public Guid SubjectId { get; private set; }
    public string PurposeCode { get; private set; } = string.Empty;

    /// <summary>null = mọi kênh.</summary>
    public string? Channel { get; private set; }

    /// <summary>null = mọi thương hiệu.</summary>
    public string? BrandCode { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public string Action { get; private set; } = PrvConsentActions.Grant;
    public string CaptureMethod { get; private set; } = PrvCaptureMethods.VerbalCall;
    public string EvidenceStrength { get; private set; } = "Normal";
    public Guid? PrivacyNoticeId { get; private set; }
    public string? EvidenceJson { get; private set; }
    public Guid? EvidenceDocumentId { get; private set; }
    public Guid? GuardianParticipantId { get; private set; }
    public Guid? CapturedByUserId { get; private set; }
    public DateTime OccurredAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private PrvConsentEvent() { }

    public PrvConsentEvent(Guid contactPointId, string subjectType, Guid subjectId, string purposeCode, string? channel, string? brandCode,
        Guid legalEntityId, string action, string captureMethod, Guid? privacyNoticeId, string? evidenceJson, Guid? evidenceDocumentId,
        Guid? guardianParticipantId, Guid? capturedByUserId, DateTime? occurredAtUtc = null)
    {
        if (!PrvSubjectTypes.All.Contains(subjectType))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_SUBJECT", "Loại chủ thể không hợp lệ.");
        if (!PrvConsentActions.All.Contains(action))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_ACTION", "Hành động phải là Grant, Withdraw hoặc Deny.");
        if (!PrvCaptureMethods.All.Contains(captureMethod))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_CAPTURE_METHOD", "Cách thu nhận không hợp lệ.");
        if (channel is not null && !PrvChannels.All.Contains(channel))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_CHANNEL", "Kênh không hợp lệ.");
        if (string.IsNullOrWhiteSpace(purposeCode))
            throw new BusinessRuleViolationException("PRIVACY_INVALID_PURPOSE_CODE", "Thiếu mục đích.");

        ContactPointId = contactPointId;
        SubjectType = subjectType;
        SubjectId = subjectId;
        PurposeCode = purposeCode.Trim().ToUpperInvariant();
        Channel = channel;
        BrandCode = string.IsNullOrWhiteSpace(brandCode) ? null : brandCode.Trim().ToUpperInvariant();
        LegalEntityId = legalEntityId;
        Action = action;
        CaptureMethod = captureMethod;
        EvidenceStrength = PrvCaptureMethods.EvidenceStrength(captureMethod);
        PrivacyNoticeId = privacyNoticeId;
        EvidenceJson = evidenceJson;
        EvidenceDocumentId = evidenceDocumentId;
        GuardianParticipantId = guardianParticipantId;
        CapturedByUserId = capturedByUserId;
        OccurredAtUtc = occurredAtUtc ?? DateTime.UtcNow;
    }
}

/// <summary>
/// Bản chiếu trạng thái theo (điểm liên lạc × mục đích × kênh × thương hiệu); tái dựng được từ Prv_ConsentEvents.
/// Tra cứu: sự kiện MỚI NHẤT trong các dòng áp dụng (kênh khớp hoặc null, thương hiệu khớp hoặc null) quyết định.
/// </summary>
public class PrvConsentState
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid ContactPointId { get; private set; }
    public string PurposeCode { get; private set; } = string.Empty;
    public string? Channel { get; private set; }
    public string? BrandCode { get; private set; }
    public string Status { get; private set; } = PrvConsentStatuses.Unknown;
    public Guid LastEventId { get; private set; }
    public DateTime LastEventAtUtc { get; private set; }
    public DateTime UpdatedAtUtc { get; private set; } = DateTime.UtcNow;
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private PrvConsentState() { }

    public PrvConsentState(PrvConsentEvent e)
    {
        ContactPointId = e.ContactPointId;
        PurposeCode = e.PurposeCode;
        Channel = e.Channel;
        BrandCode = e.BrandCode;
        Apply(e);
    }

    public void Apply(PrvConsentEvent e)
    {
        Status = PrvConsentStatuses.FromAction(e.Action);
        LastEventId = e.Id;
        LastEventAtUtc = e.OccurredAtUtc;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public bool Matches(string purposeCode, string? channel, string? brandCode) =>
        PurposeCode == purposeCode
        && (Channel is null || channel is null || Channel == channel)
        && (BrandCode is null || brandCode is null || BrandCode == brandCode);
}

/// <summary>Thiết lập quyền riêng tư theo pháp nhân (LegalEntityId null = mặc định tập đoàn). AS-A-07: ngưỡng tuổi cần người giám hộ.</summary>
public class PrvSetting
{
    public const int DefaultMinorAgeThreshold = 16;

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid? LegalEntityId { get; private set; }
    public int MinorAgeThreshold { get; private set; } = DefaultMinorAgeThreshold;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    private PrvSetting() { }

    public PrvSetting(Guid? legalEntityId, int minorAgeThreshold)
    {
        LegalEntityId = legalEntityId;
        SetMinorAgeThreshold(minorAgeThreshold);
    }

    public void SetMinorAgeThreshold(int value)
    {
        if (value is < 0 or > 25)
            throw new BusinessRuleViolationException("PRIVACY_INVALID_AGE_THRESHOLD", "Ngưỡng tuổi phải trong 0–25.");
        MinorAgeThreshold = value;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}
