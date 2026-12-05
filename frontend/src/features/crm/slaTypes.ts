/** CRM Phase B — B2 (FEAT-15): SLA phản hồi lead, nhóm phân bổ vòng tròn, báo cáo vi phạm (SCR-CRM-13). */
import type { PriorityTier } from './types';

export const CRM_SLA_PERMISSIONS = {
  view: 'crm.sla.view',
  manage: 'crm.sla.manage',
} as const;

/** Trạng thái SLA trên dòng danh sách lead (null = lead không chạy SLA). */
export type LeadListSlaState = 'Running' | 'Breached';
/** Trạng thái SLA trên trang lead. */
export type LeadSlaState = 'Running' | 'Met' | 'Breached' | 'None';

export interface CrmLeadSlaDto {
  leadId: string;
  status: string;
  priorityTier: PriorityTier | string;
  assignedToUserId?: string | null;
  assignedAtUtc?: string | null;
  slaDeadlineUtc?: string | null;
  isSlaBreached: boolean;
  firstContactedAtUtc?: string | null;
  violationCount: number;
  state: LeadSlaState | string;
  remainingWorkingMinutes?: number | null;
  totalWorkingMinutes?: number | null;
  calendarCode?: string | null;
  timeZoneId?: string | null;
}

export interface CrmSlaPolicyDto {
  /** null = dòng mặc định chưa lưu DB (mặc định trong code). */
  id?: string | null;
  /** null = mặc định toàn hệ thống. */
  businessUnitId?: string | null;
  businessUnitName?: string | null;
  priorityTier: PriorityTier;
  firstResponseMinutes: number;
  /** "50,80" */
  warnAtPercents: string;
  /** null = không thu hồi. */
  reclaimAfterMinutes?: number | null;
  isActive: boolean;
  isDefaultInCode?: boolean;
  rowVersion?: string | null;
}

export interface CrmAssignmentPoolMemberDto {
  userId: string;
  fullName?: string | null;
  isActive: boolean;
  openLeadCount?: number;
}

export interface CrmAssignmentPoolDto {
  id?: string | null;
  code: string;
  name: string;
  businessUnitId: string;
  businessUnitName?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  programId?: string | null;
  programName?: string | null;
  wipLimit: number;
  isActive: boolean;
  memberCount?: number;
  lastAssignedName?: string | null;
  /** Chỉ có ở chi tiết; thứ tự = thứ tự vòng tròn. */
  members?: CrmAssignmentPoolMemberDto[];
  rowVersion?: string | null;
}

export interface SaveCrmAssignmentPoolRequest {
  id?: string | null;
  code: string;
  name: string;
  businessUnitId: string;
  branchId: string | null;
  programId: string | null;
  wipLimit: number;
  isActive: boolean;
  members: { userId: string; isActive: boolean }[];
  rowVersion?: string | null;
}

export interface CrmSlaViolationRowDto {
  userId: string;
  fullName?: string | null;
  assignedCount: number;
  breachedCount: number;
  reclaimedCount: number;
  avgFirstResponseMinutes?: number | null;
}

export interface CrmSlaViolationQuery {
  businessUnitId?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
}
