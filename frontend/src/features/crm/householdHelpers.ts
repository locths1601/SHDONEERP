/**
 * Sprint A5 — hàm thuần cho gia đình học sinh (FEAT-23), đồng ý liên lạc (FEAT-22) và tạo hồ sơ khách hàng (BR-CRM-032).
 */
import type { StatusTone } from '@/components/common/StatusBadge';
import { crmErrorMessage, formatDateVi, isPlausiblePhone } from './crmHelpers';
import type {
  ConsentAction,
  ConsentChannel,
  ConsentContactPointType,
  ConsentEventInput,
  ConsentPurposeDto,
  CrmConsentCaptureMethod,
  CrmConsentCellDto,
  CrmHouseholdDto,
  CrmLeadConsentsDto,
  CrmParentRelation,
  CrmParticipantDto,
  CrmRealizeCandidateDto,
  CrmRealizeDecision,
  CrmRealizePartiesRequest,
  CrmRealizeParticipantDto,
  CrmRealizePreviewDto,
  CrmRelationToStudent,
  RecordCrmConsentRequest,
  SaveCrmParticipantRequest,
} from './householdTypes';

interface Meta {
  label: string;
  tone: StatusTone;
}

// ------------------------------------------------------------------ gia đình

export const RELATION_LABELS: Record<CrmRelationToStudent, string> = {
  Self: 'Học sinh',
  Father: 'Bố',
  Mother: 'Mẹ',
  Guardian: 'Người giám hộ',
  Sibling: 'Anh/chị/em',
  Relative: 'Họ hàng',
  Other: 'Khác',
};

export const getRelationLabel = (r?: string | null) => (r && RELATION_LABELS[r as CrmRelationToStudent]) || r || '—';

/** Quan hệ chọn được cho người không phải học sinh. */
export const NON_STUDENT_RELATIONS: Exclude<CrmRelationToStudent, 'Self'>[] = ['Father', 'Mother', 'Guardian', 'Sibling', 'Relative', 'Other'];

/** "Người liên hệ là Phụ huynh" → quan hệ cụ thể. */
export const PARENT_RELATIONS: CrmParentRelation[] = ['Father', 'Mother', 'Guardian'];

export type ParticipantRoleKey = 'student' | 'primary' | 'decision' | 'payer' | 'guardian';

export interface ParticipantRoleChip {
  key: ParticipantRoleKey;
  label: string;
  tone: StatusTone;
}

/** Chip vai trò theo thứ tự cố định: Học sinh, Liên hệ chính, Người quyết định, Người chi trả, Giám hộ hợp pháp. */
export const participantRoleChips = (p: Pick<CrmParticipantDto, 'isStudent' | 'isPrimaryContact' | 'isDecisionMaker' | 'isPayer' | 'isLegalGuardian'>): ParticipantRoleChip[] => {
  const chips: ParticipantRoleChip[] = [];
  if (p.isStudent) chips.push({ key: 'student', label: 'Học sinh', tone: 'info' });
  if (p.isPrimaryContact) chips.push({ key: 'primary', label: 'Liên hệ chính', tone: 'success' });
  if (p.isDecisionMaker) chips.push({ key: 'decision', label: 'Người quyết định', tone: 'purple' });
  if (p.isPayer) chips.push({ key: 'payer', label: 'Người chi trả', tone: 'warning' });
  if (p.isLegalGuardian) chips.push({ key: 'guardian', label: 'Giám hộ hợp pháp', tone: 'neutral' });
  return chips;
};

/**
 * PUT ghi đè mọi trường; người không xem được SĐT / CCCD đầy đủ (dữ liệu đã che) sửa sẽ làm mất dữ liệu
 * → chỉ cho sửa khi dữ liệu không bị che.
 */
export const canEditParticipant = (p: Pick<CrmParticipantDto, 'isPhoneMasked'>) => !p.isPhoneMasked;

/** Học sinh và liên hệ chính không gỡ được (server cũng chặn). */
export const canRemoveParticipant = (p: Pick<CrmParticipantDto, 'isStudent' | 'isPrimaryContact'>) => !p.isStudent && !p.isPrimaryContact;

export const participantDisplayName = (p: Pick<CrmParticipantDto, 'fullName' | 'isStudent' | 'relationToStudent'>) =>
  p.fullName?.trim() || (p.isStudent ? 'Học sinh (chưa có tên)' : `${getRelationLabel(p.relationToStudent)} (chưa có tên)`);

/** Số hiển thị: số người dùng nhập (đã che nếu không có quyền) → E.164. */
export const participantPhone = (p: Pick<CrmParticipantDto, 'phoneNumber' | 'phoneE164'>) => p.phoneNumber?.trim() || p.phoneE164?.trim() || null;

/** Chỉ cho gọi / sao chép khi số không bị che. */
export const dialablePhone = (p: Pick<CrmParticipantDto, 'phoneNumber' | 'phoneE164' | 'isPhoneMasked'>): string | null => {
  if (p.isPhoneMasked) return null;
  const raw = p.phoneE164?.trim() || p.phoneNumber?.trim();
  if (!raw) return null;
  const digits = raw.replace(/[^\d+]/g, '');
  return digits.replace(/\D/g, '').length >= 9 ? digits : null;
};

/** "dd/MM/yyyy (15 tuổi)". */
export const formatDobWithAge = (dob?: string | null, age?: number | null): string | null => {
  if (!dob) return null;
  const d = formatDateVi(dob, '');
  if (!d) return null;
  return age != null ? `${d} (${age} tuổi)` : d;
};

export const minorWarningText = (threshold: number) => `Học sinh dưới ${threshold} tuổi — cần đồng ý của người giám hộ`;

export const studentOf = (h?: Pick<CrmHouseholdDto, 'participants'> | null) => h?.participants.find((p) => p.isStudent) ?? null;

export const legalGuardiansOf = (participants: CrmParticipantDto[] | null | undefined) => (participants ?? []).filter((p) => p.isLegalGuardian && !p.isStudent);

export interface ParticipantFormValues {
  fullName: string;
  phoneNumber: string;
  email: string;
  zaloPhone: string;
  dateOfBirth: string;
  idNumber: string;
  relationToStudent: string;
  isPrimaryContact: boolean;
  isDecisionMaker: boolean;
  isPayer: boolean;
  isLegalGuardian: boolean;
}

export const participantToForm = (p?: CrmParticipantDto | null): ParticipantFormValues => ({
  fullName: p?.fullName ?? '',
  // PUT ghi đè toàn bộ: số đã che không đưa vào ô sửa (form khoá sửa khi bị che — xem canEditParticipant).
  phoneNumber: p && !p.isPhoneMasked ? p.phoneNumber ?? p.phoneE164 ?? '' : '',
  email: p?.email ?? '',
  zaloPhone: p?.zaloPhoneE164 ?? '',
  dateOfBirth: p?.dateOfBirth ? p.dateOfBirth.slice(0, 10) : '',
  idNumber: p?.idNumber ?? '',
  relationToStudent: p?.relationToStudent && p.relationToStudent !== 'Self' ? p.relationToStudent : p?.isStudent ? 'Self' : 'Mother',
  isPrimaryContact: p?.isPrimaryContact ?? false,
  isDecisionMaker: p?.isDecisionMaker ?? false,
  isPayer: p?.isPayer ?? false,
  isLegalGuardian: p?.isLegalGuardian ?? false,
});

/** Lỗi theo trường của form người trong gia đình (ngoài schema zod cơ bản). */
export const validateParticipantForm = (v: ParticipantFormValues, opts: { isStudent: boolean; phoneMaskedOriginal?: boolean }) => {
  const errors: Partial<Record<keyof ParticipantFormValues, string>> = {};
  const phone = v.phoneNumber.trim();
  if (phone && !isPlausiblePhone(phone)) errors.phoneNumber = 'Số điện thoại không hợp lệ (9–15 chữ số)';
  if (v.isPrimaryContact && !phone && !opts.phoneMaskedOriginal) errors.phoneNumber = 'Liên hệ chính bắt buộc có số điện thoại';
  if (!opts.isStudent && !v.fullName.trim() && !phone) errors.fullName = 'Nhập họ tên hoặc số điện thoại';
  if (v.zaloPhone.trim() && !isPlausiblePhone(v.zaloPhone.trim())) errors.zaloPhone = 'Số Zalo không hợp lệ';
  return errors;
};

export const buildParticipantRequest = (v: ParticipantFormValues, opts: { isStudent: boolean; rowVersion?: string | null }): SaveCrmParticipantRequest => ({
  fullName: v.fullName.trim() || null,
  phoneNumber: v.phoneNumber.trim() || null,
  email: v.email.trim() || null,
  zaloPhone: v.zaloPhone.trim() || null,
  dateOfBirth: v.dateOfBirth || null,
  idNumber: v.idNumber.trim() || null,
  relationToStudent: opts.isStudent ? 'Self' : v.relationToStudent || 'Other',
  isPrimaryContact: v.isPrimaryContact,
  isDecisionMaker: v.isDecisionMaker,
  isPayer: v.isPayer,
  isLegalGuardian: opts.isStudent ? false : v.isLegalGuardian,
  rowVersion: opts.rowVersion ?? null,
});

// ------------------------------------------------------------------ đồng ý liên lạc

export const CONSENT_STATUS_META: Record<string, Meta> = {
  Granted: { label: 'Đồng ý', tone: 'success' },
  Withdrawn: { label: 'Đã rút', tone: 'danger' },
  Denied: { label: 'Từ chối', tone: 'danger' },
  Unknown: { label: 'Chưa rõ', tone: 'neutral' },
};

/** Unknown KHÔNG BAO GIỜ là đồng ý — trạng thái lạ cũng coi là chưa rõ. */
export const getConsentStatusMeta = (s?: string | null): Meta => (s && CONSENT_STATUS_META[s]) || CONSENT_STATUS_META.Unknown;

export const CONSENT_SUMMARY_META: Record<string, Meta> = {
  Granted: { label: 'Đã đồng ý', tone: 'success' },
  Partial: { label: 'Đồng ý một phần', tone: 'warning' },
  Withdrawn: { label: 'Đã rút đồng ý', tone: 'danger' },
  Unknown: { label: 'Chưa rõ', tone: 'neutral' },
};

export const getConsentSummaryMeta = (s?: string | null): Meta => (s && CONSENT_SUMMARY_META[s]) || CONSENT_SUMMARY_META.Unknown;

export const CONSENT_CHANNEL_LABELS: Record<ConsentChannel, string> = {
  Phone: 'Điện thoại',
  Email: 'Email',
  Zalo: 'Zalo',
  Sms: 'SMS',
};

export const getChannelLabel = (c?: string | null) => (c ? CONSENT_CHANNEL_LABELS[c as ConsentChannel] ?? c : 'Mọi kênh');

export const CONSENT_CHANNELS: ConsentChannel[] = ['Phone', 'Email', 'Zalo', 'Sms'];

export const CAPTURE_METHOD_LABELS: Record<string, string> = {
  VerbalCall: 'Qua điện thoại',
  InPerson: 'Trực tiếp',
  PaperForm: 'Phiếu giấy',
  Import: 'Nhập từ file',
  WebForm: 'Biểu mẫu web',
  SelfService: 'Khách tự thao tác',
  Unsubscribe: 'Huỷ đăng ký',
  SubjectLink: 'Gắn hồ sơ khách hàng',
};

export const getCaptureMethodLabel = (m?: string | null) => (m && CAPTURE_METHOD_LABELS[m]) || m || '—';

export const CRM_CAPTURE_METHODS: CrmConsentCaptureMethod[] = ['VerbalCall', 'InPerson', 'PaperForm', 'Import'];

export const CONSENT_ACTION_META: Record<string, Meta> = {
  Grant: { label: 'Đồng ý', tone: 'success' },
  Withdraw: { label: 'Rút lại', tone: 'danger' },
  Deny: { label: 'Từ chối', tone: 'danger' },
};

export const getConsentActionMeta = (a?: string | null): Meta => (a && CONSENT_ACTION_META[a]) || { label: a || '—', tone: 'neutral' };

export const CONTACT_POINT_TYPE_LABELS: Record<ConsentContactPointType, string> = { Phone: 'Điện thoại', Email: 'Email' };

export const evidenceStrengthLabel = (s?: string | null) => (s === 'Low' ? 'Bằng chứng yếu' : null);

/** Thứ tự mục đích: displayOrder rồi tên; tuỳ chọn chỉ lấy mục đích đang hoạt động. */
export const sortPurposes = (purposes: ConsentPurposeDto[] | null | undefined, activeOnly = false): ConsentPurposeDto[] =>
  [...(purposes ?? [])]
    .filter((p) => !activeOnly || p.isActive)
    .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name, 'vi'));

export interface ConsentMatrixCell {
  /** Ô "mọi kênh" (channel = null) — mặc định Chưa rõ khi server không trả. */
  all: CrmConsentCellDto;
  /** Ô theo kênh cụ thể (chỉ có khi đã có sự kiện theo kênh). */
  channels: CrmConsentCellDto[];
}

export interface ConsentMatrixRow {
  purpose: ConsentPurposeDto;
  /** Cùng thứ tự với `contacts`. */
  cells: ConsentMatrixCell[];
}

/**
 * Ma trận mục đích (hàng) × điểm liên lạc (cột). Mục đích ngừng hoạt động chỉ hiện khi đã có ô khác Chưa rõ.
 */
export const buildConsentMatrix = (dto: Pick<CrmLeadConsentsDto, 'purposes' | 'contacts'> | null | undefined): ConsentMatrixRow[] => {
  if (!dto) return [];
  const contacts = dto.contacts ?? [];
  return sortPurposes(dto.purposes)
    .map((purpose) => ({
      purpose,
      cells: contacts.map((c) => {
        const mine = (c.cells ?? []).filter((x) => x.purposeCode === purpose.code);
        const all = mine.find((x) => !x.channel) ?? { purposeCode: purpose.code, channel: null, status: 'Unknown' };
        const channels = mine
          .filter((x) => Boolean(x.channel))
          .sort((a, b) => CONSENT_CHANNELS.indexOf(a.channel as ConsentChannel) - CONSENT_CHANNELS.indexOf(b.channel as ConsentChannel));
        return { all, channels };
      }),
    }))
    .filter((row) => row.purpose.isActive || row.cells.some((c) => c.all.status !== 'Unknown' || c.channels.length > 0));
};

export interface EvidenceInfo {
  note?: string;
  url?: string;
  ip?: string;
  userAgent?: string;
  consultationLogId?: string;
}

export const parseEvidenceJson = (json?: string | null): EvidenceInfo => {
  if (!json) return {};
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    if (!o || typeof o !== 'object') return {};
    const pick = (...keys: string[]) => {
      for (const k of keys) {
        const v = o[k];
        if (typeof v === 'string' && v.trim()) return v.trim();
      }
      return undefined;
    };
    return {
      note: pick('note', 'Note'),
      url: pick('url', 'Url', 'sourceUrl'),
      ip: pick('ip', 'Ip', 'ipAddress'),
      userAgent: pick('userAgent', 'UserAgent'),
      consultationLogId: pick('consultationLogId', 'ConsultationLogId'),
    };
  } catch {
    return {};
  }
};

export type ConsentFormMode = 'Grant' | 'Withdraw';

export interface ConsentFormState {
  participantId: string;
  contactPointType: ConsentContactPointType;
  /** Mã mục đích đã tick (không tick sẵn). */
  purposeCodes: string[];
  /** Chỉ form rút lại: rút mọi mục đích (mọi kênh, mọi thương hiệu). */
  allPurposes: boolean;
  /** '' = mọi kênh. */
  channel: ConsentChannel | '';
  brandCode: string;
  captureMethod: CrmConsentCaptureMethod;
  note: string;
  evidenceDocumentId: string | null;
  guardianParticipantId: string;
}

export const emptyConsentForm = (participantId = '', brandCode = ''): ConsentFormState => ({
  participantId,
  contactPointType: 'Phone',
  purposeCodes: [],
  allPurposes: false,
  channel: '',
  brandCode,
  captureMethod: 'VerbalCall',
  note: '',
  evidenceDocumentId: null,
  guardianParticipantId: '',
});

/** Mục đích sẽ ghi theo form (rút "tất cả" → mọi mục đích đang có). */
export const selectedPurposes = (form: Pick<ConsentFormState, 'purposeCodes' | 'allPurposes'>, purposes: ConsentPurposeDto[], mode: ConsentFormMode) =>
  mode === 'Withdraw' && form.allPurposes ? sortPurposes(purposes, true) : sortPurposes(purposes).filter((p) => form.purposeCodes.includes(p.code));

/** Cần chọn người giám hộ: chủ thể là học sinh chưa đủ tuổi + ghi đồng ý cho mục đích cần đồng ý rõ ràng. */
export const guardianRequired = (
  subject: Pick<CrmParticipantDto, 'isStudent' | 'isMinor'> | null | undefined,
  purposes: ConsentPurposeDto[],
  mode: ConsentFormMode
) => Boolean(subject?.isStudent && subject.isMinor && mode === 'Grant' && purposes.some((p) => p.requiresExplicitConsent));

export type ConsentFormErrors = Partial<Record<'participantId' | 'purposes' | 'note' | 'evidence' | 'guardian' | 'brand', string>>;

export const validateConsentForm = (
  form: ConsentFormState,
  ctx: { mode: ConsentFormMode; purposes: ConsentPurposeDto[]; subject: Pick<CrmParticipantDto, 'isStudent' | 'isMinor'> | null | undefined }
): ConsentFormErrors => {
  const errors: ConsentFormErrors = {};
  const chosen = selectedPurposes(form, ctx.purposes, ctx.mode);
  if (!form.participantId) errors.participantId = 'Chọn người đồng ý';
  if (chosen.length === 0) errors.purposes = 'Chọn ít nhất một mục đích';
  if (form.captureMethod === 'VerbalCall' && !form.note.trim()) errors.note = 'Ghi tóm tắt lời khách nói khi xác nhận qua điện thoại';
  if (form.captureMethod === 'PaperForm' && !form.evidenceDocumentId) errors.evidence = 'Tải ảnh / bản scan phiếu đồng ý';
  if (guardianRequired(ctx.subject, chosen, ctx.mode) && !form.guardianParticipantId) errors.guardian = 'Học sinh chưa đủ tuổi — chọn người giám hộ hợp pháp';
  const allWithdraw = ctx.mode === 'Withdraw' && form.allPurposes;
  if (!allWithdraw && chosen.some((p) => p.requiresBrand) && !form.brandCode.trim()) errors.brand = 'Mục đích theo thương hiệu — nhập mã thương hiệu';
  return errors;
};

/** Một sự kiện mỗi mục đích. Rút "tất cả": mọi kênh, không thương hiệu (theo hợp đồng API). */
export const buildConsentEvents = (form: ConsentFormState, purposes: ConsentPurposeDto[], mode: ConsentFormMode): ConsentEventInput[] => {
  const action: ConsentAction = mode;
  const allWithdraw = mode === 'Withdraw' && form.allPurposes;
  return selectedPurposes(form, purposes, mode).map((p) => ({
    purposeCode: p.code,
    action,
    channel: allWithdraw ? null : form.channel || null,
    brandCode: allWithdraw ? null : p.requiresBrand ? form.brandCode.trim() || null : null,
    captureMethod: form.captureMethod,
    note: form.note.trim() || null,
    evidenceDocumentId: form.captureMethod === 'PaperForm' ? form.evidenceDocumentId : null,
    guardianParticipantId: form.guardianParticipantId || null,
  }));
};

export const buildRecordConsentRequest = (form: ConsentFormState, purposes: ConsentPurposeDto[], mode: ConsentFormMode): RecordCrmConsentRequest => ({
  participantId: form.participantId,
  contactPointType: form.contactPointType,
  events: buildConsentEvents(form, purposes, mode),
});

/** Đồng ý ban đầu khi tạo lead: chỉ mục đích đã tick; không tick gì → [] (trạng thái Chưa rõ). */
export const buildInitialConsents = (
  purposeCodes: string[],
  purposes: ConsentPurposeDto[],
  opts: { captureMethod: CrmConsentCaptureMethod; note?: string | null; brandCode?: string | null }
): ConsentEventInput[] =>
  sortPurposes(purposes)
    .filter((p) => purposeCodes.includes(p.code))
    .map((p) => ({
      purposeCode: p.code,
      action: 'Grant' as const,
      channel: null,
      brandCode: p.requiresBrand ? opts.brandCode?.trim() || null : null,
      captureMethod: opts.captureMethod,
      note: opts.note?.trim() || null,
    }));

export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const EVIDENCE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';

export const validateEvidenceFile = (file: Pick<File, 'name' | 'size' | 'type'>): string | null => {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  if (!['pdf', 'jpg', 'jpeg', 'png', 'webp'].includes(ext)) return 'Chỉ nhận PDF, JPG, PNG hoặc WEBP';
  if (file.size > EVIDENCE_MAX_BYTES) return 'Tệp tối đa 10 MB';
  return null;
};

// ------------------------------------------------------------------ lỗi

/** Thông điệp cho mã lỗi gia đình / đồng ý / hồ sơ khách hàng (ưu tiên thông điệp server vì nêu rõ nguyên nhân). */
export const householdErrorMessage = (err: unknown, fallback = 'Thao tác không thành công.'): string => {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; message?: string; status?: number };
  switch (e.code) {
    case 'CRM_HOUSEHOLD_INVALID':
      return e.message || 'Thông tin gia đình chưa hợp lệ.';
    case 'PRIVACY_GUARDIAN_REQUIRED':
      return e.message || 'Học sinh chưa đủ tuổi — cần chọn người giám hộ hợp pháp.';
    case 'PRIVACY_EVIDENCE_REQUIRED':
      return e.message || 'Thiếu bằng chứng: ghi chú cuộc gọi hoặc ảnh phiếu đồng ý.';
    case 'PRIVACY_BRAND_REQUIRED':
      return e.message || 'Mục đích này cần mã thương hiệu.';
    case 'CRM_PARTY_DECISION_REQUIRED':
      return e.message || 'Cần quyết định hồ sơ trùng trước khi tạo hồ sơ khách hàng.';
    case 'DUPLICATE_REASON_REQUIRED':
      return e.message || 'Tạo mới dù trùng cần nhập lý do (và quyền vượt trùng).';
    case 'CONCURRENCY_CONFLICT':
      return 'Dữ liệu đã được người khác cập nhật. Tải lại bản mới nhất rồi thao tác lại.';
    default:
      return crmErrorMessage(err, fallback);
  }
};

// ------------------------------------------------------------------ tạo hồ sơ khách hàng

export const REALIZE_STATUS_META: Record<string, Meta> = {
  Linked: { label: 'Đã có hồ sơ', tone: 'success' },
  WillCreate: { label: 'Sẽ tạo mới', tone: 'info' },
  NeedsDecision: { label: 'Có thể trùng', tone: 'warning' },
  Invalid: { label: 'Thiếu thông tin', tone: 'danger' },
  Skipped: { label: 'Bỏ qua', tone: 'neutral' },
};

export const getRealizeStatusMeta = (s?: string | null): Meta => (s && REALIZE_STATUS_META[s]) || { label: s || '—', tone: 'neutral' };

const MATCHED_FIELD_LABELS: Record<string, string> = {
  Phone: 'SĐT',
  PhoneNumber: 'SĐT',
  Email: 'Email',
  FullName: 'Họ tên',
  DateOfBirth: 'Ngày sinh',
  IdNumber: 'CCCD',
};

export const formatPartyMatchedFields = (fields?: string[] | null) =>
  (fields ?? []).map((f) => MATCHED_FIELD_LABELS[f] ?? f).join(', ');

/** Lựa chọn cho một participant NeedsDecision: partyId (dùng hồ sơ có sẵn) hoặc 'new'. */
export type RealizeChoice = { decision: 'UseExisting'; partyId: string } | { decision: 'CreateNew' };
export type RealizeChoices = Record<string, RealizeChoice | undefined>;

export const NEW_PARTY = '__new__';

export const pendingDecisionRows = (preview: CrmRealizePreviewDto | null | undefined) => (preview?.participants ?? []).filter((p) => p.status === 'NeedsDecision');

export const undecidedRows = (preview: CrmRealizePreviewDto | null | undefined, choices: RealizeChoices) =>
  pendingDecisionRows(preview).filter((p) => !choices[p.participantId]);

/** Tạo mới dù có ứng viên Chặn hoặc ứng viên yêu cầu lý do → bắt nhập lý do. */
export const realizeNeedsReason = (preview: CrmRealizePreviewDto | null | undefined, choices: RealizeChoices) =>
  pendingDecisionRows(preview).some(
    (p) => choices[p.participantId]?.decision === 'CreateNew' && p.candidates.some((c) => c.action === 'Block' || c.requireReasonToIgnore)
  );

/** Tạo mới dù trùng Chặn mà người dùng không có quyền vượt với ít nhất một ứng viên. */
export const realizeOverrideForbidden = (preview: CrmRealizePreviewDto | null | undefined, choices: RealizeChoices) =>
  pendingDecisionRows(preview).some(
    (p) => choices[p.participantId]?.decision === 'CreateNew' && p.candidates.some((c: CrmRealizeCandidateDto) => c.action === 'Block' && !c.canOverride)
  );

export interface RealizeSummary {
  linked: number;
  create: number;
  useExisting: number;
  invalid: number;
  skipped: number;
  undecided: number;
}

export const summarizeRealize = (preview: CrmRealizePreviewDto | null | undefined, choices: RealizeChoices): RealizeSummary => {
  const s: RealizeSummary = { linked: 0, create: 0, useExisting: 0, invalid: 0, skipped: 0, undecided: 0 };
  (preview?.participants ?? []).forEach((p: CrmRealizeParticipantDto) => {
    if (p.status === 'Linked') s.linked++;
    else if (p.status === 'WillCreate') s.create++;
    else if (p.status === 'Invalid') s.invalid++;
    else if (p.status === 'Skipped') s.skipped++;
    else if (p.status === 'NeedsDecision') {
      const c = choices[p.participantId];
      if (!c) s.undecided++;
      else if (c.decision === 'UseExisting') s.useExisting++;
      else s.create++;
    }
  });
  return s;
};

export const formatRealizeSummary = (s: RealizeSummary) => {
  const parts = [`Tạo mới ${s.create}`, `dùng hồ sơ có sẵn ${s.useExisting}`];
  if (s.linked) parts.push(`đã liên kết ${s.linked}`);
  if (s.invalid) parts.push(`thiếu thông tin ${s.invalid}`);
  if (s.skipped) parts.push(`bỏ qua ${s.skipped}`);
  return parts.join(' · ');
};

export const buildRealizeRequest = (
  preview: CrmRealizePreviewDto,
  choices: RealizeChoices,
  opts: { reason?: string | null; rowVersion?: string | null }
): CrmRealizePartiesRequest => ({
  decisions: pendingDecisionRows(preview)
    .map((p) => {
      const c = choices[p.participantId];
      if (!c) return null;
      const decision: CrmRealizeDecision = c.decision;
      return { participantId: p.participantId, decision, partyId: c.decision === 'UseExisting' ? c.partyId : null };
    })
    .filter((d): d is NonNullable<typeof d> => d !== null),
  reason: opts.reason?.trim() || null,
  rowVersion: opts.rowVersion ?? null,
});
