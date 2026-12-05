/**
 * Hàm thuần cho FEAT-34 (kiểm tra trùng khi tạo lead, gợi ý trùng, hợp nhất lead SCR-CRM-10).
 * Không phụ thuộc React — kiểm thử ở __tests__/duplicateHelpers.test.ts.
 */
import { formatDateTimeVi, isPlausiblePhone, PRIORITY_TIER_META, SUBMITTER_RELATION_LABELS } from './crmHelpers';
import type { PriorityTier, SubmitterRelation } from './types';
import {
  CRM_MERGE_FIELDS,
  type CrmDuplicateCheckRequest,
  type CrmDuplicateCheckResultDto,
  type CrmDuplicateMatchDto,
  type CrmLeadDuplicateHintDto,
  type CrmLeadMergeCandidateDto,
  type CrmLeadMergeRequest,
  type CrmMergeField,
  type CrmMergeFieldChoices,
} from './duplicateTypes';

// ------------------------------------------------------------------ kiểm tra trùng khi tạo lead

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const isLikelyEmail = (raw?: string | null): boolean => Boolean(raw && EMAIL_PATTERN.test(raw.trim()));

/**
 * Dựng yêu cầu kiểm tra trùng; null khi chưa đủ dữ liệu (chưa chọn khối, SĐT/email chưa hợp lệ) — tránh gọi API khi đang gõ dở.
 */
export const buildDuplicateCheckRequest = (input: {
  businessUnitId?: string | null;
  phone?: string | null;
  email?: string | null;
  excludeLeadId?: string | null;
}): CrmDuplicateCheckRequest | null => {
  if (!input.businessUnitId) return null;
  const phone = input.phone?.trim() ?? '';
  const email = input.email?.trim() ?? '';
  const phoneOk = phone.length > 0 && isPlausiblePhone(phone);
  const emailOk = isLikelyEmail(email);
  if (!phoneOk && !emailOk) return null;
  return {
    context: 'CRM_LEAD_CREATE',
    businessUnitId: input.businessUnitId,
    phoneNumber: phoneOk ? phone : null,
    email: emailOk ? email.toLowerCase() : null,
    excludeLeadId: input.excludeLeadId || null,
  };
};

/** Câu kết của thông điệp 409 DUPLICATE_LEAD khi người dùng có quyền vượt chặn. */
export const DUPLICATE_OVERRIDE_HINT = 'Nếu chắc chắn là người khác, nhập lý do để vẫn tạo.';

export interface DuplicateSubmitError {
  message: string;
  /** Server cho phép vượt chặn nếu nhập lý do. */
  canOverride: boolean;
}

/** Đọc lỗi 409 DUPLICATE_LEAD khi bấm Tạo lead; null nếu không phải lỗi trùng. */
export const parseDuplicateLeadError = (err: unknown): DuplicateSubmitError | null => {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; message?: string };
  if (e.code !== 'DUPLICATE_LEAD') return null;
  const message = e.message?.trim() || 'Số điện thoại / email này đã có lead đang mở trong khối.';
  return { message, canOverride: message.includes(DUPLICATE_OVERRIDE_HINT) };
};

export type DuplicatePanelLevel = 'none' | 'info' | 'warn' | 'block';

export interface DuplicatePanelState {
  /** Mức nổi bật nhất cần hiển thị. */
  level: DuplicatePanelLevel;
  blockMatches: CrmDuplicateMatchDto[];
  warnMatches: CrmDuplicateMatchDto[];
  otherBuMatches: CrmDuplicateMatchDto[];
  /** Bị chặn và được vượt → bắt buộc nhập "Lý do vẫn tạo". */
  requiresOverrideReason: boolean;
  /** Bị chặn và không có quyền vượt → khoá nút Tạo lead. */
  submitBlocked: boolean;
  /** Lỗi 409 khi bấm lưu (hiện trong panel, không chỉ toast). */
  submitError: DuplicateSubmitError | null;
}

const isOtherBu = (m: CrmDuplicateMatchDto) => m.group === 'CrmLeadOtherBU';

/** Gộp kết quả kiểm tra trùng (tự động) và lỗi 409 khi lưu thành trạng thái hiển thị của panel. */
export const deriveDuplicatePanelState = (
  result: CrmDuplicateCheckResultDto | null | undefined,
  submitError: DuplicateSubmitError | null = null
): DuplicatePanelState => {
  const matches = result?.matches ?? [];
  const sameBu = matches.filter((m) => !isOtherBu(m));
  const otherBuMatches = matches.filter(isOtherBu);
  const blockMatches = sameBu.filter((m) => m.action === 'Block');
  const warnMatches = sameBu.filter((m) => m.action !== 'Block');
  const blocked = result?.sameBusinessUnitAction === 'Block' || blockMatches.length > 0;
  const canOverride = blocked ? Boolean(result?.canOverrideBlock) : false;
  const serverBlocked = Boolean(submitError);
  const submitBlocked = (blocked && !canOverride) || (serverBlocked && !submitError?.canOverride);
  const requiresOverrideReason = !submitBlocked && ((blocked && canOverride) || Boolean(submitError?.canOverride));
  const level: DuplicatePanelLevel =
    blocked || serverBlocked ? 'block' : warnMatches.length > 0 ? 'warn' : otherBuMatches.length > 0 ? 'info' : 'none';
  return { level, blockMatches, warnMatches, otherBuMatches, requiresOverrideReason, submitBlocked, submitError };
};

/** Dòng thông tin đã che cho lead người dùng không được xem (AS-A-11). */
export const describeMaskedLead = (m: { businessUnitName?: string | null; assignedToName?: string | null }): string =>
  `Đã có ở khối ${m.businessUnitName || 'khác'} – phụ trách ${m.assignedToName || 'chưa giao'}`;

/** Nhãn ngắn cho một lead trùng: "LD-0001 · Nguyễn Văn A". */
export const describeVisibleLead = (m: { leadCode?: string | null; fullName?: string | null }): string =>
  [m.leadCode, m.fullName].filter(Boolean).join(' · ') || 'Lead đã có';

export const formatMatchedFields = (fields?: string[] | null): string => (fields && fields.length > 0 ? fields.join(', ') : '');

export const DUPLICATE_KIND_LABELS: Record<string, string> = {
  SamePersonOtherBU: 'Cùng người ở khối khác',
  PossibleDuplicate: 'Nghi trùng',
  SamePhoneOrEmail: 'Trùng SĐT / email',
};

export const getDuplicateKindLabel = (kind?: string | null) => (kind && DUPLICATE_KIND_LABELS[kind]) || kind || 'Liên kết';

/** Gợi ý cùng khối (hiện chi tiết) trước, khối khác (đã che) sau. */
export const splitLeadDuplicateHints = (hints: CrmLeadDuplicateHintDto[] | null | undefined) => {
  const list = hints ?? [];
  return {
    visible: list.filter((h) => h.canView && h.leadId),
    masked: list.filter((h) => !(h.canView && h.leadId)),
  };
};

// ------------------------------------------------------------------ hợp nhất lead (SCR-CRM-10)

export const MERGE_FIELD_LABELS: Record<CrmMergeField, string> = {
  FullName: 'Họ tên',
  Phone: 'Số điện thoại',
  Email: 'Email',
  Program: 'Chương trình',
  PriorityTier: 'Ưu tiên',
  SubmitterRelation: 'Người liên hệ là',
};

export const MERGE_REASON_MIN = 5;

/** Giá trị hiển thị của một trường; null = rỗng (hiện "—", không chọn được làm nguồn). */
export const getMergeFieldValue = (lead: CrmLeadMergeCandidateDto, field: CrmMergeField): string | null => {
  const clean = (v?: string | null) => (v && v.trim() ? v.trim() : null);
  switch (field) {
    case 'FullName':
      return clean(lead.fullName);
    case 'Phone':
      return clean(lead.phone);
    case 'Email':
      return clean(lead.email);
    case 'Program':
      return clean(lead.programName) ?? (clean(lead.targetProgram) ? `${clean(lead.targetProgram)} (tự do)` : null);
    case 'PriorityTier':
      return clean(lead.priorityTier) ? PRIORITY_TIER_META[lead.priorityTier as PriorityTier]?.label ?? lead.priorityTier : null;
    case 'SubmitterRelation':
      return clean(lead.submitterRelation)
        ? SUBMITTER_RELATION_LABELS[lead.submitterRelation as SubmitterRelation] ?? lead.submitterRelation
        : null;
    default:
      return null;
  }
};

/** Các lead có giá trị khác nhau ở trường này → đánh dấu dòng cần chú ý. */
export const mergeFieldDiffers = (leads: CrmLeadMergeCandidateDto[], field: CrmMergeField): boolean =>
  new Set(leads.map((l) => (getMergeFieldValue(l, field) ?? '').toLowerCase())).size > 1;

/** Khoá defaultFieldChoices có thể là "FullName" hoặc "fullName" tuỳ serializer — tra không phân biệt hoa/thường. */
const pickDefault = (defaults: Record<string, string> | null | undefined, field: CrmMergeField): string | undefined => {
  if (!defaults) return undefined;
  const key = Object.keys(defaults).find((k) => k.toLowerCase() === field.toLowerCase());
  return key ? defaults[key] : undefined;
};

/**
 * Nguồn hiệu lực cho từng trường: lựa chọn của người dùng → mặc định của server → lead giữ lại.
 * Bỏ lựa chọn trỏ tới lead không còn trong danh sách hoặc ô rỗng (trừ khi mọi ô đều rỗng).
 */
export const resolveMergeChoices = (
  leads: CrmLeadMergeCandidateDto[],
  survivorId: string,
  defaults: Record<string, string> | null | undefined,
  userChoices: CrmMergeFieldChoices = {}
): Record<CrmMergeField, string> => {
  const ids = new Set(leads.map((l) => l.id));
  const byId = new Map(leads.map((l) => [l.id, l]));
  const usable = (field: CrmMergeField, id?: string) => {
    if (!id || !ids.has(id)) return false;
    const lead = byId.get(id)!;
    return getMergeFieldValue(lead, field) !== null || leads.every((l) => getMergeFieldValue(l, field) === null);
  };
  const out = {} as Record<CrmMergeField, string>;
  for (const field of CRM_MERGE_FIELDS) {
    const candidates = [userChoices[field], pickDefault(defaults, field), survivorId];
    const firstNonEmpty = leads.find((l) => getMergeFieldValue(l, field) !== null)?.id;
    out[field] = candidates.find((id) => usable(field, id)) ?? firstNonEmpty ?? survivorId;
  }
  return out;
};

export const validateMergeReason = (reason: string): string | null =>
  reason.trim().length >= MERGE_REASON_MIN ? null : `Nhập lý do hợp nhất (tối thiểu ${MERGE_REASON_MIN} ký tự)`;

export const buildMergeRequest = (
  leadIds: string[],
  survivorId: string,
  choices: Record<CrmMergeField, string>,
  reason: string
): CrmLeadMergeRequest => ({
  survivorId,
  mergedIds: leadIds.filter((id) => id !== survivorId),
  fieldChoices: { ...choices },
  reason: reason.trim(),
});

export interface MergeMoveSummary {
  touchpoints: number;
  consultationLogs: number;
  opportunities: number;
  survivorCode: string;
  mergedCodes: string[];
}

/** Tổng dữ liệu sẽ chuyển từ các lead bị hợp nhất sang lead giữ lại. */
export const summarizeMergeMoves = (leads: CrmLeadMergeCandidateDto[], survivorId: string): MergeMoveSummary => {
  const merged = leads.filter((l) => l.id !== survivorId);
  return {
    touchpoints: merged.reduce((s, l) => s + (l.touchpointCount || 0), 0),
    consultationLogs: merged.reduce((s, l) => s + (l.consultationLogCount || 0), 0),
    opportunities: merged.reduce((s, l) => s + (l.opportunityCount || 0), 0),
    survivorCode: leads.find((l) => l.id === survivorId)?.leadCode ?? '',
    mergedCodes: merged.map((l) => l.leadCode),
  };
};

export const formatMergeSummary = (s: MergeMoveSummary): string =>
  `Sẽ chuyển ${s.touchpoints} touchpoint, ${s.consultationLogs} nhật ký tư vấn, ${s.opportunities} cơ hội sang ${s.survivorCode}. Các lead còn lại bị ẩn khỏi danh sách.`;

export const MERGE_ERROR_MESSAGES: Record<string, string> = {
  CRM_MERGE_DIFFERENT_BU: 'Không hợp nhất được lead của hai khối kinh doanh khác nhau — các lead này chỉ được liên kết.',
  CRM_MERGE_CONVERTED_NOT_SURVIVOR: 'Lead đã chuyển đổi chỉ được làm lead giữ lại. Hãy chọn lead đó ở cột "Giữ lại".',
  CRM_MERGE_CONFLICT_OPEN_OPPORTUNITY: 'Các lead đều có cơ hội đang mở trên cùng pipeline — đóng bớt một cơ hội trước khi hợp nhất.',
  CONCURRENCY_CONFLICT: 'Một trong các lead vừa được người khác cập nhật. Tải lại bản so sánh mới nhất rồi thử lại.',
  FORBIDDEN: 'Bạn không có quyền hợp nhất lead (cần quyền crm.lead.merge).',
};

/** Thông điệp tiếng Việt cho lỗi hợp nhất: ưu tiên thông điệp server cho mã nghiệp vụ, rơi về bảng mã. */
export const mergeErrorMessage = (err: unknown): string => {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; status?: number; message?: string };
  if (e.status === 403 || e.code === 'FORBIDDEN') return MERGE_ERROR_MESSAGES.FORBIDDEN;
  if (e.code === 'CONCURRENCY_CONFLICT') return MERGE_ERROR_MESSAGES.CONCURRENCY_CONFLICT;
  if (e.code && MERGE_ERROR_MESSAGES[e.code]) return e.message || MERGE_ERROR_MESSAGES[e.code];
  return e.message || 'Không hợp nhất được lead.';
};

export const formatLastInteraction = (value?: string | null) => formatDateTimeVi(value, 'Chưa có');
