/**
 * Hàm thuần cho FEAT-17 (Communication Hub — B5): nhãn trạng thái tin / lý do chặn / sự kiện, chuẩn hoá các bước kiểm tra
 * trước khi gửi, đọc ConsentCheckJson, chỉ báo cửa sổ Zalo OA, tham số URL nhật ký gửi / hộp thư, form gửi tin, hạn mức,
 * trang hủy đăng ký công khai. Có kiểm thử: __tests__/commHubHelpers.test.ts.
 */
import type { StatusTone } from '@/components/common/StatusBadge';
import { COMM_CHANNELS } from './helpers';
import type {
  CommCheckStepDto,
  CommConversationDto,
  CommInboxView,
  CommMessageQuery,
  CommQuotaDto,
  CommRecipientDto,
  CommSendRequest,
  UnsubscribePurposeDto,
} from './types';

interface Meta {
  label: string;
  tone: StatusTone;
}

const metaOf = (map: Record<string, Meta>, code?: string | null): Meta => (code && map[code]) || { label: code || '—', tone: 'neutral' };

// ------------------------------------------------------------------ trạng thái tin / lý do chặn / sự kiện

export const MESSAGE_STATUSES = ['Queued', 'Sending', 'Sent', 'Delivered', 'Read', 'Failed', 'Blocked', 'Received'] as const;
export const BLOCK_REASONS = ['NO_ADDRESS', 'TEMPLATE_NOT_APPROVED', 'NO_CONSENT', 'WITHDRAWN', 'WINDOW_CLOSED', 'QUOTA', 'NO_SENDER'] as const;
export const DIRECTIONS = ['Out', 'In'] as const;

export const MESSAGE_STATUS_META: Record<string, Meta> = {
  Queued: { label: 'Chờ gửi', tone: 'warning' },
  Sending: { label: 'Đang gửi', tone: 'warning' },
  Sent: { label: 'Đã gửi', tone: 'info' },
  Delivered: { label: 'Đã tới khách', tone: 'success' },
  Read: { label: 'Đã xem', tone: 'success' },
  Failed: { label: 'Thất bại', tone: 'danger' },
  Blocked: { label: 'Bị chặn', tone: 'danger' },
  Received: { label: 'Tin đến', tone: 'purple' },
};

export const BLOCK_REASON_META: Record<string, Meta & { description: string }> = {
  NO_ADDRESS: { label: 'Thiếu địa chỉ', tone: 'danger', description: 'Người nhận chưa có địa chỉ cho kênh này (SĐT / email / Zalo).' },
  TEMPLATE_NOT_APPROVED: { label: 'Mẫu chưa duyệt', tone: 'danger', description: 'Mẫu / phiên bản chưa được duyệt (ZNS: nhà cung cấp chưa duyệt).' },
  NO_CONSENT: { label: 'Chưa đồng ý', tone: 'danger', description: 'Khách chưa đồng ý mục đích liên lạc tương ứng với loại tin.' },
  WITHDRAWN: { label: 'Đã rút đồng ý', tone: 'danger', description: 'Khách đã rút / từ chối đồng ý liên lạc với thương hiệu này.' },
  WINDOW_CLOSED: { label: 'Hết cửa sổ OA', tone: 'warning', description: 'Tin Zalo OA tự do chỉ gửi được trong cửa sổ sau tin cuối của khách.' },
  QUOTA: { label: 'Vượt hạn mức', tone: 'warning', description: 'Khối đã dùng hết hạn mức gửi trong ngày cho kênh này.' },
  NO_SENDER: { label: 'Thiếu danh tính gửi', tone: 'danger', description: 'Thương hiệu chưa có danh tính gửi đang dùng cho kênh này.' },
};

export const EVENT_TYPE_META: Record<string, Meta> = {
  Queued: { label: 'Xếp hàng gửi', tone: 'neutral' },
  Sent: { label: 'Đã gửi đi', tone: 'info' },
  Delivered: { label: 'Đã đến máy khách', tone: 'success' },
  Read: { label: 'Khách đã xem', tone: 'success' },
  Failed: { label: 'Gửi lỗi', tone: 'danger' },
  Retry: { label: 'Thử lại', tone: 'warning' },
  FallbackTriggered: { label: 'Chuyển SMS dự phòng', tone: 'purple' },
  Blocked: { label: 'Bị chặn', tone: 'danger' },
  Received: { label: 'Nhận tin đến', tone: 'purple' },
  Unsubscribed: { label: 'Khách hủy đăng ký', tone: 'danger' },
};

export const DIRECTION_LABELS: Record<string, string> = { Out: 'Gửi đi', In: 'Tin đến' };

export const getMessageStatusMeta = (s?: string | null) => metaOf(MESSAGE_STATUS_META, s);
export const getBlockReasonMeta = (r?: string | null): Meta & { description: string } =>
  (r && BLOCK_REASON_META[r]) || { label: r || '—', tone: 'danger', description: '' };
export const getEventTypeMeta = (e?: string | null) => metaOf(EVENT_TYPE_META, e);
export const directionLabel = (d?: string | null) => (d ? DIRECTION_LABELS[d] ?? d : '—');

// ------------------------------------------------------------------ các bước kiểm tra trước khi gửi (§6.6)

export const CHECK_CODE_LABELS: Record<string, string> = {
  ADDRESS: 'Địa chỉ người nhận',
  TEMPLATE: 'Mẫu tin đã duyệt',
  CONSENT: 'Đồng ý liên lạc',
  WINDOW: 'Cửa sổ Zalo OA',
  QUOTA: 'Hạn mức ngày',
  SENDER: 'Danh tính gửi',
};

export const CHECK_RESULT_META: Record<string, Meta> = {
  Pass: { label: 'Đạt', tone: 'success' },
  Fail: { label: 'Không đạt', tone: 'danger' },
  Skip: { label: 'Bỏ qua', tone: 'neutral' },
};
export const getCheckResultMeta = (r?: string | null) => metaOf(CHECK_RESULT_META, r);

const pick = (o: Record<string, unknown>, key: string): unknown => o[key] ?? o[key.charAt(0).toUpperCase() + key.slice(1)];
const str = (v: unknown): string | null => (v === undefined || v === null || v === '' ? null : String(v));

/**
 * Chuẩn hoá danh sách bước kiểm tra từ preview (camelCase, có label) hoặc từ ConsentCheckJson
 * (backend serialize bằng JsonSerializer mặc định → khoá PascalCase `Step/Code/Result/Detail`, không có label).
 * Kết quả lạ → 'Skip'; sắp theo số bước; nhãn rỗng → nhãn theo mã.
 */
export const normalizeCheckSteps = (raw: unknown): CommCheckStepDto[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object')
    .map((x, i) => {
      const code = (str(pick(x, 'code')) ?? '').toUpperCase();
      const result = str(pick(x, 'result')) ?? 'Skip';
      const stepNo = Number(pick(x, 'step'));
      return {
        step: Number.isFinite(stepNo) && stepNo > 0 ? stepNo : i + 1,
        code,
        label: str(pick(x, 'label')) || CHECK_CODE_LABELS[code] || code || `Bước ${i + 1}`,
        result: ['Pass', 'Fail', 'Skip'].includes(result) ? result : 'Skip',
        detail: str(pick(x, 'detail')),
      };
    })
    .sort((a, b) => a.step - b.step);
};

/** Bước không đạt đầu tiên (backend dừng ở lỗi đầu tiên). */
export const firstFailedStep = (steps: CommCheckStepDto[]): CommCheckStepDto | null => steps.find((s) => s.result === 'Fail') ?? null;

/** Mã bước kiểm tra tương ứng lý do chặn — để tô đậm bước gây chặn khi backend không trả bước Fail. */
export const BLOCK_REASON_STEP: Record<string, string> = {
  NO_ADDRESS: 'ADDRESS',
  TEMPLATE_NOT_APPROVED: 'TEMPLATE',
  NO_CONSENT: 'CONSENT',
  WITHDRAWN: 'CONSENT',
  WINDOW_CLOSED: 'WINDOW',
  QUOTA: 'QUOTA',
  NO_SENDER: 'SENDER',
};

export interface ConsentCheckRecord {
  checkedAtUtc: string | null;
  /** Passed | Blocked. */
  result: string | null;
  blockReason: string | null;
  /** Bằng chứng sổ đồng ý: [nhãn, giá trị] theo thứ tự khoá đã biết trước. */
  consent: { key: string; label: string; value: string }[];
  steps: CommCheckStepDto[];
}

export const CONSENT_FIELD_LABELS: Record<string, string> = {
  purpose: 'Mục đích',
  status: 'Trạng thái đồng ý',
  eventId: 'Mã sự kiện sổ đồng ý',
  channel: 'Kênh',
  brand: 'Thương hiệu',
  class: 'Loại tin',
  lastInboundAtUtc: 'Tin đến gần nhất',
};
const CONSENT_ORDER = Object.keys(CONSENT_FIELD_LABELS);

/** Đọc ConsentCheckJson (chuỗi JSON lưu kèm tin — bằng chứng đã kiểm tra). JSON hỏng / rỗng → null. */
export const parseConsentCheck = (json?: string | null): ConsentCheckRecord | null => {
  if (!json || !json.trim()) return null;
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    return null;
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  const consentRaw = pick(r, 'consent');
  const consent: ConsentCheckRecord['consent'] = [];
  if (consentRaw && typeof consentRaw === 'object' && !Array.isArray(consentRaw)) {
    const entries = Object.entries(consentRaw as Record<string, unknown>)
      .map(([k, v]) => [k.charAt(0).toLowerCase() + k.slice(1), str(v)] as const)
      .filter((e): e is readonly [string, string] => e[1] !== null);
    entries.sort((a, b) => {
      const ia = CONSENT_ORDER.indexOf(a[0]);
      const ib = CONSENT_ORDER.indexOf(b[0]);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    entries.forEach(([key, value]) => consent.push({ key, label: CONSENT_FIELD_LABELS[key] ?? key, value }));
  }
  return {
    checkedAtUtc: str(pick(r, 'checkedAtUtc')),
    result: str(pick(r, 'result')),
    blockReason: str(pick(r, 'blockReason')),
    consent,
    steps: normalizeCheckSteps(pick(r, 'steps')),
  };
};

/** Tóm tắt payload sự kiện (JSON) thành 1 dòng ngắn — vd {"reason":"QUOTA","detail":"…"} → "Vượt hạn mức — …". */
export const summarizeEventPayload = (json?: string | null): string | null => {
  if (!json || !json.trim()) return null;
  let o: unknown;
  try {
    o = JSON.parse(json);
  } catch {
    return json.length > 160 ? `${json.slice(0, 157)}…` : json;
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  const parts: string[] = [];
  const reason = str(pick(r, 'reason'));
  if (reason) parts.push(BLOCK_REASON_META[reason]?.label ?? reason);
  for (const k of ['detail', 'error', 'errorMessage', 'message', 'status']) {
    const v = str(pick(r, k));
    if (v) parts.push(v);
  }
  const provider = str(pick(r, 'provider'));
  const sender = str(pick(r, 'sender'));
  if (provider || sender) parts.push([sender, provider].filter(Boolean).join(' · '));
  return parts.length ? parts.join(' — ') : null;
};

// ------------------------------------------------------------------ cửa sổ Zalo OA (AS-B-12)

export const OA_WINDOW_HOURS = 48;

export interface WindowIndicator {
  open: boolean;
  /** "Còn 5 giờ" / "Còn 35 phút" / "Đang mở" / "Đã đóng" / "Chưa có tin đến". */
  label: string;
  tone: StatusTone;
  title: string;
}

/**
 * Chỉ báo cửa sổ OA. Backend là nguồn đúng cho trạng thái mở / đóng (`windowOpen`); thời gian còn lại ước theo
 * tin đến gần nhất + cửa sổ mặc định 48 giờ (cấu hình máy chủ có thể khác — chỉ để hiển thị).
 */
export const windowIndicator = (windowOpen: boolean, lastInboundAtUtc?: string | null, now: Date = new Date(), windowHours = OA_WINDOW_HOURS): WindowIndicator => {
  const last = lastInboundAtUtc ? parseUtc(lastInboundAtUtc) : null;
  if (!windowOpen) {
    return last
      ? { open: false, label: 'Đã đóng', tone: 'neutral', title: 'Cửa sổ trả lời tự do đã đóng — chỉ gửi được tin theo mẫu (ZNS).' }
      : { open: false, label: 'Chưa có tin đến', tone: 'neutral', title: 'Khách chưa nhắn đến OA — chưa mở cửa sổ trả lời tự do.' };
  }
  if (!last) return { open: true, label: 'Đang mở', tone: 'success', title: 'Đang trong cửa sổ trả lời tự do.' };
  const leftMs = last.getTime() + windowHours * 3_600_000 - now.getTime();
  if (leftMs <= 0) return { open: true, label: 'Sắp đóng', tone: 'warning', title: 'Cửa sổ trả lời sắp đóng.' };
  const hours = Math.floor(leftMs / 3_600_000);
  const label = hours >= 1 ? `Còn ${hours} giờ` : `Còn ${Math.max(1, Math.ceil(leftMs / 60_000))} phút`;
  return { open: true, label, tone: hours < 4 ? 'warning' : 'success', title: `Cửa sổ trả lời tự do (ước ${windowHours} giờ sau tin cuối của khách).` };
};

/** DateTime không hậu tố múi giờ từ backend là UTC. */
export const parseUtc = (value: string): Date | null => {
  const iso = /T\d{2}:\d{2}/.test(value) && !/(Z|[+-]\d{2}:?\d{2})$/.test(value) ? `${value}Z` : value;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Trả lời trong hộp thư: cần liên kết lead và cửa sổ đang mở. */
export const conversationReplyState = (c: Pick<CommConversationDto, 'leadId' | 'windowOpen'>, canSend: boolean): { canReply: boolean; reason: string | null } => {
  if (!canSend) return { canReply: false, reason: 'Bạn chưa có quyền gửi tin (comm.message.send).' };
  if (!c.leadId) return { canReply: false, reason: 'Hội thoại chưa gán vào lead — gán lead trước khi trả lời.' };
  if (!c.windowOpen) return { canReply: false, reason: 'Cửa sổ trả lời tự do đã đóng — gửi tin theo mẫu (ZNS) từ trang lead.' };
  return { canReply: true, reason: null };
};

// ------------------------------------------------------------------ tham số URL: nhật ký gửi (SCR-CRM-16)

export const MESSAGE_PAGE_SIZES = [20, 50, 100] as const;
export const DEFAULT_MESSAGE_PAGE_SIZE = 50;
/** Tham số URL của tab Nhật ký (xoá khi đổi tab). */
export const MESSAGE_URL_KEYS = ['q', 'ch', 'st', 'br', 'brand', 'bu', 'dir', 'from', 'to', 'page', 'size', 'msg'] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const oneOf = (v: string | null, list: readonly string[]) => (v && list.includes(v) ? v : undefined);

/** URL → query API. Giá trị lạ bị bỏ qua; ngày phải yyyy-MM-dd; khoảng ngày đảo ngược → đổi chỗ. */
export const parseMessageQuery = (params: URLSearchParams): CommMessageQuery => {
  const page = Number(params.get('page'));
  const size = Number(params.get('size'));
  let from = params.get('from');
  let to = params.get('to');
  from = from && DATE_RE.test(from) ? from : null;
  to = to && DATE_RE.test(to) ? to : null;
  if (from && to && from > to) [from, to] = [to, from];
  const bu = params.get('bu');
  return {
    searchTerm: params.get('q')?.trim() || undefined,
    channel: oneOf(params.get('ch'), COMM_CHANNELS),
    status: oneOf(params.get('st'), MESSAGE_STATUSES),
    blockReason: oneOf(params.get('br'), BLOCK_REASONS),
    brandCode: params.get('brand')?.trim().toUpperCase() || undefined,
    businessUnitId: bu && GUID_RE.test(bu) ? bu : undefined,
    direction: oneOf(params.get('dir'), DIRECTIONS),
    fromDate: from ?? undefined,
    toDate: to ?? undefined,
    pageNumber: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: (MESSAGE_PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_MESSAGE_PAGE_SIZE,
  };
};

/** Số bộ lọc đang bật (không tính tìm kiếm / trang). Khoảng ngày tính là 1. */
export const countMessageFilters = (q: CommMessageQuery) =>
  [q.channel, q.status, q.blockReason, q.brandCode, q.businessUnitId, q.direction, q.fromDate || q.toDate ? '1' : null].filter(Boolean).length;

export type MessagesTabKey = 'log' | 'quotas';
export const resolveMessagesTab = (requested: string | null): MessagesTabKey => (requested === 'quotas' ? 'quotas' : 'log');

// ------------------------------------------------------------------ hộp thư (SCR-CRM-15)

export const INBOX_VIEWS: readonly CommInboxView[] = ['Mine', 'Unassigned', 'All'];
export const INBOX_VIEW_LABELS: Record<CommInboxView, string> = { Mine: 'Của tôi', Unassigned: 'Chưa gán', All: 'Tất cả' };
export const parseInboxView = (v: string | null): CommInboxView => (v && (INBOX_VIEWS as readonly string[]).includes(v) ? (v as CommInboxView) : 'Mine');

/** Tên hiển thị hội thoại: lead → tên Zalo → mã người dùng Zalo. */
export const conversationTitle = (c: Pick<CommConversationDto, 'leadName' | 'displayName' | 'externalUserId'>) =>
  c.leadName || c.displayName || `Zalo ${c.externalUserId.slice(-6)}`;

// ------------------------------------------------------------------ form gửi tin

/** Soạn tự do chỉ cho Zalo OA (trong cửa sổ) hoặc Email (CustomerCare). ZNS / SMS bắt buộc theo mẫu đã duyệt. */
export const allowsFreeText = (channel?: string | null) => channel === 'ZaloOa' || channel === 'Email';

export type ComposeMode = 'template' | 'free';

export interface SendForm {
  channel: string;
  mode: ComposeMode;
  templateId: string;
  participantId: string;
  subject: string;
  body: string;
}

/** Giá trị ô chọn người nhận khi participantId null (người liên hệ trên lead). */
export const LEAD_CONTACT_KEY = '__lead';

export const recipientKey = (r: Pick<CommRecipientDto, 'participantId'>) => r.participantId || LEAD_CONTACT_KEY;

/** Địa chỉ (đã che) của người nhận cho kênh; null = không có → backend sẽ chặn NO_ADDRESS. */
export const recipientAddress = (r: CommRecipientDto, channel: string): string | null => {
  if (channel === 'Email') return r.email || null;
  if (channel === 'ZaloOa') return r.hasZalo ? r.phone || 'Zalo' : null;
  if (channel === 'Zns') return r.phone || null;
  return r.phone || null;
};

/** Người nhận mặc định: người liên hệ chính có địa chỉ cho kênh → bất kỳ ai có địa chỉ → người đầu tiên. */
export const defaultRecipientKey = (recipients: CommRecipientDto[], channel: string): string => {
  const withAddr = recipients.filter((r) => recipientAddress(r, channel));
  const pickOne = withAddr.find((r) => r.isPrimaryContact) ?? withAddr[0] ?? recipients.find((r) => r.isPrimaryContact) ?? recipients[0];
  return pickOne ? recipientKey(pickOne) : '';
};

/** Lỗi phía client trước khi gọi xem trước / gửi (server vẫn kiểm lại). */
export const validateSendForm = (f: SendForm): string[] => {
  const errors: string[] = [];
  if (!(COMM_CHANNELS as readonly string[]).includes(f.channel)) errors.push('Chọn kênh gửi.');
  if (f.mode === 'template' || !allowsFreeText(f.channel)) {
    if (!f.templateId) errors.push('Chọn mẫu tin đã duyệt.');
  } else {
    if (f.channel === 'Email' && !f.subject.trim()) errors.push('Email cần tiêu đề.');
    if (!f.body.trim()) errors.push('Nhập nội dung tin.');
  }
  return errors;
};

/** Form → body API. Soạn theo mẫu không gửi subject/body; participant "__lead" → null. */
export const buildSendRequest = (f: SendForm, target: { leadId?: string | null; opportunityId?: string | null }): CommSendRequest => {
  const free = f.mode === 'free' && allowsFreeText(f.channel);
  return {
    leadId: target.opportunityId ? null : target.leadId ?? null,
    opportunityId: target.opportunityId ?? null,
    channel: f.channel,
    templateId: free ? null : f.templateId || null,
    subject: free && f.channel === 'Email' ? f.subject.trim() : null,
    body: free ? f.body : null,
    participantId: f.participantId && f.participantId !== LEAD_CONTACT_KEY ? f.participantId : null,
  };
};

// ------------------------------------------------------------------ hạn mức (quota)

export interface QuotaUsage {
  /** % đã dùng (0 khi không giới hạn). */
  percent: number;
  tone: StatusTone;
  label: string;
  unlimited: boolean;
}

export const quotaUsage = (q: Pick<CommQuotaDto, 'dailyLimit' | 'usedToday' | 'warnPercent'>): QuotaUsage => {
  if (!q.dailyLimit || q.dailyLimit <= 0) return { percent: 0, tone: 'neutral', label: `${q.usedToday.toLocaleString('vi-VN')} · không giới hạn`, unlimited: true };
  const percent = Math.round((q.usedToday / q.dailyLimit) * 100);
  const tone: StatusTone = percent >= 100 ? 'danger' : percent >= q.warnPercent ? 'warning' : 'success';
  return { percent, tone, label: `${q.usedToday.toLocaleString('vi-VN')}/${q.dailyLimit.toLocaleString('vi-VN')} (${percent}%)`, unlimited: false };
};

export interface QuotaForm {
  businessUnitId: string;
  channel: string;
  dailyLimit: string;
  warnPercent: string;
}

export const validateQuota = (f: QuotaForm): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!(COMM_CHANNELS as readonly string[]).includes(f.channel)) e.channel = 'Chọn kênh.';
  const limit = Number(f.dailyLimit);
  if (f.dailyLimit.trim() === '' || !Number.isInteger(limit) || limit < 0) e.dailyLimit = 'Nhập số nguyên ≥ 0 (0 = không giới hạn).';
  const warn = Number(f.warnPercent);
  if (f.warnPercent.trim() === '' || !Number.isInteger(warn) || warn < 1 || warn > 100) e.warnPercent = 'Ngưỡng cảnh báo 1–100%.';
  return e;
};

export const buildQuotaRequest = (f: QuotaForm) => ({
  businessUnitId: f.businessUnitId || null,
  channel: f.channel,
  dailyLimit: Number(f.dailyLimit),
  warnPercent: Number(f.warnPercent),
});

// ------------------------------------------------------------------ hủy đăng ký công khai (SCR-PUB-01)

/** Mục đích được tick sẵn: các mục `default`; nếu không có mục nào default → tick tất cả. */
export const defaultPurposeSelection = (purposes: UnsubscribePurposeDto[]): string[] => {
  const d = purposes.filter((p) => p.default).map((p) => p.code);
  return d.length ? d : purposes.map((p) => p.code);
};

export type UnsubscribeView = 'form' | 'used' | 'expired' | 'notFound';
export const unsubscribeView = (state?: string | null): UnsubscribeView =>
  state === 'Valid' ? 'form' : state === 'Used' ? 'used' : state === 'Expired' ? 'expired' : 'notFound';
