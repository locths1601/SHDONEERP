import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/apiClient';
import type { StatusTone } from '@/components/common/StatusBadge';
import type { PagedData } from '@/types/api';

/** Quản trị hàng đợi email hệ thống (migration 20261127_0067, quyền system.email.view / .manage — phạm vi toàn hệ thống). */
const BASE = '/system/email-messages';

const compact = <T extends object>(q: T) =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Record<string, string>;

export type EmailStatus = 'Pending' | 'Sent' | 'Dropped' | 'Failed' | 'Skipped' | 'Cancelled';

export interface EmailListItem {
  id: string;
  toAddress: string;
  toName?: string | null;
  toUserId?: string | null;
  subject: string;
  category: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  status: EmailStatus;
  attempts: number;
  lastError?: string | null;
  sentAtUtc?: string | null;
  nextAttemptAtUtc?: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
}

export interface EmailDetail extends EmailListItem {
  toUserName?: string | null;
  bodyHtml: string;
  rowVersionBase64?: string | null;
  canResend: boolean;
  canCancel: boolean;
}

export interface EmailSummary {
  statuses: Array<{ status: EmailStatus; count: number }>;
  categories: Array<{ category: string; count: number }>;
  smtpConfigured: boolean;
  maxAttempts: number;
}

export interface EmailListQuery {
  status?: EmailStatus;
  category?: string;
  searchTerm?: string;
  createdFrom?: string;
  createdTo?: string;
  relatedEntityId?: string;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber?: number;
  pageSize?: number;
}

export const emailAdminService = {
  list: (q: EmailListQuery) => apiClient.get<PagedData<EmailListItem>>(BASE, compact(q)),
  summary: () => apiClient.get<EmailSummary>(`${BASE}/summary`),
  get: (id: string) => apiClient.get<EmailDetail>(`${BASE}/${id}`),
  resend: (ids: string[]) => apiClient.post<{ requeued: number; skipped: number }>(`${BASE}/resend`, { ids }),
  cancel: (id: string, body: { reason: string; rowVersionBase64?: string | null }) => apiClient.post<EmailDetail>(`${BASE}/${id}/cancel`, body),
};

export const EMAIL_KEYS = {
  all: ['system-email'] as const,
  list: (q: EmailListQuery) => ['system-email', 'list', q] as const,
  summary: ['system-email', 'summary'] as const,
  detail: (id: string) => ['system-email', 'detail', id] as const,
};

export const useEmailList = (q: EmailListQuery) =>
  useQuery({ queryKey: EMAIL_KEYS.list(q), queryFn: () => emailAdminService.list(q), placeholderData: (prev) => prev });
export const useEmailSummary = () => useQuery({ queryKey: EMAIL_KEYS.summary, queryFn: emailAdminService.summary });
export const useEmailDetail = (id: string | null) =>
  useQuery({ queryKey: EMAIL_KEYS.detail(id ?? ''), queryFn: () => emailAdminService.get(id!), enabled: Boolean(id) });

export function useEmailMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>, success?: (r: TResult) => string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      const msg = success?.(r);
      if (msg) toast.success(msg);
      queryClient.invalidateQueries({ queryKey: EMAIL_KEYS.all });
      queryClient.invalidateQueries({ queryKey: ['today-tasks'] });
    },
    onError: (err: any) => toast.error(err?.message || 'Không thực hiện được.'),
  });
}

export const EMAIL_STATUS: Record<EmailStatus, { label: string; tone: StatusTone; hint: string }> = {
  Pending: { label: 'Chờ gửi', tone: 'info', hint: 'Đang chờ job gửi hoặc chờ lượt thử lại' },
  Sent: { label: 'Đã gửi', tone: 'success', hint: 'Máy chủ SMTP đã nhận mail' },
  Dropped: { label: 'Ghi ra thư mục thử', tone: 'purple', hint: 'Chưa cấu hình SMTP — mail được ghi thành file, người nhận chưa nhận được' },
  Failed: { label: 'Gửi lỗi', tone: 'danger', hint: 'Đã thử hết số lần cho phép' },
  Skipped: { label: 'Không có địa chỉ', tone: 'warning', hint: 'Người nhận không có email trên tài khoản / hồ sơ' },
  Cancelled: { label: 'Đã hủy', tone: 'neutral', hint: 'Quản trị hủy trước khi gửi' },
};

/** Tên loại mail (mã do từng nghiệp vụ đặt khi xếp hàng đợi). */
export const EMAIL_CATEGORY_LABELS: Record<string, string> = {
  OFFBOARDING_APPROVAL_REQUEST: 'Nghỉ việc — yêu cầu duyệt',
  OFFBOARDING_STATUS: 'Nghỉ việc — kết quả duyệt',
  OFFBOARDING_REJECTED: 'Nghỉ việc — bị từ chối',
  OFFBOARDING_WITHDRAWN: 'Nghỉ việc — rút đơn',
  OFFBOARDING_RECORDED: 'Nghỉ việc — đã ghi nhận',
  OFFBOARDING_RECORDED_MANAGER: 'Nghỉ việc — báo quản lý',
  OFFBOARDING_CANCELLED: 'Nghỉ việc — hủy nghỉ việc',
  OFFBOARDING_CANCELLED_MANAGER: 'Nghỉ việc — hủy (báo quản lý)',
  EXIT_INTERVIEW_INVITE: 'Phỏng vấn — mời điền phiếu',
  EXIT_INTERVIEW_REMINDER: 'Phỏng vấn — nhắc điền',
  EXIT_INTERVIEW_EXTENDED: 'Phỏng vấn — gia hạn',
  EXIT_INTERVIEW_SUBMITTED: 'Phỏng vấn — nhân viên đã gửi',
  EXIT_INTERVIEW_LOCKED: 'Phỏng vấn — đã khóa',
  EXIT_INTERVIEW_FINAL: 'Phỏng vấn — kết thúc',
  EXIT_INTERVIEW_CANCELLED: 'Phỏng vấn — hủy phiếu',
};
export const categoryLabel = (code: string) => EMAIL_CATEGORY_LABELS[code] ?? code;

/** Mail gửi lại được: lỗi hết lượt / mới ghi ra thư mục thử, và có địa chỉ người nhận (khớp EmailMessage.Requeue). */
export const isResendable = (m: Pick<EmailListItem, 'status' | 'toAddress'>) =>
  (m.status === 'Failed' || m.status === 'Dropped') && Boolean(m.toAddress?.trim());
