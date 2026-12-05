/**
 * SCR-CRM-11 — Đồng ý & quyền riêng tư (module PRIVACY, CR-PRV-01 / FEAT-22). API: /api/v1/privacy.
 * Sự kiện đồng ý là append-only: không có API sửa / xóa.
 */

export const PRIVACY_PERMISSIONS = {
  /** Quản lý mục đích, thông báo bảo mật, tra cứu theo điểm liên lạc / chủ thể, thiết lập. */
  admin: 'privacy.consent.admin',
  /** Xuất bằng chứng đồng ý của một chủ thể (độc lập với admin — Rule 40). */
  export: 'privacy.consent.export',
  /** Danh mục mục đích, báo cáo đối soát. */
  crmView: 'crm.consent.view',
} as const;

export type ConsentStatus = 'Granted' | 'Withdrawn' | 'Denied' | 'Unknown';
export type ConsentAction = 'Grant' | 'Withdraw' | 'Deny';
export type ConsentChannel = 'Phone' | 'Email' | 'Zalo' | 'Sms';
export type ContactPointType = 'Phone' | 'Email';
export type ConsentSummary = 'Granted' | 'Partial' | 'Unknown' | 'Withdrawn';
export type PrivacyNoticeStatus = 'Draft' | 'Published' | 'Retired';

export interface ConsentPurposeDto {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  legalBasisNote?: string | null;
  requiresExplicitConsent: boolean;
  requiresBrand: boolean;
  isActive: boolean;
  displayOrder: number;
  rowVersion?: string | null;
}

export interface SaveConsentPurposeRequest {
  code: string;
  name: string;
  description?: string | null;
  legalBasisNote?: string | null;
  requiresExplicitConsent: boolean;
  requiresBrand: boolean;
  isActive: boolean;
  displayOrder: number;
  rowVersion?: string | null;
}

export interface PrivacyNoticeDto {
  id: string;
  code: string;
  brandCode?: string | null;
  legalEntityId: string;
  legalEntityName?: string | null;
  versionNo: number;
  language: string;
  title: string;
  contentMarkdown: string;
  contentHash: string;
  effectiveFrom?: string | null;
  status: PrivacyNoticeStatus | string;
  publishedAtUtc?: string | null;
  publishedByName?: string | null;
  eventCount: number;
  rowVersion?: string | null;
}

export interface SavePrivacyNoticeRequest {
  code: string;
  legalEntityId: string;
  brandCode?: string | null;
  language: string;
  title: string;
  contentMarkdown: string;
  effectiveFrom?: string | null;
  rowVersion?: string | null;
}

export interface ConsentStateDto {
  contactPointId: string;
  contactPointType: ContactPointType | string;
  contactValue: string;
  purposeCode: string;
  purposeName?: string | null;
  channel?: ConsentChannel | string | null;
  brandCode?: string | null;
  status: ConsentStatus | string;
  lastEventId: string;
  lastEventAtUtc: string;
}

export interface ConsentEventDto {
  id: string;
  contactPointId: string;
  contactPointType: ContactPointType | string;
  contactValue: string;
  subjectType: 'CrmLeadParticipant' | 'Party' | string;
  subjectId: string;
  subjectName?: string | null;
  purposeCode: string;
  purposeName?: string | null;
  channel?: ConsentChannel | string | null;
  brandCode?: string | null;
  action: ConsentAction | string;
  captureMethod: string;
  evidenceStrength: 'Low' | 'Normal' | string;
  privacyNoticeId?: string | null;
  privacyNoticeCode?: string | null;
  privacyNoticeVersion?: number | null;
  /** JSON string { note, url, ip, userAgent, consultationLogId }. */
  evidenceJson?: string | null;
  evidenceDocumentId?: string | null;
  guardianParticipantId?: string | null;
  guardianName?: string | null;
  capturedByUserId?: string | null;
  capturedByName?: string | null;
  occurredAtUtc: string;
}

export interface ContactPointConsentsDto {
  contactPointId?: string | null;
  contactPointType: ContactPointType | string;
  contactValue: string;
  states: ConsentStateDto[];
  events: ConsentEventDto[];
}

export interface ConsentReconciliationRowDto {
  dimension: 'ConsentSummary' | 'Source' | string;
  key: string;
  label?: string | null;
  leadCount: number;
  grantedCount: number;
  partialCount: number;
  unknownCount: number;
  withdrawnCount: number;
}

export interface ConsentReconciliationQuery {
  legalEntityId?: string | null;
  businessUnitId?: string | null;
  /** yyyy-MM-dd */
  fromDate?: string | null;
  /** yyyy-MM-dd */
  toDate?: string | null;
}

export interface PrivacySettingDto {
  /** null = mặc định tập đoàn. */
  legalEntityId: string | null;
  minorAgeThreshold: number;
}

/** Một chủ thể (người) xuất hiện trong lịch sử sự kiện — dùng cho nút "Xuất bằng chứng". */
export interface ConsentSubjectRow {
  subjectType: string;
  subjectId: string;
  subjectName: string | null;
  eventCount: number;
  lastEventAtUtc: string | null;
}
