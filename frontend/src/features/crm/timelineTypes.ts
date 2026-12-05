/** CRM Phase B — B6 (FEAT-27): dòng thời gian hợp nhất của lead / cơ hội (GET /crm/leads/{id}/timeline, /crm/opportunities/{id}/timeline). */

export const CRM_TIMELINE_TYPES = [
  'Call',
  'Meeting',
  'Zalo',
  'Note',
  'Touchpoint',
  'Status',
  'MessageOut',
  'MessageIn',
  'Consent',
  'Sla',
  'Merge',
  'Household',
] as const;

export type CrmTimelineType = (typeof CRM_TIMELINE_TYPES)[number];

export interface CrmTimelineItemDto {
  type: CrmTimelineType | string;
  occurredAtUtc: string;
  title: string;
  detail?: string | null;
  /** Kênh (nhật ký / tin nhắn), hành động (trạng thái / đồng ý / SLA / gia đình) tùy loại. */
  subType?: string | null;
  /** Kết quả cuộc gọi, trạng thái tin ("Blocked:<REASON>"), mã trạng thái mới, mục đích đồng ý… */
  status?: string | null;
  actorUserId?: string | null;
  actorName?: string | null;
  /** CrmConsultationLog | CrmLeadTouchpoint | CrmLead | CrmOpportunity | CommMessage | PrvConsentEvent | CrmSlaViolation | CrmLeadMerge | CrmLeadParticipant */
  refType?: string | null;
  refId?: string | null;
  opportunityCode?: string | null;
  address?: string | null;
  followUpAtUtc?: string | null;
  isMasked?: boolean;
}

export interface CrmTimelinePageDto {
  leadId: string;
  items: CrmTimelineItemDto[];
  hasMore: boolean;
  /** Con trỏ trang kế — truyền nguyên văn vào `before`. */
  nextBefore?: string | null;
  piiMasked: boolean;
}

export interface CrmTimelineTarget {
  leadId?: string | null;
  opportunityId?: string | null;
}

export interface CrmTimelineQueryParams {
  types?: string;
  before?: string;
  pageSize?: number;
}

/** Ghi chú nội bộ / hẹn gọi lại — cùng endpoint nhật ký tư vấn, kênh "Note" (không tính là liên hệ, không dừng SLA). */
export interface CreateTimelineNoteRequest {
  channel: 'Note';
  callOutcome: 'Note';
  notes: string;
  followUpDateUtc?: string | null;
  durationSeconds?: null;
}
