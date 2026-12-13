import type { DocumentBookKind, DocumentConfidentiality, DocumentUrgency } from './types';

export const BOOK_KIND_LABEL: Record<DocumentBookKind, string> = {
  Incoming: 'Văn bản đến',
  Outgoing: 'Văn bản đi',
  Internal: 'Văn bản nội bộ',
};

/** Độ khẩn theo NĐ 30/2020. */
export const URGENCY_LABEL: Record<DocumentUrgency, string> = {
  Normal: 'Thường',
  Urgent: 'Khẩn',
  VeryUrgent: 'Thượng khẩn',
  Flash: 'Hỏa tốc',
};

export const CONFIDENTIALITY_LABEL: Record<DocumentConfidentiality, string> = {
  Normal: 'Thường',
  Confidential: 'Mật',
  Secret: 'Tối mật',
  TopSecret: 'Tuyệt mật',
};

export const DOCUMENT_PERMISSIONS = {
  settingManage: 'eoffice.setting.manage',
  incomingView: 'eoffice.incoming_doc.view',
  incomingCreate: 'eoffice.incoming_doc.create',
  incomingEdit: 'eoffice.incoming_doc.edit',
  incomingApprove: 'eoffice.incoming_doc.approve',
  incomingExport: 'eoffice.incoming_doc.export',
  outgoingView: 'eoffice.outgoing_doc.view',
  outgoingCreate: 'eoffice.outgoing_doc.create',
  outgoingEdit: 'eoffice.outgoing_doc.edit',
  outgoingApprove: 'eoffice.outgoing_doc.approve',
  outgoingManage: 'eoffice.outgoing_doc.manage',
  outgoingExport: 'eoffice.outgoing_doc.export',
  confidentialView: 'eoffice.confidential_doc.view',
} as const;

/**
 * Số ký hiệu văn bản đi theo NĐ 30/2020: <số>/<chữ viết tắt loại>-<mã đơn vị>; loại không có chữ viết tắt (Công văn): <số>/<mã đơn vị>.
 * Số dưới 10 có số 0 ở trước (01, 02…).
 */
export const formatDocumentSymbol = (number: number, typeAbbreviation: string | null, unitAbbreviation: string | null) => {
  const n = number < 10 ? `0${number}` : String(number);
  const unit = unitAbbreviation ?? '…';
  return typeAbbreviation ? `${n}/${typeAbbreviation}-${unit}` : `${n}/${unit}`;
};
