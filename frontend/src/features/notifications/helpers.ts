import type { StatusTone } from '@/components/common/StatusBadge';
import { parseUtcDate } from '@/lib/utils';
import type {
  InboxTab,
  NotificationChannel,
  NotificationDeliveryQuery,
  NotificationEventDefinitionDto,
  NotificationPreferenceRowDto,
  NotificationPreferencesDto,
  NotificationQuery,
} from './types';

// ------------------------------------------------------------------ nhãn & màu

export const SEVERITY_META: Record<string, { label: string; tone: StatusTone; rank: number }> = {
  Critical: { label: 'Khẩn', tone: 'danger', rank: 0 },
  Warning: { label: 'Cảnh báo', tone: 'warning', rank: 1 },
  Info: { label: 'Thông tin', tone: 'info', rank: 2 },
};
export const getSeverityMeta = (s?: string | null) => SEVERITY_META[s ?? ''] ?? { label: s || '—', tone: 'neutral' as StatusTone, rank: 9 };
export const SEVERITY_OPTIONS = (['Info', 'Warning', 'Critical'] as const).map((v) => ({ value: v, label: SEVERITY_META[v].label }));

export const MODULE_LABELS: Record<string, string> = {
  CRM: 'CRM',
  HRM: 'Nhân sự',
  SYSTEM: 'Hệ thống',
  TASK: 'Công việc',
  ASSET: 'Tài sản',
  STUDENT: 'Học viên',
  PRIVACY: 'Quyền riêng tư',
};
export const moduleLabel = (m?: string | null) => (m ? MODULE_LABELS[m.toUpperCase()] ?? m : '—');

/** Module có trong danh sách sự kiện (tùy chọn / danh mục) — không cố định cứng; luôn có CRM. */
export const moduleOptionsFrom = (modules: Array<string | null | undefined>) => {
  const set = new Set<string>(['CRM']);
  modules.forEach((m) => m && set.add(m.toUpperCase()));
  return [...set].sort().map((m) => ({ value: m, label: moduleLabel(m) }));
};

export const CHANNEL_META: Record<NotificationChannel, { label: string; hint: string }> = {
  InApp: { label: 'Trong ứng dụng', hint: 'Chuông trên thanh đầu trang + hộp thư' },
  Email: { label: 'Email', hint: 'Gửi email ngay; trong giờ yên lặng của người nhận thì hoãn sang bản tin' },
  Digest: { label: 'Bản tin', hint: 'Không gửi ngay — gom vào email bản tin hằng ngày (giờ bản tin của người nhận, mặc định 08:00)' },
};
export const ALL_CHANNELS: NotificationChannel[] = ['InApp', 'Email', 'Digest'];
export const CHANNEL_OPTIONS = ALL_CHANNELS.map((c) => ({ value: c, label: CHANNEL_META[c].label }));
/** Nhãn một kênh đơn (nhật ký gửi); mã lạ giữ nguyên. */
export const channelLabel = (c?: string | null) => {
  const hit = ALL_CHANNELS.find((x) => x.toLowerCase() === (c ?? '').trim().toLowerCase());
  return hit ? CHANNEL_META[hit].label : c || '—';
};

export const parseChannels = (raw?: string | null): NotificationChannel[] => {
  const parts = (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return ALL_CHANNELS.filter((c) => parts.some((p) => p.toLowerCase() === c.toLowerCase()));
};
export const formatChannels = (list: NotificationChannel[]) => ALL_CHANNELS.filter((c) => list.includes(c)).join(',');
export const channelsLabel = (raw?: string | null) => {
  const list = parseChannels(raw);
  return list.length ? list.map((c) => CHANNEL_META[c].label).join(' + ') : '—';
};

// ------------------------------------------------------------------ thời gian

const pad = (n: number) => String(n).padStart(2, '0');

/** `dd/MM/yyyy HH:mm` giờ địa phương của một mốc UTC từ API. */
export const formatDateTimeVi = (iso?: string | null) => {
  const d = parseUtcDate(iso);
  if (!d) return '—';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** "vừa xong", "5 phút trước", "3 giờ trước", "Hôm qua", "4 ngày trước"; quá 7 ngày → dd/MM/yyyy HH:mm. */
export const relativeTimeVi = (iso?: string | null, now: Date = new Date()) => {
  const d = parseUtcDate(iso);
  if (!d) return '—';
  const diffMin = Math.floor((now.getTime() - d.getTime()) / 60000);
  if (diffMin < 1) return 'vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH} giờ trước`;
  const diffD = Math.floor(diffH / 24);
  if (diffD === 1) return 'Hôm qua';
  if (diffD < 7) return `${diffD} ngày trước`;
  return formatDateTimeVi(iso);
};

// ------------------------------------------------------------------ hộp thư

export const INBOX_TABS: { key: InboxTab; label: string }[] = [
  { key: 'unread', label: 'Chưa đọc' },
  { key: 'all', label: 'Tất cả' },
  { key: 'archived', label: 'Đã lưu trữ' },
];

export const buildInboxQuery = (tab: InboxTab, f: { module?: string | null; severity?: string | null; page?: number; pageSize?: number }): NotificationQuery => ({
  unreadOnly: tab === 'unread',
  archived: tab === 'archived',
  module: f.module || null,
  severity: f.severity || null,
  pageNumber: Math.max(1, f.page ?? 1),
  pageSize: f.pageSize ?? 20,
});

/** Số trên chuông: thông báo chưa đọc + việc cần làm (3 nguồn cũ). */
export const bellBadge = (unread: number, attention: number) => {
  const total = Math.max(0, unread) + Math.max(0, attention);
  return { total, label: total > 99 ? '99+' : String(total) };
};

/** Chỉ điều hướng link nội bộ (bắt đầu bằng "/", không "//") — link khác bỏ qua để tránh mở trang ngoài. */
export const safeDeepLink = (link?: string | null): string | null => {
  const v = (link ?? '').trim();
  if (!v.startsWith('/') || v.startsWith('//')) return null;
  return v;
};

// ------------------------------------------------------------------ tùy chọn

const hasDefault = (row: Pick<NotificationPreferenceRowDto, 'defaultChannels'>, ch: NotificationChannel) => parseChannels(row.defaultChannels).includes(ch);

/** Giá trị đang áp dụng của một ô (null = theo mặc định sự kiện). Sự kiện bắt buộc luôn bật kênh mặc định. */
export const effectivePref = (row: NotificationPreferenceRowDto, ch: 'InApp' | 'Email'): boolean => {
  const def = hasDefault(row, ch);
  if (row.isMandatory && (ch === 'InApp' || def)) return true;
  const v = ch === 'InApp' ? row.inApp : row.email;
  return v ?? def;
};

/** Ô bị khoá: sự kiện bắt buộc (in-app luôn bật; email bắt buộc nếu là kênh mặc định). */
export const isPrefLocked = (row: NotificationPreferenceRowDto, ch: 'InApp' | 'Email') => row.isMandatory && (ch === 'InApp' || hasDefault(row, ch));

/** Đặt lại một ô: trùng mặc định → null (theo mặc định), khác mặc định → giá trị tường minh. */
export const togglePref = (row: NotificationPreferenceRowDto, ch: 'InApp' | 'Email', next: boolean): NotificationPreferenceRowDto => {
  if (isPrefLocked(row, ch)) return row;
  const value = next === hasDefault(row, ch) ? null : next;
  return ch === 'InApp' ? { ...row, inApp: value } : { ...row, email: value };
};

export const isOverridden = (row: NotificationPreferenceRowDto) => row.inApp !== null || row.email !== null;

export const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const validatePreferences = (p: NotificationPreferencesDto): Record<string, string> => {
  const e: Record<string, string> = {};
  const qs = p.quietHoursStart || '';
  const qe = p.quietHoursEnd || '';
  if (qs || qe) {
    if (!HHMM_RE.test(qs)) e.quietHoursStart = 'Nhập giờ bắt đầu (HH:mm).';
    if (!HHMM_RE.test(qe)) e.quietHoursEnd = 'Nhập giờ kết thúc (HH:mm).';
    if (!e.quietHoursStart && !e.quietHoursEnd && qs === qe) e.quietHoursEnd = 'Giờ kết thúc phải khác giờ bắt đầu.';
  }
  if (!HHMM_RE.test(p.digestTime || '')) e.digestTime = 'Nhập giờ gửi bản tin (HH:mm).';
  return e;
};

/** Payload PUT: giờ yên lặng để trống cả hai → null. */
export const buildPreferencesRequest = (p: NotificationPreferencesDto): NotificationPreferencesDto => ({
  events: p.events.map((r) => ({ ...r })),
  quietHoursStart: p.quietHoursStart || null,
  quietHoursEnd: p.quietHoursStart ? p.quietHoursEnd || null : null,
  digestEnabled: p.digestEnabled,
  digestTime: p.digestTime || '08:00',
});

/** Nhóm theo module, trong nhóm theo mã. */
export const groupPrefsByModule = (rows: NotificationPreferenceRowDto[]) => {
  const map = new Map<string, NotificationPreferenceRowDto[]>();
  [...rows]
    .sort((a, b) => a.module.localeCompare(b.module) || a.eventCode.localeCompare(b.eventCode))
    .forEach((r) => {
      const list = map.get(r.module) ?? [];
      list.push(r);
      map.set(r.module, list);
    });
  return [...map.entries()].map(([module, items]) => ({ module, items }));
};

// ------------------------------------------------------------------ danh mục sự kiện (SCR-SYS-NTF)

/** Trường trộn `{{key}}` có trong mẫu (không trùng, theo thứ tự xuất hiện). */
export const extractPlaceholders = (...templates: Array<string | null | undefined>) => {
  const out: string[] = [];
  const re = /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g;
  templates.forEach((t) => {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(t ?? ''))) if (!out.includes(m[1])) out.push(m[1]);
  });
  return out;
};

/** Gợi ý trường trộn phổ biến cho sự kiện CRM (backend trộn theo model của từng sự kiện). */
export const COMMON_PLACEHOLDERS = ['leadId', 'leadCode', 'leadName', 'ownerName', 'actorName', 'opportunityId', 'opportunityName', 'stageName', 'dueAt', 'minutes'];

export interface EventFormValue {
  name: string;
  severity: string;
  isMandatory: boolean;
  channels: NotificationChannel[];
  titleTemplate: string;
  bodyTemplate: string;
  deepLinkTemplate: string;
  escalateAfterMinutes: string;
  isActive: boolean;
}

export const eventToForm = (e: NotificationEventDefinitionDto): EventFormValue => ({
  name: e.name,
  severity: e.severity,
  isMandatory: e.isMandatory,
  channels: parseChannels(e.defaultChannels),
  titleTemplate: e.titleTemplate,
  bodyTemplate: e.bodyTemplate,
  deepLinkTemplate: e.deepLinkTemplate ?? '',
  escalateAfterMinutes: e.escalateAfterMinutes == null ? '' : String(e.escalateAfterMinutes),
  isActive: e.isActive,
});

export const validateEventForm = (f: EventFormValue): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!f.name.trim()) e.name = 'Nhập tên sự kiện.';
  if (!SEVERITY_META[f.severity]) e.severity = 'Chọn mức độ.';
  if (f.channels.length === 0) e.channels = 'Chọn ít nhất một kênh mặc định.';
  if (!f.titleTemplate.trim()) e.titleTemplate = 'Nhập mẫu tiêu đề.';
  if (!f.bodyTemplate.trim()) e.bodyTemplate = 'Nhập mẫu nội dung.';
  const link = f.deepLinkTemplate.trim();
  if (link && !link.startsWith('/')) e.deepLinkTemplate = 'Link nội bộ bắt đầu bằng "/" (vd. /crm/leads/{{leadId}}).';
  if (f.escalateAfterMinutes.trim()) {
    const n = Number(f.escalateAfterMinutes);
    if (!Number.isInteger(n) || n < 1 || n > 10080) e.escalateAfterMinutes = 'Số phút nguyên 1–10080 (tối đa 7 ngày).';
  }
  return e;
};

export const buildEventRequest = (base: NotificationEventDefinitionDto, f: EventFormValue): NotificationEventDefinitionDto => ({
  ...base,
  name: f.name.trim(),
  severity: f.severity,
  isMandatory: f.isMandatory,
  defaultChannels: formatChannels(f.channels),
  titleTemplate: f.titleTemplate.trim(),
  bodyTemplate: f.bodyTemplate.trim(),
  deepLinkTemplate: f.deepLinkTemplate.trim() || null,
  escalateAfterMinutes: f.escalateAfterMinutes.trim() ? Number(f.escalateAfterMinutes) : null,
  isActive: f.isActive,
});

// ------------------------------------------------------------------ nhật ký gửi (SCR-SYS-NTF)

export const DELIVERY_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  Sent: { label: 'Đã gửi', tone: 'info' },
  Skipped: { label: 'Bỏ qua', tone: 'neutral' },
  Pending: { label: 'Chờ', tone: 'warning' },
  Failed: { label: 'Lỗi', tone: 'danger' },
};
export const getDeliveryStatusMeta = (s?: string | null) => DELIVERY_STATUS_META[s ?? ''] ?? { label: s || '—', tone: 'neutral' as StatusTone };
export const DELIVERY_STATUS_OPTIONS = (['Sent', 'Skipped', 'Pending', 'Failed'] as const).map((v) => ({ value: v, label: DELIVERY_STATUS_META[v].label }));

export const SKIP_REASON_LABELS: Record<string, string> = {
  PreferenceOff: 'Người nhận tắt',
  QuietHours: 'Giờ yên lặng',
  Digest: 'Qua bản tin',
};

/** "QuietHours;Digest" → "Giờ yên lặng, Qua bản tin". Mã lạ giữ nguyên; rỗng → "". */
export const skipReasonLabel = (raw?: string | null) => {
  const parts = (raw ?? '')
    .split(/[;,|]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const labels = parts.map((p) => {
    const key = Object.keys(SKIP_REASON_LABELS).find((k) => k.toLowerCase() === p.toLowerCase());
    return key ? SKIP_REASON_LABELS[key] : p;
  });
  return [...new Set(labels)].join(', ');
};

/** Backend gắn tiền tố này vào tiêu đề thông báo leo thang (DTO hộp thư không có escalationLevel). */
export const ESCALATION_TITLE_PREFIX = 'Leo thang: ';
export const isEscalatedTitle = (title?: string | null) => (title ?? '').trimStart().startsWith(ESCALATION_TITLE_PREFIX);
/** Tiêu đề hiển thị kèm huy hiệu "Leo thang" — bỏ tiền tố để không lặp chữ. */
export const stripEscalationPrefix = (title?: string | null) => {
  const t = title ?? '';
  return isEscalatedTitle(t) ? t.trimStart().slice(ESCALATION_TITLE_PREFIX.length).trimStart() : t;
};

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const DELIVERY_PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_DELIVERY_PAGE_SIZE = 50;

/** Đọc bộ lọc nhật ký gửi từ URL (giá trị sai định dạng bị bỏ qua). */
export const parseDeliveryParams = (p: URLSearchParams): NotificationDeliveryQuery => {
  const date = (k: string) => {
    const v = p.get(k) || '';
    return ISO_DATE_RE.test(v) ? v : null;
  };
  const size = Number(p.get('size'));
  return {
    eventCode: p.get('event') || null,
    channel: ALL_CHANNELS.find((c) => c === p.get('channel')) ?? null,
    status: DELIVERY_STATUS_META[p.get('status') ?? ''] ? p.get('status') : null,
    searchTerm: p.get('q') || null,
    fromDate: date('from'),
    toDate: date('to'),
    pageNumber: Math.max(1, Number(p.get('page')) || 1),
    pageSize: (DELIVERY_PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_DELIVERY_PAGE_SIZE,
  };
};

const fmtIsoDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
/** Nhãn khoảng ngày cho nút lọc thời gian. */
export const deliveryRangeLabel = (from?: string | null, to?: string | null) => {
  if (!from && !to) return '7 ngày qua';
  if (from && to) return from === to ? fmtIsoDate(from) : `${fmtIsoDate(from)} – ${fmtIsoDate(to)}`;
  return from ? `Từ ${fmtIsoDate(from)}` : `Đến ${fmtIsoDate(to as string)}`;
};

// ------------------------------------------------------------------ lỗi

type ErrLike = { status?: number; code?: string; message?: string };
const asErr = (e: unknown): ErrLike => (e && typeof e === 'object' ? (e as ErrLike) : {});

export const isNtfConflict = (e: unknown) => {
  const x = asErr(e);
  return x.code === 'CONCURRENCY_CONFLICT' || (x.status === 409 && !x.code);
};

export const notificationErrorMessage = (e: unknown, fallback = 'Thao tác không thành công.'): string => {
  const x = asErr(e);
  switch (x.code) {
    case 'NTF_MANDATORY':
      return x.message || 'Thông báo bắt buộc, không tắt được.';
    case 'CONCURRENCY_CONFLICT':
      return 'Dữ liệu đã được người khác cập nhật. Tải lại bản mới nhất rồi thử lại.';
    case 'NOT_FOUND':
      return x.message || 'Không tìm thấy thông báo.';
    case 'FORBIDDEN':
      return x.message || 'Bạn không có quyền thực hiện thao tác này.';
    default:
      if (x.status === 403) return x.message || 'Bạn không có quyền thực hiện thao tác này.';
      return x.message || fallback;
  }
};
