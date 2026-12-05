import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import { notifyMutationError } from '@/lib/mutationError';

/**
 * E5.3 — Phỏng vấn nghỉ việc (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md mục 6).
 * Câu hỏi đọc từ ẢNH CHỤP lưu trong phiếu (không đọc biểu mẫu đang xuất bản) — phiếu cũ luôn hiển thị đúng câu hỏi lúc phát.
 */
const BASE = '/hrm';

const compact = <T extends object>(q: T) =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Record<string, string>;

export type ExitInterviewStatus = 'Pending' | 'Submitted' | 'Completed' | 'Declined' | 'Waived' | 'Cancelled';
export type ControlType = 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT' | 'RADIO' | 'MULTISELECT';
export type MetricKind = 'Scale5' | 'YesNo' | 'Choice' | 'Text';
export type AnswerValue = string | number | boolean | string[] | null;

export interface ExitOption { code: string; label: string; value?: string | null }

export interface ExitQuestion {
  fieldCode: string;
  label: string;
  controlType: ControlType;
  required: boolean;
  displayOrder: number;
  metricCode?: string | null;
  metricKind?: MetricKind | null;
  options: ExitOption[];
}

export interface ExitInterviewListItem {
  id: string;
  offboardingCaseId: string;
  caseNumber: string;
  caseStatus: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  department?: string | null;
  jobTitle?: string | null;
  legalEntityId: string;
  legalEntityName: string;
  templateName?: string | null;
  formVersionNo?: number | null;
  status: ExitInterviewStatus;
  dueDate: string;
  lastDay: string;
  reasonName: string;
  reasonGroupName?: string | null;
  reminderCount: number;
  lastRemindedAtUtc?: string | null;
  invitedAtUtc?: string | null;
  submittedAtUtc?: string | null;
  closedAtUtc?: string | null;
  isOverdue: boolean;
  hasUserAccount: boolean;
  accountLocked: boolean;
}

export interface ExitInterviewDetail extends ExitInterviewListItem {
  formCode?: string | null;
  questions: ExitQuestion[];
  answers: Record<string, AnswerValue>;
  declineReason?: string | null;
  hrNote?: string | null;
  waiveReason?: string | null;
  closedByName?: string | null;
  canRemind: boolean;
  canExtend: boolean;
  canWaive: boolean;
  canComplete: boolean;
  canEditNote: boolean;
  rowVersionBase64?: string | null;
}

export interface MyExitInterview {
  id: string;
  caseNumber: string;
  templateName?: string | null;
  status: ExitInterviewStatus;
  dueDate: string;
  lastDay: string;
  submittedAtUtc?: string | null;
  canRespond: boolean;
  isOverdue: boolean;
  questions: ExitQuestion[];
  answers: Record<string, AnswerValue>;
  declineReason?: string | null;
  rowVersionBase64?: string | null;
}

export interface ExitInterviewListQuery {
  legalEntityId?: string;
  status?: string;
  searchTerm?: string;
  dueFrom?: string;
  dueTo?: string;
  overdueOnly?: boolean;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber?: number;
  pageSize?: number;
}

export interface ExitReportQuery { from?: string; to?: string; legalEntityId?: string; reasonGroupId?: string }
export interface ExitReportCount { code?: string | null; label: string; count: number }
export interface ExitReportMetric { code: string; name: string; valueKind: MetricKind; responses: number; average?: number | null; yesCount: number }
export interface ExitReport {
  from: string;
  to: string;
  summary: {
    leftCount: number; voluntaryCount: number; regrettableCount: number; interviewRequired: number; interviewAnswered: number;
    interviewDeclined: number; interviewWaived: number; interviewOpen: number;
  };
  regrettableRate?: number | null;
  responseRate?: number | null;
  terminationReasons: ExitReportCount[];
  reasonGroups: ExitReportCount[];
  primaryReasons: ExitReportCount[];
  metrics: ExitReportMetric[];
}

export interface ExitMetric { id: string; code: string; name: string; valueKind: MetricKind; sortOrder: number; isActive: boolean }
export interface ExitTemplateQuestion {
  fieldCode: string;
  label: string;
  controlType: ControlType;
  required: boolean;
  catalogId?: string | null;
  catalogName?: string | null;
  displayOrder: number;
  metricCode?: string | null;
}
export interface ExitTemplate {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  formCode: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  reasonGroupId?: string | null;
  reasonGroupName?: string | null;
  priority: number;
  isActive: boolean;
  publishedVersionNo?: number | null;
  publishedAtUtc?: string | null;
  interviewCount: number;
  rowVersionBase64?: string | null;
  questions: ExitTemplateQuestion[];
}
export interface SaveExitTemplateRequest {
  code?: string;
  name: string;
  description?: string | null;
  legalEntityId?: string | null;
  reasonGroupId?: string | null;
  priority: number;
  isActive: boolean;
  questions: ExitTemplateQuestion[];
  rowVersionBase64?: string | null;
}
export interface ExitChoiceCatalog { id: string; code: string; name: string; itemCount: number }

export const exitInterviewService = {
  mine: () => apiClient.get<MyExitInterview[]>(`${BASE}/me/exit-interviews`),
  my: (id: string) => apiClient.get<MyExitInterview>(`${BASE}/me/exit-interviews/${id}`),
  submit: (id: string, body: { answers: Record<string, AnswerValue>; rowVersionBase64?: string | null }) =>
    apiClient.post<MyExitInterview>(`${BASE}/me/exit-interviews/${id}/submit`, body),
  decline: (id: string, body: { reason?: string; rowVersionBase64?: string | null }) =>
    apiClient.post<MyExitInterview>(`${BASE}/me/exit-interviews/${id}/decline`, body),

  list: (q: ExitInterviewListQuery) => apiClient.get<PagedData<ExitInterviewListItem>>(`${BASE}/exit-interviews`, compact(q)),
  get: (id: string) => apiClient.get<ExitInterviewDetail>(`${BASE}/exit-interviews/${id}`),
  remind: (id: string) => apiClient.post<ExitInterviewDetail>(`${BASE}/exit-interviews/${id}/remind`, {}),
  extend: (id: string, body: { dueDate: string; rowVersionBase64?: string | null }) => apiClient.post<ExitInterviewDetail>(`${BASE}/exit-interviews/${id}/extend`, body),
  waive: (id: string, body: { reason: string; rowVersionBase64?: string | null }) => apiClient.post<ExitInterviewDetail>(`${BASE}/exit-interviews/${id}/waive`, body),
  complete: (id: string, body: { note?: string; rowVersionBase64?: string | null }) => apiClient.post<ExitInterviewDetail>(`${BASE}/exit-interviews/${id}/complete`, body),
  saveNote: (id: string, body: { note?: string; rowVersionBase64?: string | null }) => apiClient.put<ExitInterviewDetail>(`${BASE}/exit-interviews/${id}/note`, body),
  report: (q: ExitReportQuery) => apiClient.get<ExitReport>(`${BASE}/exit-interviews/report`, compact(q)),

  templates: () => apiClient.get<ExitTemplate[]>(`${BASE}/exit-interview-setup/templates`),
  createTemplate: (body: SaveExitTemplateRequest) => apiClient.post<ExitTemplate>(`${BASE}/exit-interview-setup/templates`, body),
  updateTemplate: (id: string, body: SaveExitTemplateRequest) => apiClient.put<ExitTemplate>(`${BASE}/exit-interview-setup/templates/${id}`, body),
  metrics: () => apiClient.get<ExitMetric[]>(`${BASE}/exit-interview-setup/metrics`),
  createMetric: (body: Omit<ExitMetric, 'id'>) => apiClient.post<ExitMetric>(`${BASE}/exit-interview-setup/metrics`, body),
  updateMetric: (id: string, body: Omit<ExitMetric, 'id'>) => apiClient.put<ExitMetric>(`${BASE}/exit-interview-setup/metrics/${id}`, body),
  catalogs: () => apiClient.get<ExitChoiceCatalog[]>(`${BASE}/exit-interview-setup/catalogs`),
};

export const EXIT_KEYS = {
  all: ['exit-interview'] as const,
  mine: ['exit-interview', 'mine'] as const,
  my: (id: string) => ['exit-interview', 'my', id] as const,
  list: (q: ExitInterviewListQuery) => ['exit-interview', 'list', q] as const,
  detail: (id: string) => ['exit-interview', 'detail', id] as const,
  report: (q: ExitReportQuery) => ['exit-interview', 'report', q] as const,
  templates: ['exit-interview', 'templates'] as const,
  metrics: ['exit-interview', 'metrics'] as const,
  catalogs: ['exit-interview', 'catalogs'] as const,
};

export const useMyExitInterviews = () => useQuery({ queryKey: EXIT_KEYS.mine, queryFn: exitInterviewService.mine });
export const useExitInterviewList = (q: ExitInterviewListQuery) =>
  useQuery({ queryKey: EXIT_KEYS.list(q), queryFn: () => exitInterviewService.list(q), placeholderData: (prev) => prev });
export const useExitInterview = (id: string | null) =>
  useQuery({ queryKey: EXIT_KEYS.detail(id ?? ''), queryFn: () => exitInterviewService.get(id!), enabled: Boolean(id) });
export const useExitReport = (q: ExitReportQuery) => useQuery({ queryKey: EXIT_KEYS.report(q), queryFn: () => exitInterviewService.report(q) });
export const useExitTemplates = () => useQuery({ queryKey: EXIT_KEYS.templates, queryFn: exitInterviewService.templates });
export const useExitMetrics = () => useQuery({ queryKey: EXIT_KEYS.metrics, queryFn: exitInterviewService.metrics });
export const useExitCatalogs = () => useQuery({ queryKey: EXIT_KEYS.catalogs, queryFn: exitInterviewService.catalogs });

/** Mutation chung: toast lỗi / thành công (thông điệp server nếu có), làm mới phỏng vấn + hồ sơ nghỉ việc. */
export function useExitMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>, successMessage?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      if (successMessage) toast.success(successMessage);
      queryClient.invalidateQueries({ queryKey: EXIT_KEYS.all });
      queryClient.invalidateQueries({ queryKey: ['offboarding'] });
    },
    onError: (err: unknown) => notifyMutationError(err, 'Không thực hiện được.', { onReload: () => queryClient.invalidateQueries({ queryKey: EXIT_KEYS.all }) }),
  });
}

// ------------------------------------------------------------------ nhãn

export const EXIT_STATUS: Record<ExitInterviewStatus, { label: string; tone: 'info' | 'warning' | 'success' | 'neutral' | 'danger' | 'purple' }> = {
  Pending: { label: 'Chờ nhân viên điền', tone: 'warning' },
  Submitted: { label: 'Đã trả lời', tone: 'info' },
  Completed: { label: 'Hoàn tất', tone: 'success' },
  Declined: { label: 'Từ chối trả lời', tone: 'neutral' },
  Waived: { label: 'Miễn phỏng vấn', tone: 'neutral' },
  Cancelled: { label: 'Đã hủy', tone: 'danger' },
};

export const CONTROL_LABELS: Record<ControlType, string> = {
  RADIO: 'Chọn một (nút chọn)',
  SELECT: 'Chọn một (danh sách)',
  MULTISELECT: 'Chọn nhiều',
  BOOLEAN: 'Có / Không',
  TEXT: 'Văn bản ngắn',
  TEXTAREA: 'Đoạn văn',
  NUMBER: 'Số',
  DATE: 'Ngày',
};

export const METRIC_KIND_LABELS: Record<MetricKind, string> = {
  Scale5: 'Thang 1–5 (điểm trung bình)',
  YesNo: 'Có / Không (tỷ lệ Có)',
  Choice: 'Chọn một (đếm theo lựa chọn)',
  Text: 'Văn bản (liệt kê)',
};

/** Hiển thị câu trả lời theo ảnh chụp câu hỏi (mã lựa chọn → nhãn). */
export function answerText(q: ExitQuestion, v: AnswerValue | undefined): string {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return '—';
  if (q.controlType === 'BOOLEAN') return v === true ? 'Có' : 'Không';
  const label = (code: string) => q.options.find((o) => o.code.toLowerCase() === String(code).toLowerCase())?.label ?? String(code);
  if (Array.isArray(v)) return v.map(label).join(', ');
  if (q.controlType === 'SELECT' || q.controlType === 'RADIO') return label(String(v));
  if (q.controlType === 'DATE') return String(v).split('-').reverse().join('/');
  return String(v);
}

/** Câu bắt buộc còn thiếu (kiểm phía client trước khi gửi; server kiểm lại). */
export function missingRequired(questions: ExitQuestion[], answers: Record<string, AnswerValue>): string[] {
  return questions.filter((q) => {
    if (!q.required) return false;
    const v = answers[q.fieldCode];
    return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
  }).map((q) => q.fieldCode);
}
