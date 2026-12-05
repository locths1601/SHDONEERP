import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { API_BASE_URL, apiClient } from '@/lib/apiClient';
import { useAuthStore } from '@/stores/authStore';
import type { PagedData } from '@/types/api';
import { hrmDate, todayIso } from '@/lib/hrmFormat';
import type { StatusTone } from '@/components/common/StatusBadge';
import { notifyMutationError } from '@/lib/mutationError';

/** E5 — Nghỉ việc (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md). */

export type OffboardingStatus = 'Draft' | 'InApproval' | 'Recorded' | 'Left' | 'Closed' | 'Rejected' | 'Withdrawn' | 'Cancelled';
export type ApprovalTaskStatus = 'Waiting' | 'Pending' | 'Approved' | 'Rejected' | 'Skipped' | 'Cancelled';
export type AccountLockMode = 'Immediate' | 'AtLastDay' | 'None';
export type ApproverType = 'DirectManager' | 'UnitHead' | 'PositionType' | 'SpecificUser' | 'Permission';

export interface ReasonOption {
  id: string;
  code: string;
  name: string;
  groupId: string;
  groupName: string;
  nature: 'Voluntary' | 'Involuntary' | 'Neutral' | string;
  defaultRehireEligible: boolean;
  requiresExitInterview: boolean;
}

export interface ApprovalTaskItem {
  id: string;
  stepNo: number;
  stepName: string;
  approverType: ApproverType;
  approverDisplay?: string | null;
  approverUserId?: string | null;
  decidedByUserId?: string | null;
  status: ApprovalTaskStatus;
  canAdjustOutcome: boolean;
  activatedAtUtc?: string | null;
  dueAtUtc?: string | null;
  decidedByName?: string | null;
  decidedAtUtc?: string | null;
  comment?: string | null;
  note?: string | null;
}

export interface ResolvedStep {
  stepNo: number;
  stepName: string;
  approverType: ApproverType;
  approverDisplay: string;
  approverUserId?: string | null;
  canAdjustOutcome: boolean;
  dueDays?: number | null;
  skipped: boolean;
  note?: string | null;
}

export interface OffboardingCase {
  id: string;
  caseNumber: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  positionName?: string | null;
  department?: string | null;
  legalEntityId: string;
  legalEntityName: string;
  managerName?: string | null;
  managerEmployeeId?: string | null;
  managerEmployeeCode?: string | null;
  joinedDate?: string | null;
  currentContractTypeName?: string | null;
  currentContractTo?: string | null;
  channel: 'SelfService' | 'HrDirect' | 'QuickGrid' | 'Import';
  status: OffboardingStatus;
  submittedDate: string;
  requestedLastDay: string;
  approvedLastDay?: string | null;
  noticeDays: number;
  terminationReasonId: string;
  reasonName: string;
  reasonGroupName: string;
  reasonNote?: string | null;
  rehireEligible: boolean;
  exitInterviewRequired: boolean;
  exitInterviewWaiverReason?: string | null;
  accountLockMode?: AccountLockMode | null;
  hasUserAccount: boolean;
  accountLockedAtUtc?: string | null;
  letterFileName?: string | null;
  currentStepNo?: number | null;
  createdByName?: string | null;
  createdAtUtc: string;
  submittedAtUtc?: string | null;
  decisionComment?: string | null;
  cancelReason?: string | null;
  /** E5.3 — phiếu phỏng vấn nghỉ việc (nếu đã phát). */
  exitInterviewId?: string | null;
  exitInterviewStatus?: string | null;
  exitInterviewDueDate?: string | null;
  steps: ApprovalTaskItem[];
  canEdit: boolean;
  canSubmit: boolean;
  canWithdraw: boolean;
  canDecide: boolean;
  canAdjustOutcome: boolean;
  canCancel: boolean;
  canReassign: boolean;
  voidedActionCount: number;
  rowVersionBase64?: string | null;
}

export interface OffboardingListItem {
  id: string;
  caseNumber: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  department?: string | null;
  legalEntityName: string;
  channel: string;
  status: OffboardingStatus;
  submittedDate: string;
  lastDay: string;
  reasonName: string;
  currentStepName?: string | null;
  currentApprover?: string | null;
  dueAtUtc?: string | null;
  createdAtUtc: string;
  jobTitle?: string | null;
  approvedLastDay?: string | null;
  rehireEligible: boolean;
  exitInterviewRequired: boolean;
  accountLockMode?: AccountLockMode | null;
  createdByName?: string | null;
  legalEntityId?: string;
  exitInterviewStatus?: string | null;
}

export interface OffboardingListQuery {
  legalEntityId?: string;
  status?: string;
  channel?: string;
  searchTerm?: string;
  employeeId?: string;
  openOnly?: boolean;
  lastDayFrom?: string;
  lastDayTo?: string;
  /** Whitelist SP: CaseNumber | EmployeeName | LastDay | SubmittedDate | Status | CreatedAtUtc */
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber?: number;
  pageSize?: number;
}

export interface CreateDirectRequest {
  employeeId: string;
  employmentId?: string | null;
  submittedDate: string;
  lastDay: string;
  terminationReasonId: string;
  reasonNote?: string;
  rehireEligible?: boolean;
  exitInterviewRequired?: boolean;
  exitInterviewWaiverReason?: string;
  accountLockMode?: AccountLockMode;
  channel?: 'HrDirect' | 'QuickGrid' | 'Import';
}

export interface ImportRow {
  rowNumber: number;
  employeeCode: string;
  employeeId?: string | null;
  employmentId?: string | null;
  employeeName?: string | null;
  legalEntityName?: string | null;
  submittedDate?: string | null;
  lastDay?: string | null;
  reasonCode: string;
  terminationReasonId?: string | null;
  reasonName?: string | null;
  reasonNote?: string | null;
  rehireEligible?: boolean | null;
  exitInterviewRequired?: boolean | null;
  exitInterviewWaiverReason?: string | null;
  accountLockMode?: AccountLockMode | null;
  hasUserAccount: boolean;
  errors: string[];
  isValid: boolean;
}

export interface ImportPreview {
  fileName: string;
  totalRows: number;
  validRows: number;
  rows: ImportRow[];
}

export interface ImportCommitResult {
  created: number;
  failed: number;
  rows: Array<{ rowNumber: number; success: boolean; caseNumber?: string | null; employeeCode?: string | null; message: string }>;
}

export interface MyOffboardingContext {
  hasEmployeeProfile: boolean;
  employeeId?: string | null;
  employeeCode?: string | null;
  employeeName?: string | null;
  positionName?: string | null;
  department?: string | null;
  legalEntityName?: string | null;
  managerName?: string | null;
  managerEmployeeId?: string | null;
  managerEmployeeCode?: string | null;
  joinedDate?: string | null;
  currentContractTypeName?: string | null;
  currentContractTo?: string | null;
  isEmployed: boolean;
  reasons: ReasonOption[];
  approvalPreview: ResolvedStep[];
  openCase?: OffboardingCase | null;
  history: OffboardingListItem[];
}

export interface DecideRequest {
  comment?: string;
  approvedLastDay?: string;
  accountLockMode?: AccountLockMode;
  rehireEligible?: boolean;
  exitInterviewRequired?: boolean;
  exitInterviewWaiverReason?: string;
  rowVersionBase64?: string | null;
}

export interface ApprovalChainStepItem {
  stepNo: number;
  name: string;
  approverType: ApproverType;
  approverRefId?: string | null;
  approverRefName?: string | null;
  whenMissing: 'Skip' | 'Escalate';
  skipIfSameAsRequesterOrPrevious: boolean;
  canAdjustOutcome: boolean;
  dueDays?: number | null;
}

export interface ApprovalChain {
  id?: string | null;
  processCode: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  name: string;
  isActive: boolean;
  isOwn: boolean;
  rowVersionBase64?: string | null;
  steps: ApprovalChainStepItem[];
}

const BASE = '/hrm';

/** Bỏ tham số rỗng khỏi query string. */
const compact = <T extends object>(q: T) =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)) as Record<string, string>;

/** Lấy tên tệp từ header Content-Disposition (ưu tiên filename* UTF-8). */
export function fileNameFromDisposition(disposition: string | null | undefined): string | null {
  if (!disposition) return null;
  const star = /filename\*\s*=\s*(?:UTF-8'[^']*')?"?([^";]+)"?/i.exec(disposition)?.[1];
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition)?.[1];
  const raw = star ?? plain;
  if (!raw) return null;
  try { return decodeURIComponent(raw.trim()); } catch { return raw.trim(); }
}

/**
 * Tải nội dung nhị phân từ API (đơn đính kèm, file mẫu).
 * `apiClient` chỉ đọc phong bì JSON nên chưa hỗ trợ blob — dùng cùng gốc API (`API_BASE_URL`) và token của phiên
 * đăng nhập (authStore); lỗi trả về phong bì `{ error: { message } }` được đọc ra thông báo thân thiện.
 */
export async function fetchApiBlob(path: string): Promise<{ blob: Blob; fileName: string | null }> {
  const token = useAuthStore.getState().accessToken;
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new Error('Không thể kết nối đến máy chủ. Vui lòng thử lại.');
  }
  if (!res.ok) {
    let message = res.status === 404 ? 'Không tìm thấy tệp.' : res.status === 403 ? 'Bạn không có quyền tải tệp này.' : 'Không tải được tệp.';
    try {
      const json = await res.json();
      message = json?.error?.message || message;
    } catch { /* thân lỗi không phải JSON */ }
    const err = new Error(message);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return { blob: await res.blob(), fileName: fileNameFromDisposition(res.headers.get('content-disposition')) };
}

/** Tải tệp từ API về máy (file mẫu, đơn đính kèm). Ném lỗi để màn gọi báo toast. */
export async function downloadApiFile(path: string, fallbackName: string) {
  const { blob, fileName } = await fetchApiBlob(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Mở đơn nghỉ việc đính kèm trong tab mới; lỗi → toast (không im lặng). */
export async function openOffboardingLetter(c: { id: string; letterFileName?: string | null }) {
  try {
    const { blob } = await fetchApiBlob(offboardingService.letterUrl(c.id));
    const url = URL.createObjectURL(blob);
    // Không truyền 'noopener' vì khi đó window.open luôn trả null (không phân biệt được bị chặn popup).
    const win = window.open(url, '_blank');
    if (win) win.opener = null;
    else {
      // Trình duyệt chặn cửa sổ mới → tải về thay vì im lặng.
      const a = document.createElement('a');
      a.href = url;
      a.download = c.letterFileName || 'don-nghi-viec';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    toast.error(e instanceof Error && e.message ? e.message : 'Không mở được đơn đính kèm.');
  }
}

export const offboardingService = {
  getMine: () => apiClient.get<MyOffboardingContext>(`${BASE}/me/offboarding`),
  saveMine: (id: string | null, body: { requestedLastDay: string; terminationReasonId: string; reasonNote?: string; submit: boolean; rowVersionBase64?: string | null }) =>
    id ? apiClient.put<OffboardingCase>(`${BASE}/me/offboarding/${id}`, body) : apiClient.post<OffboardingCase>(`${BASE}/me/offboarding`, body),
  withdrawMine: (id: string, reason?: string) => apiClient.post<void>(`${BASE}/me/offboarding/${id}/withdraw`, { reason }),
  uploadLetter: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiClient.upload<void>(`${BASE}/offboarding/${id}/letter`, form);
  },
  letterUrl: (id: string) => `${BASE}/offboarding/${id}/letter`,
  inbox: () => apiClient.get<OffboardingListItem[]>(`${BASE}/offboarding/inbox`),
  get: (id: string) => apiClient.get<OffboardingCase>(`${BASE}/offboarding/${id}`),
  approve: (id: string, body: DecideRequest) => apiClient.post<OffboardingCase>(`${BASE}/offboarding/${id}/approve`, body),
  reject: (id: string, body: DecideRequest) => apiClient.post<void>(`${BASE}/offboarding/${id}/reject`, body),
  createDirect: (body: CreateDirectRequest) => apiClient.post<OffboardingCase>(`${BASE}/offboarding`, body),
  list: (query: OffboardingListQuery) => apiClient.get<PagedData<OffboardingListItem>>(`${BASE}/offboarding`, compact(query)),
  cancel: (id: string, body: { reason: string; rowVersionBase64?: string | null }) =>
    apiClient.post<OffboardingCase>(`${BASE}/offboarding/${id}/cancel`, body),
  reassign: (id: string, body: { taskId: string; userId: string }) => apiClient.post<OffboardingCase>(`${BASE}/offboarding/${id}/reassign`, body),
  importTemplateUrl: `${BASE}/offboarding/import/template`,
  importPreview: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiClient.upload<ImportPreview>(`${BASE}/offboarding/import/preview`, form);
  },
  importCommit: (rows: Array<CreateDirectRequest & { rowNumber: number }>) =>
    apiClient.post<ImportCommitResult>(`${BASE}/offboarding/import/commit`, { rows }),
  reasonsForEmployee: (employeeId: string) => apiClient.get<ReasonOption[]>(`${BASE}/offboarding/reasons`, { employeeId }),
  getChain: (processCode: string, legalEntityId?: string | null) =>
    apiClient.get<ApprovalChain>(`${BASE}/approval-chains/${processCode}`, { legalEntityId: legalEntityId || undefined }),
  saveChain: (processCode: string, body: { legalEntityId?: string | null; name: string; isActive: boolean; rowVersionBase64?: string | null; steps: ApprovalChainStepItem[] }) =>
    apiClient.put<ApprovalChain>(`${BASE}/approval-chains/${processCode}`, body),
  deleteOwnChain: (processCode: string, legalEntityId: string) =>
    apiClient.delete<void>(`${BASE}/approval-chains/${processCode}?legalEntityId=${legalEntityId}`),
  previewChain: (processCode: string, employeeId: string) =>
    apiClient.get<ResolvedStep[]>(`${BASE}/approval-chains/${processCode}/preview`, { employeeId }),
};

export const OFFBOARDING_KEYS = {
  mine: ['offboarding', 'mine'] as const,
  inbox: ['offboarding', 'inbox'] as const,
  detail: (id: string) => ['offboarding', 'detail', id] as const,
  list: (q: OffboardingListQuery) => ['offboarding', 'list', q] as const,
};

export const useMyOffboarding = () => useQuery({ queryKey: OFFBOARDING_KEYS.mine, queryFn: offboardingService.getMine });
export const useOffboardingInbox = () => useQuery({ queryKey: OFFBOARDING_KEYS.inbox, queryFn: offboardingService.inbox });
export const useOffboardingList = (q: OffboardingListQuery, enabled = true) =>
  useQuery({ queryKey: OFFBOARDING_KEYS.list(q), queryFn: () => offboardingService.list(q), enabled });
export const useOffboardingCase = (id: string | null) =>
  useQuery({ queryKey: OFFBOARDING_KEYS.detail(id ?? ''), queryFn: () => offboardingService.get(id!), enabled: Boolean(id) });

/** Mutation chung: báo lỗi bằng toast, làm mới mọi màn nghỉ việc + danh sách nhân sự. */
export function useOffboardingMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>, successMessage?: string | ((r: TResult) => string)) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (result) => {
      if (successMessage) toast.success(typeof successMessage === 'function' ? successMessage(result) : successMessage);
      queryClient.invalidateQueries({ queryKey: ['offboarding'] });
      queryClient.invalidateQueries({ queryKey: ['hrm-employees'] });
      queryClient.invalidateQueries({ queryKey: ['hrm-profile'] });
    },
    onError: (err: unknown) => notifyMutationError(err, 'Không thực hiện được.', { onReload: () => queryClient.invalidateQueries({ queryKey: ['offboarding'] }) }),
  });
}

// ------------------------------------------------------------------ nhãn

export const CASE_STATUS: Record<OffboardingStatus, { label: string; tone: StatusTone }> = {
  Draft: { label: 'Nháp', tone: 'neutral' },
  InApproval: { label: 'Đang duyệt', tone: 'warning' },
  Recorded: { label: 'Đã duyệt · chờ ngày nghỉ', tone: 'info' },
  Left: { label: 'Đã nghỉ', tone: 'neutral' },
  Closed: { label: 'Đã đóng hồ sơ', tone: 'success' },
  Rejected: { label: 'Không được duyệt', tone: 'danger' },
  Withdrawn: { label: 'Đã rút đơn', tone: 'neutral' },
  Cancelled: { label: 'Đã hủy nghỉ việc', tone: 'neutral' },
};

export const TASK_STATUS: Record<ApprovalTaskStatus, { label: string; tone: StatusTone }> = {
  Waiting: { label: 'Chưa tới lượt', tone: 'neutral' },
  Pending: { label: 'Đang chờ duyệt', tone: 'warning' },
  Approved: { label: 'Đã duyệt', tone: 'success' },
  Rejected: { label: 'Không duyệt', tone: 'danger' },
  Skipped: { label: 'Bỏ qua', tone: 'neutral' },
  Cancelled: { label: 'Đã dừng', tone: 'neutral' },
};

export const CHANNEL_LABELS: Record<string, string> = {
  SelfService: 'Nhân viên tự tạo', HrDirect: 'HR tạo trực tiếp', QuickGrid: 'Tạo nhanh trên lưới', Import: 'Nhập từ file',
};

export const APPROVER_TYPE_LABELS: Record<ApproverType, string> = {
  DirectManager: 'Quản lý trực tiếp',
  UnitHead: 'Trưởng đơn vị',
  PositionType: 'Người giữ chức vụ',
  SpecificUser: 'Người cụ thể',
  Permission: 'Người có quyền duyệt (HR)',
};

export const LOCK_MODE_LABELS: Record<AccountLockMode, string> = {
  Immediate: 'Khóa ngay',
  AtLastDay: 'Khóa cuối ngày làm việc cuối',
  None: 'Không có tài khoản',
};

/** yyyy-MM-dd hôm nay theo giờ máy. */
export { todayIso };
export const dmy = (iso?: string | null) => hrmDate(iso);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
