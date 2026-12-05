/**
 * CRM Phase A — Sprint A5: Gia đình học sinh (FEAT-23), đồng ý liên lạc trên lead (FEAT-22),
 * tạo hồ sơ khách hàng (Party) khi chốt (BR-CRM-032).
 * Hợp đồng: backend/ShdOneErp.Application/Modules/Crm/CrmHouseholdContracts.cs (JSON camelCase).
 */

// ------------------------------------------------------------------ gia đình (SCR-CRM-09)

export type CrmRelationToStudent = 'Self' | 'Father' | 'Mother' | 'Guardian' | 'Sibling' | 'Relative' | 'Other';
export type CrmParentRelation = 'Father' | 'Mother' | 'Guardian';

export interface CrmParticipantDto {
  id: string;
  leadId: string;
  fullName?: string | null;
  phoneNumber?: string | null;
  phoneE164?: string | null;
  email?: string | null;
  zaloPhoneE164?: string | null;
  /** ISO date. */
  dateOfBirth?: string | null;
  idNumber?: string | null;
  relationToStudent: CrmRelationToStudent | string;
  isStudent: boolean;
  isPrimaryContact: boolean;
  isDecisionMaker: boolean;
  isPayer: boolean;
  isLegalGuardian: boolean;
  partyId?: string | null;
  partyCode?: string | null;
  displayOrder: number;
  isPhoneMasked: boolean;
  /** Học sinh dưới ngưỡng tuổi của pháp nhân — cần người giám hộ cho đồng ý rõ ràng. */
  isMinor: boolean;
  age?: number | null;
  rowVersion?: string | null;
}

export interface CrmHouseholdDto {
  leadId: string;
  submitterRelation: 'Self' | 'Parent' | 'Other' | string;
  minorAgeThreshold: number;
  canEdit: boolean;
  warnings: string[];
  /** Học sinh luôn đứng đầu. */
  participants: CrmParticipantDto[];
}

export interface SaveCrmParticipantRequest {
  fullName?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  zaloPhone?: string | null;
  /** yyyy-MM-dd. */
  dateOfBirth?: string | null;
  idNumber?: string | null;
  /** Bỏ qua với học sinh. */
  relationToStudent: CrmRelationToStudent | string;
  isPrimaryContact: boolean;
  isDecisionMaker: boolean;
  isPayer: boolean;
  isLegalGuardian: boolean;
  rowVersion?: string | null;
}

export interface CrmParticipantSaveResultDto {
  household: CrmHouseholdDto;
  participantId: string;
  /** Cảnh báo trùng — không chặn, hiện toast.warning. */
  duplicateWarnings: string[];
}

// ------------------------------------------------------------------ đồng ý liên lạc (FEAT-22)

export type ConsentStatus = 'Granted' | 'Withdrawn' | 'Denied' | 'Unknown';
export type ConsentSummary = 'Granted' | 'Partial' | 'Unknown' | 'Withdrawn';
export type ConsentChannel = 'Phone' | 'Email' | 'Zalo' | 'Sms';
export type ConsentContactPointType = 'Phone' | 'Email';
export type ConsentAction = 'Grant' | 'Withdraw' | 'Deny';
export type ConsentCaptureMethod = 'WebForm' | 'PaperForm' | 'VerbalCall' | 'InPerson' | 'Import' | 'SelfService' | 'Unsubscribe' | 'SubjectLink';
/** Cách ghi nhận mà người dùng CRM được chọn. */
export type CrmConsentCaptureMethod = 'VerbalCall' | 'InPerson' | 'PaperForm' | 'Import';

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

export interface CrmConsentCellDto {
  purposeCode: string;
  /** null = mọi kênh. */
  channel?: ConsentChannel | string | null;
  status: ConsentStatus | string;
  lastEventId?: string | null;
  decidedAtUtc?: string | null;
}

export interface CrmConsentContactDto {
  contactPointId?: string | null;
  contactPointType: ConsentContactPointType | string;
  contactValue: string;
  isMasked: boolean;
  participantIds: string[];
  participantNames?: string | null;
  cells: CrmConsentCellDto[];
}

export interface ConsentEventDto {
  id: string;
  contactPointId: string;
  contactPointType: ConsentContactPointType | string;
  contactValue: string;
  subjectType: 'CrmLeadParticipant' | 'Party' | string;
  subjectId: string;
  subjectName?: string | null;
  purposeCode: string;
  purposeName?: string | null;
  channel?: ConsentChannel | string | null;
  brandCode?: string | null;
  action: ConsentAction | string;
  captureMethod: ConsentCaptureMethod | string;
  evidenceStrength: 'Low' | 'Normal' | string;
  privacyNoticeId?: string | null;
  privacyNoticeCode?: string | null;
  privacyNoticeVersion?: number | null;
  /** Chuỗi JSON { note, url, ip, userAgent, consultationLogId }. */
  evidenceJson?: string | null;
  evidenceDocumentId?: string | null;
  guardianParticipantId?: string | null;
  guardianName?: string | null;
  capturedByUserId?: string | null;
  capturedByName?: string | null;
  occurredAtUtc: string;
}

export interface CrmLeadConsentsDto {
  leadId: string;
  consentSummary: ConsentSummary | string;
  brandCode?: string | null;
  canManage: boolean;
  purposes: ConsentPurposeDto[];
  contacts: CrmConsentContactDto[];
  /** Mới nhất trước, tối đa 200. */
  events: ConsentEventDto[];
}

export interface ConsentEventInput {
  purposeCode: string;
  action: ConsentAction;
  channel?: ConsentChannel | null;
  brandCode?: string | null;
  captureMethod: CrmConsentCaptureMethod;
  note?: string | null;
  evidenceDocumentId?: string | null;
  guardianParticipantId?: string | null;
  consultationLogId?: string | null;
}

export interface RecordCrmConsentRequest {
  participantId: string;
  contactPointType?: ConsentContactPointType | null;
  events: ConsentEventInput[];
}

export interface CrmConsentEvidenceDto {
  documentId: string;
  fileName: string;
  fileSizeBytes: number;
}

// ------------------------------------------------------------------ tạo hồ sơ khách hàng (BR-CRM-032)

export type CrmRealizeStatus = 'Linked' | 'WillCreate' | 'NeedsDecision' | 'Invalid' | 'Skipped';
export type CrmRealizeDecision = 'UseExisting' | 'CreateNew';

export interface CrmRealizeRuleHitDto {
  code: string;
  name: string;
  action: 'Block' | 'Warn' | string;
}

export interface CrmRealizeCandidateDto {
  partyId: string;
  fullName: string;
  dateOfBirth?: string | null;
  phone?: string | null;
  email?: string | null;
  /** Đã che theo quyền. */
  idNumber?: string | null;
  group: string;
  action: 'Block' | 'Warn' | string;
  rules: CrmRealizeRuleHitDto[];
  matchedFields: string[];
  canOverride: boolean;
  requireReasonToIgnore: boolean;
}

export interface CrmRealizeParticipantDto {
  participantId: string;
  fullName?: string | null;
  relationToStudent: CrmRelationToStudent | string;
  isStudent: boolean;
  isLegalGuardian: boolean;
  isPayer: boolean;
  isRequired: boolean;
  status: CrmRealizeStatus | string;
  partyId?: string | null;
  partyCode?: string | null;
  issues: string[];
  candidates: CrmRealizeCandidateDto[];
}

export interface CrmRealizePreviewDto {
  opportunityId: string;
  studentPartyId?: string | null;
  isBlocked: boolean;
  participants: CrmRealizeParticipantDto[];
}

export interface CrmRealizeDecisionDto {
  participantId: string;
  decision: CrmRealizeDecision;
  partyId?: string | null;
}

export interface CrmRealizePartiesRequest {
  decisions: CrmRealizeDecisionDto[];
  reason?: string | null;
  rowVersion?: string | null;
}

export interface CrmRealizeResultDto {
  studentPartyId?: string | null;
  createdCount: number;
  linkedExistingCount: number;
  participants: CrmRealizeParticipantDto[];
}
