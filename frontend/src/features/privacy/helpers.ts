import type { StatusTone } from '@/components/common/StatusBadge';
import type {
  ConsentEventDto,
  ConsentPurposeDto,
  ConsentReconciliationRowDto,
  ConsentSubjectRow,
  ContactPointType,
  PrivacyNoticeDto,
  PrivacySettingDto,
  SaveConsentPurposeRequest,
  SavePrivacyNoticeRequest,
} from './types';

// ------------------------------------------------------------------ nhãn & màu

export const CONSENT_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  Granted: { label: 'Đồng ý', tone: 'success' },
  Withdrawn: { label: 'Đã rút', tone: 'danger' },
  Denied: { label: 'Từ chối', tone: 'danger' },
  // Unknown KHÔNG bao giờ là đồng ý (BR-CRM-033).
  Unknown: { label: 'Chưa rõ', tone: 'neutral' },
};
export const getConsentStatusMeta = (s?: string | null) => CONSENT_STATUS_META[s ?? ''] ?? { label: s || '—', tone: 'neutral' as StatusTone };

export const CONSENT_ACTION_META: Record<string, { label: string; tone: StatusTone }> = {
  Grant: { label: 'Đồng ý', tone: 'success' },
  Withdraw: { label: 'Rút đồng ý', tone: 'danger' },
  Deny: { label: 'Từ chối', tone: 'danger' },
};
export const getConsentActionMeta = (s?: string | null) => CONSENT_ACTION_META[s ?? ''] ?? { label: s || '—', tone: 'neutral' as StatusTone };

export const CONSENT_SUMMARY_META: Record<string, { label: string; tone: StatusTone }> = {
  Granted: { label: 'Đồng ý đủ', tone: 'success' },
  Partial: { label: 'Đồng ý một phần', tone: 'warning' },
  Unknown: { label: 'Chưa rõ', tone: 'neutral' },
  Withdrawn: { label: 'Đã rút', tone: 'danger' },
};
export const getConsentSummaryMeta = (s?: string | null) => CONSENT_SUMMARY_META[s ?? ''] ?? { label: s || '—', tone: 'neutral' as StatusTone };

export const NOTICE_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  Draft: { label: 'Nháp', tone: 'neutral' },
  Published: { label: 'Đang hiệu lực', tone: 'success' },
  Retired: { label: 'Đã thay thế', tone: 'danger' },
};
export const getNoticeStatusMeta = (s?: string | null) => NOTICE_STATUS_META[s ?? ''] ?? { label: s || '—', tone: 'neutral' as StatusTone };

export const CHANNEL_LABELS: Record<string, string> = { Phone: 'Điện thoại', Email: 'Email', Zalo: 'Zalo', Sms: 'SMS' };
export const channelLabel = (c?: string | null) => (c ? CHANNEL_LABELS[c] ?? c : 'Mọi kênh');

export const CAPTURE_METHOD_LABELS: Record<string, string> = {
  WebForm: 'Form web',
  PaperForm: 'Phiếu giấy',
  VerbalCall: 'Gọi điện (lời nói)',
  InPerson: 'Trực tiếp',
  Import: 'Nhập dữ liệu',
  SelfService: 'Tự phục vụ',
  Unsubscribe: 'Hủy đăng ký',
  SubjectLink: 'Liên kết chủ thể',
};
export const captureMethodLabel = (m?: string | null) => (m ? CAPTURE_METHOD_LABELS[m] ?? m : '—');

export const SUBJECT_TYPE_LABELS: Record<string, string> = { CrmLeadParticipant: 'Thành viên lead', Party: 'Hồ sơ khách hàng' };
export const subjectTypeLabel = (t?: string | null) => (t ? SUBJECT_TYPE_LABELS[t] ?? t : '—');

export const NOTICE_LANGUAGES = [
  { value: 'vi', label: 'Tiếng Việt' },
  { value: 'en', label: 'Tiếng Anh' },
  { value: 'ko', label: 'Tiếng Hàn' },
  { value: 'ja', label: 'Tiếng Nhật' },
];

// ------------------------------------------------------------------ lỗi

type ErrLike = { status?: number; code?: string; message?: string };
const asErr = (e: unknown): ErrLike => (e && typeof e === 'object' ? (e as ErrLike) : {});

export const isConflict = (e: unknown) => {
  const x = asErr(e);
  return x.code === 'CONCURRENCY_CONFLICT' || (x.status === 409 && !x.code?.startsWith('PRIVACY_'));
};

/** Thông điệp tiếng Việt cho mã lỗi PRIVACY_* (null = để caller dùng thông điệp chung). */
export const privacyErrorMessage = (e: unknown, fallback = 'Thao tác không thành công.'): string => {
  const x = asErr(e);
  switch (x.code) {
    case 'PRIVACY_PURPOSE_DUPLICATE':
      return x.message || 'Mã mục đích đã tồn tại.';
    case 'PRIVACY_NOTICE_DRAFT_EXISTS':
      return x.message || 'Đã có bản nháp cho mã thông báo này ở pháp nhân này — mở bản nháp đó để sửa.';
    case 'PRIVACY_NOTICE_IMMUTABLE':
    case 'PRIVACY_NOTICE_NOT_DRAFT':
      return x.message || 'Thông báo đã xuất bản là bất biến — tạo bản nháp mới để thay đổi.';
    case 'CONCURRENCY_CONFLICT':
      return 'Dữ liệu đã được người khác cập nhật. Tải lại bản mới nhất rồi thử lại.';
    case 'FORBIDDEN':
      return x.message || 'Bạn không có quyền thực hiện thao tác này.';
    default:
      if (x.status === 403) return x.message || 'Bạn không có quyền thực hiện thao tác này.';
      return x.message || fallback;
  }
};

// ------------------------------------------------------------------ mục đích

export interface PurposeFormValue {
  code: string;
  name: string;
  description: string;
  legalBasisNote: string;
  requiresExplicitConsent: boolean;
  requiresBrand: boolean;
  isActive: boolean;
  displayOrder: number;
}

export const EMPTY_PURPOSE: PurposeFormValue = {
  code: '',
  name: '',
  description: '',
  legalBasisNote: '',
  requiresExplicitConsent: true,
  requiresBrand: false,
  isActive: true,
  displayOrder: 0,
};

/** Mã: chữ hoa, số, gạch dưới (MARKETING_SMS). */
export const normalizePrivacyCode = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 50);

export const purposeToForm = (p: ConsentPurposeDto): PurposeFormValue => ({
  code: p.code,
  name: p.name,
  description: p.description ?? '',
  legalBasisNote: p.legalBasisNote ?? '',
  requiresExplicitConsent: p.requiresExplicitConsent,
  requiresBrand: p.requiresBrand,
  isActive: p.isActive,
  displayOrder: p.displayOrder,
});

export const validatePurpose = (f: PurposeFormValue): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!f.code.trim()) e.code = 'Nhập mã mục đích.';
  else if (!/^[A-Z][A-Z0-9_]*$/.test(f.code)) e.code = 'Mã bắt đầu bằng chữ cái; chỉ gồm chữ hoa, số và dấu gạch dưới.';
  if (!f.name.trim()) e.name = 'Nhập tên mục đích.';
  if (!Number.isInteger(f.displayOrder) || f.displayOrder < 0) e.displayOrder = 'Thứ tự là số nguyên ≥ 0.';
  return e;
};

export const buildPurposeRequest = (f: PurposeFormValue, rowVersion?: string | null): SaveConsentPurposeRequest => ({
  code: f.code.trim(),
  name: f.name.trim(),
  description: f.description.trim() || null,
  legalBasisNote: f.legalBasisNote.trim() || null,
  requiresExplicitConsent: f.requiresExplicitConsent,
  requiresBrand: f.requiresBrand,
  isActive: f.isActive,
  displayOrder: f.displayOrder,
  ...(rowVersion !== undefined ? { rowVersion } : {}),
});

export const sortPurposes = (list: ConsentPurposeDto[]) =>
  [...list].sort((a, b) => a.displayOrder - b.displayOrder || a.code.localeCompare(b.code));

// ------------------------------------------------------------------ thông báo bảo mật

export interface NoticeFormValue {
  code: string;
  legalEntityId: string;
  brandCode: string;
  language: string;
  title: string;
  contentMarkdown: string;
  effectiveFrom: string | null;
}

export const EMPTY_NOTICE: NoticeFormValue = { code: '', legalEntityId: '', brandCode: '', language: 'vi', title: '', contentMarkdown: '', effectiveFrom: null };

export const noticeToForm = (n: PrivacyNoticeDto): NoticeFormValue => ({
  code: n.code,
  legalEntityId: n.legalEntityId,
  brandCode: n.brandCode ?? '',
  language: n.language || 'vi',
  title: n.title,
  contentMarkdown: n.contentMarkdown,
  effectiveFrom: n.effectiveFrom ? n.effectiveFrom.slice(0, 10) : null,
});

/** Bản nháp kế tiếp của một mã đã có: giữ mã / pháp nhân / thương hiệu / ngôn ngữ / nội dung để sửa tiếp. */
export const nextDraftFromNotice = (n: PrivacyNoticeDto): NoticeFormValue => ({ ...noticeToForm(n), effectiveFrom: null });

export const validateNotice = (f: NoticeFormValue): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!f.code.trim()) e.code = 'Nhập mã thông báo.';
  else if (!/^[A-Z][A-Z0-9_]*$/.test(f.code)) e.code = 'Mã bắt đầu bằng chữ cái; chỉ gồm chữ hoa, số và dấu gạch dưới.';
  if (!f.legalEntityId) e.legalEntityId = 'Chọn pháp nhân.';
  if (!f.language) e.language = 'Chọn ngôn ngữ.';
  if (!f.title.trim()) e.title = 'Nhập tiêu đề.';
  if (!f.contentMarkdown.trim()) e.contentMarkdown = 'Nhập nội dung thông báo.';
  return e;
};

export const buildNoticeRequest = (f: NoticeFormValue, rowVersion?: string | null): SavePrivacyNoticeRequest => ({
  code: f.code.trim(),
  legalEntityId: f.legalEntityId,
  brandCode: f.brandCode.trim() || null,
  language: f.language,
  title: f.title.trim(),
  contentMarkdown: f.contentMarkdown,
  effectiveFrom: f.effectiveFrom || null,
  ...(rowVersion !== undefined ? { rowVersion } : {}),
});

/** Nhóm theo mã + pháp nhân; trong nhóm phiên bản mới nhất trước. */
export const noticeGroupKey = (n: Pick<PrivacyNoticeDto, 'code' | 'legalEntityId'>) => `${n.code}|${n.legalEntityId}`;

export const sortNotices = (list: PrivacyNoticeDto[]) =>
  [...list].sort(
    (a, b) =>
      a.code.localeCompare(b.code) ||
      (a.legalEntityName ?? a.legalEntityId).localeCompare(b.legalEntityName ?? b.legalEntityId) ||
      b.versionNo - a.versionNo
  );

/** Có bản nháp đang mở cho cùng mã + pháp nhân (server chặn tạo thêm — 409 PRIVACY_NOTICE_DRAFT_EXISTS). */
export const findOpenDraft = (list: PrivacyNoticeDto[], code: string, legalEntityId: string) =>
  list.find((n) => n.status === 'Draft' && n.code === code && n.legalEntityId === legalEntityId) ?? null;

/** Bản đang hiệu lực sẽ bị thay thế khi xuất bản `n`. */
export const findCurrentPublished = (list: PrivacyNoticeDto[], n: Pick<PrivacyNoticeDto, 'id' | 'code' | 'legalEntityId'>) =>
  list.find((x) => x.id !== n.id && x.status === 'Published' && x.code === n.code && x.legalEntityId === n.legalEntityId) ?? null;

export const shortHash = (h?: string | null, len = 10) => (h ? (h.length > len ? `${h.slice(0, len)}…` : h) : '—');

// ------------------------------------------------------------------ tra cứu

const PHONE_RE = /^\+?[0-9][0-9\s.-]{6,18}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Đoán loại điểm liên lạc từ chuỗi người dùng gõ: có @ → Email; còn lại số → Phone. */
export const detectContactType = (raw: string): ContactPointType | null => {
  const v = raw.trim();
  if (!v) return null;
  if (EMAIL_RE.test(v)) return 'Email';
  if (PHONE_RE.test(v)) return 'Phone';
  return null;
};

export const normalizeLookupValue = (type: ContactPointType, raw: string) => (type === 'Email' ? raw.trim().toLowerCase() : raw.trim().replace(/[\s.-]/g, ''));

/** Gom chủ thể từ lịch sử sự kiện (một người có thể xuất hiện nhiều lần). Mới nhất trước. */
export const subjectsFromEvents = (events: ConsentEventDto[]): ConsentSubjectRow[] => {
  const map = new Map<string, ConsentSubjectRow>();
  for (const e of events) {
    const key = `${e.subjectType}|${e.subjectId}`;
    const cur = map.get(key);
    if (!cur) {
      map.set(key, { subjectType: e.subjectType, subjectId: e.subjectId, subjectName: e.subjectName ?? null, eventCount: 1, lastEventAtUtc: e.occurredAtUtc ?? null });
    } else {
      cur.eventCount += 1;
      if (!cur.subjectName && e.subjectName) cur.subjectName = e.subjectName;
      if (e.occurredAtUtc && (!cur.lastEventAtUtc || e.occurredAtUtc > cur.lastEventAtUtc)) cur.lastEventAtUtc = e.occurredAtUtc;
    }
  }
  return [...map.values()].sort((a, b) => (b.lastEventAtUtc ?? '').localeCompare(a.lastEventAtUtc ?? ''));
};

/** Ghi chú trong evidenceJson ({ note, url, … }); JSON hỏng → null. */
export const evidenceNote = (json?: string | null): string | null => {
  if (!json) return null;
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    const parts = [o.note, o.url].filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    return parts.length ? parts.join(' · ') : null;
  } catch {
    return null;
  }
};

export const sortEventsNewestFirst = (events: ConsentEventDto[]) => [...events].sort((a, b) => (b.occurredAtUtc ?? '').localeCompare(a.occurredAtUtc ?? ''));

// ------------------------------------------------------------------ đối soát

export interface ReconciliationRowView extends ConsentReconciliationRowDto {
  displayLabel: string;
  /** % số lead của dòng trên tổng lead của chiều. */
  share: number;
  /** % đồng ý đủ trong dòng. */
  grantedRate: number;
}

export const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0);
export const formatPercent = (v: number) => `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;

const SUMMARY_ORDER = ['Granted', 'Partial', 'Unknown', 'Withdrawn'];

export const buildReconciliationView = (rows: ConsentReconciliationRowDto[], dimension: 'ConsentSummary' | 'Source') => {
  const list = rows.filter((r) => r.dimension === dimension);
  const total = list.reduce((s, r) => s + (r.leadCount || 0), 0);
  const view: ReconciliationRowView[] = list.map((r) => ({
    ...r,
    displayLabel: dimension === 'ConsentSummary' ? r.label || getConsentSummaryMeta(r.key).label : r.label || r.key || 'Không rõ nguồn',
    share: percent(r.leadCount, total),
    grantedRate: percent(r.grantedCount, r.leadCount),
  }));
  view.sort((a, b) =>
    dimension === 'ConsentSummary'
      ? (SUMMARY_ORDER.indexOf(a.key) + 1 || 99) - (SUMMARY_ORDER.indexOf(b.key) + 1 || 99)
      : b.leadCount - a.leadCount || a.displayLabel.localeCompare(b.displayLabel)
  );
  return { rows: view, total };
};

// ------------------------------------------------------------------ thiết lập

export const MINOR_AGE_MIN = 0;
export const MINOR_AGE_MAX = 25;

export const validateMinorAge = (v: number | null | undefined): string | null => {
  if (v === null || v === undefined || Number.isNaN(v)) return 'Nhập số tuổi.';
  if (!Number.isInteger(v)) return 'Tuổi là số nguyên.';
  if (v < MINOR_AGE_MIN || v > MINOR_AGE_MAX) return `Tuổi trong khoảng ${MINOR_AGE_MIN}–${MINOR_AGE_MAX}.`;
  return null;
};

/** Dòng mặc định tập đoàn luôn đứng đầu (tạo dòng ảo nếu server chưa có), sau đó các pháp nhân theo tên. */
export const buildSettingRows = (settings: PrivacySettingDto[], leName: (id: string) => string | undefined, fallbackDefault = 16) => {
  const def = settings.find((s) => !s.legalEntityId);
  const overrides = settings
    .filter((s): s is PrivacySettingDto & { legalEntityId: string } => Boolean(s.legalEntityId))
    .map((s) => ({ ...s, name: leName(s.legalEntityId) ?? s.legalEntityId }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  return [{ legalEntityId: null, minorAgeThreshold: def?.minorAgeThreshold ?? fallbackDefault, name: 'Mặc định tập đoàn', isDefault: true, missing: !def }, ...overrides.map((o) => ({ ...o, isDefault: false, missing: false }))];
};

// ------------------------------------------------------------------ tải tệp

export function fileNameFromDisposition(disposition: string | null | undefined): string | null {
  if (!disposition) return null;
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(disposition)?.[1];
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition)?.[1];
  const raw = (star ?? plain)?.trim().replace(/^"|"$/g, '');
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
