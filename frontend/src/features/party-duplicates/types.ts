/**
 * Kiểm tra trùng hồ sơ người (HRM-EMP-001 mục 3). Khớp backend: api/v1/party/duplicate-check, duplicate-rules.
 */
export type HrmDuplicateContext = 'HRM_ONBOARD' | 'HRM_EDIT';
/** CR-PARTY-01 — ngữ cảnh CRM Phase A (FEAT-34). */
export type CrmRuleContext = 'CRM_LEAD_INGEST' | 'CRM_LEAD_CREATE' | 'CRM_PARTICIPANT' | 'CRM_CONVERT';
export type DuplicateContext = HrmDuplicateContext | CrmRuleContext;
export type DuplicateAction = 'Block' | 'Warn' | 'Off';
export type DuplicatePersonGroup = 'EmployeeActive' | 'EmployeeFormer' | 'Student' | 'Parent' | 'Other' | 'CrmLead' | 'CrmLeadOtherBU';
export type DuplicateCriterion = 'IdNumber' | 'FullName' | 'DateOfBirth' | 'BirthYear' | 'Phone' | 'Email';
/**
 * Token tiêu chí như backend lưu: tên tiêu chí, có thể kèm cửa sổ thời gian "Tên@Nd" (CR-PARTY-01, vd. "Phone@60d").
 * Dùng `string` để không vỡ khi gặp token cũ / lạ — tách bằng parseCriterionToken (criteria.ts).
 */
export type DuplicateCriterionToken = DuplicateCriterion | string;

export interface DuplicateCheckInput {
  idNumber?: string;
  fullName?: string;
  dateOfBirth?: string;
  phone?: string;
  email?: string;
}

export interface DuplicateCheckRequest extends DuplicateCheckInput {
  context: DuplicateContext;
  legalEntityId?: string;
  excludePartyId?: string;
}

export interface DuplicateRuleHit {
  code: string;
  name: string;
  action: DuplicateAction;
}

export interface DuplicateMatch {
  partyId: string;
  fullName: string;
  dateOfBirth?: string | null;
  phone?: string | null;
  email?: string | null;
  idNumber?: string | null;
  group: DuplicatePersonGroup;
  employeeId?: string | null;
  employeeCode?: string | null;
  action: Exclude<DuplicateAction, 'Off'>;
  rules: DuplicateRuleHit[];
  matchedFields: string[];
  canOverride: boolean;
  requireReasonToIgnore: boolean;
}

export interface DuplicateCheckResponse {
  highestAction: 'None' | 'Warn' | 'Block';
  matches: DuplicateMatch[];
}

/** Gửi kèm khi lưu — backend kiểm tra lại. */
export interface DuplicateResolution {
  ignoredPartyIds: string[];
  reason?: string;
}

export interface PartyDuplicateRuleOverride {
  legalEntityId: string;
  legalEntityName?: string | null;
  action: 'Block' | 'Warn';
}

export interface PartyDuplicateRule {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  criteria: DuplicateCriterionToken[];
  action: DuplicateAction;
  overridePermission?: string | null;
  requireReasonToIgnore: boolean;
  appliesTo: DuplicateContext[];
  searchIn: DuplicatePersonGroup[];
  sortOrder: number;
  isActive: boolean;
  overrides: PartyDuplicateRuleOverride[];
  rowVersionBase64?: string | null;
}

export interface SavePartyDuplicateRuleRequest {
  code: string;
  name: string;
  description?: string | null;
  criteria: DuplicateCriterionToken[];
  action: DuplicateAction;
  overridePermission?: string | null;
  requireReasonToIgnore: boolean;
  appliesTo: DuplicateContext[];
  searchIn: DuplicatePersonGroup[];
  sortOrder: number;
  isActive: boolean;
  rowVersionBase64?: string | null;
}
