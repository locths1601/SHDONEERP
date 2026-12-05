using System.Text.RegularExpressions;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Communication;

// CRM Phase B — B4 (FEAT-18): thương hiệu, danh tính gửi, mẫu tin có phiên bản + duyệt. Tầng platform, tiền tố Comm_.

public static class CommChannels
{
    public const string Email = "Email";
    public const string Zns = "Zns";
    public const string ZaloOa = "ZaloOa";
    public const string Sms = "Sms";
    public static readonly IReadOnlyList<string> All = new[] { Email, Zns, ZaloOa, Sms };
}

public static class CommMessageClasses
{
    public const string Transactional = "Transactional";
    public const string CustomerCare = "CustomerCare";
    public const string Marketing = "Marketing";
    public static readonly IReadOnlyList<string> All = new[] { Transactional, CustomerCare, Marketing };
}

public static class CommProviders
{
    public const string Sandbox = "Sandbox";
    public const string SmtpQueue = "SmtpQueue";
    public const string ZaloOpenApi = "ZaloOpenApi";
    public static readonly IReadOnlyList<string> All = new[] { Sandbox, SmtpQueue, ZaloOpenApi };
}

public class CommBrand : BaseEntity
{
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public Guid LegalEntityId { get; private set; }
    public Guid? LogoDocumentId { get; private set; }
    public string? EmailFooterHtml { get; private set; }
    public string? SmsSignature { get; private set; }
    public bool IsActive { get; private set; } = true;
    public Guid? UpdatedByUserId { get; private set; }

    private CommBrand() { }

    public CommBrand(string code, string name, Guid legalEntityId, string? emailFooterHtml, string? smsSignature, Guid? actorUserId)
    {
        var c = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (!Regex.IsMatch(c, "^[A-Z0-9_]{2,40}$"))
            throw new BusinessRuleViolationException("COMM_BRAND_INVALID_CODE", "Mã thương hiệu chỉ gồm chữ in hoa, số, gạch dưới (2–40 ký tự).");
        Code = c;
        Update(name, legalEntityId, emailFooterHtml, smsSignature, true, actorUserId);
    }

    public void Update(string name, Guid legalEntityId, string? emailFooterHtml, string? smsSignature, bool isActive, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("COMM_BRAND_INVALID_NAME", "Nhập tên thương hiệu.");
        if (smsSignature is { Length: > 30 })
            throw new BusinessRuleViolationException("COMM_BRAND_INVALID_SIGNATURE", "Chữ ký SMS tối đa 30 ký tự.");
        Name = name.Trim();
        LegalEntityId = legalEntityId;
        EmailFooterHtml = string.IsNullOrWhiteSpace(emailFooterHtml) ? null : emailFooterHtml.Trim();
        SmsSignature = string.IsNullOrWhiteSpace(smsSignature) ? null : smsSignature.Trim();
        IsActive = isActive;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

/// <summary>Danh tính gửi theo (thương hiệu × kênh). Bí mật nhà cung cấp không lưu DB — ConfigJson chỉ chứa SecretRef.</summary>
public class CommSenderIdentity : BaseEntity
{
    public string BrandCode { get; private set; } = string.Empty;
    public string Channel { get; private set; } = CommChannels.Email;
    public string ProviderCode { get; private set; } = CommProviders.Sandbox;
    public string SenderAddress { get; private set; } = string.Empty;
    public string DisplayName { get; private set; } = string.Empty;
    public string? ConfigJson { get; private set; }
    public bool IsDefault { get; private set; }
    public bool IsActive { get; private set; } = true;
    public Guid? UpdatedByUserId { get; private set; }

    private CommSenderIdentity() { }

    public CommSenderIdentity(string brandCode, string channel, string providerCode, string senderAddress, string displayName, string? configJson,
        bool isDefault, Guid? actorUserId)
    {
        BrandCode = brandCode;
        if (!CommChannels.All.Contains(channel))
            throw new BusinessRuleViolationException("COMM_INVALID_CHANNEL", "Kênh phải là Email, Zns, ZaloOa hoặc Sms.");
        Channel = channel;
        Update(providerCode, senderAddress, displayName, configJson, isDefault, true, actorUserId);
    }

    public void Update(string providerCode, string senderAddress, string displayName, string? configJson, bool isDefault, bool isActive, Guid? actorUserId)
    {
        if (!CommProviders.All.Contains(providerCode))
            throw new BusinessRuleViolationException("COMM_INVALID_PROVIDER", $"Nhà cung cấp phải thuộc: {string.Join(", ", CommProviders.All)}.");
        if (providerCode == CommProviders.SmtpQueue && Channel != CommChannels.Email)
            throw new BusinessRuleViolationException("COMM_INVALID_PROVIDER", "SmtpQueue chỉ dùng cho kênh Email.");
        if (string.IsNullOrWhiteSpace(senderAddress))
            throw new BusinessRuleViolationException("COMM_INVALID_SENDER", "Nhập địa chỉ gửi (email / OA id / brandname).");
        if (string.IsNullOrWhiteSpace(displayName))
            throw new BusinessRuleViolationException("COMM_INVALID_SENDER", "Nhập tên hiển thị.");
        ProviderCode = providerCode;
        SenderAddress = senderAddress.Trim();
        DisplayName = displayName.Trim();
        ConfigJson = string.IsNullOrWhiteSpace(configJson) ? null : configJson.Trim();
        IsDefault = isDefault;
        IsActive = isActive;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void ClearDefault()
    {
        IsDefault = false;
        MarkUpdated();
    }
}

public class CommTemplate : BaseEntity
{
    public static class Statuses
    {
        public const string Active = "Active";
        public const string Archived = "Archived";
    }

    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string Channel { get; private set; } = CommChannels.Email;
    public string? BrandCode { get; private set; }
    public string Language { get; private set; } = "vi";
    public string MessageClass { get; private set; } = CommMessageClasses.CustomerCare;
    public string? ConsentPurposeCode { get; private set; }
    public Guid? CurrentVersionId { get; private set; }
    public bool AllowSmsFallback { get; private set; }
    public Guid? FallbackTemplateId { get; private set; }
    public string Status { get; private set; } = Statuses.Active;
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public ICollection<CommTemplateVersion> Versions { get; private set; } = new List<CommTemplateVersion>();

    private CommTemplate() { }

    public CommTemplate(string code, string name, string channel, string? brandCode, string language, string messageClass, string? consentPurposeCode,
        bool allowSmsFallback, Guid? fallbackTemplateId, Guid? actorUserId)
    {
        var c = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (!Regex.IsMatch(c, "^[A-Z0-9_\\-]{2,60}$"))
            throw new BusinessRuleViolationException("COMM_TEMPLATE_INVALID_CODE", "Mã mẫu chỉ gồm chữ in hoa, số, gạch dưới / gạch ngang (2–60 ký tự).");
        if (!CommChannels.All.Contains(channel))
            throw new BusinessRuleViolationException("COMM_INVALID_CHANNEL", "Kênh phải là Email, Zns, ZaloOa hoặc Sms.");
        Code = c;
        Channel = channel;
        CreatedByUserId = actorUserId;
        Update(name, brandCode, language, messageClass, consentPurposeCode, allowSmsFallback, fallbackTemplateId, actorUserId);
    }

    public void Update(string name, string? brandCode, string language, string messageClass, string? consentPurposeCode, bool allowSmsFallback,
        Guid? fallbackTemplateId, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("COMM_TEMPLATE_INVALID_NAME", "Nhập tên mẫu.");
        if (!CommMessageClasses.All.Contains(messageClass))
            throw new BusinessRuleViolationException("COMM_TEMPLATE_INVALID_CLASS", "Loại tin phải là Transactional, CustomerCare hoặc Marketing.");
        if (allowSmsFallback && (Channel != CommChannels.Zns || messageClass == CommMessageClasses.Marketing))
            throw new BusinessRuleViolationException("COMM_TEMPLATE_INVALID_FALLBACK", "Chỉ mẫu ZNS không phải Marketing mới được dự phòng sang SMS (BR-CRM-041).");
        if (allowSmsFallback && fallbackTemplateId is null)
            throw new BusinessRuleViolationException("COMM_TEMPLATE_INVALID_FALLBACK", "Chọn mẫu SMS dự phòng.");
        Name = name.Trim();
        BrandCode = string.IsNullOrWhiteSpace(brandCode) ? null : brandCode.Trim().ToUpperInvariant();
        Language = string.IsNullOrWhiteSpace(language) ? "vi" : language.Trim().ToLowerInvariant();
        MessageClass = messageClass;
        ConsentPurposeCode = string.IsNullOrWhiteSpace(consentPurposeCode) ? null : consentPurposeCode.Trim().ToUpperInvariant();
        AllowSmsFallback = allowSmsFallback;
        FallbackTemplateId = allowSmsFallback ? fallbackTemplateId : null;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void SetCurrentVersion(Guid versionId)
    {
        CurrentVersionId = versionId;
        MarkUpdated();
    }

    public void Archive(Guid? actorUserId)
    {
        Status = Statuses.Archived;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void Restore(Guid? actorUserId)
    {
        Status = Statuses.Active;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }
}

/// <summary>Phiên bản mẫu: Draft → PendingApproval → Approved | Rejected; bản Approved bất biến, bản mới duyệt thay bản cũ (Superseded).</summary>
public class CommTemplateVersion
{
    public static class Statuses
    {
        public const string Draft = "Draft";
        public const string PendingApproval = "PendingApproval";
        public const string Approved = "Approved";
        public const string Rejected = "Rejected";
        public const string Superseded = "Superseded";
    }

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid TemplateId { get; private set; }
    public int VersionNo { get; private set; }
    public string? Subject { get; private set; }
    public string Body { get; private set; } = string.Empty;
    public string? ParametersJson { get; private set; }
    public string? ExternalTemplateId { get; private set; }
    public string? ExternalStatus { get; private set; }
    public string Status { get; private set; } = Statuses.Draft;
    public Guid? AuthorUserId { get; private set; }
    public DateTime? SubmittedAtUtc { get; private set; }
    public Guid? ApprovedByUserId { get; private set; }
    public DateTime? ApprovedAtUtc { get; private set; }
    public string? RejectReason { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private CommTemplateVersion() { }

    public CommTemplateVersion(Guid templateId, int versionNo, string? subject, string body, string? parametersJson, Guid? authorUserId)
    {
        TemplateId = templateId;
        VersionNo = versionNo;
        AuthorUserId = authorUserId;
        SetContent(subject, body, parametersJson);
    }

    public bool IsEditable => Status is Statuses.Draft or Statuses.Rejected;

    public void SetContent(string? subject, string body, string? parametersJson)
    {
        if (!IsEditable)
            throw new BusinessRuleViolationException("COMM_VERSION_LOCKED", "Chỉ sửa được bản nháp hoặc bản bị từ chối.");
        if (string.IsNullOrWhiteSpace(body))
            throw new BusinessRuleViolationException("COMM_TEMPLATE_EMPTY_BODY", "Nhập nội dung mẫu.");
        Subject = string.IsNullOrWhiteSpace(subject) ? null : subject.Trim();
        Body = body;
        ParametersJson = string.IsNullOrWhiteSpace(parametersJson) ? null : parametersJson;
        if (Status == Statuses.Rejected) Status = Statuses.Draft;
        RejectReason = null;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Submit()
    {
        if (!IsEditable)
            throw new BusinessRuleViolationException("COMM_VERSION_INVALID_STATE", "Chỉ gửi duyệt được bản nháp.");
        Status = Statuses.PendingApproval;
        SubmittedAtUtc = DateTime.UtcNow;
        RejectReason = null;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Approve(Guid? approverUserId)
    {
        if (Status != Statuses.PendingApproval)
            throw new BusinessRuleViolationException("COMM_VERSION_INVALID_STATE", "Chỉ duyệt được bản đang chờ duyệt.");
        Status = Statuses.Approved;
        ApprovedByUserId = approverUserId;
        ApprovedAtUtc = DateTime.UtcNow;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Reject(Guid? approverUserId, string reason)
    {
        if (Status != Statuses.PendingApproval)
            throw new BusinessRuleViolationException("COMM_VERSION_INVALID_STATE", "Chỉ từ chối được bản đang chờ duyệt.");
        if (string.IsNullOrWhiteSpace(reason))
            throw new BusinessRuleViolationException("COMM_REJECT_REASON_REQUIRED", "Nhập lý do từ chối.");
        Status = Statuses.Rejected;
        ApprovedByUserId = approverUserId;
        RejectReason = reason.Trim();
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public void Supersede()
    {
        Status = Statuses.Superseded;
        UpdatedAtUtc = DateTime.UtcNow;
    }

    /// <summary>ZNS: trạng thái mẫu phía nhà cung cấp (Sandbox duyệt ngay).</summary>
    public void SetExternal(string externalTemplateId, string externalStatus)
    {
        ExternalTemplateId = externalTemplateId;
        ExternalStatus = externalStatus;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}
