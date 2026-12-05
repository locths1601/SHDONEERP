/**
 * Hàm thuần cho dòng thời gian hợp nhất (FEAT-27 — B6): nhóm chip lọc ↔ loại mục, biểu tượng / màu / nhãn theo loại,
 * nhãn trạng thái (kết quả cuộc gọi, trạng thái tin "Blocked:<REASON>", đồng ý, SLA), dịch mã trạng thái trong tiêu đề,
 * gom theo ngày, giờ tương đối, gộp trang theo con trỏ, điều kiện ghi nhật ký nhanh.
 * Có kiểm thử: __tests__/timelineHelpers.test.ts.
 */
import {
  AlarmClock,
  ArrowRightLeft,
  Circle,
  GitMerge,
  Inbox,
  MessageCircle,
  MousePointerClick,
  PhoneCall,
  Send,
  ShieldCheck,
  StickyNote,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import type { StatusTone } from '@/components/common/StatusBadge';
import { CHANNEL_LABELS, getLeadStatusMeta, getOutcomeMeta, HISTORY_ACTION_LABELS } from './crmHelpers';
import { opportunityHistoryLabel } from './opportunityHelpers';
import { channelLabel as commChannelLabel } from '@/features/comm/helpers';
import { getBlockReasonMeta, getMessageStatusMeta } from '@/features/comm/hubHelpers';
import type { CrmTimelineItemDto, CrmTimelinePageDto } from './timelineTypes';

interface Meta {
  label: string;
  tone: StatusTone;
}

// ------------------------------------------------------------------ nhóm chip lọc

export type TimelineGroupKey = 'all' | 'contact' | 'message' | 'note' | 'status' | 'consent' | 'sla' | 'other';

export const TIMELINE_GROUPS: readonly { key: TimelineGroupKey; label: string; types: readonly string[] }[] = [
  { key: 'all', label: 'Tất cả', types: [] },
  { key: 'contact', label: 'Cuộc gọi/gặp', types: ['Call', 'Meeting', 'Zalo'] },
  { key: 'message', label: 'Tin nhắn', types: ['MessageOut', 'MessageIn'] },
  { key: 'note', label: 'Ghi chú', types: ['Note'] },
  { key: 'status', label: 'Trạng thái', types: ['Status'] },
  { key: 'consent', label: 'Đồng ý', types: ['Consent'] },
  { key: 'sla', label: 'SLA', types: ['Sla'] },
  { key: 'other', label: 'Khác', types: ['Touchpoint', 'Merge', 'Household'] },
];

/** Nhóm chip của một loại mục; loại lạ (backend thêm sau) rơi vào "Khác". */
export const timelineTypeGroup = (type?: string | null): Exclude<TimelineGroupKey, 'all'> => {
  const g = TIMELINE_GROUPS.find((x) => x.key !== 'all' && x.types.includes(type ?? ''));
  return (g?.key as Exclude<TimelineGroupKey, 'all'>) ?? 'other';
};

/** Tham số `types` gửi backend: "Tất cả" → undefined (không lọc). */
export const timelineGroupTypesParam = (group: TimelineGroupKey): string | undefined => {
  const g = TIMELINE_GROUPS.find((x) => x.key === group);
  return g && g.types.length ? g.types.join(',') : undefined;
};

export const parseTimelineGroup = (v?: string | null): TimelineGroupKey =>
  (TIMELINE_GROUPS.some((g) => g.key === v) ? v : 'all') as TimelineGroupKey;

// ------------------------------------------------------------------ biểu tượng / màu / nhãn theo loại

export type TimelineColor = 'sky' | 'blue' | 'indigo' | 'violet' | 'amber' | 'emerald' | 'rose' | 'teal' | 'slate';

export interface TimelineTypeMeta {
  label: string;
  icon: LucideIcon;
  color: TimelineColor;
}

export const TIMELINE_TYPE_META: Record<string, TimelineTypeMeta> = {
  Call: { label: 'Cuộc gọi', icon: PhoneCall, color: 'sky' },
  Meeting: { label: 'Gặp / họp', icon: Users, color: 'indigo' },
  Zalo: { label: 'Zalo', icon: MessageCircle, color: 'blue' },
  Note: { label: 'Ghi chú', icon: StickyNote, color: 'amber' },
  Touchpoint: { label: 'Điểm chạm', icon: MousePointerClick, color: 'teal' },
  Status: { label: 'Trạng thái', icon: ArrowRightLeft, color: 'indigo' },
  MessageOut: { label: 'Tin gửi đi', icon: Send, color: 'sky' },
  MessageIn: { label: 'Tin đến', icon: Inbox, color: 'violet' },
  Consent: { label: 'Đồng ý', icon: ShieldCheck, color: 'emerald' },
  Sla: { label: 'SLA', icon: AlarmClock, color: 'rose' },
  Merge: { label: 'Hợp nhất', icon: GitMerge, color: 'slate' },
  Household: { label: 'Gia đình', icon: UsersRound, color: 'slate' },
};

const UNKNOWN_TYPE: TimelineTypeMeta = { label: 'Khác', icon: Circle, color: 'slate' };

/** Loại + biến thể (rút / từ chối đồng ý → đỏ, thu hồi SLA → hổ phách). */
export const getTimelineTypeMeta = (item: Pick<CrmTimelineItemDto, 'type' | 'subType'>): TimelineTypeMeta => {
  const base = TIMELINE_TYPE_META[item.type] ?? { ...UNKNOWN_TYPE, label: item.type || UNKNOWN_TYPE.label };
  if (item.type === 'Consent' && (item.subType === 'Withdraw' || item.subType === 'Deny')) return { ...base, color: 'rose' };
  if (item.type === 'Sla' && item.subType === 'Reclaimed') return { ...base, color: 'amber' };
  return base;
};

// ------------------------------------------------------------------ kênh / kết quả nhật ký

export const NOTE_CHANNEL = 'Note';

/** Kênh nhật ký tư vấn kèm "Note" (không thêm vào CHANNEL_LABELS để composer không hiện lựa chọn Note). */
export const consultationChannelLabel = (channel?: string | null): string => {
  if (!channel) return '—';
  if (channel === NOTE_CHANNEL) return 'Ghi chú nội bộ';
  return (CHANNEL_LABELS as Record<string, string>)[channel] ?? channel;
};

/** Kết quả nhật ký; Note không có kết quả liên hệ → null. */
export const consultationOutcomeMeta = (outcome?: string | null): Meta | null => {
  if (!outcome || outcome === NOTE_CHANNEL) return null;
  return getOutcomeMeta(outcome);
};

// ------------------------------------------------------------------ trạng thái tin nhắn

/** "Blocked:NO_CONSENT" → { status: 'Blocked', blockReason: 'NO_CONSENT' }; "Delivered" → { status: 'Delivered', blockReason: null }. */
export const parseTimelineMessageStatus = (raw?: string | null): { status: string; blockReason: string | null } => {
  if (!raw) return { status: '', blockReason: null };
  const i = raw.indexOf(':');
  if (i < 0) return { status: raw, blockReason: null };
  const reason = raw.slice(i + 1).trim();
  return { status: raw.slice(0, i), blockReason: reason || null };
};

export const timelineMessageStatusMeta = (raw?: string | null): (Meta & { title?: string }) | null => {
  const { status, blockReason } = parseTimelineMessageStatus(raw);
  if (!status) return null;
  const m = getMessageStatusMeta(status);
  if (status === 'Blocked' && blockReason) {
    const r = getBlockReasonMeta(blockReason);
    return { label: `${m.label} · ${r.label}`, tone: 'danger', title: r.description || blockReason };
  }
  return m;
};

// ------------------------------------------------------------------ nhãn trạng thái (badge) cho từng mục

const CONSENT_ACTION_META: Record<string, Meta> = {
  Grant: { label: 'Đồng ý', tone: 'success' },
  Withdraw: { label: 'Rút đồng ý', tone: 'danger' },
  Deny: { label: 'Từ chối', tone: 'danger' },
};
const SLA_META: Record<string, Meta> = {
  Breached: { label: 'Quá hạn', tone: 'danger' },
  Reclaimed: { label: 'Thu hồi', tone: 'warning' },
};
const HOUSEHOLD_META: Record<string, Meta> = {
  Added: { label: 'Thêm người', tone: 'info' },
  Removed: { label: 'Bỏ người', tone: 'neutral' },
};

/** Nhãn hành động workflow: lead dùng HISTORY_ACTION_LABELS, cơ hội dùng nhãn pipeline (MOVE_/WIN_/LOSE_…). */
export const statusActionLabel = (item: Pick<CrmTimelineItemDto, 'subType' | 'refType'>): string | null => {
  const a = item.subType;
  if (!a) return null;
  if (a === 'MIGRATE_VERSION') return 'Đổi phiên bản pipeline';
  if (item.refType === 'CrmOpportunity') return opportunityHistoryLabel(a);
  return HISTORY_ACTION_LABELS[a] ?? opportunityHistoryLabel(a);
};

export const getTimelineBadge = (item: CrmTimelineItemDto): (Meta & { title?: string }) | null => {
  switch (item.type) {
    case 'Call':
    case 'Meeting':
    case 'Zalo':
      return consultationOutcomeMeta(item.status);
    case 'MessageOut':
    case 'MessageIn':
      return timelineMessageStatusMeta(item.status);
    case 'Consent':
      return (item.subType && CONSENT_ACTION_META[item.subType]) || null;
    case 'Sla':
      return (item.subType && SLA_META[item.subType]) || null;
    case 'Household':
      return (item.subType && HOUSEHOLD_META[item.subType]) || null;
    case 'Status': {
      const label = statusActionLabel(item);
      return label ? { label, tone: 'info' } : null;
    }
    default:
      return null;
  }
};

/** Dòng phụ: kênh của nhật ký / tin nhắn. */
export const getTimelineChannelLabel = (item: CrmTimelineItemDto): string | null => {
  if (!item.subType) return null;
  if (item.type === 'Call' || item.type === 'Meeting' || item.type === 'Zalo' || item.type === 'Note') return consultationChannelLabel(item.subType);
  if (item.type === 'MessageOut' || item.type === 'MessageIn') return commChannelLabel(item.subType);
  return null;
};

// ------------------------------------------------------------------ tiêu đề trạng thái: mã → nhãn

const STATUS_TITLE = /^(Lead|Cơ hội ([^:]+)): (.+?) → (.+)$/;

/**
 * "Lead: New → Assigned" → "Lead: Mới → Đã giao"; "Cơ hội OP-1: QUOTE → CONTRACT_SIGNED" → tên giai đoạn nếu có bảng tên
 * (trang cơ hội truyền tên các giai đoạn của pipeline). Mã không biết giữ nguyên.
 */
export const formatTimelineTitle = (item: Pick<CrmTimelineItemDto, 'type' | 'title'>, stageNames?: Record<string, string>): string => {
  if (item.type !== 'Status') return item.title;
  const m = STATUS_TITLE.exec(item.title);
  if (!m) return item.title;
  const isLead = m[1] === 'Lead';
  const name = (code: string) => {
    if (code === '—') return code;
    if (isLead) return getLeadStatusMeta(code).label;
    return stageNames?.[code] ?? code;
  };
  return `${m[1]}: ${name(m[3])} → ${name(m[4])}`;
};

// ------------------------------------------------------------------ thời gian

/** Backend trả DateTime UTC không hậu tố → coi là UTC. */
export const parseTimelineUtc = (value?: string | null): Date | null => {
  if (!value) return null;
  const iso = /T\d{2}:\d{2}/.test(value) && !/(Z|[+-]\d{2}:?\d{2})$/.test(value) ? `${value}Z` : value;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** Nhãn ngày: Hôm nay / Hôm qua / "Thứ Hai, 30/11/2026" (giờ máy người xem). */
export const timelineDayLabel = (d: Date, now: Date = new Date()): string => {
  const k = dayKey(d);
  if (k === dayKey(now)) return 'Hôm nay';
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (k === dayKey(y)) return 'Hôm qua';
  return `${WEEKDAYS[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

export interface TimelineDayGroup {
  key: string;
  label: string;
  items: CrmTimelineItemDto[];
}

/** Gom theo ngày (giữ thứ tự mới nhất trước như backend trả). Mục không đọc được thời gian → nhóm "Không rõ thời gian" cuối. */
export const groupTimelineByDay = (items: CrmTimelineItemDto[], now: Date = new Date()): TimelineDayGroup[] => {
  const groups: TimelineDayGroup[] = [];
  const byKey = new Map<string, TimelineDayGroup>();
  let unknown: TimelineDayGroup | null = null;
  for (const it of items) {
    const d = parseTimelineUtc(it.occurredAtUtc);
    if (!d) {
      unknown ??= { key: 'unknown', label: 'Không rõ thời gian', items: [] };
      unknown.items.push(it);
      continue;
    }
    const k = dayKey(d);
    let g = byKey.get(k);
    if (!g) {
      g = { key: k, label: timelineDayLabel(d, now), items: [] };
      byKey.set(k, g);
      groups.push(g);
    }
    g.items.push(it);
  }
  if (unknown) groups.push(unknown);
  return groups;
};

/** "HH:mm" theo giờ máy. */
export const formatTimelineTime = (value?: string | null): string => {
  const d = parseTimelineUtc(value);
  return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '—';
};

/** Vừa xong / N phút trước / N giờ trước (trong 24 giờ); xa hơn → '' (đã có nhãn ngày). */
export const formatTimelineRelative = (value?: string | null, now: Date = new Date()): string => {
  const d = parseTimelineUtc(value);
  if (!d) return '';
  const mins = Math.floor((now.getTime() - d.getTime()) / 60000);
  if (mins < 0) return '';
  if (mins < 1) return 'Vừa xong';
  if (mins < 60) return `${mins} phút trước`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return '';
};

/** Hẹn gọi lại: chỉ ngày (composer cũ, 00:00) → dd/MM/yyyy; có giờ → dd/MM/yyyy HH:mm. */
export const formatFollowUp = (value?: string | null): string => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?)?$/.test(value)) {
    const [y, m, d] = value.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = parseTimelineUtc(value);
  return dt ? `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}` : value;
};

// ------------------------------------------------------------------ chi tiết dài

export const DETAIL_PREVIEW_CHARS = 220;
export const DETAIL_PREVIEW_LINES = 3;

export const isLongDetail = (detail?: string | null): boolean =>
  Boolean(detail) && ((detail as string).length > DETAIL_PREVIEW_CHARS || (detail as string).split('\n').length > DETAIL_PREVIEW_LINES);

// ------------------------------------------------------------------ gộp trang theo con trỏ

/** Khóa ổn định của một mục (trùng mục ở ranh giới trang khi gộp). */
export const timelineItemKey = (i: CrmTimelineItemDto): string =>
  [i.type, i.refType ?? '', i.refId ?? '', i.occurredAtUtc, i.subType ?? '', i.status ?? '', i.title].join('|');

/** Gộp các trang (mới nhất trước), bỏ mục trùng ở ranh giới con trỏ. */
export const mergeTimelinePages = (pages: readonly Pick<CrmTimelinePageDto, 'items'>[] | undefined): CrmTimelineItemDto[] => {
  if (!pages?.length) return [];
  const seen = new Set<string>();
  const out: CrmTimelineItemDto[] = [];
  for (const p of pages)
    for (const it of p.items ?? []) {
      const k = timelineItemKey(it);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(it);
    }
  return out;
};

/** Con trỏ trang kế (truyền nguyên văn — không thêm 'Z', backend so sánh với cột UTC). */
export const nextTimelineCursor = (last: Pick<CrmTimelinePageDto, 'hasMore' | 'nextBefore'> | undefined): string | undefined =>
  last?.hasMore && last.nextBefore ? last.nextBefore : undefined;

// ------------------------------------------------------------------ thao tác nhanh

export interface QuickLogState {
  /** Hiện nút ghi nhật ký / ghi chú (có quyền). */
  visible: boolean;
  /** Bấm được (lead đã giao, chưa chuyển đổi). */
  enabled: boolean;
  reason: string | null;
}

/** Điều kiện ghi nhật ký / ghi chú theo backend AddConsultationLogAsync: quyền, lead đã giao, chưa chuyển đổi. */
export const quickLogState = (lead: { canLogConsultation: boolean; status: string; assignedToUserId?: string | null } | null | undefined): QuickLogState => {
  if (!lead || !lead.canLogConsultation) return { visible: false, enabled: false, reason: null };
  if (lead.status === 'New' || !lead.assignedToUserId)
    return { visible: true, enabled: false, reason: 'Lead chưa có người phụ trách — giao lead trước khi ghi nhật ký.' };
  if (lead.status === 'Converted') return { visible: true, enabled: false, reason: 'Lead đã chuyển đổi thành cơ hội — không ghi thêm nhật ký trên lead.' };
  return { visible: true, enabled: true, reason: null };
};

/** Ô DatePicker có giờ trả "yyyy-MM-ddTHH:mm" theo giờ máy → ISO UTC cho FollowUpDateUtc. */
export const localDateTimeToUtcIso = (local?: string | null): string | null => {
  if (!local) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export const NOTE_MAX_LENGTH = 2000;

export const validateQuickNote = (form: { notes: string; followUpLocal?: string | null; requireFollowUp: boolean }, now: Date = new Date()): Record<string, string> => {
  const e: Record<string, string> = {};
  const text = form.notes.trim();
  if (!text) e.notes = form.requireFollowUp ? 'Nhập nội dung cần nhắc' : 'Nhập nội dung ghi chú';
  else if (text.length > NOTE_MAX_LENGTH) e.notes = `Tối đa ${NOTE_MAX_LENGTH} ký tự`;
  if (form.requireFollowUp) {
    const iso = localDateTimeToUtcIso(form.followUpLocal);
    if (!iso) e.followUp = 'Chọn ngày giờ hẹn gọi lại';
    else if (new Date(iso).getTime() <= now.getTime()) e.followUp = 'Thời điểm hẹn phải sau hiện tại';
  }
  return e;
};

const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export type FollowUpPreset = 'in2h' | 'tomorrow9' | 'nextMonday9';
export const FOLLOW_UP_PRESETS: readonly { key: FollowUpPreset; label: string }[] = [
  { key: 'in2h', label: 'Sau 2 giờ' },
  { key: 'tomorrow9', label: '9:00 ngày mai' },
  { key: 'nextMonday9', label: '9:00 thứ Hai tới' },
];

/** Giá trị ô ngày giờ (giờ máy, "yyyy-MM-ddTHH:mm") cho các mốc hẹn nhanh; "Sau 2 giờ" làm tròn lên 15 phút. */
export const followUpPreset = (kind: FollowUpPreset, now: Date = new Date()): string => {
  if (kind === 'in2h') {
    const d = new Date(now.getTime() + 2 * 3600_000);
    const q = Math.ceil(d.getMinutes() / 15) * 15;
    d.setMinutes(q, 0, 0);
    return toLocalInput(d);
  }
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  if (kind === 'tomorrow9') d.setDate(d.getDate() + 1);
  else d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
  return toLocalInput(d);
};
