using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.EOffice;

/// <summary>Nhóm tệp quyết định cách xem trực tiếp (SPEC Bảng tin §4.4).</summary>
public static class EOfficeFileKinds
{
    public const string Image = "Image";
    public const string Video = "Video";
    public const string Pdf = "Pdf";
    public const string Office = "Office";
    public const string Other = "Other";
}

/// <summary>Trạng thái bản xem trực tiếp của một tệp đính kèm.</summary>
public static class EOfficePreviewStatuses
{
    /// <summary>Tệp gốc trình duyệt xem được ngay (ảnh thường, PDF, MP4/WEBM).</summary>
    public const string Ready = "Ready";
    /// <summary>Chờ tiến trình nền chuyển đổi (Office → PDF, video lạ → MP4, HEIC → JPG).</summary>
    public const string Pending = "Pending";
    public const string Processing = "Processing";
    /// <summary>Chuyển đổi lỗi: không xem trực tiếp được, vẫn tải về được.</summary>
    public const string Failed = "Failed";
    /// <summary>Định dạng không có bản xem (ZIP, TXT…): chỉ hiện biểu tượng và nút tải.</summary>
    public const string NotApplicable = "NotApplicable";
}

public static class EOfficeUploadStatuses
{
    public const string Open = "Open";
    public const string Completed = "Completed";
    public const string Cancelled = "Cancelled";
}

/// <summary>
/// Phiên tải tệp theo từng phần (EO-M1). Phiên giữ khai báo tệp đã được kiểm (định dạng, dung lượng, quyền tải tại pháp nhân);
/// các phần tệp nằm trong kho tạm cho tới khi hoàn tất. Mất mạng giữa chừng thì hỏi phiên xem đã nhận phần nào rồi gửi tiếp.
/// </summary>
public class EOfficeUploadSession : BaseEntity
{
    public const int FileNameMaxLength = 255;

    public Guid LegalEntityId { get; private set; }
    public string OwnerType { get; private set; } = string.Empty;
    public Guid UserId { get; private set; }
    public string FileName { get; private set; } = string.Empty;
    public string Extension { get; private set; } = string.Empty;
    public string ContentType { get; private set; } = string.Empty;
    public string Kind { get; private set; } = string.Empty;
    public long TotalBytes { get; private set; }
    public int ChunkSizeBytes { get; private set; }
    public int TotalChunks { get; private set; }
    public string Status { get; private set; } = EOfficeUploadStatuses.Open;
    public Guid? AttachmentId { get; private set; }
    public DateTime ExpiresAtUtc { get; private set; }

    private EOfficeUploadSession() { }

    public EOfficeUploadSession(Guid legalEntityId, string ownerType, Guid userId, string fileName, string extension, string contentType,
        string kind, long totalBytes, int chunkSizeBytes, DateTime expiresAtUtc)
    {
        if (totalBytes <= 0) throw new BusinessRuleViolationException("EOFFICE_INVALID_FILE_SIZE", "Dung lượng tệp không hợp lệ.");
        if (chunkSizeBytes <= 0) throw new BusinessRuleViolationException("EOFFICE_INVALID_CHUNK_SIZE", "Kích thước phần tệp không hợp lệ.");
        LegalEntityId = legalEntityId;
        OwnerType = ownerType;
        UserId = userId;
        FileName = fileName;
        Extension = extension;
        ContentType = contentType;
        Kind = kind;
        TotalBytes = totalBytes;
        ChunkSizeBytes = chunkSizeBytes;
        TotalChunks = (int)((totalBytes + chunkSizeBytes - 1) / chunkSizeBytes);
        ExpiresAtUtc = expiresAtUtc;
    }

    /// <summary>Số byte phải có của phần <paramref name="index"/>: phần cuối có thể ngắn hơn.</summary>
    public long ExpectedChunkLength(int index)
        => index < TotalChunks - 1 ? ChunkSizeBytes : TotalBytes - (long)ChunkSizeBytes * (TotalChunks - 1);

    public bool IsOpenAt(DateTime nowUtc) => Status == EOfficeUploadStatuses.Open && ExpiresAtUtc > nowUtc;

    public void Complete(Guid attachmentId)
    {
        Status = EOfficeUploadStatuses.Completed;
        AttachmentId = attachmentId;
        MarkUpdated();
    }

    public void Cancel()
    {
        Status = EOfficeUploadStatuses.Cancelled;
        MarkUpdated();
    }
}

/// <summary>
/// Tệp đính kèm của Văn phòng số. Bản gốc nằm ở Document Foundation (<c>Doc_Documents</c>, loại <see cref="DocumentType"/>);
/// bản xem (PDF/MP4) và ảnh bìa do tiến trình nền tạo cũng là tài liệu cùng loại. Tệp mới tải lên chưa gắn chủ
/// (<see cref="OwnerId"/> rỗng) thì chỉ người tải mở được; gắn vào bài/văn bản rồi thì quyền xem theo chủ đó.
/// </summary>
public class EOfficeAttachment : BaseEntity
{
    public const string DocumentType = "EOfficeAttachment";

    public Guid LegalEntityId { get; private set; }
    public string OwnerType { get; private set; } = string.Empty;
    public Guid? OwnerId { get; private set; }
    public Guid DocumentId { get; private set; }
    public string FileName { get; private set; } = string.Empty;
    public string Extension { get; private set; } = string.Empty;
    public string ContentType { get; private set; } = string.Empty;
    public string Kind { get; private set; } = string.Empty;
    public long SizeBytes { get; private set; }
    public string PreviewStatus { get; private set; } = EOfficePreviewStatuses.NotApplicable;
    public Guid? PreviewDocumentId { get; private set; }
    public string? PreviewContentType { get; private set; }
    public Guid? PosterDocumentId { get; private set; }
    public string? PreviewError { get; private set; }
    public int PreviewAttempts { get; private set; }
    public int SortOrder { get; private set; }
    public Guid UploadedByUserId { get; private set; }

    private EOfficeAttachment() { }

    public EOfficeAttachment(Guid legalEntityId, string ownerType, Guid documentId, string fileName, string extension, string contentType,
        string kind, long sizeBytes, string previewStatus, Guid uploadedByUserId)
    {
        LegalEntityId = legalEntityId;
        OwnerType = ownerType;
        DocumentId = documentId;
        FileName = fileName;
        Extension = extension;
        ContentType = contentType;
        Kind = kind;
        SizeBytes = sizeBytes;
        PreviewStatus = previewStatus;
        UploadedByUserId = uploadedByUserId;
    }

    /// <summary>Gắn tệp vào chủ (bài đăng, văn bản…). Chỉ tệp chưa gắn, cùng loại chủ, mới gắn được.</summary>
    public void AttachTo(string ownerType, Guid ownerId, int sortOrder)
    {
        if (!string.Equals(OwnerType, ownerType, StringComparison.Ordinal))
            throw new BusinessRuleViolationException("EOFFICE_ATTACHMENT_OWNER_MISMATCH", "Tệp không thuộc loại tài liệu này.");
        if (OwnerId.HasValue && OwnerId.Value != ownerId)
            throw new BusinessRuleViolationException("EOFFICE_ATTACHMENT_ALREADY_ATTACHED", "Tệp đã được gắn vào tài liệu khác.");
        OwnerId = ownerId;
        SortOrder = sortOrder;
        MarkUpdated();
    }

    public void Detach()
    {
        OwnerId = null;
        MarkUpdated();
    }

    public void MarkPreviewProcessing()
    {
        PreviewStatus = EOfficePreviewStatuses.Processing;
        PreviewAttempts++;
        MarkUpdated();
    }

    public void MarkPreviewReady(Guid? previewDocumentId, string? previewContentType, Guid? posterDocumentId)
    {
        PreviewStatus = EOfficePreviewStatuses.Ready;
        PreviewDocumentId = previewDocumentId;
        PreviewContentType = previewContentType;
        PosterDocumentId = posterDocumentId;
        PreviewError = null;
        MarkUpdated();
    }

    public void MarkPreviewFailed(string error)
    {
        PreviewStatus = EOfficePreviewStatuses.Failed;
        PreviewError = error.Length > 500 ? error[..500] : error;
        MarkUpdated();
    }

    /// <summary>Đưa lại vào hàng chờ chuyển đổi (vd. tiến trình dừng giữa chừng).</summary>
    public void RequeuePreview()
    {
        PreviewStatus = EOfficePreviewStatuses.Pending;
        MarkUpdated();
    }
}
