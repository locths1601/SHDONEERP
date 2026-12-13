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
