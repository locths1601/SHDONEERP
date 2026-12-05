import type { StatusTone } from '@/components/common/StatusBadge';
import type {
  CallOutcome,
  ConsultationChannel,
  CrmIntakeStatus,
  CrmLeadAvailableActionDto,
  CrmLeadQuery,
  CrmLeadUserAction,
  LeadSortBy,
  PriorityTier,
  SubmitterRelation,
} from './types';

/** Nhãn + tông màu cho một mã trạng thái. */
export interface StatusMeta {
  label: string;
  tone: StatusTone;
}

// ------------------------------------------------------------------ trạng thái lead

export const LEAD_STATUS_META: Record<string, StatusMeta> = {
  New: { label: 'Mới', tone: 'info' },
  Assigned: { label: 'Đã giao', tone: 'purple' },
  Contacted: { label: 'Đã liên hệ', tone: 'warning' },
  Qualified: { label: 'Đủ điều kiện', tone: 'success' },
  Disqualified: { label: 'Không đủ điều kiện', tone: 'danger' },
  Lost: { label: 'Đã mất', tone: 'danger' },
  Recycled: { label: 'Tái chăm sóc', tone: 'neutral' },
  Converted: { label: 'Đã chuyển đổi', tone: 'success' },
};

export const LEAD_STATUS_ORDER = ['New', 'Assigned', 'Contacted', 'Qualified', 'Disqualified', 'Lost', 'Recycled', 'Converted'] as const;

/** Mã lạ (backend thêm trạng thái mới) vẫn hiển thị được — rơi về nhãn = mã, tông trung tính. */
export const getLeadStatusMeta = (status?: string | null): StatusMeta =>
  (status && LEAD_STATUS_META[status]) || { label: status || '—', tone: 'neutral' };

// ------------------------------------------------------------------ trạng thái kỳ nhập học

export const INTAKE_STATUS_META: Record<CrmIntakeStatus, StatusMeta> = {
  Planned: { label: 'Dự kiến', tone: 'info' },
  Open: { label: 'Đang mở', tone: 'success' },
  Closed: { label: 'Đã đóng', tone: 'warning' },
  Archived: { label: 'Lưu trữ', tone: 'neutral' },
};

export const getIntakeStatusMeta = (status?: string | null): StatusMeta =>
  (status && INTAKE_STATUS_META[status as CrmIntakeStatus]) || { label: status || '—', tone: 'neutral' };

/** Chuyển trạng thái kỳ được phép bấm trên UI (backend vẫn kiểm tra lại). */
export const INTAKE_TRANSITIONS: Record<CrmIntakeStatus, { to: CrmIntakeStatus; label: string }[]> = {
  Planned: [
    { to: 'Open', label: 'Mở tuyển' },
    { to: 'Archived', label: 'Lưu trữ' },
  ],
  Open: [{ to: 'Closed', label: 'Đóng tuyển' }],
  Closed: [{ to: 'Archived', label: 'Lưu trữ' }],
  Archived: [],
};

export const getIntakeTransitions = (status?: string | null) => INTAKE_TRANSITIONS[status as CrmIntakeStatus] ?? [];

export const PROGRAM_STATUS_META: Record<string, StatusMeta> = {
  Active: { label: 'Đang áp dụng', tone: 'success' },
  Inactive: { label: 'Ngừng áp dụng', tone: 'danger' },
};

export const getProgramStatusMeta = (status?: string | null): StatusMeta =>
  (status && PROGRAM_STATUS_META[status]) || { label: status || '—', tone: 'neutral' };

// ------------------------------------------------------------------ nhãn danh mục cố định

export const PROGRAM_TYPE_LABELS: Record<string, string> = {
  LanguageStudy: 'Du học tiếng',
  UniversityDegree: 'Đại học / sau đại học',
  VocationalStudy: 'Học nghề',
  ShortCourse: 'Khoá ngắn hạn',
  DualStudy: 'Du học kép (vừa học vừa làm)',
};

export const SUBMITTER_RELATION_LABELS: Record<SubmitterRelation, string> = {
  Self: 'Học sinh',
  Parent: 'Phụ huynh',
  Other: 'Khác',
};

export const PRIORITY_TIER_META: Record<PriorityTier, StatusMeta> = {
  Hot: { label: 'Nóng', tone: 'danger' },
  Warm: { label: 'Ấm', tone: 'warning' },
  Cold: { label: 'Lạnh', tone: 'info' },
};

export const getPriorityMeta = (tier?: string | null): StatusMeta =>
  (tier && PRIORITY_TIER_META[tier as PriorityTier]) || { label: tier || '—', tone: 'neutral' };

export const CHANNEL_LABELS: Record<ConsultationChannel, string> = {
  PhoneCall: 'Gọi điện',
  Zalo: 'Zalo',
  Meeting: 'Gặp trực tiếp',
  Zoom: 'Zoom / họp online',
  OfficeVisit: 'Đến văn phòng',
};

export const OUTCOME_META: Record<CallOutcome, StatusMeta> = {
  Connected_Interested: { label: 'Liên hệ được — quan tâm', tone: 'success' },
  Connected_Busy: { label: 'Liên hệ được — bận, hẹn lại', tone: 'warning' },
  Connected_NotInterested: { label: 'Liên hệ được — không quan tâm', tone: 'danger' },
  WrongNumber: { label: 'Sai số', tone: 'danger' },
  NoAnswer: { label: 'Không nghe máy', tone: 'neutral' },
};

export const getOutcomeMeta = (o?: string | null): StatusMeta =>
  (o && OUTCOME_META[o as CallOutcome]) || { label: o || '—', tone: 'neutral' };

export const CONSENT_LABELS: Record<string, string> = {
  Unknown: 'Chưa xác định',
  Granted: 'Đã đồng ý',
  Partial: 'Đồng ý một phần',
  Withdrawn: 'Đã rút đồng ý',
  Denied: 'Từ chối',
};

// ------------------------------------------------------------------ hành động vòng đời

export const USER_LEAD_ACTIONS: readonly CrmLeadUserAction[] = ['QUALIFY', 'DISQUALIFY', 'MARK_LOST', 'RECYCLE'];

export const LEAD_ACTION_META: Record<CrmLeadUserAction, { label: string; variant: 'primary' | 'outline' | 'danger'; confirm: string }> = {
  QUALIFY: { label: 'Đủ điều kiện', variant: 'primary', confirm: 'Xác nhận lead đủ điều kiện để chuyển sang tư vấn chuyên sâu?' },
  DISQUALIFY: { label: 'Không đủ điều kiện', variant: 'outline', confirm: 'Đánh dấu lead không đủ điều kiện.' },
  MARK_LOST: { label: 'Đánh dấu mất', variant: 'danger', confirm: 'Đánh dấu lead đã mất. Chọn lý do để báo cáo phân tích.' },
  RECYCLE: { label: 'Tái chăm sóc', variant: 'outline', confirm: 'Đưa lead quay lại vòng chăm sóc.' },
};

/** Chỉ giữ hành động người dùng gọi được (QUALIFY/DISQUALIFY/MARK_LOST/RECYCLE), theo thứ tự cố định. */
export const pickUserActions = (actions: CrmLeadAvailableActionDto[] | undefined | null): CrmLeadAvailableActionDto[] => {
  const list = actions ?? [];
  return USER_LEAD_ACTIONS.map((a) => list.find((x) => x.action?.toUpperCase() === a)).filter(
    (x): x is CrmLeadAvailableActionDto => Boolean(x)
  );
};

export const HISTORY_ACTION_LABELS: Record<string, string> = {
  CREATE: 'Tạo lead',
  Submit: 'Tạo lead',
  INGEST: 'Tiếp nhận từ form',
  ASSIGN: 'Giao phụ trách',
  RECLAIM: 'Thu hồi',
  LOG_CONTACT: 'Ghi nhận liên hệ',
  QUALIFY: 'Đủ điều kiện',
  DISQUALIFY: 'Không đủ điều kiện',
  MARK_LOST: 'Đánh dấu mất',
  RECYCLE: 'Tái chăm sóc',
  CONVERT: 'Chuyển đổi',
};

// ------------------------------------------------------------------ bộ lọc danh sách lead

/** Trạng thái bộ lọc lưu trên URL (chuỗi) → query gửi backend. */
export interface LeadListFilterState {
  q?: string | null;
  status?: string | null;
  programId?: string | null;
  /** 'mine' | 'unassigned' | '' */
  scope?: string | null;
  businessUnitId?: string | null;
  branchId?: string | null;
  sortBy?: string | null;
  sortOrder?: string | null;
  page?: string | number | null;
  size?: string | number | null;
}

const SORTABLE: readonly LeadSortBy[] = ['CreatedAt', 'LastInteractedAt', 'FullName', 'LeadCode', 'SlaDeadline'];

const toPositiveInt = (v: string | number | null | undefined, fallback: number, max = Number.MAX_SAFE_INTEGER) => {
  const n = typeof v === 'number' ? v : Number.parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
};

const clean = (v?: string | null) => {
  const t = (v ?? '').trim();
  return t ? t : undefined;
};

/**
 * Dựng CrmLeadQuery từ trạng thái lọc: bỏ giá trị rỗng, "của tôi" và "chưa giao" loại trừ nhau,
 * sortBy ngoài danh sách cho phép → mặc định CreatedAt desc, pageSize giới hạn 100.
 */
export const buildLeadQuery = (f: LeadListFilterState): CrmLeadQuery => {
  const sortBy = SORTABLE.includes(f.sortBy as LeadSortBy) ? (f.sortBy as LeadSortBy) : 'CreatedAt';
  const sortOrder = String(f.sortOrder ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const query: CrmLeadQuery = {
    pageNumber: toPositiveInt(f.page, 1),
    pageSize: toPositiveInt(f.size, 20, 100),
    sortBy,
    sortOrder,
  };
  const searchTerm = clean(f.q);
  if (searchTerm) query.searchTerm = searchTerm;
  const status = clean(f.status);
  if (status) query.status = status;
  const programId = clean(f.programId);
  if (programId) query.programId = programId;
  const bu = clean(f.businessUnitId);
  if (bu) query.businessUnitId = bu;
  const branch = clean(f.branchId);
  if (branch) query.branchId = branch;
  if (f.scope === 'mine') query.mine = true;
  else if (f.scope === 'unassigned') query.unassigned = true;
  return query;
};

/** Chuỗi query (không dấu ?) — dùng cho khoá cache / kiểm thử; bỏ qua undefined/false. */
export const toQueryString = (params: object): string => {
  const sp = new URLSearchParams();
  Object.entries(params as Record<string, unknown>).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '' || v === false) return;
    sp.append(k, String(v));
  });
  return sp.toString();
};

// ------------------------------------------------------------------ định dạng

const pad = (n: number) => String(n).padStart(2, '0');

/** Phân tích chuỗi ngày ISO. Chuỗi chỉ có ngày (yyyy-MM-dd) giữ nguyên ngày, không lệch múi giờ. */
const parseDate = (value?: string | Date | null): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // DateTime không có hậu tố múi giờ từ backend là UTC.
  const iso = /T\d{2}:\d{2}/.test(value) && !/(Z|[+-]\d{2}:?\d{2})$/.test(value) ? `${value}Z` : value;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** dd/MM/yyyy — ngày thuần (StartDate, hạn chót) hiển thị đúng ngày đã nhập. */
export const formatDateVi = (value?: string | Date | null, fallback = '—'): string => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T00:00:00(\.0+)?$/.test(value)) value = value.slice(0, 10);
  const d = parseDate(value);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : fallback;
};

/** dd/MM/yyyy HH:mm theo giờ máy người xem. */
export const formatDateTimeVi = (value?: string | Date | null, fallback = '—'): string => {
  const d = parseDate(value);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` : fallback;
};

/** Cắt về yyyy-MM-dd cho ô DatePicker / payload ngày thuần. */
export const toDateInput = (value?: string | null): string | null => (value ? value.slice(0, 10) : null);

/** 125 → "2 phút 5 giây"; null → "". */
export const formatDuration = (seconds?: number | null): string => {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m === 0) return `${s} giây`;
  return s === 0 ? `${m} phút` : `${m} phút ${s} giây`;
};

// ------------------------------------------------------------------ kiểm tra dữ liệu nhập

/** Mã chương trình: HOA, chỉ A-Z 0-9 _ (CK_Crm_Programs_Code). */
export const normalizeProgramCode = (raw: string): string =>
  raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');

export const PROGRAM_CODE_PATTERN = /^[A-Z0-9_]+$/;
export const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;

/** Số điện thoại VN/quốc tế cơ bản: 9–15 chữ số, cho phép +, khoảng trắng, dấu chấm/gạch. */
export const isPlausiblePhone = (raw: string): boolean => {
  const t = raw.trim();
  if (!/^\+?[\d\s.-]+$/.test(t)) return false;
  const digits = t.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
};

export const RECOMMENDED_NOTE_LENGTH = 20;

// ------------------------------------------------------------------ lỗi API

export interface CrmApiErrorLike {
  status?: number;
  code?: string;
  message?: string;
  details?: Array<{ field: string; message: string }>;
}

/** Thông điệp tiếng Việt cho mã lỗi CRM; ưu tiên thông điệp server khi có nghĩa cụ thể (vd. DUPLICATE_LEAD nêu lead đã có). */
export const crmErrorMessage = (err: unknown, fallback = 'Thao tác không thành công.'): string => {
  const e = (err && typeof err === 'object' ? err : {}) as CrmApiErrorLike;
  switch (e.code) {
    case 'DUPLICATE_LEAD':
      return e.message || 'Số điện thoại này đã có lead đang mở.';
    case 'CONCURRENCY_CONFLICT':
      return 'Dữ liệu đã được người khác cập nhật. Đã tải lại bản mới nhất — vui lòng thử lại.';
    case 'LEAD_NOT_ASSIGNED':
      return e.message || 'Lead chưa có người phụ trách. Hãy giao lead trước khi thực hiện thao tác này.';
    case 'VALIDATION_ERROR': {
      const first = e.details?.find((d) => d?.message)?.message;
      return first ? `${e.message || 'Dữ liệu chưa hợp lệ'}: ${first}` : e.message || 'Dữ liệu chưa hợp lệ.';
    }
    case 'FORBIDDEN':
      return e.message || 'Bạn không có quyền thực hiện thao tác này.';
    default:
      if (e.status === 403) return e.message || 'Bạn không có quyền thực hiện thao tác này.';
      return e.message || fallback;
  }
};
