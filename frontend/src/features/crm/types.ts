/**
 * CRM Phase A — Sprint A1: Chương trình & kỳ nhập học (FEAT-28) + lõi lead v1.
 * Hợp đồng: backend/ShdOneErp.Application/Modules/Crm/CrmContracts.cs (JSON camelCase).
 */

import type { ConsentEventInput } from './householdTypes';

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export const CRM_PERMISSIONS = {
  programView: 'crm.program.view',
  programManage: 'crm.program.manage',
  leadView: 'crm.lead.view',
  leadCreate: 'crm.lead.create',
  leadEdit: 'crm.lead.edit',
  leadAssign: 'crm.lead.assign',
  leadOwn: 'crm.lead.own',
  consultationView: 'crm.consultation.view',
  consultationCreate: 'crm.consultation.create',
  piiView: 'party.pii.view',
  leadMerge: 'crm.lead.merge',
  duplicateOverride: 'crm.duplicate.override',
} as const;

// ------------------------------------------------------------------ Chương trình & kỳ

export type CrmProgramStatus = 'Active' | 'Inactive';
export type CrmIntakeStatus = 'Planned' | 'Open' | 'Closed' | 'Archived';

export interface CrmProgramDto {
  id: string;
  code: string;
  name: string;
  countryCode: string;
  programType: string;
  owningBusinessUnitId: string;
  owningBusinessUnitName?: string | null;
  defaultPipelineId?: string | null;
  requiresIntake: boolean;
  displayOrder: number;
  status: CrmProgramStatus | string;
  openIntakeCount: number;
  productIds: string[];
  rowVersion?: string | null;
}

export interface SaveCrmProgramRequest {
  code: string;
  name: string;
  countryCode: string;
  programType: string;
  owningBusinessUnitId: string;
  requiresIntake: boolean;
  displayOrder: number;
  status: CrmProgramStatus;
  productIds: string[];
  rowVersion?: string | null;
}

export interface CrmIntakeDto {
  id: string;
  programId: string;
  programCode: string;
  intakeTermItemId: string;
  intakeTermName?: string | null;
  code: string;
  name: string;
  startDate: string;
  applicationDeadline?: string | null;
  documentDeadline?: string | null;
  visaDeadline?: string | null;
  capacity?: number | null;
  status: CrmIntakeStatus | string;
  rowVersion?: string | null;
}

export interface SaveCrmIntakeRequest {
  intakeTermItemId: string;
  code?: string | null;
  name: string;
  startDate: string;
  applicationDeadline?: string | null;
  documentDeadline?: string | null;
  visaDeadline?: string | null;
  capacity?: number | null;
  rowVersion?: string | null;
}

export interface ChangeCrmIntakeStatusRequest {
  status: CrmIntakeStatus;
  rowVersion?: string | null;
}

// ------------------------------------------------------------------ Lead

export type CrmLeadStatus = 'New' | 'Assigned' | 'Contacted' | 'Qualified' | 'Disqualified' | 'Lost' | 'Recycled' | 'Converted';
export type CrmLeadUserAction = 'QUALIFY' | 'DISQUALIFY' | 'MARK_LOST' | 'RECYCLE';
export type SubmitterRelation = 'Self' | 'Parent' | 'Other';
export type PriorityTier = 'Hot' | 'Warm' | 'Cold';
export type ConsultationChannel = 'PhoneCall' | 'Zalo' | 'Meeting' | 'Zoom' | 'OfficeVisit';
export type CallOutcome = 'Connected_Interested' | 'Connected_Busy' | 'Connected_NotInterested' | 'WrongNumber' | 'NoAnswer';
export type LeadSortBy = 'CreatedAt' | 'LastInteractedAt' | 'FullName' | 'LeadCode' | 'SlaDeadline';

export interface CrmLeadQuery {
  searchTerm?: string;
  status?: string;
  programId?: string;
  assignedToUserId?: string;
  mine?: boolean;
  unassigned?: boolean;
  businessUnitId?: string;
  branchId?: string;
  sortBy?: LeadSortBy;
  sortOrder?: 'asc' | 'desc';
  // A4 (FEAT-26/34) — bộ lọc saved view
  priorityTier?: PriorityTier;
  myBranches?: boolean;
  createdWithinDays?: number;
  possibleDuplicateOnly?: boolean;
  openOnly?: boolean;
  // B2 (FEAT-15) — SLA phản hồi lần đầu
  slaState?: 'Running' | 'Breached';
  reinteractedOnly?: boolean;
  pageNumber: number;
  pageSize: number;
}

export interface CrmLeadListItemDto {
  id: string;
  leadCode: string;
  fullName: string;
  phone?: string | null;
  isPhoneMasked: boolean;
  email?: string | null;
  status: CrmLeadStatus | string;
  priorityTier: PriorityTier | string;
  programId?: string | null;
  programCode?: string | null;
  programName?: string | null;
  targetProgram?: string | null;
  assignedToUserId?: string | null;
  assignedToName?: string | null;
  scopeBusinessUnitId?: string | null;
  scopeBusinessUnitName?: string | null;
  scopeBranchId?: string | null;
  scopeBranchName?: string | null;
  touchpointCount: number;
  /** Số lead nghi trùng còn liên kết (FEAT-34, A4). */
  possibleDuplicateCount?: number;
  lastInteractedAtUtc?: string | null;
  createdAtUtc: string;
  // B2 (FEAT-15) — SLA phản hồi lần đầu
  assignedAtUtc?: string | null;
  slaDeadlineUtc?: string | null;
  isSlaBreached?: boolean;
  /** Running | Breached | null (lead không chạy SLA). */
  slaState?: 'Running' | 'Breached' | string | null;
  /** Khách gửi lại form khi lead đang mở → huy hiệu "Mới tương tác lại". */
  reinteractedAtUtc?: string | null;
}

export interface CrmLeadTouchpointDto {
  id: string;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  landingPageUrl?: string | null;
  ingestedAtUtc: string;
}

export interface CrmConsultationLogDto {
  id: string;
  leadId: string;
  counselorUserId: string;
  counselorName?: string | null;
  channel: ConsultationChannel | string;
  callOutcome: CallOutcome | string;
  notes: string;
  followUpDateUtc?: string | null;
  durationSeconds?: number | null;
  createdAtUtc: string;
}

export interface CrmLeadHistoryDto {
  action: string;
  fromState: string;
  toState: string;
  actorUserId: string;
  actorName?: string | null;
  comments?: string | null;
  occurredAtUtc: string;
}

export interface CrmLeadAvailableActionDto {
  action: string;
  toState: string;
  requiresComment: boolean;
  requiresLostReason: boolean;
}

export interface CrmLeadCapabilitiesDto {
  canEdit: boolean;
  canAssign: boolean;
  canLogConsultation: boolean;
  canViewPii: boolean;
}

export interface CrmLeadDetailDto extends CrmLeadListItemDto {
  phoneE164?: string | null;
  submitterRelation: SubmitterRelation | string;
  consentSummary: string;
  brandCode?: string | null;
  scopeLegalEntityId?: string | null;
  scopeLegalEntityName?: string | null;
  campaignId?: string | null;
  campaignName?: string | null;
  referralCode?: string | null;
  assignedAtUtc?: string | null;
  firstContactedAtUtc?: string | null;
  isRecycled: boolean;
  originalLeadId?: string | null;
  wfInstanceId?: string | null;
  rowVersion?: string | null;
  touchpoints: CrmLeadTouchpointDto[];
  consultationLogs: CrmConsultationLogDto[];
  history: CrmLeadHistoryDto[];
  availableActions: CrmLeadAvailableActionDto[];
  capabilities: CrmLeadCapabilitiesDto;
}

export interface CreateCrmLeadRequest {
  fullName: string;
  phoneNumber: string;
  email?: string | null;
  submitterRelation: SubmitterRelation;
  programId?: string | null;
  targetProgram?: string | null;
  legalEntityId: string;
  businessUnitId: string;
  branchId?: string | null;
  campaignId?: string | null;
  referralCode?: string | null;
  brandCode?: string | null;
  priorityTier: PriorityTier;
  assignToUserId?: string | null;
  leaveUnassigned: boolean;
  /** FEAT-34: lý do vẫn tạo khi quy tắc trùng Chặn (cần quyền vượt, mặc định crm.duplicate.override). */
  duplicateOverrideReason?: string | null;
  /** A5 (FEAT-23): họ tên học sinh khi người liên hệ là phụ huynh / người khác (bắt buộc trước khi chốt). */
  studentName?: string | null;
  /** yyyy-MM-dd. */
  studentDateOfBirth?: string | null;
  /** Chỉ khi submitterRelation = 'Parent'. */
  submitterParentRelation?: 'Father' | 'Mother' | 'Guardian' | null;
  /** A5 (FEAT-22): đồng ý ban đầu gắn liên hệ chính — không tick gì → [] (Chưa rõ, không phải đồng ý). */
  consents?: ConsentEventInput[];
}

export interface UpdateCrmLeadRequest {
  fullName: string;
  email?: string | null;
  submitterRelation: SubmitterRelation;
  programId?: string | null;
  targetProgram?: string | null;
  priorityTier: PriorityTier;
  branchId?: string | null;
  brandCode?: string | null;
  rowVersion?: string | null;
}

export interface AssignCrmLeadRequest {
  assignToUserId: string;
  reason?: string | null;
  rowVersion?: string | null;
}

export interface CrmLeadActionRequest {
  action: CrmLeadUserAction;
  comment?: string | null;
  lostReasonId?: string | null;
  rowVersion?: string | null;
}

export interface CreateConsultationLogRequest {
  channel: ConsultationChannel;
  callOutcome: CallOutcome;
  notes: string;
  followUpDateUtc?: string | null;
  durationSeconds?: number | null;
}

export interface CrmAssignableUserDto {
  userId: string;
  fullName: string;
  email?: string | null;
}

export interface CrmLostReasonDto {
  id: string;
  code: string;
  reasonText: string;
  category: string;
}

// ------------------------------------------------------------------ Pipeline (Sprint A2 — FEAT-12)
// Hợp đồng: backend/ShdOneErp.Application/Modules/Crm/CrmPipelineContracts.cs

export const CRM_PIPELINE_PERMISSIONS = {
  view: 'crm.pipeline.view',
  configure: 'crm.pipeline.configure',
  publish: 'crm.pipeline.publish',
} as const;

export const CRM_PIPELINE_LIMITS = {
  maxStages: 20,
  maxRequirementsPerStage: 15,
  maxKeyFields: 5,
  maxGuidanceLength: 1000,
  maxCompiledTransitions: 500,
} as const;

/** Allowlist trường tĩnh (§11.3) — gợi ý cho key field / RequiredField; vẫn cho nhập mã field SYS-FORM tự do. */
export const CRM_STATIC_FIELDS: readonly string[] = [
  'EstimatedValue',
  'ExpectedClosingDate',
  'IntakeId',
  'ProgramId',
  'OwningBranchId',
  'BrandCode',
  'FullName',
  'DateOfBirth',
  'PhoneE164',
  'Email',
];

export type CrmPipelineStatus = 'Draft' | 'Active' | 'Retired';
export type CrmPipelineVersionStatus = 'Draft' | 'Submitted' | 'Published' | 'Superseded';
export type CrmTransitionMode = 'Free' | 'Strict';
export type CrmStageCategory = 'Open' | 'OnHold' | 'Won' | 'Lost';
export type CrmRequirementKind = 'Entry' | 'Exit';
export type CrmRequirementType = 'RequiredField' | 'Checklist' | 'RequiredActivity' | 'RequiredParticipant' | 'IntakeOpen' | 'ConsentGranted';
export type CrmParticipantRole = 'Payer' | 'LegalGuardian' | 'DecisionMaker' | 'Parent';

export interface CrmPipelineVersionSummaryDto {
  id: string;
  versionNo: number;
  status: CrmPipelineVersionStatus | string;
  transitionMode: CrmTransitionMode | string;
  stageCount: number;
  changeNote?: string | null;
  createdAtUtc: string;
  submittedAtUtc?: string | null;
  publishedAtUtc?: string | null;
  publishedByName?: string | null;
}

export interface CrmPipelineCapabilitiesDto {
  canConfigure: boolean;
  canPublish: boolean;
}

export interface CrmPipelineDto {
  id: string;
  code: string;
  name: string;
  objectType: string;
  scopeLegalEntityId: string;
  scopeBusinessUnitId: string;
  scopeBusinessUnitName?: string | null;
  description?: string | null;
  isDefaultForScope: boolean;
  displayOrder: number;
  status: CrmPipelineStatus | string;
  currentPublishedVersionId?: string | null;
  currentPublishedVersionNo?: number | null;
  openDraftVersionId?: string | null;
  openDraftStatus?: CrmPipelineVersionStatus | string | null;
  programIds: string[];
  programCodes: string[];
  versions: CrmPipelineVersionSummaryDto[];
  capabilities: CrmPipelineCapabilitiesDto;
  rowVersion?: string | null;
}

export interface CreateCrmPipelineRequest {
  code: string;
  name: string;
  businessUnitId: string;
  description?: string | null;
  programIds: string[];
  isDefaultForScope: boolean;
  transitionMode: CrmTransitionMode;
  templateCode?: string | null;
}

export interface UpdateCrmPipelineRequest {
  name: string;
  description?: string | null;
  programIds: string[];
  isDefaultForScope: boolean;
  displayOrder: number;
  rowVersion?: string | null;
}

export interface CrmPipelineStageDto {
  stageCode: string;
  name: string;
  nameEn?: string | null;
  displayOrder: number;
  category: CrmStageCategory | string;
  defaultProbability: number;
  colorToken?: string | null;
  guidanceMarkdown?: string | null;
  keyFieldCodes: string[];
  rottingDays?: number | null;
  isInitial: boolean;
}

export interface CrmStageRequirementDto {
  stageCode: string;
  kind: CrmRequirementKind | string;
  requirementType: CrmRequirementType | string;
  fieldCode?: string | null;
  checklistTemplateId?: string | null;
  activityType?: string | null;
  activityOutcome?: string | null;
  minCount?: number | null;
  participantRole?: CrmParticipantRole | string | null;
  consentPurposeCode?: string | null;
  isBlocking: boolean;
  message?: string | null;
  displayOrder: number;
}

export interface CrmStageTransitionDto {
  fromStageCode: string;
  toStageCode: string;
  actionCode?: string | null;
  requiresComment: boolean;
  requiresLostReason: boolean;
  popupFieldCodes: string[];
}

export interface CrmPipelineVersionDocumentDto {
  versionId: string;
  pipelineId: string;
  pipelineCode: string;
  pipelineName: string;
  versionNo: number;
  status: CrmPipelineVersionStatus | string;
  transitionMode: CrmTransitionMode | string;
  formVersionId?: string | null;
  changeNote?: string | null;
  isEditable: boolean;
  canSubmit: boolean;
  canPublish: boolean;
  stages: CrmPipelineStageDto[];
  requirements: CrmStageRequirementDto[];
  transitions: CrmStageTransitionDto[];
  rowVersion?: string | null;
}

export interface SaveCrmPipelineVersionRequest {
  transitionMode: CrmTransitionMode | string;
  formVersionId?: string | null;
  changeNote?: string | null;
  stages: CrmPipelineStageDto[];
  requirements: CrmStageRequirementDto[];
  transitions: CrmStageTransitionDto[];
  rowVersion?: string | null;
}

export interface CrmPipelineValidationIssueDto {
  code: string;
  message: string;
  stageCode?: string | null;
}

export interface CrmPipelineValidationResultDto {
  isValid: boolean;
  errors: CrmPipelineValidationIssueDto[];
  warnings: CrmPipelineValidationIssueDto[];
  compiledTransitionCount: number;
}

export interface CrmPipelineVersionActionRequest {
  comment?: string | null;
  rowVersion?: string | null;
}

export type CrmPipelineDiffChange = 'Added' | 'Removed' | 'Changed';
export type CrmPipelineDiffArea = 'Stage' | 'Requirement' | 'Transition' | 'Setting';

export interface CrmPipelineDiffLineDto {
  change: CrmPipelineDiffChange | string;
  area: CrmPipelineDiffArea | string;
  stageCode?: string | null;
  description: string;
}

export interface CrmPipelineDiffDto {
  versionId: string;
  versionNo: number;
  againstVersionId?: string | null;
  againstVersionNo?: number | null;
  lines: CrmPipelineDiffLineDto[];
}

export interface CrmPipelineTemplateDto {
  code: string;
  name: string;
  description: string;
  suggestedPipelineCode: string;
  stages: CrmPipelineStageDto[];
  requirements: CrmStageRequirementDto[];
}
