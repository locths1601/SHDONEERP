// Văn thư (EO-02..08) — kiểu dữ liệu khớp DTO backend (Application/Modules/EOffice/Documents).

export type DocumentBookKind = 'Incoming' | 'Outgoing' | 'Internal';
export type DocumentUrgency = 'Normal' | 'Urgent' | 'VeryUrgent' | 'Flash';
export type DocumentConfidentiality = 'Normal' | 'Confidential' | 'Secret' | 'TopSecret';

export interface DocumentType {
  id: string;
  code: string;
  name: string;
  /** Chữ viết tắt trong số ký hiệu (QĐ, TTr…); null = không có (Công văn). */
  abbreviation: string | null;
  forIncoming: boolean;
  forOutgoing: boolean;
  sortOrder: number;
  isActive: boolean;
  rowVersionBase64: string | null;
}

export interface SaveDocumentTypeRequest {
  code: string;
  name: string;
  abbreviation: string | null;
  forIncoming: boolean;
  forOutgoing: boolean;
  sortOrder: number;
  isActive: boolean;
  rowVersionBase64: string | null;
}

export interface DocumentBook {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  kind: DocumentBookKind;
  code: string;
  name: string;
  isDefault: boolean;
  sortOrder: number;
  isActive: boolean;
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
}

export interface SaveDocumentBookRequest {
  legalEntityId: string;
  kind: DocumentBookKind;
  code: string;
  name: string;
  isDefault: boolean;
  sortOrder: number;
  isActive: boolean;
  rowVersionBase64: string | null;
}

// ---------------------------------------------------------------- Văn bản đến (EO-03)

export type IncomingDocumentStatus = 'AwaitingAssignment' | 'InProgress' | 'Completed';
/** Bộ lọc trạng thái: thêm "Quá hạn" (chưa hoàn thành, quá hạn xử lý) — không phải trạng thái lưu. */
export type IncomingDocumentStatusFilter = IncomingDocumentStatus | 'Overdue';

export interface IncomingDocumentQuery {
  legalEntityId?: string;
  bookId?: string;
  year?: number;
  status?: IncomingDocumentStatusFilter;
  urgency?: DocumentUrgency;
  documentTypeId?: string;
  fromDate?: string;
  toDate?: string;
  searchTerm?: string;
  sortBy?: 'Received' | 'Number' | 'Due';
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

export interface IncomingDocumentListItem {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  bookId: string;
  bookName: string;
  year: number;
  incomingNumber: number;
  /** Ngày (DATE) dạng `yyyy-MM-ddT00:00:00`. */
  receivedDate: string;
  documentTypeId: string;
  documentTypeName: string;
  symbol: string;
  summary: string;
  issuingAuthority: string;
  signedDate: string;
  dueDate: string | null;
  urgency: DocumentUrgency;
  confidentiality: DocumentConfidentiality;
  status: IncomingDocumentStatus;
  isOverdue: boolean;
  /** false: văn bản mật, người xem không có quyền xem nội dung tệp (chỉ thấy thông tin sổ). */
  canViewContent: boolean;
  attachmentCount: number;
}

export interface IncomingDocumentLog {
  id: string;
  action: string;
  actorUserId: string;
  actorName: string | null;
  note: string | null;
  /** JSON `[{ field, before, after }]` khi sửa thông tin sổ. */
  changesJson: string | null;
  createdAtUtc: string;
}

export interface IncomingDocument extends Omit<IncomingDocumentListItem, 'attachmentCount'> {
  signerName: string | null;
  canEdit: boolean;
  createdByUserId: string;
  createdByName: string | null;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
  attachments: import('../files').EOfficeAttachment[];
  logs: IncomingDocumentLog[];
}

export interface IncomingDocumentDuplicate {
  id: string;
  bookId: string;
  bookName: string;
  year: number;
  incomingNumber: number;
  receivedDate: string;
  symbol: string;
  issuingAuthority: string;
  summary: string;
  status: IncomingDocumentStatus;
}

export interface SaveIncomingDocumentRequest {
  bookId: string;
  receivedDate: string;
  documentTypeId: string;
  symbol: string;
  summary: string;
  issuingAuthority: string;
  signerName: string | null;
  signedDate: string;
  dueDate: string | null;
  urgency: DocumentUrgency;
  confidentiality: DocumentConfidentiality;
  attachmentIds: string[];
  confirmDuplicate: boolean;
  rowVersionBase64: string | null;
}

export interface IncomingDocumentSaved {
  id: string;
  year: number;
  incomingNumber: number;
}
