import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { API_BASE_URL, apiClient } from '@/lib/apiClient';
import { hrmDate, hrmMoney, todayIso } from '@/lib/hrmFormat';
import { notifyMutationError } from '@/lib/mutationError';

/**
 * HRM-EMP-001 E2 — Ghi nhận thay đổi quá trình công tác qua quyết định nhân sự.
 * Khớp backend: api/v1/hrm/employees/{id}/actions, api/v1/hrm/actions/*, api/v1/hrm/setup/decision-types.
 */

export type LegalDocumentMode = 'None' | 'Optional' | 'Amendment' | 'NewContract';
export type DecisionNumberMode = 'Hidden' | 'Optional' | 'Required' | 'Auto';
export type ApprovalMode = 'ApplyImmediately' | 'RequiresApproval';
export type HrActionStatus = 'Submitted' | 'Applied' | 'Rejected' | 'Cancelled' | 'Reverted' | 'Corrected';

export interface Allowance {
  /** Khoản trong danh mục khoản lương / phụ cấp (E3). */
  payComponentTypeId?: string | null;
  name: string;
  amount: number;
  percent?: number | null;
  isInsurable?: boolean;
  calculationMethod?: string | null;
}

export interface WorkSnapshot {
  assignmentId?: string | null;
  assignmentFrom?: string | null;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  orgUnitPositionId?: string | null;
  positionName?: string | null;
  jobId?: string | null;
  jobName?: string | null;
  gradeId?: string | null;
  gradeName?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  managerEmployeeId?: string | null;
  managerName?: string | null;
  employmentStatus?: string | null;
  contractId?: string | null;
  contractNumber?: string | null;
  contractType?: string | null;
  contractFrom?: string | null;
  contractTo?: string | null;
  baseSalary?: number | null;
  allowances?: Allowance[] | null;
  insuranceSalary?: number | null;
}

export interface DecisionTypeOption {
  id: string;
  code: string;
  name: string;
  category: string;
  systemAction: string;
  legalDocumentMode: LegalDocumentMode;
  decisionNumberMode: DecisionNumberMode;
  approvalMode: ApprovalMode;
  allowBackdateDays?: number | null;
  isQuickAction: boolean;
  icon?: string | null;
  isSupported: boolean;
  nextDecisionNumber?: string | null;
}

export interface HrActionContext {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  legalEntityId: string;
  employmentId: string;
  employmentStatus: string;
  employmentStartDate: string;
  current: WorkSnapshot;
  concurrentAssignments: { assignmentId: string; orgUnitName: string; positionName: string; effectiveFrom: string }[];
  nextAmendmentNumber?: string | null;
  requireAmendmentOnCompensationChange: boolean;
  canViewCompensation: boolean;
  canCorrect: boolean;
  minEffectiveDate?: string | null;
  pendingAction?: { id: string; title: string; effectiveDate: string } | null;
  decisionTypes: DecisionTypeOption[];
}

export interface HrActionChanges {
  orgUnitId?: string | null;
  orgUnitPositionId?: string | null;
  jobId?: string | null;
  gradeId?: string | null;
  branchId?: string | null;
  reportingManagerEmployeeId?: string | null;
  overQuotaReason?: string | null;
  endAssignmentId?: string | null;
  compensation?: {
    baseSalary: number;
    allowances: { payComponentTypeId?: string | null; name: string; amount: number; percent?: number | null }[];
    currency?: string;
    insuranceSalary?: number | null;
    insuranceSalaryReason?: string | null;
  } | null;
  /** Số HĐ bỏ trống = tự sinh theo mẫu của loại HĐ (E3). */
  contract?: { contractNumber: string; contractType: string; signDate?: string | null; effectiveTo?: string | null; isSigned?: boolean } | null;
  includeAmendment?: boolean;
  amendment?: { amendmentNumber?: string | null; signDate?: string | null } | null;
}

export interface CreateHrActionRequest {
  decisionTypeId: string;
  employmentId?: string;
  effectiveDate: string;
  decisionNumber?: string | null;
  notes?: string | null;
  changes: HrActionChanges;
}

export interface HrActionResult {
  id: string;
  status: HrActionStatus;
  decisionNumber?: string | null;
  summary: string;
  /** Cảnh báo không chặn lưu (thời hạn theo loại HĐ ⚖️, phụ cấp ngoài chức vụ áp dụng…). */
  warnings?: string[];
}

export interface TimelineItem {
  kind: 'Action' | 'Event';
  id: string;
  employmentId?: string | null;
  effectiveDate: string;
  status: HrActionStatus;
  systemAction: string;
  decisionTypeId?: string | null;
  decisionTypeCode?: string | null;
  title: string;
  icon?: string | null;
  category?: string | null;
  decisionNumber?: string | null;
  summary: string;
  notes?: string | null;
  payloadJson?: string | null;
  beforeJson?: string | null;
  createdByUserId?: string | null;
  createdByName?: string | null;
  createdAtUtc: string;
  decidedByName?: string | null;
  decidedAtUtc?: string | null;
  decisionComment?: string | null;
  appliedAtUtc?: string | null;
  cancelledAtUtc?: string | null;
  cancelReason?: string | null;
  cancelledByName?: string | null;
  isCorrection: boolean;
  correctsActionId?: string | null;
  rowVersionBase64?: string | null;
  canApprove: boolean;
  canCancel: boolean;
  canCorrect: boolean;
  cancelBlockedReason?: string | null;
}

export interface PendingAction {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  effectiveDate: string;
  decisionNumber?: string | null;
  title: string;
  icon?: string | null;
  summary: string;
  createdByName?: string | null;
  createdAtUtc: string;
  rowVersionBase64?: string | null;
  canApprove: boolean;
}

export interface DecisionTypeItem {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  isSystem: boolean;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  category: string;
  systemAction: string;
  legalDocumentMode: LegalDocumentMode;
  decisionNumberMode: DecisionNumberMode;
  approvalMode: ApprovalMode;
  numberingPattern?: string | null;
  allowBackdateDays?: number | null;
  isQuickAction: boolean;
  icon?: string | null;
  effectiveLegalDocumentMode: LegalDocumentMode;
  effectiveDecisionNumberMode: DecisionNumberMode;
  effectiveApprovalMode: ApprovalMode;
  overrideId?: string | null;
  overrideLegalDocumentMode?: LegalDocumentMode | null;
  overrideDecisionNumberMode?: DecisionNumberMode | null;
  overrideApprovalMode?: ApprovalMode | null;
  usageCount: number;
  isSupported: boolean;
  rowVersionBase64: string | null;
}

export const hrActionService = {
  context: (employeeId: string) => apiClient.get<HrActionContext>(`/hrm/employees/${employeeId}/actions/context`),
  timeline: (employeeId: string) => apiClient.get<TimelineItem[]>(`/hrm/employees/${employeeId}/timeline`),
  create: (employeeId: string, body: CreateHrActionRequest) => apiClient.post<HrActionResult>(`/hrm/employees/${employeeId}/actions`, body),
  correct: (actionId: string, body: CreateHrActionRequest & { reason: string }) => apiClient.post<HrActionResult>(`/hrm/actions/${actionId}/correct`, body),
  approve: (actionId: string, comment?: string, rowVersionBase64?: string | null) =>
    apiClient.post<HrActionResult>(`/hrm/actions/${actionId}/approve`, { comment, rowVersionBase64 }),
  reject: (actionId: string, comment: string, rowVersionBase64?: string | null) =>
    apiClient.post<void>(`/hrm/actions/${actionId}/reject`, { comment, rowVersionBase64 }),
  cancel: (actionId: string, comment?: string, rowVersionBase64?: string | null) =>
    apiClient.post<void>(`/hrm/actions/${actionId}/cancel`, { comment, rowVersionBase64 }),
  pending: (legalEntityId?: string) => apiClient.get<PendingAction[]>('/hrm/actions/pending', { legalEntityId: legalEntityId || undefined }),

  decisionTypes: (legalEntityId?: string, includeInactive = false) =>
    apiClient.get<DecisionTypeItem[]>('/hrm/setup/decision-types', { legalEntityId: legalEntityId || undefined, includeInactive }),
  createDecisionType: (body: Record<string, unknown>) => apiClient.post<{ id: string }>('/hrm/setup/decision-types', body),
  updateDecisionType: (id: string, body: Record<string, unknown>) => apiClient.put<void>(`/hrm/setup/decision-types/${id}`, body),
  setDecisionTypeActive: (id: string, activate: boolean, rowVersionBase64: string | null) =>
    apiClient.post<void>(`/hrm/setup/decision-types/${id}/${activate ? 'activate' : 'deactivate'}`, { rowVersionBase64: rowVersionBase64 ?? '' }),
  setOverride: (id: string, body: { legalEntityId: string; legalDocumentMode?: string | null; decisionNumberMode?: string | null; approvalMode?: string | null }) =>
    apiClient.put<void>(`/hrm/setup/decision-types/${id}/override`, body),
  legalEntitySetting: (legalEntityId: string) =>
    apiClient.get<{ legalEntityId: string; requireAmendmentOnCompensationChange: boolean; contractExpiryWarningDays: number; probationEndWarningDays: number }>(
      `/hrm/setup/legal-entity-settings/${legalEntityId}`),
  setLegalEntitySetting: (body: {
    legalEntityId: string; requireAmendmentOnCompensationChange: boolean; contractExpiryWarningDays?: number | null; probationEndWarningDays?: number | null;
  }) =>
    apiClient.put<void>('/hrm/setup/legal-entity-settings', body),
};

export const HR_ACTIONS_QUERY_KEY = ['hrm-actions'] as const;

export const useHrActionContext = (employeeId: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: [...HR_ACTIONS_QUERY_KEY, 'context', employeeId],
    queryFn: () => hrActionService.context(employeeId!),
    enabled: enabled && Boolean(employeeId),
  });

export const useEmployeeTimeline = (employeeId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: [...HR_ACTIONS_QUERY_KEY, 'timeline', employeeId],
    queryFn: () => hrActionService.timeline(employeeId!),
    enabled: enabled && Boolean(employeeId),
  });

export const usePendingHrActions = (legalEntityId?: string) =>
  useQuery({
    queryKey: [...HR_ACTIONS_QUERY_KEY, 'pending', legalEntityId],
    queryFn: () => hrActionService.pending(legalEntityId),
  });

/** Sau khi quyết định thay đổi: tải lại mọi màn liên quan đến hồ sơ. */
export const invalidateEmployeeViews = (queryClient: ReturnType<typeof useQueryClient>, employeeId?: string) => {
  queryClient.invalidateQueries({ queryKey: HR_ACTIONS_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: ['hrm-work-history'] });
  queryClient.invalidateQueries({ queryKey: ['hrm-work-history-summary'] });
  queryClient.invalidateQueries({ queryKey: ['hrm-batches'] });
  queryClient.invalidateQueries({ queryKey: ['hrm-batch-detail'] });
  queryClient.invalidateQueries({ queryKey: ['hrm-legal'] });
  queryClient.invalidateQueries({ queryKey: ['hrm-profile'] });
  queryClient.invalidateQueries({ queryKey: ['hrm-org-structure'] });
  queryClient.invalidateQueries({ queryKey: ['hrm-employees'] });
  queryClient.invalidateQueries({ queryKey: ['employees'] });
  if (employeeId) {
    queryClient.invalidateQueries({ queryKey: ['employee-360', employeeId] });
    queryClient.invalidateQueries({ queryKey: ['employee-assignments', employeeId] });
  }
};

/** Thao tác trên một quyết định (duyệt / trả lại / rút lại / hủy). Lỗi hiện bằng toast. */
export const useHrActionDecision = (employeeId?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { kind: 'approve' | 'reject' | 'cancel'; id: string; comment?: string; rowVersionBase64?: string | null }): Promise<void> => {
      if (vars.kind === 'approve') await hrActionService.approve(vars.id, vars.comment, vars.rowVersionBase64);
      else if (vars.kind === 'reject') await hrActionService.reject(vars.id, vars.comment ?? '', vars.rowVersionBase64);
      else await hrActionService.cancel(vars.id, vars.comment, vars.rowVersionBase64);
    },
    onSuccess: (_d, vars) =>
      toast.success(vars.kind === 'approve' ? 'Đã duyệt và áp dụng vào hồ sơ.' : vars.kind === 'reject' ? 'Đã trả lại quyết định.' : 'Đã xử lý.'),
    // 409: quyết định vừa được người khác duyệt / sửa → onSettled tải lại bản mới nhất
    onError: (err: unknown) => notifyMutationError(err, 'Không thực hiện được thao tác.', { onReload: () => invalidateEmployeeViews(queryClient, employeeId) }),
    onSettled: () => invalidateEmployeeViews(queryClient, employeeId),
  });
};

// ---------------------------------------------------------------- Nhãn hiển thị

export const STATUS_LABELS: Record<HrActionStatus, { label: string; variant: 'warning' | 'success' | 'danger' | 'neutral' | 'info' }> = {
  Submitted: { label: 'Chờ duyệt', variant: 'warning' },
  Applied: { label: 'Đã áp dụng', variant: 'success' },
  Rejected: { label: 'Bị trả lại', variant: 'danger' },
  Cancelled: { label: 'Đã rút lại', variant: 'neutral' },
  Reverted: { label: 'Đã hủy', variant: 'neutral' },
  Corrected: { label: 'Đã đính chính', variant: 'info' },
};

export const LEGAL_DOC_LABELS: Record<LegalDocumentMode, string> = {
  None: 'Không cần',
  Optional: 'Tùy chọn',
  Amendment: 'Phụ lục',
  NewContract: 'HĐ mới',
};
export const NUMBER_LABELS: Record<DecisionNumberMode, string> = {
  Hidden: 'Ẩn',
  Optional: 'Không bắt buộc',
  Required: 'Bắt buộc',
  Auto: 'Tự sinh',
};
export const APPROVAL_LABELS: Record<ApprovalMode, string> = {
  ApplyImmediately: 'Áp dụng ngay',
  RequiresApproval: 'Cần duyệt',
};

export const SYSTEM_ACTION_LABELS: Record<string, string> = {
  TRANSFER: 'Đổi đơn vị / phòng ban',
  PROMOTE: 'Thăng chức',
  DEMOTE: 'Giáng chức',
  APPOINT: 'Bổ nhiệm',
  DISMISS_POSITION: 'Miễn nhiệm',
  CHANGE_GRADE: 'Đổi cấp bậc',
  CHANGE_MANAGER: 'Đổi quản lý trực tiếp',
  RELOCATE: 'Đổi nơi làm việc',
  CONCURRENT_ASSIGN: 'Kiêm nhiệm',
  END_CONCURRENT: 'Thôi kiêm nhiệm',
  CHANGE_COMPENSATION: 'Điều chỉnh lương / phụ cấp',
  CONFIRM_PROBATION: 'Hết thử việc',
  RENEW_CONTRACT: 'Ký tiếp hợp đồng',
  TERMINATE: 'Nghỉ việc (màn riêng)',
};

/** Ngày nghiệp vụ `dd/MM/yyyy` (trước đây `toLocaleDateString` ra `1/7/2026`). */
export const formatDate = (value?: string | null) => hrmDate(value);
export const formatMoney = (value?: number | null) => hrmMoney(value, false);
export { todayIso };

// =====================================================================================
// Phương án 3 — Quá trình công tác tập trung, Đợt biến động, Tái cơ cấu & Excel Ma trận
// =====================================================================================

export interface WorkHistoryQuery {
  searchTerm?: string;
  legalEntityId?: string;
  orgUnitId?: string;
  positionId?: string;
  systemAction?: string;
  assignmentScope?: 'All' | 'Primary' | 'Concurrent';
  validity?: 'All' | 'Active' | 'Upcoming' | 'Ended';
  fromDate?: string;
  toDate?: string;
  batchId?: string;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  page: number;
  pageSize: number;
}

export interface WorkHistoryItem {
  id: string;
  employmentId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  employeeStatus: string;
  legalEntityId: string;
  legalEntityCode: string;
  legalEntityName: string;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  businessUnitId?: string | null;
  businessUnitName?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  positionId?: string | null;
  positionTitle: string;
  jobId?: string | null;
  jobName?: string | null;
  gradeId?: string | null;
  gradeName?: string | null;
  reportingManagerEmployeeId?: string | null;
  reportingManagerCode?: string | null;
  reportingManagerName?: string | null;
  isPrimary: boolean;
  effectiveFrom: string;
  effectiveTo?: string | null;
  validityStatus: 'Active' | 'Upcoming' | 'Ended';
  durationDays: number;
  changeReason?: string | null;
  hrActionId?: string | null;
  decisionTypeId?: string | null;
  decisionTypeName?: string | null;
  decisionTypeIcon?: string | null;
  systemAction?: string | null;
  decisionNumber?: string | null;
  isCollectiveNumber: boolean;
  hrActionStatus?: HrActionStatus | null;
  hrActionSummary?: string | null;
  batchId?: string | null;
  batchCode?: string | null;
  batchTitle?: string | null;
  hasPendingAction: boolean;
  createdAtUtc: string;
}

export interface PagedResponse<T> {
  items: T[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface WorkHistorySummary {
  activePrimaryAssignments: number;
  activeConcurrentAssignments: number;
  appliedActionsThisMonth: number;
  pendingActions: number;
  openBatches: number;
}

export type BulkMode = 'BulkSelection' | 'OrgRestructuring' | 'ExcelMatrix';
export type BulkNumberingMode = 'PerAction' | 'Collective';
export type BulkBatchStatus = 'Submitted' | 'Applied' | 'PartiallyApplied' | 'Cancelled' | 'Rejected';

export interface BulkCompensationFormulaInput {
  mode: 'KeepCurrent' | 'FixedAmount' | 'DeltaAmount' | 'PercentIncrease';
  value: number;
  insuranceSalary?: number | null;
  insuranceSalaryReason?: string | null;
}

export interface BulkHrActionDefaultChanges {
  orgUnitId?: string | null;
  orgUnitPositionId?: string | null;
  jobId?: string | null;
  gradeId?: string | null;
  branchId?: string | null;
  reportingManagerEmployeeId?: string | null;
  overQuotaReason?: string | null;
  compensationFormula?: BulkCompensationFormulaInput | null;
  includeAmendment?: boolean;
  contract?: { contractNumber: string; contractType: string; signDate?: string | null; effectiveTo?: string | null; isSigned?: boolean } | null;
}

export interface BulkHrActionRowInput {
  employeeId: string;
  employmentId?: string | null;
  excluded?: boolean;
  decisionNumber?: string | null;
  notes?: string | null;
  overrides?: HrActionChanges | null;
}

export interface BulkHrActionPreviewRequest {
  title?: string | null;
  mode: BulkMode;
  numberingMode: BulkNumberingMode;
  collectiveDecisionNumber?: string | null;
  decisionTypeId: string;
  effectiveDate: string;
  notes?: string | null;
  sourceOrgUnitId?: string | null;
  defaults: BulkHrActionDefaultChanges;
  rows: BulkHrActionRowInput[];
}

export interface BulkHrActionCommitRequest extends BulkHrActionPreviewRequest {
  skipBlockedRows: boolean;
}

export interface GradeChoice {
  id: string;
  code: string;
  name: string;
  rank: number;
}

export interface BulkHrActionPreviewItem {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  legalEntityId: string;
  legalEntityName: string;
  employmentId?: string | null;
  excluded: boolean;
  severity: 'Ready' | 'Warning' | 'Blocked' | 'Excluded';
  blockingCode?: string | null;
  blockingMessage?: string | null;
  warnings: string[];
  summary: string;
  resolvedDecisionNumber?: string | null;
  before: WorkSnapshot;
  after: WorkSnapshot;
  effectiveChanges: HrActionChanges;
  availableGrades: GradeChoice[];
  needsGradeSelection: boolean;
  needsOverQuotaReason: boolean;
  currentBaseSalary?: number | null;
  projectedBaseSalary?: number | null;
  salaryDelta?: number | null;
}

export interface BulkQuotaImpact {
  orgUnitId: string;
  orgUnitName: string;
  positionId: string;
  positionName: string;
  currentHolders: number;
  incomingCount: number;
  projectedHolders: number;
  headcountQuota?: number | null;
  exceedsQuota: boolean;
}

export interface BulkOrgUnitDelta {
  orgUnitId: string;
  orgUnitName: string;
  currentActiveCount: number;
  outgoingCount: number;
  incomingCount: number;
  projectedCount: number;
}

export interface BulkHrActionPreviewResponse {
  systemAction: string;
  decisionTypeName: string;
  approvalMode: ApprovalMode;
  decisionNumberMode: DecisionNumberMode;
  canViewCompensation: boolean;
  totalCount: number;
  readyCount: number;
  warningCount: number;
  blockedCount: number;
  excludedCount: number;
  collectiveDecisionError?: string | null;
  currentMonthlyPayroll: number;
  projectedMonthlyPayroll: number;
  monthlyPayrollDelta: number;
  quotaImpacts: BulkQuotaImpact[];
  orgUnitDeltas: BulkOrgUnitDelta[];
  items: BulkHrActionPreviewItem[];
}

export interface BulkCommitFailure {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  code: string;
  message: string;
}

export interface BulkHrActionCommitResponse {
  batchId: string;
  batchCode: string;
  title: string;
  status: BulkBatchStatus;
  collectiveDecisionNumber?: string | null;
  totalRequested: number;
  createdCount: number;
  appliedCount: number;
  submittedCount: number;
  skippedCount: number;
  skippedItems: BulkCommitFailure[];
}

export interface OrgRestructureCandidate {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  employeeStatus: string;
  legalEntityId: string;
  legalEntityName: string;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  orgUnitPositionId?: string | null;
  positionName?: string | null;
  gradeId?: string | null;
  gradeName?: string | null;
  managerEmployeeId?: string | null;
  managerName?: string | null;
  baseSalary?: number | null;
  hasPendingAction: boolean;
}

export interface HrActionBatchListItem {
  id: string;
  batchCode: string;
  title: string;
  legalEntityId?: string | null;
  legalEntityName: string;
  decisionTypeId: string;
  decisionTypeName: string;
  decisionTypeIcon?: string | null;
  systemAction: string;
  mode: BulkMode;
  numberingMode: BulkNumberingMode;
  collectiveDecisionNumber?: string | null;
  effectiveDate: string;
  status: BulkBatchStatus;
  totalRequested: number;
  createdActionCount: number;
  appliedCount: number;
  pendingCount: number;
  rejectedCount: number;
  cancelledCount: number;
  failedCount: number;
  estimatedPayrollDelta?: number | null;
  notes?: string | null;
  sourceOrgUnitName?: string | null;
  targetOrgUnitName?: string | null;
  createdByUserId?: string | null;
  createdByName?: string | null;
  createdAtUtc: string;
  rowVersionBase64?: string | null;
}

export interface HrActionBatchItem {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  currentDepartment?: string | null;
  currentPosition?: string | null;
  effectiveDate: string;
  decisionNumber?: string | null;
  isCollectiveNumber: boolean;
  status: HrActionStatus;
  summary: string;
  notes?: string | null;
  beforeJson?: string | null;
  payloadJson?: string | null;
  createdByUserId?: string | null;
  decidedByUserId?: string | null;
  decidedByName?: string | null;
  decidedAtUtc?: string | null;
  decisionComment?: string | null;
  appliedAtUtc?: string | null;
  cancelReason?: string | null;
  rowVersionBase64?: string | null;
  canApprove: boolean;
  canCancel: boolean;
}

export interface HrActionBatchDetail {
  header: HrActionBatchListItem;
  items: HrActionBatchItem[];
  canApproveAny: boolean;
  canCancelAny: boolean;
}

export interface BatchDecisionResult {
  batchId: string;
  status: BulkBatchStatus;
  succeededCount: number;
  failedCount: number;
  failures: BulkCommitFailure[];
}

export interface ExcelMatrixImportResult {
  parseErrors: string[];
  parsedRows: BulkHrActionRowInput[];
  preview?: BulkHrActionPreviewResponse | null;
}

async function downloadBinary(endpoint: string, init: RequestInit, fallbackFileName: string) {
  const token = localStorage.getItem('shd_access_token');
  const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE_URL}${endpoint}`, { ...init, headers });
  if (!res.ok) {
    let msg = 'Không tải được tệp.';
    try {
      const json = await res.json();
      msg = json?.error?.message || msg;
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') ?? '';
  const match = disp.match(/filename\*?=(?:UTF-8'')?([^;\n]+)/i);
  const fileName = match ? decodeURIComponent(match[1].replace(/["']/g, '').trim()) : fallbackFileName;
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export const hrActionBulkService = {
  workHistory: (q: WorkHistoryQuery) => apiClient.get<PagedResponse<WorkHistoryItem>>('/hrm/work-history', q),
  workHistorySummary: (legalEntityId?: string, orgUnitId?: string) =>
    apiClient.get<WorkHistorySummary>('/hrm/work-history/summary', {
      legalEntityId: legalEntityId || undefined,
      orgUnitId: orgUnitId || undefined,
    }),
  exportWorkHistoryExcel: (q: Partial<WorkHistoryQuery>) => {
    const sp = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') sp.append(k, String(v));
    });
    const qs = sp.toString();
    return downloadBinary(`/hrm/work-history/export${qs ? `?${qs}` : ''}`, { method: 'GET' }, `qua-trinh-cong-tac-${todayIso()}.xlsx`);
  },
  orgCandidates: (body: { sourceOrgUnitIds: string[]; legalEntityId?: string; includeInactiveStatuses?: boolean }) =>
    apiClient.post<OrgRestructureCandidate[]>('/hrm/actions/bulk/org-candidates', body),
  previewBulk: (body: BulkHrActionPreviewRequest) =>
    apiClient.post<BulkHrActionPreviewResponse>('/hrm/actions/bulk/preview', body),
  createBulk: (body: BulkHrActionCommitRequest) =>
    apiClient.post<BulkHrActionCommitResponse>('/hrm/actions/bulk', body),
  downloadExcelTemplate: (body: { employeeIds?: string[]; sourceOrgUnitIds?: string[]; legalEntityId?: string; decisionTypeId?: string }) =>
    downloadBinary(
      '/hrm/actions/bulk/excel-template',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      `mau-bien-dong-hang-loat-${todayIso()}.xlsx`
    ),
  importExcelMatrix: (file: File, baseRequest: BulkHrActionPreviewRequest) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('payloadJson', JSON.stringify(baseRequest));
    return apiClient.upload<ExcelMatrixImportResult>('/hrm/actions/bulk/excel-import', fd);
  },
  batches: (q: { searchTerm?: string; legalEntityId?: string; status?: string; mode?: string; page: number; pageSize: number }) =>
    apiClient.get<PagedResponse<HrActionBatchListItem>>('/hrm/actions/batches', q),
  batchDetail: (batchId: string) => apiClient.get<HrActionBatchDetail>(`/hrm/actions/batches/${batchId}`),
  approveBatch: (batchId: string, comment?: string) =>
    apiClient.post<BatchDecisionResult>(`/hrm/actions/batches/${batchId}/approve`, { comment }),
  rejectBatch: (batchId: string, comment: string) =>
    apiClient.post<BatchDecisionResult>(`/hrm/actions/batches/${batchId}/reject`, { comment }),
  cancelBatch: (batchId: string, comment?: string) =>
    apiClient.post<BatchDecisionResult>(`/hrm/actions/batches/${batchId}/cancel`, { comment }),
};

export const useWorkHistoryPaged = (q: WorkHistoryQuery, enabled = true) =>
  useQuery({
    queryKey: ['hrm-work-history', q],
    queryFn: () => hrActionBulkService.workHistory(q),
    placeholderData: (prev) => prev,
    enabled,
  });

export const useWorkHistorySummary = (legalEntityId?: string, orgUnitId?: string, enabled = true) =>
  useQuery({
    queryKey: ['hrm-work-history-summary', legalEntityId, orgUnitId],
    queryFn: () => hrActionBulkService.workHistorySummary(legalEntityId, orgUnitId),
    enabled,
  });

export const useHrActionBatches = (
  q: { searchTerm?: string; legalEntityId?: string; status?: string; mode?: string; page: number; pageSize: number },
  enabled = true
) =>
  useQuery({
    queryKey: ['hrm-batches', q],
    queryFn: () => hrActionBulkService.batches(q),
    placeholderData: (prev) => prev,
    enabled,
  });

export const useHrActionBatchDetail = (batchId: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: ['hrm-batch-detail', batchId],
    queryFn: () => hrActionBulkService.batchDetail(batchId!),
    enabled: enabled && Boolean(batchId),
  });

export const useBatchDecision = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { kind: 'approve' | 'reject' | 'cancel'; batchId: string; comment?: string }) => {
      if (vars.kind === 'approve') return hrActionBulkService.approveBatch(vars.batchId, vars.comment);
      if (vars.kind === 'reject') return hrActionBulkService.rejectBatch(vars.batchId, vars.comment ?? '');
      return hrActionBulkService.cancelBatch(vars.batchId, vars.comment);
    },
    onSuccess: (res, vars) => {
      toast.success(
        vars.kind === 'approve'
          ? `Đã duyệt và áp dụng ${res.succeededCount} quyết định trong đợt.`
          : vars.kind === 'reject'
          ? `Đã trả lại ${res.succeededCount} quyết định.`
          : `Đã rút lại ${res.succeededCount} quyết định.`
      );
      invalidateEmployeeViews(queryClient);
    },
    onError: (err: unknown) =>
      notifyMutationError(err, 'Không thực hiện được thao tác trên đợt.', {
        onReload: () => invalidateEmployeeViews(queryClient),
      }),
  });
};

export const BATCH_STATUS_LABELS: Record<BulkBatchStatus, { label: string; tone: 'warning' | 'success' | 'info' | 'neutral' | 'danger' }> = {
  Submitted: { label: 'Chờ duyệt', tone: 'warning' },
  Applied: { label: 'Đã áp dụng', tone: 'success' },
  PartiallyApplied: { label: 'Áp dụng một phần', tone: 'info' },
  Cancelled: { label: 'Đã rút lại', tone: 'neutral' },
  Rejected: { label: 'Bị trả lại', tone: 'danger' },
};

export const BATCH_MODE_LABELS: Record<BulkMode, string> = {
  BulkSelection: 'Chọn danh sách',
  OrgRestructuring: 'Tái cơ cấu đơn vị',
  ExcelMatrix: 'Excel ma trận',
};
