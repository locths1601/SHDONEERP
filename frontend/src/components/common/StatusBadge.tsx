import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface StatusStyle {
  text: string;
  dot: string;
}

const catalogStatuses: Record<string, StatusStyle> = {
  Draft: {
    text: 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400 dark:bg-slate-500',
  },
  Active: {
    text: 'text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800',
    dot: 'bg-emerald-500',
  },
  'In Progress': {
    text: 'text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800',
    dot: 'bg-amber-500',
  },
  InProgress: {
    text: 'text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800',
    dot: 'bg-amber-500',
  },
  Completed: {
    text: 'text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-800',
    dot: 'bg-blue-500',
  },
  'On Hold': {
    text: 'text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  OnHold: {
    text: 'text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  PendingApproval: {
    text: 'text-violet-700 dark:text-violet-400 border-violet-300 dark:border-violet-800',
    dot: 'bg-violet-500',
  },
  'Chờ duyệt': {
    text: 'text-violet-700 dark:text-violet-400 border-violet-300 dark:border-violet-800',
    dot: 'bg-violet-500',
  },
  InDevelopment: {
    text: 'text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800',
    dot: 'bg-amber-500',
  },
  Testing: {
    text: 'text-violet-700 dark:text-violet-400 border-violet-300 dark:border-violet-800',
    dot: 'bg-violet-500',
  },
  Deprecated: {
    text: 'text-rose-600 dark:text-rose-400 border-rose-300 dark:border-rose-900',
    dot: 'bg-rose-500',
  },
};

const scrumStatuses: Record<string, StatusStyle> = {
  Todo: {
    text: 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400 dark:bg-slate-500',
  },
  InProgress: {
    text: 'text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-800',
    dot: 'bg-blue-500',
  },
  'In Progress': {
    text: 'text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-800',
    dot: 'bg-blue-500',
  },
  InReview: {
    text: 'text-purple-700 dark:text-purple-400 border-purple-300 dark:border-purple-800',
    dot: 'bg-purple-500',
  },
  Blocked: {
    text: 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800',
    dot: 'bg-rose-500',
  },
  Done: {
    text: 'text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800',
    dot: 'bg-emerald-500',
  },
  Closed: {
    text: 'text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
};

const issueTypes: Record<string, StatusStyle> = {
  Story: {
    text: 'text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800',
    dot: 'bg-emerald-500',
  },
  Task: {
    text: 'text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-800',
    dot: 'bg-blue-500',
  },
  Bug: {
    text: 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800',
    dot: 'bg-rose-500',
  },
  Epic: {
    text: 'text-purple-700 dark:text-purple-400 border-purple-300 dark:border-purple-800',
    dot: 'bg-purple-500',
  },
  SubTask: {
    text: 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
};

const priorities: Record<string, StatusStyle> = {
  Lowest: {
    text: 'text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  Low: {
    text: 'text-blue-600 dark:text-blue-400 border-blue-300 dark:border-blue-800',
    dot: 'bg-blue-500',
  },
  Medium: {
    text: 'text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800',
    dot: 'bg-amber-500',
  },
  High: {
    text: 'text-orange-700 dark:text-orange-400 border-orange-300 dark:border-orange-800',
    dot: 'bg-orange-500',
  },
  Highest: {
    text: 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800',
    dot: 'bg-rose-500',
  },
  Critical: {
    text: 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800',
    dot: 'bg-rose-500',
  },
};

const maps = {
  catalog: catalogStatuses,
  scrum: scrumStatuses,
  type: issueTypes,
  priority: priorities,
};

function getStatusStyle(status: string, kind: keyof typeof maps = 'catalog'): StatusStyle {
  const map = maps[kind] || catalogStatuses;
  if (map[status]) return map[status];

  // Smart heuristic based on text content
  const norm = (status || '').toLowerCase().trim();
  if (
    norm.includes('active') ||
    norm.includes('done') ||
    norm.includes('thống nhất') ||
    norm.includes('xác nhận') ||
    norm.includes('hoàn thành')
  ) {
    return {
      text: 'text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800',
      dot: 'bg-emerald-500',
    };
  }
  if (
    norm.includes('progress') ||
    norm.includes('đang') ||
    norm.includes('medium') ||
    norm.includes('trung bình') ||
    norm.includes('chờ')
  ) {
    return {
      text: 'text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800',
      dot: 'bg-amber-500',
    };
  }
  if (
    norm.includes('completed') ||
    norm.includes('task') ||
    norm.includes('low') ||
    norm.includes('thấp') ||
    norm.includes('gửi')
  ) {
    return {
      text: 'text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-800',
      dot: 'bg-blue-500',
    };
  }
  if (
    norm.includes('bug') ||
    norm.includes('critical') ||
    norm.includes('high') ||
    norm.includes('cao') ||
    norm.includes('deprecated') ||
    norm.includes('blocked') ||
    norm.includes('huỷ') ||
    norm.includes('gap')
  ) {
    return {
      text: 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-900',
      dot: 'bg-rose-500',
    };
  }
  if (norm.includes('epic') || norm.includes('review')) {
    return {
      text: 'text-purple-700 dark:text-purple-400 border-purple-300 dark:border-purple-800',
      dot: 'bg-purple-500',
    };
  }

  return {
    text: 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  };
}

// ============================================================================
// Tông màu ngữ nghĩa (Rule 20 mục 1) — dùng cho mọi cột / nhãn trạng thái.
// success: hoạt động / đã duyệt / hoàn thành · info: mới / đã gửi · warning: chờ / đang xử lý / tạm
// purple: đang thẩm định · danger: ngừng / huỷ / từ chối / quá hạn / khoá · neutral: nháp / lưu trữ
// ============================================================================

export type StatusTone = 'success' | 'info' | 'warning' | 'danger' | 'purple' | 'neutral';

export const STATUS_TONE_STYLES: Record<StatusTone, StatusStyle> = {
  success: { text: 'bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80', dot: 'bg-emerald-500' },
  info: { text: 'bg-sky-50/80 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/80', dot: 'bg-sky-500' },
  warning: { text: 'bg-amber-50/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/80', dot: 'bg-amber-500' },
  danger: { text: 'bg-rose-50/80 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/80', dot: 'bg-rose-500' },
  purple: { text: 'bg-violet-50/80 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/80', dot: 'bg-violet-500' },
  neutral: { text: 'bg-slate-100/80 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700', dot: 'bg-slate-400 dark:bg-slate-500' },
};

/** Tên tông / variant mà các màn hình hay truyền thẳng vào `status`. */
const TONE_ALIASES: Record<string, StatusTone> = {
  success: 'success', green: 'success', ok: 'success',
  info: 'info', primary: 'info', blue: 'info',
  warning: 'warning', warn: 'warning', amber: 'warning',
  danger: 'danger', error: 'danger', destructive: 'danger', red: 'danger',
  purple: 'purple', violet: 'purple',
  neutral: 'neutral', default: 'neutral', secondary: 'neutral', gray: 'neutral', grey: 'neutral', muted: 'neutral',
};

/** Mã trạng thái phổ biến (chuẩn hoá HOA_GẠCH_DƯỚI). Mã mới phổ biến → bổ sung tại đây, không tô màu tại chỗ. */
const CODE_TONES: Record<string, StatusTone> = {
  ACTIVE: 'success', APPROVED: 'success', COMPLETED: 'success', DONE: 'success', PUBLISHED: 'success', SIGNED: 'success',
  APPLIED: 'success', IN_EFFECT: 'success', ENABLED: 'success', PASSED: 'success', RESOLVED: 'success', PAID: 'success',
  SCHOOL_CONFIRMED: 'success', VERIFIED: 'success', INSERT: 'success',
  SUBMITTED: 'info', NEW: 'info', OPEN: 'info', SENT: 'info', UPCOMING: 'info', CORRECTED: 'info', RECORDED: 'info',
  RECEIVED: 'info', ISSUED: 'info',
  PENDING: 'warning', WAITING: 'warning', IN_PROGRESS: 'warning', INPROGRESS: 'warning', PROCESSING: 'warning',
  PROBATION: 'warning', IN_APPROVAL: 'warning', INAPPROVAL: 'warning', ON_HOLD: 'warning', ONHOLD: 'warning', EXPIRING: 'warning',
  DUE_SOON: 'warning', DUESOON: 'warning', PARTIAL: 'warning', PARTIALLY_PAID: 'warning', AWAITING_PAYMENT: 'warning',
  BETA: 'warning', UPDATE: 'warning', SOFTDELETE: 'warning', SOFT_DELETE: 'warning', MUST_CHANGE_PASSWORD: 'warning',
  IN_REVIEW: 'purple', REVIEW: 'purple', REVIEWING: 'purple', PENDING_APPROVAL: 'purple', PENDINGAPPROVAL: 'purple',
  UNDER_REVIEW: 'purple', UNDERREVIEW: 'purple', AUDITING: 'purple',
  INACTIVE: 'danger', DISABLED: 'danger', LOCKED: 'danger', REJECTED: 'danger', CANCELLED: 'danger', CANCELED: 'danger',
  FAILED: 'danger', ERROR: 'danger', EXPIRED: 'danger', OVERDUE: 'danger', BLOCKED: 'danger', SUSPENDED: 'danger',
  UNDER_LIQUIDATION: 'danger', UNDERLIQUIDATION: 'danger', DEPRECATED: 'danger', TERMINATED: 'danger', RESIGNED: 'danger',
  HARDDELETE: 'danger', HARD_DELETE: 'danger', DROPPED: 'danger', VOID: 'danger',
  DRAFT: 'neutral', ARCHIVED: 'neutral', UNKNOWN: 'neutral', SKIPPED: 'neutral', WITHDRAWN: 'neutral', WAIVED: 'neutral',
  NOT_RECEIVED: 'neutral',
  // Asset Management (AST-01)
  IN_STOCK: 'info', RESERVED: 'purple', ALLOCATED: 'success', ON_LOAN: 'warning', IN_MAINTENANCE: 'purple',
  PENDING_DISPOSAL: 'warning', DISPOSED: 'neutral', LOST: 'danger', WRITTEN_OFF: 'danger',
  CONFIRMED: 'success', DISPUTED: 'danger', NOT_REQUIRED: 'neutral',
  PENDING_RETURN: 'warning', RETURNED_GOOD: 'success', RETURNED_DAMAGED: 'warning', COMPENSATED: 'info',
  PARTIALLY_RETURNED: 'warning', RETURNED: 'neutral',
  PARTIALLY_FULFILLED: 'warning', FULFILLED: 'success',
};

/** Suy theo nhãn tiếng Việt — thứ tự quan trọng ("Ngừng hoạt động" phải ra đỏ trước khi khớp "hoạt động"). */
const TEXT_RULES: Array<[RegExp, StatusTone]> = [
  [/ngừng|ngưng|khoá|khóa|hủy|huỷ|từ chối|không duyệt|quá hạn|hết hạn|lỗi|thất bại|bị trả lại/, 'danger'],
  [/đã duyệt|hoạt động|hoàn thành|hoàn tất|đã ký|đang làm việc|đã áp dụng|đang áp dụng|thành công/, 'success'],
  [/thẩm định|xem xét|đánh giá/, 'purple'],
  [/^mới|đã gửi|đã trả lời|sắp tới/, 'info'],
  [/chờ|đang|tạm|xử lý/, 'warning'],
  [/nháp|lưu trữ/, 'neutral'],
];

const normalizeCode = (raw: string) => raw.trim().replace(/[\s-]+/g, '_').toUpperCase();

function resolveOne(value?: string | null): StatusTone | null {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (TONE_ALIASES[lower]) return TONE_ALIASES[lower];
  const code = normalizeCode(raw);
  if (CODE_TONES[code]) return CODE_TONES[code];
  for (const [re, tone] of TEXT_RULES) if (re.test(lower)) return tone;
  return null;
}

/** Suy ra tông màu từ mã trạng thái, tên variant hoặc nhãn hiển thị. */
export function resolveStatusTone(status?: string | null, label?: string | null): StatusTone {
  const fromStatus = resolveOne(status);
  // `default` / `neutral` / `secondary` chỉ là variant chung chung: nhãn nói rõ hơn thì theo nhãn.
  if (fromStatus === 'neutral' && TONE_ALIASES[String(status).trim().toLowerCase()]) return resolveOne(label) ?? 'neutral';
  return fromStatus ?? resolveOne(label) ?? 'neutral';
}

export interface StatusBadgeProps {
  /** Mã trạng thái (`Active`, `INACTIVE`, `Pending`…), tên tông (`success`, `danger`…) hoặc nhãn. */
  status: string;
  /** Nhãn hiển thị (tiếng Việt). Mặc định = `status`. */
  label?: string;
  /** Ép tông màu khi mã trạng thái mang nghĩa đặc thù nghiệp vụ. */
  tone?: StatusTone;
  /** Bảng màu riêng cho mã scrum / loại / độ ưu tiên; mặc định suy theo tông ngữ nghĩa. */
  kind?: keyof typeof maps;
  size?: 'sm' | 'md';
  className?: string;
}

export function StatusBadge({ status, label, tone, kind = 'catalog', size = 'md', className }: StatusBadgeProps) {
  const legacy = kind !== 'catalog' ? maps[kind]?.[status] : undefined;
  const style = tone ? STATUS_TONE_STYLES[tone] : legacy ?? STATUS_TONE_STYLES[resolveStatusTone(status, label)];
  const sizeClass = size === 'sm' ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs';

  return (
    <Badge
      variant="outline"
      className={cn(
        'font-medium whitespace-nowrap inline-flex items-center gap-1.5 rounded-md border',
        sizeClass,
        style.text,
        className
      )}
    >
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', style.dot)} aria-hidden="true" />
      <span>{label ?? status}</span>
    </Badge>
  );
}

/** @deprecated Bảng màu cũ theo mã — giữ cho nơi còn gọi trực tiếp. */
export { getStatusStyle };
