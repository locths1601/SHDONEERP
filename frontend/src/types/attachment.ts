/**
 * DTO tài liệu đính kèm.
 * Id là số (theo `Doc_Documents.Id`) vì hệ thống tài liệu dùng bigint.
 */
export interface AttachmentDto {
  /** Id tài liệu trong `Doc_Documents`. */
  id: number;
  /** Tên file hiển thị. */
  fileName: string;
  /** Tên file gốc khi tải lên. */
  originalFileName: string;
  /** Dung lượng (byte). */
  fileSize: number;
  /** MIME type. */
  contentType?: string;
  /** Loại entity sở hữu tài liệu, ví dụ `StudentProfile`. */
  entityType?: string;
  /** Id của entity sở hữu. */
  entityId?: number | null;
  /** Thời điểm tạo (ISO string). */
  createdAt?: string;
  /** Người tải lên. */
  uploadedByUserId?: string | null;
  /** Tên người tải lên (đã join sẵn ở API). */
  uploadedByName?: string | null;
  /** Checksum SHA-256 của file. */
  sha256Checksum?: string | null;
}
