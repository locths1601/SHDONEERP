/**
 * CRM Phase A — Sprint A4: Quản trị trùng lặp & hợp nhất lead (FEAT-34, SCR-CRM-10).
 * Hợp đồng: backend/ShdOneErp.Application/Modules/Crm/CrmDuplicateContracts.cs (JSON camelCase).
 */

export type CrmDuplicateContext = 'CRM_LEAD_CREATE' | 'CRM_LEAD_INGEST';
export type CrmDuplicateAction = 'Off' | 'Warn' | 'Block';
/** CrmLead = lead cùng khối kinh doanh; CrmLeadOtherBU = lead khối khác (AS-A-11 — chỉ liên kết). */
export type CrmDuplicateGroup = 'CrmLead' | 'CrmLeadOtherBU';

export interface CrmDuplicateCheckRequest {
  context: CrmDuplicateContext;
  businessUnitId: string;
  phoneNumber?: string | null;
  email?: string | null;
  excludeLeadId?: string | null;
}

export interface CrmDuplicateMatchDto {
  /** Null khi người dùng không được xem lead (khối khác / ngoài phạm vi) — chỉ hiện khối + người phụ trách. */
  leadId?: string | null;
  leadCode?: string | null;
  fullName?: string | null;
  status?: string | null;
  businessUnitId: string;
  businessUnitName?: string | null;
  assignedToName?: string | null;
  lastInteractedAtUtc?: string | null;
  group: CrmDuplicateGroup | string;
  action: Exclude<CrmDuplicateAction, 'Off'> | string;
  ruleCodes: string[];
  matchedFields: string[];
  canView: boolean;
}

export interface CrmDuplicateCheckResultDto {
  /** Mức mạnh nhất trong cùng khối. */
  sameBusinessUnitAction: CrmDuplicateAction | string;
  hasOtherBusinessUnitMatch: boolean;
  /** Có thể tạo dù bị chặn (có quyền vượt + nhập lý do). */
  canOverrideBlock: boolean;
  matches: CrmDuplicateMatchDto[];
}

export type CrmLeadDuplicateKind = 'SamePersonOtherBU' | 'PossibleDuplicate' | 'SamePhoneOrEmail';

export interface CrmLeadDuplicateHintDto {
  leadId?: string | null;
  leadCode?: string | null;
  fullName?: string | null;
  status?: string | null;
  businessUnitName?: string | null;
  assignedToName?: string | null;
  kind: CrmLeadDuplicateKind | string;
  matchedFields: string[];
  canView: boolean;
  canMerge: boolean;
}

// ------------------------------------------------------------------ hợp nhất (SCR-CRM-10)

/** Trường người dùng chọn nguồn khi hợp nhất. Người phụ trách KHÔNG chọn được — giữ theo lead giữ lại. */
export type CrmMergeField = 'FullName' | 'Phone' | 'Email' | 'Program' | 'PriorityTier' | 'SubmitterRelation';

export const CRM_MERGE_FIELDS: readonly CrmMergeField[] = ['FullName', 'Phone', 'Email', 'Program', 'PriorityTier', 'SubmitterRelation'];

export type CrmMergeFieldChoices = Partial<Record<CrmMergeField, string>>;

export interface CrmLeadMergePreviewRequest {
  leadIds: string[];
  survivorId?: string | null;
}

export interface CrmLeadMergeCandidateDto {
  id: string;
  leadCode: string;
  fullName: string;
  phone?: string | null;
  isPhoneMasked: boolean;
  email?: string | null;
  programId?: string | null;
  programName?: string | null;
  targetProgram?: string | null;
  priorityTier: string;
  submitterRelation: string;
  status: string;
  assignedToName?: string | null;
  touchpointCount: number;
  consultationLogCount: number;
  opportunityCount: number;
  openOpportunityCount: number;
  createdAtUtc: string;
  lastInteractedAtUtc?: string | null;
}

export type CrmMergeErrorCode = 'CRM_MERGE_DIFFERENT_BU' | 'CRM_MERGE_CONVERTED_NOT_SURVIVOR' | 'CRM_MERGE_CONFLICT_OPEN_OPPORTUNITY';

export interface CrmMergeIssueDto {
  code: CrmMergeErrorCode | string;
  message: string;
}

export interface CrmLeadMergePreviewDto {
  leads: CrmLeadMergeCandidateDto[];
  suggestedSurvivorId: string;
  /** Trường → id lead mặc định (giá trị mới nhất không rỗng). Khoá có thể viết hoa/thường tuỳ serializer. */
  defaultFieldChoices: Record<string, string>;
  errors: CrmMergeIssueDto[];
}

export interface CrmLeadMergeRequest {
  survivorId: string;
  mergedIds: string[];
  fieldChoices: CrmMergeFieldChoices;
  reason: string;
}

export interface CrmLeadMergeResultDto {
  survivorId: string;
  survivorCode: string;
  mergedCodes: string[];
  movedTouchpoints: number;
  movedConsultationLogs: number;
  movedOpportunities: number;
}
