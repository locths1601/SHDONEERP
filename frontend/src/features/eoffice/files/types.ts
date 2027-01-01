/** Tệp đính kèm Văn phòng số (EO-M1..M3) — khớp DTO của `EOfficeFileService`. */

export type EOfficeFileKind = 'Image' | 'Video' | 'Pdf' | 'Office' | 'Other';
export type EOfficePreviewStatus = 'Ready' | 'Pending' | 'Processing' | 'Failed' | 'NotApplicable';
export type EOfficeFileVariant = 'Original' | 'Preview' | 'Poster';

export interface EOfficeAttachment {
  id: string;
  ownerType: string;
  ownerId?: string | null;
  fileName: string;
  extension: string;
  contentType: string;
  kind: EOfficeFileKind;
  sizeBytes: number;
  previewStatus: EOfficePreviewStatus;
  previewContentType?: string | null;
  hasPreview: boolean;
  hasPoster: boolean;
  sortOrder: number;
  uploadedByUserId: string;
  createdAtUtc: string;
}

export interface EOfficeUploadSession {
  uploadId: string;
  fileName: string;
  kind: EOfficeFileKind;
  totalBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
  status: 'Open' | 'Completed' | 'Cancelled';
  receivedChunks: number[];
  attachmentId?: string | null;
  expiresAtUtc: string;
}

export interface EOfficeMediaToken {
  attachmentId: string;
  token: string;
  expiresAtUtc: string;
  previewStatus: EOfficePreviewStatus;
  hasPreview: boolean;
  hasPoster: boolean;
}

/** Endpoint tệp của một lane, vd. `/eoffice/newsfeed` → `/eoffice/newsfeed/uploads`, `/eoffice/newsfeed/attachments/...`. */
export interface EOfficeFileEndpoint {
  basePath: string;
}
