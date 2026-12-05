/**
 * CRM Phase A — Sprint A3: cơ hội, stage gating (FEAT-13), checklist, chuyển lead → cơ hội, simulator.
 * Hợp đồng: backend/ShdOneErp.Application/Modules/Crm/CrmOpportunityContracts.cs (JSON camelCase).
 */
import type { CrmRequirementKind, CrmRequirementType, CrmStageCategory } from './types';

export const CRM_OPPORTUNITY_PERMISSIONS = {
  view: 'crm.opportunity.view',
  create: 'crm.opportunity.create',
  edit: 'crm.opportunity.edit',
  close: 'crm.opportunity.close',
  win: 'crm.opportunity.win',
  stageOverride: 'crm.stage.override',
  checklistManage: 'crm.checklist.manage',
} as const;

export type CrmGateStatus = 'Pass' | 'Fail' | 'Skipped';
export type CrmGateFieldInputType = 'Number' | 'Date' | 'Text' | 'Intake' | 'Branch';
export type CrmChecklistItemStatus = 'Pending' | 'Done' | 'Waived';
export type CrmChecklistEvidenceType = 'Manual' | 'Document' | 'Field';
export type CrmChecklistTemplateStatus = 'Draft' | 'Published' | 'Retired';

/** Giá trị trường gửi kèm (khóa = mã trường tĩnh hoặc fieldCode SYS-FORM). */
export type CrmFieldValueMap = Record<string, string | number | boolean | null>;

export interface CrmGateRequirementResultDto {
  stageCode: string;
  kind: CrmRequirementKind | string;
  requirementType: CrmRequirementType | string;
  status: CrmGateStatus | string;
  isBlocking: boolean;
  message: string;
  fieldCode?: string | null;
  fieldInputType?: CrmGateFieldInputType | string | null;
  checklistTemplateId?: string | null;
}

export interface CrmStageGatePreviewDto {
  fromStageCode: string;
  toStageCode: string;
  toStageName: string;
  toCategory: CrmStageCategory | string;
  isTransitionAllowed: boolean;
  requiresComment: boolean;
  requiresLostReason: boolean;
  popupFieldCodes: string[];
  requirements: CrmGateRequirementResultDto[];
  hasBlockingFailures?: boolean;
  canMove: boolean;
  canOverride: boolean;
}

export interface CrmChecklistUpdateDto {
  templateId: string;
  itemCode: string;
  status: CrmChecklistItemStatus | string;
  waiveReason?: string | null;
  rowVersion?: string | null;
}

export interface CrmStageTransitionRequest {
  toStageCode: string;
  rowVersion?: string | null;
  fieldValues: CrmFieldValueMap;
  checklistUpdates: CrmChecklistUpdateDto[];
  lostReasonId?: string | null;
  comment?: string | null;
  gateOverride?: { reason: string } | null;
}

export interface CrmStageTransitionPreviewRequest {
  toStageCode: string;
  fieldValues: CrmFieldValueMap;
}

export interface CrmOpportunityStageDto {
  stageCode: string;
  name: string;
  category: CrmStageCategory | string;
  defaultProbability: number;
  displayOrder: number;
  colorToken?: string | null;
  guidanceMarkdown?: string | null;
  keyFieldCodes: string[];
  isCurrent: boolean;
}

export interface CrmOpportunityChecklistItemDto {
  templateId: string;
  templateCode: string;
  templateName: string;
  itemCode: string;
  label: string;
  evidenceType: CrmChecklistEvidenceType | string;
  documentCode?: string | null;
  isMandatory: boolean;
  allowWaive: boolean;
  status: CrmChecklistItemStatus | string;
  waiveReason?: string | null;
  completedAtUtc?: string | null;
  completedByName?: string | null;
}

export interface CrmOpportunityHistoryDto {
  action: string;
  fromState: string;
  toState: string;
  actorName?: string | null;
  comments?: string | null;
  occurredAtUtc: string;
  gateOverridden: boolean;
  overrideReason?: string | null;
}

export interface CrmOpportunityCapabilitiesDto {
  canEdit: boolean;
  canWin: boolean;
  canClose: boolean;
  canOverride: boolean;
}

export interface CrmOpportunityDto {
  id: string;
  opportunityCode: string;
  leadId: string;
  leadCode: string;
  studentName: string;
  pipelineId: string;
  pipelineCode: string;
  pipelineName: string;
  pipelineVersionId: string;
  pipelineVersionNo: number;
  stageCode: string;
  stageCategory: CrmStageCategory | string;
  stageEnteredAtUtc?: string | null;
  programId?: string | null;
  programName?: string | null;
  intakeId?: string | null;
  intakeName?: string | null;
  intakeStatus?: string | null;
  estimatedValue: number;
  probabilityPercent: number;
  expectedClosingDate?: string | null;
  assignedToUserId: string;
  assignedToName?: string | null;
  owningLegalEntityId: string;
  owningBusinessUnitId: string;
  owningBusinessUnitName?: string | null;
  owningBranchId?: string | null;
  brandCode?: string | null;
  lostReasonId?: string | null;
  lostReasonText?: string | null;
  lostNotes?: string | null;
  closedAtUtc?: string | null;
  formCode?: string | null;
  hasOpenOverride: boolean;
  /** A5 (BR-CRM-032): hồ sơ khách hàng (Party) của học sinh sau khi tạo / liên kết. */
  studentPartyId?: string | null;
  stages: CrmOpportunityStageDto[];
  checklist: CrmOpportunityChecklistItemDto[];
  history: CrmOpportunityHistoryDto[];
  capabilities: CrmOpportunityCapabilitiesDto;
  rowVersion?: string | null;
}

export interface CrmOpportunityListItemDto {
  id: string;
  opportunityCode: string;
  studentName: string;
  pipelineName: string;
  stageCode: string;
  stageName: string;
  stageCategory: CrmStageCategory | string;
  estimatedValue: number;
  assignedToName?: string | null;
  createdAtUtc: string;
}

export interface ConvertCrmLeadRequest {
  pipelineId?: string | null;
  programId: string;
  intakeId?: string | null;
  estimatedValue: number;
  expectedClosingDate?: string | null;
  comment?: string | null;
  rowVersion?: string | null;
}

export interface UpdateCrmOpportunityRequest {
  intakeId?: string | null;
  estimatedValue: number;
  expectedClosingDate?: string | null;
  owningBranchId?: string | null;
  brandCode?: string | null;
  probabilityOverride?: number | null;
  customFields: CrmFieldValueMap;
  rowVersion?: string | null;
}

export interface CrmChecklistTemplateItemDto {
  itemCode: string;
  label: string;
  evidenceType: CrmChecklistEvidenceType | string;
  documentCode?: string | null;
  fieldCode?: string | null;
  isMandatory: boolean;
  allowWaive: boolean;
  displayOrder: number;
}

export interface CrmChecklistTemplateDto {
  id: string;
  code: string;
  versionNo: number;
  name: string;
  programId?: string | null;
  status: CrmChecklistTemplateStatus | string;
  items: CrmChecklistTemplateItemDto[];
  rowVersion?: string | null;
}

export interface SaveCrmChecklistTemplateRequest {
  code: string;
  name: string;
  programId?: string | null;
  items: CrmChecklistTemplateItemDto[];
  rowVersion?: string | null;
}

export interface CrmPipelineSimulateRequest {
  opportunityId?: string | null;
  fromStageCode: string;
  toStageCode: string;
  sampleValues: CrmFieldValueMap;
}
