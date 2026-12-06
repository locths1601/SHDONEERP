namespace ShdOneErp.Application.Modules.EOffice.Files;

public sealed class EOfficeFileRuleDto
{
    public string Extension { get; init; } = string.Empty;
    public string Kind { get; init; } = string.Empty;
    public long MaxBytes { get; init; }
}

public sealed class EOfficeFilePolicyDto
{
    public int ChunkSizeBytes { get; init; }
    public IReadOnlyList<EOfficeFileRuleDto> Rules { get; init; } = Array.Empty<EOfficeFileRuleDto>();
}

public sealed class CreateEOfficeUploadRequest
{
    public Guid LegalEntityId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
}

/// <summary>Trạng thái phiên tải: phần nào đã nhận để trình duyệt gửi tiếp phần còn thiếu.</summary>
public sealed class EOfficeUploadSessionDto
{
    public Guid UploadId { get; init; }
    public string FileName { get; init; } = string.Empty;
    public string Kind { get; init; } = string.Empty;
    public long TotalBytes { get; init; }
    public int ChunkSizeBytes { get; init; }
    public int TotalChunks { get; init; }
    public string Status { get; init; } = string.Empty;
    public IReadOnlyList<int> ReceivedChunks { get; init; } = Array.Empty<int>();
    public Guid? AttachmentId { get; init; }
    public DateTime ExpiresAtUtc { get; init; }
}

/// <summary>Một dòng của sp_EOffice_UploadSession_GetById.</summary>
public sealed class EOfficeUploadSessionRow
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string OwnerType { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string Kind { get; set; } = string.Empty;
    public long TotalBytes { get; set; }
    public int ChunkSizeBytes { get; set; }
    public int TotalChunks { get; set; }
    public string Status { get; set; } = string.Empty;
    public Guid? AttachmentId { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
}

/// <summary>Tệp đính kèm (dòng của sp_EOffice_Attachment_GetById / GetByOwner).</summary>
public sealed class EOfficeAttachmentDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string OwnerType { get; set; } = string.Empty;
    public Guid? OwnerId { get; set; }
    public Guid DocumentId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string Extension { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public string Kind { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public string PreviewStatus { get; set; } = string.Empty;
    public Guid? PreviewDocumentId { get; set; }
    public string? PreviewContentType { get; set; }
    public Guid? PosterDocumentId { get; set; }
    public int SortOrder { get; set; }
    public Guid UploadedByUserId { get; set; }
    public DateTime CreatedAtUtc { get; set; }

    public bool HasPreview => PreviewDocumentId.HasValue;
    public bool HasPoster => PosterDocumentId.HasValue;
}

/// <summary>Bản nào của tệp cần mở.</summary>
public enum EOfficeFileVariant
{
    /// <summary>Tệp gốc.</summary>
    Original,
    /// <summary>Bản xem do tiến trình nền tạo (PDF của tệp Office, MP4 của video lạ, JPG của HEIC).</summary>
    Preview,
    /// <summary>Ảnh bìa video.</summary>
    Poster
}

/// <summary>Nội dung tệp đã kiểm quyền. Luồng tệp trên đĩa tua được, nên endpoint trả theo HTTP Range.</summary>
public sealed class EOfficeFileContent
{
    public Stream Content { get; init; } = Stream.Null;
    public string ContentType { get; init; } = "application/octet-stream";
    public string FileName { get; init; } = "file";
}

public sealed class IssueEOfficeMediaTokensRequest
{
    public List<Guid> AttachmentIds { get; set; } = new();
}

/// <summary>Mã xem một tệp, kèm trạng thái bản xem để giao diện chọn cách hiển thị.</summary>
public sealed class EOfficeMediaTokenDto
{
    public Guid AttachmentId { get; init; }
    public string Token { get; init; } = string.Empty;
    public DateTime ExpiresAtUtc { get; init; }
    public string PreviewStatus { get; init; } = string.Empty;
    public bool HasPreview { get; init; }
    public bool HasPoster { get; init; }
}
