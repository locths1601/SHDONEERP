using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Communication;

public static class CommPermissions
{
    public const string BrandManage = "comm.brand.manage";
    public const string TemplateManage = "comm.template.manage";
    public const string TemplateApprove = "comm.template.approve";
}

// ---------------------------------------------------------------- thương hiệu & danh tính gửi

public class CommBrandDto
{
    public Guid? Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string? EmailFooterHtml { get; set; }
    public string? SmsSignature { get; set; }
    public bool IsActive { get; set; } = true;
    public int SenderIdentityCount { get; set; }
    public int TemplateCount { get; set; }
    public int LeadCount { get; set; }
    public string? RowVersion { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }
}

/// <summary>Mã thương hiệu đang dùng trên lead / cơ hội / sổ đồng ý nhưng chưa có trong danh mục (dữ liệu cũ — chỉ báo, không chặn đọc).</summary>
public class CommUnmatchedBrandCodeDto
{
    public string BrandCode { get; set; } = string.Empty;
    public int LeadCount { get; set; }
    public int OpportunityCount { get; set; }
    public int ConsentCount { get; set; }
}

public class CommSenderIdentityDto
{
    public Guid? Id { get; set; }
    public string BrandCode { get; set; } = string.Empty;
    public string? BrandName { get; set; }
    public string Channel { get; set; } = string.Empty;
    public string ProviderCode { get; set; } = string.Empty;
    public string SenderAddress { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string? ConfigJson { get; set; }
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; } = true;
    public string? RowVersion { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }
}

// ---------------------------------------------------------------- mẫu tin

public class CommTemplateQuery
{
    public string? SearchTerm { get; set; }
    public string? Channel { get; set; }
    public string? BrandCode { get; set; }
    public string? MessageClass { get; set; }

    /// <summary>Active | Archived (mặc định Active).</summary>
    public string? Status { get; set; }

    /// <summary>true = chỉ mẫu có phiên bản đang chờ duyệt.</summary>
    public bool PendingApprovalOnly { get; set; }

    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class CommTemplateListItemDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Channel { get; set; } = string.Empty;
    public string? BrandCode { get; set; }
    public string? BrandName { get; set; }
    public string Language { get; set; } = "vi";
    public string MessageClass { get; set; } = string.Empty;
    public string? ConsentPurposeCode { get; set; }
    public string Status { get; set; } = string.Empty;
    public int? CurrentVersionNo { get; set; }
    public int LatestVersionNo { get; set; }
    public string? LatestVersionStatus { get; set; }
    public string? ExternalStatus { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class CommTemplateVersionDto
{
    public Guid Id { get; set; }
    public int VersionNo { get; set; }
    public string? Subject { get; set; }
    public string Body { get; set; } = string.Empty;
    public string? ParametersJson { get; set; }
    public string? ExternalTemplateId { get; set; }
    public string? ExternalStatus { get; set; }
    public string Status { get; set; } = string.Empty;
    public Guid? AuthorUserId { get; set; }
    public string? AuthorName { get; set; }
    public DateTime? SubmittedAtUtc { get; set; }
    public Guid? ApprovedByUserId { get; set; }
    public string? ApprovedByName { get; set; }
    public DateTime? ApprovedAtUtc { get; set; }
    public string? RejectReason { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class CommTemplateDetailDto : CommTemplateListItemDto
{
    public Guid? CurrentVersionId { get; set; }
    public bool AllowSmsFallback { get; set; }
    public Guid? FallbackTemplateId { get; set; }
    public string? FallbackTemplateCode { get; set; }
    public string? RowVersion { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }

    public List<CommTemplateVersionDto> Versions { get; set; } = new();

    // tính ở service
    public bool CanEdit { get; set; }
    public bool CanApprove { get; set; }
}

public class SaveCommTemplateRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Channel { get; set; } = string.Empty;
    public string? BrandCode { get; set; }
    public string Language { get; set; } = "vi";
    public string MessageClass { get; set; } = string.Empty;
    public string? ConsentPurposeCode { get; set; }
    public bool AllowSmsFallback { get; set; }
    public Guid? FallbackTemplateId { get; set; }
    public string? RowVersion { get; set; }

    /// <summary>Chỉ dùng khi tạo mới: nội dung phiên bản 1.</summary>
    public string? Subject { get; set; }
    public string? Body { get; set; }
    public string? ParametersJson { get; set; }
}

public class SaveCommTemplateDraftRequest
{
    public string? Subject { get; set; }
    public string Body { get; set; } = string.Empty;
    public string? ParametersJson { get; set; }
}

public class RejectCommTemplateRequest
{
    public string Reason { get; set; } = string.Empty;
}

public class CommTemplatePreviewRequest
{
    /// <summary>Có thì lấy kênh / loại tin / thương hiệu từ mẫu; nội dung lấy từ request (nếu có) hoặc phiên bản mới nhất.</summary>
    public Guid? TemplateId { get; set; }
    public string? Channel { get; set; }
    public string? MessageClass { get; set; }
    public string? BrandCode { get; set; }
    public string? Subject { get; set; }
    public string? Body { get; set; }
    public Guid? LeadId { get; set; }
    public Guid? OpportunityId { get; set; }
}

public class CommTemplatePreviewDto
{
    public string? Subject { get; set; }
    public string Body { get; set; } = string.Empty;
    public string? EmailFooterHtml { get; set; }

    /// <summary>Sample | Lead | Opportunity.</summary>
    public string Source { get; set; } = "Sample";
    public string? SourceLabel { get; set; }
    public List<string> MissingFields { get; set; } = new();
    public List<string> Errors { get; set; } = new();
    public List<string> Warnings { get; set; } = new();
    public int? SmsLength { get; set; }
    public int? SmsSegments { get; set; }
    public bool? SmsUnicode { get; set; }
}

public class CommMergeFieldDto
{
    public string Key { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string Sample { get; set; } = string.Empty;
}

/// <summary>Dữ liệu trộn cho xem trước (SP lọc phạm vi xem lead / cơ hội).</summary>
public class CommPreviewContextRow
{
    public string? LeadFullName { get; set; }
    public string? LeadCode { get; set; }
    public string? StudentFullName { get; set; }
    public string? ContactFullName { get; set; }
    public string? OwnerFullName { get; set; }
    public string? OwnerPhone { get; set; }
    public string? BranchName { get; set; }
    public string? BranchAddress { get; set; }
    public string? BrandCode { get; set; }
    public string? BrandName { get; set; }
    public string? ProgramName { get; set; }
    public string? IntakeName { get; set; }
    public DateTime? IntakeStartDate { get; set; }
    public string? OpportunityCode { get; set; }
    public DateTime? FollowUpAtUtc { get; set; }
}

public interface ICommReadService
{
    Task<IReadOnlyList<CommBrandDto>> GetBrandsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<CommUnmatchedBrandCodeDto>> GetUnmatchedBrandCodesAsync(CancellationToken ct = default);
    Task<IReadOnlyList<CommSenderIdentityDto>> GetSenderIdentitiesAsync(string? brandCode, CancellationToken ct = default);
    Task<PagedResult<CommTemplateListItemDto>> GetTemplatesAsync(CommTemplateQuery query, CancellationToken ct = default);
    Task<CommTemplateDetailDto?> GetTemplateAsync(Guid id, CancellationToken ct = default);
    Task<CommPreviewContextRow?> GetPreviewContextAsync(Guid? leadId, Guid? opportunityId, CancellationToken ct = default);
}

public interface ICommBrandService
{
    Task<Result<Guid>> SaveBrandAsync(Guid? id, CommBrandDto request, CancellationToken ct = default);
    Task<Result<Guid>> SaveSenderIdentityAsync(Guid? id, CommSenderIdentityDto request, CancellationToken ct = default);
}

public interface ICommTemplateService
{
    Task<Result<Guid>> CreateAsync(SaveCommTemplateRequest request, CancellationToken ct = default);
    Task<Result> UpdateAsync(Guid id, SaveCommTemplateRequest request, CancellationToken ct = default);
    Task<Result<Guid>> SaveDraftAsync(Guid id, SaveCommTemplateDraftRequest request, CancellationToken ct = default);
    Task<Result> SubmitAsync(Guid id, CancellationToken ct = default);
    Task<Result> ApproveAsync(Guid id, Guid versionId, CancellationToken ct = default);
    Task<Result> RejectAsync(Guid id, Guid versionId, string reason, CancellationToken ct = default);
    Task<Result> SetArchivedAsync(Guid id, bool archived, CancellationToken ct = default);
    Task<Result<CommTemplatePreviewDto>> PreviewAsync(CommTemplatePreviewRequest request, CancellationToken ct = default);
    Task<Result<CommTemplateDetailDto>> GetAsync(Guid id, CancellationToken ct = default);
}
