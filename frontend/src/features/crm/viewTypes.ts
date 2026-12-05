/**
 * CRM Phase A — Sprint A4: Views cấu hình (FEAT-26) — saved views dùng chung, board & list cơ hội.
 * Hợp đồng: backend/ShdOneErp.Application/Modules/SavedViews/SavedViewContracts.cs
 *           backend/ShdOneErp.Application/Modules/Crm/CrmOpportunityViewContracts.cs (JSON camelCase).
 */
import type { CrmStageCategory, PriorityTier } from './types';

export const CRM_VIEW_PERMISSIONS = {
  share: 'crm.view.share',
  shareGlobal: 'crm.view.share.global',
  leadMerge: 'crm.lead.merge',
} as const;

export const CRM_VIEW_WORKSPACES = {
  opportunities: 'CRM_OPPORTUNITIES',
  leads: 'CRM_LEADS',
} as const;
export type CrmViewWorkspaceKey = (typeof CRM_VIEW_WORKSPACES)[keyof typeof CRM_VIEW_WORKSPACES];

// ------------------------------------------------------------------ saved view (System_SavedViews)

export type SavedViewType = 'List' | 'Kanban';
export type SavedViewVisibility = 'Private' | 'Branch' | 'BusinessUnit' | 'Global';

export interface SavedViewDto {
  id: string;
  workspaceKey: string;
  name: string;
  description?: string | null;
  viewType: SavedViewType | string;
  ownerUserId: string;
  visibility: SavedViewVisibility | string;
  visibilityLegalEntityId?: string | null;
  visibilityBusinessUnitId?: string | null;
  visibilityBranchId?: string | null;
  contextId?: string | null;
  configJson: string;
  isDefault: boolean;
  isPinned: boolean;
  displayOrder: number;
  isSystem: boolean;
  isOwner: boolean;
  canEdit: boolean;
  rowVersion?: string | null;
}

export interface SaveSavedViewRequest {
  workspaceKey: string;
  name: string;
  description?: string | null;
  viewType: SavedViewType;
  configJson: string;
  contextId?: string | null;
  visibility: SavedViewVisibility;
  visibilityBusinessUnitId?: string | null;
  visibilityBranchId?: string | null;
  isDefault: boolean;
  isPinned: boolean;
  displayOrder: number;
  rowVersion?: string | null;
}

export type SortOrderUpper = 'ASC' | 'DESC';

/** Bộ lọc cơ hội trong ConfigJson (camelCase của query param; mọi điều kiện AND). */
export interface OpportunityViewFilters {
  status?: 'Open' | 'Won' | 'Lost' | 'All';
  stageCodes?: string[];
  mine?: boolean;
  myBranches?: boolean;
  assignedToUserId?: string;
  businessUnitId?: string;
  branchId?: string;
  programId?: string;
  intakeId?: string;
  priorityTier?: PriorityTier;
  overriddenOnly?: boolean;
  minDaysInStage?: number;
  createdWithinDays?: number;
  intakeStartWithinDays?: number;
}

/** Bộ lọc lead trong ConfigJson. */
export interface LeadViewFilters {
  status?: string;
  programId?: string;
  assignedToUserId?: string;
  mine?: boolean;
  unassigned?: boolean;
  myBranches?: boolean;
  businessUnitId?: string;
  branchId?: string;
  priorityTier?: PriorityTier;
  createdWithinDays?: number;
  possibleDuplicateOnly?: boolean;
  openOnly?: boolean;
  /** B2 (FEAT-15): Running | Breached. */
  slaState?: 'Running' | 'Breached';
  /** B2 (FEAT-15): chỉ lead "Mới tương tác lại". */
  reinteractedOnly?: boolean;
}

export type OpportunityGroupBy = 'stage' | 'assignedTo' | 'intake' | 'branch' | 'program';

export interface CrmViewConfig<F = Record<string, unknown>> {
  viewType: SavedViewType;
  filters: F;
  columns: string[];
  sort: { by: string; order: SortOrderUpper } | null;
  groupBy: string | null;
}

// ------------------------------------------------------------------ board & list cơ hội

export type OpportunitySortBy = 'CreatedAt' | 'StageEnteredAt' | 'EstimatedValue' | 'ExpectedClosingDate' | 'StudentName' | 'OpportunityCode' | 'IntakeStart';

export interface CrmCardFieldDto {
  fieldCode: string;
  label: string;
  value?: string | null;
}

export interface CrmOpportunityRowDto {
  id: string;
  opportunityCode: string;
  leadId: string;
  leadCode?: string | null;
  studentName: string;
  priorityTier?: PriorityTier | string | null;
  assignedToUserId: string;
  assignedToName?: string | null;
  pipelineId: string;
  pipelineCode?: string | null;
  pipelineName?: string | null;
  pipelineVersionId: string;
  pipelineVersionNo: number;
  stageCode: string;
  stageName?: string | null;
  stageCategory: CrmStageCategory | string;
  stageEnteredAtUtc?: string | null;
  daysInStage: number;
  estimatedValue: number;
  probabilityPercent: number;
  expectedClosingDate?: string | null;
  programId?: string | null;
  programName?: string | null;
  intakeId?: string | null;
  intakeCode?: string | null;
  intakeName?: string | null;
  intakeStartDate?: string | null;
  intakeStatus?: string | null;
  owningBusinessUnitId: string;
  owningBusinessUnitName?: string | null;
  owningBranchId?: string | null;
  owningBranchName?: string | null;
  gateOverridden: boolean;
  createdAtUtc: string;
  rowVersion?: string | null;
  customFields: CrmCardFieldDto[];
}

export interface CrmBoardColumnDto {
  stageCode: string;
  stageName: string;
  category: CrmStageCategory | string;
  colorToken?: string | null;
  displayOrder: number;
  defaultProbability: number;
  isLegacy: boolean;
  count: number;
  totalValue: number;
  weightedValue: number;
  cards: CrmOpportunityRowDto[];
  hasMore: boolean;
}

export interface CrmBoardDto {
  pipelineId: string;
  pipelineCode: string;
  pipelineName: string;
  currentVersionId?: string | null;
  currentVersionNo?: number | null;
  columns: CrmBoardColumnDto[];
  cardFields: CrmCardFieldDto[];
  totalCount: number;
  totalValue: number;
  weightedValue: number;
}

export interface CrmBoardPipelineOptionDto {
  id: string;
  code: string;
  name: string;
  scopeBusinessUnitId: string;
  scopeBusinessUnitName?: string | null;
  isDefaultForScope: boolean;
  currentVersionId?: string | null;
}

export interface CrmListFieldOptionDto {
  fieldCode: string;
  label: string;
  controlType: string;
}

/** Query param gửi backend (đã làm phẳng: stageCodes nối dấu phẩy, bỏ rỗng/false). */
export type OpportunityQueryParams = Record<string, string | number | boolean>;
