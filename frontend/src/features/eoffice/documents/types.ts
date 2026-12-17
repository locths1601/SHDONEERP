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
  /** "Cần tôi xử lý": tôi là chủ trì hoặc phối hợp của lượt đang xử lý. */
  mine?: boolean;
  /** Chủ trì hoặc phối hợp của lượt đang xử lý / đã hoàn thành (VT-L01). */
  handlerUserId?: string;
  /** Một phần tên cơ quan ban hành (VT-L01). */
  issuingAuthority?: string;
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
  /** Người chủ trì đang giữ việc (EO-04). */
  leadUserId: string | null;
  leadName: string | null;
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

// ---------------------------------------------------------------- Phân công và xử lý (EO-04)

export type IncomingAssignmentStatus = 'Active' | 'Delegated' | 'Returned' | 'Replaced' | 'Completed';

export interface IncomingAssignmentPerson {
  assignmentId: string;
  userId: string;
  fullName: string | null;
  employeeCode: string | null;
}

export interface IncomingAssignment {
  id: string;
  parentAssignmentId: string | null;
  /** 1 = lãnh đạo giao; 2+ = người chủ trì giao tiếp. */
  level: number;
  assignerUserId: string;
  assignerName: string | null;
  leadUserId: string;
  leadName: string | null;
  leadEmployeeCode: string | null;
  dueDate: string | null;
  direction: string | null;
  status: IncomingAssignmentStatus;
  createdAtUtc: string;
  closedAtUtc: string | null;
  coordinators: IncomingAssignmentPerson[];
}

export interface IncomingAssigneeCandidate {
  userId: string;
  fullName: string;
  employeeCode: string | null;
  orgUnitName: string | null;
  jobTitle: string | null;
}

export interface IncomingAssignRequest {
  leadUserId: string;
  coordinatorUserIds: string[];
  dueDate: string | null;
  direction: string | null;
  reason?: string | null;
  rowVersionBase64: string | null;
}

export interface IncomingDocument extends Omit<IncomingDocumentListItem, 'attachmentCount' | 'leadUserId' | 'leadName'> {
  signerName: string | null;
  canEdit: boolean;
  /** Lãnh đạo pháp nhân, văn bản Chờ phân công. */
  canAssign: boolean;
  /** Đổi phân công / gia hạn: lãnh đạo pháp nhân hoặc người giao lượt đang xử lý. */
  canManage: boolean;
  isLead: boolean;
  isCoordinator: boolean;
  completedAtUtc: string | null;
  completedByUserId: string | null;
  completedByName: string | null;
  resultNote: string | null;
  createdByUserId: string;
  createdByName: string | null;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
  attachments: import('../files').EOfficeAttachment[];
  logs: IncomingDocumentLog[];
  assignments: IncomingAssignment[];
  /** Tệp kết quả xử lý (người chủ trì đính kèm). */
  resultAttachments: import('../files').EOfficeAttachment[];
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

// ---------------------------------------------------------------- Văn bản đi / nội bộ (EO-05)

export type OutgoingDocumentStatus = 'Draft' | 'Returned' | 'PendingApproval' | 'AwaitingIssue' | 'Numbered' | 'Issued';
export type OutgoingApproverStatus = 'Waiting' | 'Pending' | 'Approved' | 'Returned' | 'Recalled';

export interface OutgoingDocumentQuery {
  bookId?: string;
  status?: OutgoingDocumentStatus;
  /** Năm cấp số (văn bản đã phát hành). */
  year?: number;
  urgency?: DocumentUrgency;
  documentTypeId?: string;
  /** Khoảng ngày: ngày ban hành nếu đã phát hành, ngày tạo dự thảo nếu chưa. */
  fromDate?: string;
  toDate?: string;
  searchTerm?: string;
  /** "Việc chờ tôi": đến lượt tôi duyệt, hoặc dự thảo của tôi đang Dự thảo / Bị trả lại. */
  mine?: boolean;
  pageNumber?: number;
  pageSize?: number;
}

export interface OutgoingDocumentListItem {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  bookId: string;
  bookName: string;
  bookKind: DocumentBookKind;
  documentTypeId: string;
  documentTypeName: string;
  summary: string;
  externalRecipients: string | null;
  urgency: DocumentUrgency;
  confidentiality: DocumentConfidentiality;
  status: OutgoingDocumentStatus;
  round: number;
  year: number | null;
  outgoingNumber: number | null;
  symbol: string | null;
  issuedDate: string | null;
  canViewContent: boolean;
  createdByUserId: string;
  createdByName: string | null;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  pendingApproverUserId: string | null;
  pendingApproverName: string | null;
  attachmentCount: number;
}

export interface OutgoingApprover {
  id: string;
  round: number;
  stepOrder: number;
  userId: string;
  fullName: string | null;
  employeeCode: string | null;
  status: OutgoingApproverStatus;
  actedAtUtc: string | null;
  comment: string | null;
}

export interface OutgoingPerson {
  userId: string;
  fullName: string | null;
  employeeCode: string | null;
  /** Có mặt vì thuộc phòng ban nơi nhận khi phát hành; null/không có: chọn đích danh. */
  sourceOrgUnitId?: string | null;
}

/** Phòng ban nơi nhận; memberCount = số người đã nhận qua phòng ban (0 khi chưa phát hành). */
export interface OutgoingRecipientUnit {
  orgUnitId: string;
  name: string | null;
  memberCount: number;
}

export interface OutgoingOrgUnitOption {
  id: string;
  name: string;
  code: string | null;
  parentOrgUnitId: string | null;
}

export interface OutgoingDocumentLog {
  id: string;
  action: string;
  actorUserId: string;
  actorName: string | null;
  round: number | null;
  note: string | null;
  createdAtUtc: string;
}

export interface OutgoingDocumentVersion {
  round: number;
  submittedByUserId: string;
  submittedByName: string | null;
  createdAtUtc: string;
  /** Ảnh chụp lúc gửi (JSON); null khi không xem được nội dung. */
  snapshotJson: string | null;
}

export interface OutgoingDocument extends Omit<OutgoingDocumentListItem, 'attachmentCount' | 'pendingApproverUserId' | 'pendingApproverName'> {
  content: string | null;
  signerUserId: string;
  signerName: string | null;
  noApproverConfirmed: boolean;
  issuedAtUtc: string | null;
  isClerk: boolean;
  canEdit: boolean;
  canRecall: boolean;
  canApprove: boolean;
  rowVersionBase64: string | null;
  attachments: import('../files').EOfficeAttachment[];
  /** Bản đã ký (EO-06), có khi đã phát hành. */
  signedAttachments: import('../files').EOfficeAttachment[];
  logs: OutgoingDocumentLog[];
  approvers: OutgoingApprover[];
  recipients: OutgoingPerson[];
  recipientUnits: OutgoingRecipientUnit[];
  versions: OutgoingDocumentVersion[];
}

export interface SaveOutgoingDocumentRequest {
  bookId: string;
  documentTypeId: string;
  summary: string;
  content: string | null;
  externalRecipients: string | null;
  recipientUserIds: string[];
  recipientOrgUnitIds: string[];
  signerUserId: string;
  urgency: DocumentUrgency;
  confidentiality: DocumentConfidentiality;
  attachmentIds: string[];
  rowVersionBase64: string | null;
}

export type OutgoingPeopleRole = 'Approver' | 'Recipient' | 'Signer';


/** Ô đếm theo trạng thái (EO-07). Văn bản đến có thêm "Overdue" đếm chồng lên trạng thái gốc. */
export interface DocumentStatusCount {
  status: string;
  count: number;
}

/** Bộ lọc nâng cao dùng chung cho danh sách văn bản đến / đi (EO-07). */
export interface DocumentExtraFilters {
  /** Chỉ văn bản đến. */
  handlerUserId?: string;
  /** Chỉ văn bản đến. */
  issuingAuthority?: string;
  documentTypeId?: string;
  urgency?: DocumentUrgency;
  fromDate?: string;
  toDate?: string;
}
