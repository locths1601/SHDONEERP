import type {
  DocumentBookKind,
  DocumentConfidentiality,
  DocumentUrgency,
  IncomingDocumentStatus,
  IncomingDocumentStatusFilter,
  OutgoingApproverStatus,
  OutgoingDocumentStatus,
} from './types';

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

export const INCOMING_STATUS_LABEL: Record<IncomingDocumentStatus, string> = {
  AwaitingAssignment: 'Chờ phân công',
  InProgress: 'Đang xử lý',
  Completed: 'Hoàn thành',
};

export const INCOMING_STATUS_TONE: Record<IncomingDocumentStatus, 'warning' | 'info' | 'success'> = {
  AwaitingAssignment: 'warning',
  InProgress: 'info',
  Completed: 'success',
};

export const INCOMING_STATUS_FILTER_LABEL: Record<IncomingDocumentStatusFilter, string> = {
  ...INCOMING_STATUS_LABEL,
  Overdue: 'Quá hạn',
};

/** Ngày (cột DATE) từ API `yyyy-MM-ddT00:00:00` → `dd/MM/yyyy`. */
export const formatDay = (value: string | null | undefined) => {
  if (!value) return '';
  const [y, m, d] = value.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : value;
};

/** `yyyy-MM-dd` của một ngày từ API. */
export const dayKey = (value: string | null | undefined) => (value ? value.slice(0, 10) : '');

/** Mức khẩn cần làm nổi (khác "Thường"). */
export const isUrgent = (u: DocumentUrgency) => u !== 'Normal';
export const isConfidential = (c: DocumentConfidentiality) => c !== 'Normal';

export const OUTGOING_STATUS_LABEL: Record<OutgoingDocumentStatus, string> = {
  Draft: 'Dự thảo',
  Returned: 'Bị trả lại',
  PendingApproval: 'Chờ duyệt',
  AwaitingIssue: 'Chờ phát hành',
  Numbered: 'Đã cấp số',
  Issued: 'Đã phát hành',
};

export const OUTGOING_STATUS_TONE: Record<OutgoingDocumentStatus, 'neutral' | 'danger' | 'warning' | 'info' | 'success'> = {
  Draft: 'neutral',
  Returned: 'danger',
  PendingApproval: 'warning',
  AwaitingIssue: 'info',
  Numbered: 'warning',
  Issued: 'success',
};

export const APPROVER_STATUS_LABEL: Record<OutgoingApproverStatus, string> = {
  Waiting: 'Chưa tới lượt',
  Pending: 'Đến lượt',
  Approved: 'Đã duyệt',
  Returned: 'Trả lại',
  Recalled: 'Đã thu hồi',
};

export const APPROVER_STATUS_TONE: Record<OutgoingApproverStatus, 'neutral' | 'warning' | 'success' | 'danger'> = {
  Waiting: 'neutral',
  Pending: 'warning',
  Approved: 'success',
  Returned: 'danger',
  Recalled: 'neutral',
};
