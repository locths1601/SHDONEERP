/**
 * Hàm thuần cho FEAT-18 (SCR-CRM-14): nhãn trạng thái, chèn trường trộn, bộ đếm ký tự / đoạn SMS (mirror CommMergeFields.cs),
 * kiểm tra form thương hiệu / danh tính gửi / mẫu tin, đọc-ghi tham số URL lưới mẫu tin.
 * Có kiểm thử: __tests__/commHelpers.test.ts.
 */
import type { StatusTone } from '@/components/common/StatusBadge';
import type {
  CommBrandDto,
  CommChannel,
  CommMessageClass,
  CommProvider,
  CommSenderIdentityDto,
  CommTemplateDetailDto,
  CommTemplateQuery,
  CommTemplateVersionDto,
  SaveCommTemplateRequest,
} from './types';

// ------------------------------------------------------------------ hằng số (khớp backend)

export const EMAIL_SUBJECT_MAX = 200;
export const ZNS_BODY_MAX = 400;
export const SMS_SIGNATURE_MAX = 30;
export const UNSUBSCRIBE_KEY = 'unsubscribe.url';
export const COMM_CHANNELS: readonly CommChannel[] = ['Email', 'Zns', 'ZaloOa', 'Sms'];
export const COMM_PROVIDERS: readonly CommProvider[] = ['Sandbox', 'SmtpQueue', 'ZaloOpenApi'];
export const COMM_MESSAGE_CLASSES: readonly CommMessageClass[] = ['Transactional', 'CustomerCare', 'Marketing'];
export const TEMPLATE_PAGE_SIZES = [20, 50, 100] as const;
export const DEFAULT_TEMPLATE_PAGE_SIZE = 20;

// ------------------------------------------------------------------ nhãn & tông

interface Meta {
  label: string;
  tone: StatusTone;
}

export const CHANNEL_LABELS: Record<string, string> = { Email: 'Email', Zns: 'Zalo ZNS', ZaloOa: 'Zalo OA', Sms: 'SMS' };
export const PROVIDER_LABELS: Record<string, string> = { Sandbox: 'Sandbox (thử nghiệm)', SmtpQueue: 'SMTP (hàng đợi)', ZaloOpenApi: 'Zalo Open API' };
export const MESSAGE_CLASS_META: Record<string, Meta> = {
  Transactional: { label: 'Giao dịch', tone: 'info' },
  CustomerCare: { label: 'Chăm sóc KH', tone: 'success' },
  Marketing: { label: 'Marketing', tone: 'purple' },
};
export const VERSION_STATUS_META: Record<string, Meta> = {
  Draft: { label: 'Nháp', tone: 'neutral' },
  PendingApproval: { label: 'Chờ duyệt', tone: 'warning' },
  Approved: { label: 'Đã duyệt', tone: 'success' },
  Rejected: { label: 'Bị từ chối', tone: 'danger' },
  Superseded: { label: 'Đã thay thế', tone: 'neutral' },
};
export const TEMPLATE_STATUS_META: Record<string, Meta> = {
  Active: { label: 'Đang dùng', tone: 'success' },
  Archived: { label: 'Lưu trữ', tone: 'neutral' },
};
export const EXTERNAL_STATUS_META: Record<string, Meta> = {
  Pending: { label: 'NCC chờ duyệt', tone: 'warning' },
  Approved: { label: 'NCC đã duyệt', tone: 'success' },
  Rejected: { label: 'NCC từ chối', tone: 'danger' },
};

const metaOf = (map: Record<string, Meta>, code?: string | null): Meta =>
  (code && map[code]) || { label: code || '—', tone: 'neutral' };

export const channelLabel = (c?: string | null) => (c ? CHANNEL_LABELS[c] ?? c : '—');
export const providerLabel = (p?: string | null) => (p ? PROVIDER_LABELS[p] ?? p : '—');
export const getMessageClassMeta = (c?: string | null) => metaOf(MESSAGE_CLASS_META, c);
export const getVersionStatusMeta = (s?: string | null) => metaOf(VERSION_STATUS_META, s);
export const getTemplateStatusMeta = (s?: string | null) => metaOf(TEMPLATE_STATUS_META, s);
export const getExternalStatusMeta = (s?: string | null) => metaOf(EXTERNAL_STATUS_META, s);

/** "Đang dùng v3" / "Chưa có bản duyệt". */
export const currentVersionLabel = (currentVersionNo?: number | null) => (currentVersionNo ? `Đang dùng v${currentVersionNo}` : 'Chưa có bản duyệt');

// ------------------------------------------------------------------ trường trộn

/** Cùng regex với backend: {{ key }} hoặc {{ key | default: "..." }}. */
const TOKEN_RE = /\{\{\s*([A-Za-z]+\.[A-Za-z]+)\s*(?:\|\s*default\s*:\s*"([^"]*)"\s*)?\}\}/g;
const ANY_BRACES_RE = /\{\{[\s\S]*?\}\}/g;

export const buildMergeToken = (key: string, defaultValue?: string | null): string => {
  const def = (defaultValue ?? '').replace(/"/g, '').trim();
  return def ? `{{${key} | default: "${def}"}}` : `{{${key}}}`;
};

/**
 * Chèn token vào vị trí con trỏ (thay vùng đang chọn). Trả nội dung mới + vị trí con trỏ ngay sau token.
 * selStart / selEnd null → chèn cuối văn bản.
 */
export const insertMergeToken = (
  text: string,
  selStart: number | null | undefined,
  selEnd: number | null | undefined,
  token: string
): { text: string; cursor: number } => {
  const len = text.length;
  const clamp = (n: number) => Math.max(0, Math.min(len, n));
  const start = selStart == null ? len : clamp(selStart);
  const end = selEnd == null ? start : Math.max(start, clamp(selEnd));
  const next = text.slice(0, start) + token + text.slice(end);
  return { text: next, cursor: start + token.length };
};

/** Các trường trộn đang dùng (không trùng). */
export const usedMergeFields = (text?: string | null): string[] => {
  if (!text) return [];
  const out = new Set<string>();
  for (const m of text.matchAll(TOKEN_RE)) out.add(m[1]);
  return [...out];
};

/** Lỗi cú pháp / trường không thuộc allowlist (mirror CommMergeFields.Validate). */
export const mergeFieldErrors = (label: string, text: string | null | undefined, allowedKeys: readonly string[] | null): string[] => {
  if (!text) return [];
  const errors: string[] = [];
  for (const m of text.matchAll(ANY_BRACES_RE)) {
    const raw = m[0];
    const t = new RegExp(`^${TOKEN_RE.source}$`).exec(raw);
    if (!t) errors.push(`${label}: cú pháp trường trộn không hợp lệ "${raw}".`);
    else if (allowedKeys && !allowedKeys.includes(t[1])) errors.push(`${label}: trường "${t[1]}" không thuộc danh sách trường trộn cho phép.`);
  }
  return errors;
};

/** Thay token bằng dữ liệu mẫu (để đo độ dài SMS giống backend — sample = true). */
export const renderWithSamples = (text: string | null | undefined, samples: Record<string, string>): string =>
  (text ?? '').replace(TOKEN_RE, (_all, key: string, def?: string) => samples[key] || def || '');

// ------------------------------------------------------------------ SMS / giới hạn ký tự

/** GSM 03.38 cơ bản (đủ cho tiếng Việt không dấu) — giống backend. */
const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà^{}\\[~]|€';

export interface SmsInfo {
  length: number;
  unicode: boolean;
  segments: number;
  /** Số ký tự tối đa của đoạn hiện tại (160/153 hoặc 70/67). */
  perSegment: number;
}

export const measureSms = (text: string): SmsInfo => {
  const unicode = [...text].some((ch) => !GSM.includes(ch));
  const length = text.length;
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const segments = length === 0 ? 0 : length <= single ? 1 : Math.ceil(length / multi);
  return { length, unicode, segments, perSegment: segments > 1 ? multi : single };
};

export type CounterTone = 'ok' | 'warn' | 'error';
export interface ContentCounter {
  /** Văn bản hiển thị cạnh ô nhập, vd "152/400", "SMS 1 đoạn · 152/160". */
  text: string;
  tone: CounterTone;
  title?: string;
}

/** Bộ đếm cho ô Tiêu đề (chỉ Email). */
export const subjectCounter = (subject: string): ContentCounter => {
  const n = subject.length;
  return { text: `${n}/${EMAIL_SUBJECT_MAX}`, tone: n > EMAIL_SUBJECT_MAX ? 'error' : n > EMAIL_SUBJECT_MAX * 0.9 ? 'warn' : 'ok' };
};

/** Bộ đếm nội dung theo kênh. SMS đo trên nội dung đã thay dữ liệu mẫu (như backend). */
export const bodyCounter = (channel: string, body: string, samples: Record<string, string> = {}): ContentCounter => {
  if (channel === 'Zns') {
    const n = body.length;
    return { text: `${n}/${ZNS_BODY_MAX}`, tone: n > ZNS_BODY_MAX ? 'error' : n > ZNS_BODY_MAX * 0.9 ? 'warn' : 'ok', title: 'ZNS tối đa 400 ký tự' };
  }
  if (channel === 'Sms') {
    const s = measureSms(renderWithSamples(body, samples));
    const kind = s.unicode ? 'có dấu' : 'không dấu';
    return {
      text: `${s.segments} đoạn · ${s.length} ký tự ${kind}`,
      tone: s.segments > 1 || s.unicode ? 'warn' : 'ok',
      title: `Đo trên dữ liệu mẫu. 1 đoạn: 160 ký tự không dấu / 70 có dấu; nhiều đoạn: 153 / 67 mỗi đoạn.`,
    };
  }
  return { text: `${body.length.toLocaleString('vi-VN')} ký tự`, tone: 'ok' };
};

export interface ContentCheck {
  errors: string[];
  warnings: string[];
}

/** Kiểm tra nội dung phía client (mirror CommMergeFields.Validate) — backend vẫn kiểm lại khi lưu / gửi duyệt. */
export const checkTemplateContent = (
  channel: string,
  messageClass: string,
  subject: string | null | undefined,
  body: string,
  allowedKeys: readonly string[] | null,
  samples: Record<string, string> = {}
): ContentCheck => {
  const errors = [...mergeFieldErrors('Tiêu đề', subject, allowedKeys), ...mergeFieldErrors('Nội dung', body, allowedKeys)];
  const warnings: string[] = [];
  if (!body.trim()) errors.push('Nhập nội dung tin.');
  const used = new Set([...usedMergeFields(subject), ...usedMergeFields(body)]);
  if (channel === 'Email') {
    if (!subject?.trim()) errors.push('Email cần tiêu đề.');
    else if (subject.length > EMAIL_SUBJECT_MAX) errors.push(`Tiêu đề email tối đa ${EMAIL_SUBJECT_MAX} ký tự.`);
    if (messageClass === 'Marketing' && !used.has(UNSUBSCRIBE_KEY)) errors.push('Email Marketing phải chứa link hủy đăng ký {{unsubscribe.url}} (BR-CRM-039).');
  } else if (channel === 'Zns') {
    if (body.length > ZNS_BODY_MAX) errors.push(`Nội dung ZNS tối đa ${ZNS_BODY_MAX} ký tự (hiện ${body.length}).`);
  } else if (channel === 'Sms') {
    const s = measureSms(renderWithSamples(body, samples));
    if (s.segments > 1) warnings.push(`SMS dài ${s.length} ký tự ${s.unicode ? 'có dấu' : 'không dấu'} → ${s.segments} đoạn (tính phí theo đoạn).`);
    if (s.unicode) warnings.push('SMS có dấu tiếng Việt: mỗi đoạn chỉ 70 ký tự; nên dùng không dấu (160 ký tự).');
  }
  if (channel !== 'Email' && subject?.trim()) warnings.push('Kênh này không dùng tiêu đề — tiêu đề sẽ bị bỏ qua.');
  return { errors, warnings };
};

export const channelUsesSubject = (channel?: string | null) => channel === 'Email';
/** BR-CRM-041: chỉ mẫu ZNS không phải Marketing mới được dự phòng sang SMS. */
export const canUseSmsFallback = (channel?: string | null, messageClass?: string | null) => channel === 'Zns' && messageClass !== 'Marketing';

// ------------------------------------------------------------------ phiên bản

export const latestVersion = (d?: Pick<CommTemplateDetailDto, 'versions'> | null): CommTemplateVersionDto | null => d?.versions?.[0] ?? null;
export const pendingVersion = (d?: Pick<CommTemplateDetailDto, 'versions'> | null): CommTemplateVersionDto | null =>
  d?.versions?.find((v) => v.status === 'PendingApproval') ?? null;
export const isVersionEditable = (status?: string | null) => status === 'Draft' || status === 'Rejected';

export type DraftMode = 'edit' | 'newVersion' | 'locked' | 'archived';

/**
 * Trình soạn sẽ làm gì khi "Lưu nháp":
 * edit = sửa bản Nháp / Bị từ chối mới nhất · newVersion = bản mới nhất đã duyệt/thay thế → tạo phiên bản mới ·
 * locked = đang chờ duyệt · archived = mẫu lưu trữ.
 */
export const draftMode = (d: Pick<CommTemplateDetailDto, 'versions' | 'status'>): DraftMode => {
  if (d.status === 'Archived') return 'archived';
  const latest = latestVersion(d);
  if (!latest) return 'newVersion';
  if (latest.status === 'PendingApproval') return 'locked';
  return isVersionEditable(latest.status) ? 'edit' : 'newVersion';
};

/** Thông báo sau "Gửi duyệt" suy từ trạng thái phiên bản mới nhất sau khi tải lại (API chỉ trả message trong envelope). */
export const describeSubmitOutcome = (versionNo: number, statusAfter?: string | null): string =>
  statusAfter === 'Approved' ? `Đã duyệt v${versionNo} (tự duyệt — mẫu Giao dịch / Chăm sóc KH).` : `Đã gửi duyệt v${versionNo}.`;

// ------------------------------------------------------------------ tham số URL lưới mẫu tin

export const TEMPLATE_URL_KEYS = ['q', 'ch', 'brand', 'cls', 'st', 'pending', 'page', 'size'] as const;
const TEMPLATE_STATUSES = ['Active', 'Archived', 'All'];

/** URL → query API. Giá trị lạ bị bỏ qua; trang/size về mặc định. */
export const parseTemplateQuery = (params: URLSearchParams): CommTemplateQuery => {
  const ch = params.get('ch');
  const cls = params.get('cls');
  const st = params.get('st');
  const page = Number(params.get('page'));
  const size = Number(params.get('size'));
  return {
    searchTerm: params.get('q')?.trim() || undefined,
    channel: ch && (COMM_CHANNELS as readonly string[]).includes(ch) ? ch : undefined,
    brandCode: params.get('brand')?.trim().toUpperCase() || undefined,
    messageClass: cls && (COMM_MESSAGE_CLASSES as readonly string[]).includes(cls) ? cls : undefined,
    status: st && TEMPLATE_STATUSES.includes(st) ? st : 'Active',
    pendingApprovalOnly: params.get('pending') === '1' || undefined,
    pageNumber: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: (TEMPLATE_PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_TEMPLATE_PAGE_SIZE,
  };
};

/** Số bộ lọc đang bật (không tính tìm kiếm / trang / trạng thái mặc định Active). */
export const countTemplateFilters = (q: CommTemplateQuery) =>
  [q.channel, q.brandCode, q.messageClass, q.status && q.status !== 'Active' ? q.status : null, q.pendingApprovalOnly ? '1' : null].filter(Boolean).length;

// ------------------------------------------------------------------ tab trang

export type CommTabKey = 'templates' | 'brands' | 'identities';

/** Tab hợp lệ theo quyền: Mẫu tin cần comm.template.manage; Thương hiệu / Danh tính gửi cần comm.brand.manage. */
export const resolveCommTab = (requested: string | null, canTemplates: boolean, canBrands: boolean): CommTabKey => {
  const allowed: CommTabKey[] = [...(canTemplates ? (['templates'] as const) : []), ...(canBrands ? (['brands', 'identities'] as const) : [])];
  if (requested && (allowed as string[]).includes(requested)) return requested as CommTabKey;
  return allowed[0] ?? 'templates';
};

// ------------------------------------------------------------------ thương hiệu

export const normalizeBrandCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 40);
export const normalizeTemplateCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 60);

export interface BrandFormValue {
  code: string;
  name: string;
  legalEntityId: string;
  emailFooterHtml: string;
  smsSignature: string;
  isActive: boolean;
}

export const EMPTY_BRAND: BrandFormValue = { code: '', name: '', legalEntityId: '', emailFooterHtml: '', smsSignature: '', isActive: true };

export const brandToForm = (b: CommBrandDto): BrandFormValue => ({
  code: b.code,
  name: b.name,
  legalEntityId: b.legalEntityId ?? '',
  emailFooterHtml: b.emailFooterHtml ?? '',
  smsSignature: b.smsSignature ?? '',
  isActive: b.isActive,
});

export const validateBrand = (f: BrandFormValue): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!/^[A-Z0-9_]{2,40}$/.test(f.code)) e.code = 'Mã chỉ gồm chữ in hoa, số, gạch dưới (2–40 ký tự).';
  if (!f.name.trim()) e.name = 'Nhập tên thương hiệu.';
  if (!f.legalEntityId) e.legalEntityId = 'Chọn pháp nhân.';
  if (f.smsSignature.length > SMS_SIGNATURE_MAX) e.smsSignature = `Chữ ký SMS tối đa ${SMS_SIGNATURE_MAX} ký tự.`;
  return e;
};

export const buildBrandRequest = (f: BrandFormValue, id: string | null, rowVersion: string | null): CommBrandDto => ({
  id,
  code: f.code.trim().toUpperCase(),
  name: f.name.trim(),
  legalEntityId: f.legalEntityId,
  emailFooterHtml: f.emailFooterHtml.trim() || null,
  smsSignature: f.smsSignature.trim() || null,
  isActive: f.isActive,
  rowVersion,
});

// ------------------------------------------------------------------ danh tính gửi

export const providersForChannel = (channel?: string | null): CommProvider[] =>
  channel === 'Email' ? ['Sandbox', 'SmtpQueue'] : channel === 'Zns' || channel === 'ZaloOa' ? ['Sandbox', 'ZaloOpenApi'] : ['Sandbox'];

export const senderAddressHint = (channel?: string | null): string =>
  channel === 'Email'
    ? 'Địa chỉ email gửi đi, vd tuyensinh@shd.vn'
    : channel === 'Zns' || channel === 'ZaloOa'
      ? 'ID Zalo OA'
      : channel === 'Sms'
        ? 'Brandname SMS đã đăng ký'
        : 'Email / OA id / brandname';

const SECRET_WORDS = ['password', 'secret', 'token', 'apikey', 'api_key', 'privatekey', 'private_key', 'accesskey'];

/** Mirror CommBrandRules.ValidateConfigJson: object JSON, không chứa bí mật (chỉ "secretRef"). null = hợp lệ / trống. */
export const validateConfigJson = (json?: string | null): string | null => {
  if (!json || !json.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return 'Cấu hình không phải JSON hợp lệ.';
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'Cấu hình phải là một object JSON.';
  for (const key of Object.keys(parsed as Record<string, unknown>)) {
    const name = key.replace(/-/g, '').toLowerCase();
    if (name === 'secretref') continue;
    if (SECRET_WORDS.some((w) => name.includes(w))) return `Không lưu bí mật trong cấu hình ("${key}"). Khai báo ở cấu hình máy chủ và tham chiếu bằng "secretRef".`;
  }
  return null;
};

export const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export interface IdentityFormValue {
  brandCode: string;
  channel: string;
  providerCode: string;
  senderAddress: string;
  displayName: string;
  configJson: string;
  isDefault: boolean;
  isActive: boolean;
}

export const EMPTY_IDENTITY: IdentityFormValue = {
  brandCode: '',
  channel: 'Email',
  providerCode: 'Sandbox',
  senderAddress: '',
  displayName: '',
  configJson: '',
  isDefault: false,
  isActive: true,
};

export const identityToForm = (s: CommSenderIdentityDto): IdentityFormValue => ({
  brandCode: s.brandCode,
  channel: s.channel,
  providerCode: s.providerCode,
  senderAddress: s.senderAddress,
  displayName: s.displayName,
  configJson: s.configJson ?? '',
  isDefault: s.isDefault,
  isActive: s.isActive,
});

export const validateIdentity = (f: IdentityFormValue): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!f.brandCode) e.brandCode = 'Chọn thương hiệu.';
  if (!(COMM_CHANNELS as readonly string[]).includes(f.channel)) e.channel = 'Chọn kênh.';
  if (!providersForChannel(f.channel).includes(f.providerCode as CommProvider)) e.providerCode = f.providerCode === 'SmtpQueue' ? 'SmtpQueue chỉ dùng cho kênh Email.' : 'Chọn nhà cung cấp phù hợp kênh.';
  if (!f.senderAddress.trim()) e.senderAddress = 'Nhập địa chỉ gửi (email / OA id / brandname).';
  else if (f.channel === 'Email' && !isValidEmail(f.senderAddress)) e.senderAddress = 'Địa chỉ gửi email không hợp lệ.';
  if (!f.displayName.trim()) e.displayName = 'Nhập tên hiển thị.';
  const cfg = validateConfigJson(f.configJson);
  if (cfg) e.configJson = cfg;
  return e;
};

export const buildIdentityRequest = (f: IdentityFormValue, id: string | null, rowVersion: string | null): CommSenderIdentityDto => ({
  id,
  brandCode: f.brandCode,
  channel: f.channel,
  providerCode: f.providerCode,
  senderAddress: f.senderAddress.trim(),
  displayName: f.displayName.trim(),
  configJson: f.configJson.trim() || null,
  isDefault: f.isDefault,
  isActive: f.isActive,
  rowVersion,
});

// ------------------------------------------------------------------ meta mẫu tin

export interface TemplateMetaForm {
  code: string;
  name: string;
  channel: string;
  brandCode: string;
  language: string;
  messageClass: string;
  consentPurposeCode: string;
  allowSmsFallback: boolean;
  fallbackTemplateId: string;
}

export const EMPTY_TEMPLATE_META: TemplateMetaForm = {
  code: '',
  name: '',
  channel: 'Email',
  brandCode: '',
  language: 'vi',
  messageClass: 'Transactional',
  consentPurposeCode: '',
  allowSmsFallback: false,
  fallbackTemplateId: '',
};

export const templateToMetaForm = (d: CommTemplateDetailDto): TemplateMetaForm => ({
  code: d.code,
  name: d.name,
  channel: d.channel,
  brandCode: d.brandCode ?? '',
  language: d.language || 'vi',
  messageClass: d.messageClass,
  consentPurposeCode: d.consentPurposeCode ?? '',
  allowSmsFallback: d.allowSmsFallback,
  fallbackTemplateId: d.fallbackTemplateId ?? '',
});

export const validateTemplateMeta = (f: TemplateMetaForm): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!/^[A-Z0-9_-]{2,60}$/.test(f.code)) e.code = 'Mã chỉ gồm chữ in hoa, số, gạch dưới / gạch ngang (2–60 ký tự).';
  if (!f.name.trim()) e.name = 'Nhập tên mẫu.';
  if (!(COMM_CHANNELS as readonly string[]).includes(f.channel)) e.channel = 'Chọn kênh.';
  if (!(COMM_MESSAGE_CLASSES as readonly string[]).includes(f.messageClass)) e.messageClass = 'Chọn loại tin.';
  if (f.allowSmsFallback && !canUseSmsFallback(f.channel, f.messageClass)) e.allowSmsFallback = 'Chỉ mẫu ZNS không phải Marketing mới được dự phòng sang SMS (BR-CRM-041).';
  if (f.allowSmsFallback && !f.fallbackTemplateId) e.fallbackTemplateId = 'Chọn mẫu SMS dự phòng.';
  return e;
};

export const buildTemplateRequest = (
  f: TemplateMetaForm,
  extra: { rowVersion?: string | null; subject?: string | null; body?: string | null; parametersJson?: string | null } = {}
): SaveCommTemplateRequest => {
  const fallback = canUseSmsFallback(f.channel, f.messageClass) && f.allowSmsFallback;
  return {
    code: f.code.trim().toUpperCase(),
    name: f.name.trim(),
    channel: f.channel,
    brandCode: f.brandCode || null,
    language: f.language || 'vi',
    messageClass: f.messageClass,
    consentPurposeCode: f.consentPurposeCode || null,
    allowSmsFallback: fallback,
    fallbackTemplateId: fallback ? f.fallbackTemplateId || null : null,
    rowVersion: extra.rowVersion ?? null,
    subject: extra.subject ?? null,
    body: extra.body ?? null,
    parametersJson: extra.parametersJson ?? null,
  };
};

// ------------------------------------------------------------------ lỗi

export const commErrorMessage = (err: unknown, fallback = 'Thao tác không thành công.'): string => {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; message?: string; details?: { message?: string }[] };
  switch (e.code) {
    case 'CONCURRENCY_CONFLICT':
      return 'Dữ liệu đã được người khác cập nhật. Tải lại bản mới nhất rồi thử lại.';
    case 'COMM_SELF_APPROVAL':
      return e.message || 'Mẫu Marketing phải do người khác người soạn duyệt (BR-CRM-039).';
    case 'FORBIDDEN':
      return e.message || 'Bạn không có quyền thực hiện thao tác này.';
    case 'VALIDATION_ERROR': {
      const first = e.details?.find((d) => d?.message)?.message;
      return e.message || first || 'Dữ liệu chưa hợp lệ.';
    }
    default:
      return e.message || fallback;
  }
};

/** Danh sách lỗi chi tiết từ VALIDATION_ERROR (details[].message), không trùng. */
export const commErrorDetails = (err: unknown): string[] => {
  const e = (err && typeof err === 'object' ? err : {}) as { details?: { message?: string }[] };
  return [...new Set((e.details ?? []).map((d) => d?.message).filter((m): m is string => Boolean(m)))];
};
