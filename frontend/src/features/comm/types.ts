/** CRM Phase B — B4 (FEAT-18): thương hiệu, danh tính gửi, mẫu tin có phiên bản + duyệt (SCR-CRM-14). API gốc `/api/v1/comm`. */

export const COMM_PERMISSIONS = {
  brandManage: 'comm.brand.manage',
  templateManage: 'comm.template.manage',
  templateApprove: 'comm.template.approve',
  // B5 (FEAT-17) — Communication Hub
  messageSend: 'comm.message.send',
  inboxView: 'comm.inbox.view',
  inboxManage: 'comm.inbox.manage',
  logView: 'comm.log.view',
  quotaManage: 'comm.quota.manage',
} as const;

export type CommChannel = 'Email' | 'Zns' | 'ZaloOa' | 'Sms';
export type CommProvider = 'Sandbox' | 'SmtpQueue' | 'ZaloOpenApi';
export type CommMessageClass = 'Transactional' | 'CustomerCare' | 'Marketing';
export type CommTemplateStatus = 'Active' | 'Archived';
export type CommVersionStatus = 'Draft' | 'PendingApproval' | 'Approved' | 'Rejected' | 'Superseded';

export interface CommPagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

// ------------------------------------------------------------------ thương hiệu

export interface CommBrandDto {
  id?: string | null;
  code: string;
  name: string;
  legalEntityId: string;
  legalEntityName?: string | null;
  emailFooterHtml?: string | null;
  smsSignature?: string | null;
  isActive: boolean;
  senderIdentityCount?: number;
  templateCount?: number;
  leadCount?: number;
  rowVersion?: string | null;
}

export interface CommUnmatchedBrandCodeDto {
  brandCode: string;
  leadCount: number;
  opportunityCount: number;
  consentCount: number;
}

// ------------------------------------------------------------------ danh tính gửi

export interface CommSenderIdentityDto {
  id?: string | null;
  brandCode: string;
  brandName?: string | null;
  channel: CommChannel | string;
  providerCode: CommProvider | string;
  senderAddress: string;
  displayName: string;
  configJson?: string | null;
  isDefault: boolean;
  isActive: boolean;
  rowVersion?: string | null;
}

// ------------------------------------------------------------------ mẫu tin

export interface CommMergeFieldDto {
  key: string;
  label: string;
  sample: string;
}

export interface CommTemplateQuery {
  searchTerm?: string;
  channel?: string;
  brandCode?: string;
  messageClass?: string;
  /** Active | Archived | All (backend mặc định Active). */
  status?: string;
  pendingApprovalOnly?: boolean;
  pageNumber: number;
  pageSize: number;
}

export interface CommTemplateListItemDto {
  id: string;
  code: string;
  name: string;
  channel: CommChannel | string;
  brandCode?: string | null;
  brandName?: string | null;
  language: string;
  messageClass: CommMessageClass | string;
  consentPurposeCode?: string | null;
  status: CommTemplateStatus | string;
  currentVersionNo?: number | null;
  latestVersionNo: number;
  latestVersionStatus?: CommVersionStatus | string | null;
  externalStatus?: string | null;
  updatedAtUtc?: string | null;
  createdAtUtc: string;
}

export interface CommTemplateVersionDto {
  id: string;
  versionNo: number;
  subject?: string | null;
  body: string;
  parametersJson?: string | null;
  externalTemplateId?: string | null;
  externalStatus?: string | null;
  status: CommVersionStatus | string;
  authorUserId?: string | null;
  authorName?: string | null;
  submittedAtUtc?: string | null;
  approvedByUserId?: string | null;
  approvedByName?: string | null;
  approvedAtUtc?: string | null;
  rejectReason?: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
}

export interface CommTemplateDetailDto extends CommTemplateListItemDto {
  currentVersionId?: string | null;
  allowSmsFallback: boolean;
  fallbackTemplateId?: string | null;
  fallbackTemplateCode?: string | null;
  rowVersion?: string | null;
  canEdit: boolean;
  canApprove: boolean;
  /** Mới nhất trước. */
  versions: CommTemplateVersionDto[];
}

export interface SaveCommTemplateRequest {
  code: string;
  name: string;
  channel: string;
  brandCode?: string | null;
  language: string;
  messageClass: string;
  consentPurposeCode?: string | null;
  allowSmsFallback: boolean;
  fallbackTemplateId?: string | null;
  rowVersion?: string | null;
  /** Chỉ khi tạo mới — nội dung phiên bản 1. */
  subject?: string | null;
  body?: string | null;
  parametersJson?: string | null;
}

export interface SaveCommTemplateDraftRequest {
  subject?: string | null;
  body: string;
  parametersJson?: string | null;
}

export interface CommTemplatePreviewRequest {
  templateId?: string | null;
  channel?: string | null;
  messageClass?: string | null;
  brandCode?: string | null;
  subject?: string | null;
  body?: string | null;
  leadId?: string | null;
  opportunityId?: string | null;
}

export interface CommTemplatePreviewDto {
  subject?: string | null;
  body: string;
  emailFooterHtml?: string | null;
  source: 'Sample' | 'Lead' | 'Opportunity' | string;
  sourceLabel?: string | null;
  missingFields: string[];
  errors: string[];
  warnings: string[];
  smsLength?: number | null;
  smsSegments?: number | null;
  smsUnicode?: boolean | null;
}

// ================================================================== B5 (FEAT-17) — Communication Hub

export type CommDirection = 'Out' | 'In';
export type CommMessageStatus = 'Queued' | 'Sending' | 'Sent' | 'Delivered' | 'Read' | 'Failed' | 'Blocked' | 'Received';
export type CommBlockReason = 'NO_ADDRESS' | 'TEMPLATE_NOT_APPROVED' | 'NO_CONSENT' | 'WITHDRAWN' | 'WINDOW_CLOSED' | 'QUOTA' | 'NO_SENDER';
export type CommCheckCode = 'ADDRESS' | 'TEMPLATE' | 'CONSENT' | 'WINDOW' | 'QUOTA' | 'SENDER';
export type CommCheckResult = 'Pass' | 'Fail' | 'Skip';
export type CommEventType =
  | 'Queued'
  | 'Sent'
  | 'Delivered'
  | 'Read'
  | 'Failed'
  | 'Retry'
  | 'FallbackTriggered'
  | 'Blocked'
  | 'Received'
  | 'Unsubscribed';

export interface CommRecipientDto {
  participantId?: string | null;
  fullName: string;
  relation?: string | null;
  isPrimaryContact: boolean;
  isStudent: boolean;
  /** Đã che. */
  phone?: string | null;
  /** Đã che. */
  email?: string | null;
  hasZalo: boolean;
}

export interface CommSendOptionsDto {
  leadId: string;
  brandCode?: string | null;
  brandName?: string | null;
  recipients: CommRecipientDto[];
  templates: CommTemplateListItemDto[];
  oaWindowOpen: boolean;
  lastInboundAtUtc?: string | null;
}

export interface CommSendRequest {
  leadId?: string | null;
  opportunityId?: string | null;
  channel: CommChannel | string;
  /** null = soạn tự do (chỉ Zalo OA trong cửa sổ, Email CustomerCare). */
  templateId?: string | null;
  subject?: string | null;
  body?: string | null;
  /** null = người liên hệ chính / thông tin trên lead. */
  participantId?: string | null;
}

export interface CommCheckStepDto {
  step: number;
  code: CommCheckCode | string;
  label?: string | null;
  result: CommCheckResult | string;
  detail?: string | null;
}

export interface CommSendPreviewDto {
  canSend: boolean;
  blockReason?: CommBlockReason | string | null;
  blockMessage?: string | null;
  channel: string;
  messageClass: string;
  brandCode?: string | null;
  toAddress?: string | null;
  toName?: string | null;
  senderDisplay?: string | null;
  subject?: string | null;
  body: string;
  missingFields: string[];
  checks: CommCheckStepDto[];
  smsSegments?: number | null;
}

export interface CommSendResultDto {
  messageId: string;
  status: 'Queued' | 'Blocked' | string;
  blockReason?: string | null;
  preview: CommSendPreviewDto;
}

export interface CommMessageListItemDto {
  id: string;
  direction: CommDirection | string;
  channel: CommChannel | string;
  brandCode?: string | null;
  messageClass: string;
  templateCode?: string | null;
  toAddress: string;
  toName?: string | null;
  renderedSubject?: string | null;
  renderedBody: string;
  leadId?: string | null;
  leadCode?: string | null;
  leadName?: string | null;
  senderUserId?: string | null;
  senderName?: string | null;
  status: CommMessageStatus | string;
  blockReason?: CommBlockReason | string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  parentMessageId?: string | null;
  attempts: number;
  queuedAtUtc: string;
  sentAtUtc?: string | null;
  deliveredAtUtc?: string | null;
  readAtUtc?: string | null;
  createdAtUtc: string;
  isAddressMasked?: boolean;
}

export interface CommMessageEventDto {
  id: string;
  eventType: CommEventType | string;
  payloadJson?: string | null;
  occurredAtUtc: string;
}

export interface CommMessageDetailDto extends CommMessageListItemDto {
  /** JSON: { checkedAtUtc, result, blockReason, consent: {...}, steps: [...] } — xem parseConsentCheck. */
  consentCheckJson?: string | null;
  providerMessageId?: string | null;
  events: CommMessageEventDto[];
  /** Tin SMS dự phòng (fallback) sinh từ tin này. */
  children: CommMessageListItemDto[];
}

export interface CommMessageQuery {
  leadId?: string;
  channel?: string;
  status?: string;
  blockReason?: string;
  brandCode?: string;
  businessUnitId?: string;
  direction?: string;
  searchTerm?: string;
  /** yyyy-MM-dd. Backend mặc định 30 ngày gần nhất khi bỏ trống. */
  fromDate?: string;
  toDate?: string;
  pageNumber: number;
  pageSize: number;
}

export type CommInboxView = 'Mine' | 'Unassigned' | 'All';

export interface CommConversationQuery {
  view: CommInboxView;
  brandCode?: string;
  searchTerm?: string;
  pageNumber: number;
  pageSize: number;
}

export interface CommConversationDto {
  id: string;
  channel: string;
  brandCode: string;
  externalUserId: string;
  displayName?: string | null;
  leadId?: string | null;
  leadCode?: string | null;
  leadName?: string | null;
  assignedToUserId?: string | null;
  assignedToName?: string | null;
  lastInboundAtUtc?: string | null;
  lastOutboundAtUtc?: string | null;
  unreadCount: number;
  lastMessagePreview?: string | null;
  windowOpen: boolean;
}

export interface CommQuotaDto {
  id?: string | null;
  businessUnitId?: string | null;
  businessUnitName?: string | null;
  channel: CommChannel | string;
  /** 0 = không giới hạn. */
  dailyLimit: number;
  warnPercent: number;
  usedToday: number;
}

// ------------------------------------------------------------------ công khai: hủy đăng ký (SCR-PUB-01)

export type UnsubscribeState = 'Valid' | 'Used' | 'Expired' | 'NotFound';

export interface UnsubscribePurposeDto {
  code: string;
  name: string;
  default: boolean;
}

export interface UnsubscribeInfoDto {
  state: UnsubscribeState | string;
  brandName?: string | null;
  maskedContact?: string | null;
  purposes: UnsubscribePurposeDto[];
  usedAtUtc?: string | null;
}
