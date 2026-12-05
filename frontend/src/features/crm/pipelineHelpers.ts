/**
 * CRM Phase A — Sprint A2: helper thuần cho Pipeline Designer (SCR-CRM-06/07).
 * Không phụ thuộc React — kiểm thử bằng vitest (__tests__/pipelineHelpers.test.ts).
 * Backend (PipelineValidator) vẫn là nguồn kiểm tra cuối; kiểm tra nhanh ở đây chỉ để báo sớm khi đang sửa.
 */
import type { StatusMeta } from './crmHelpers';
import {
  CRM_PIPELINE_LIMITS,
  type CrmParticipantRole,
  type CrmPipelineDiffLineDto,
  type CrmPipelineDto,
  type CrmPipelineStageDto,
  type CrmPipelineValidationIssueDto,
  type CrmPipelineVersionDocumentDto,
  type CrmRequirementType,
  type CrmStageCategory,
  type CrmStageRequirementDto,
  type CrmStageTransitionDto,
  type SaveCrmPipelineVersionRequest,
} from './types';
import { CHANNEL_LABELS } from './crmHelpers';

// ------------------------------------------------------------------ nhãn trạng thái

export const PIPELINE_STATUS_META: Record<string, StatusMeta> = {
  Draft: { label: 'Nháp', tone: 'neutral' },
  Active: { label: 'Đang chạy', tone: 'success' },
  Retired: { label: 'Ngừng', tone: 'danger' },
};

export const PIPELINE_VERSION_STATUS_META: Record<string, StatusMeta> = {
  Draft: { label: 'Nháp', tone: 'neutral' },
  Submitted: { label: 'Chờ xuất bản', tone: 'warning' },
  Published: { label: 'Đang chạy', tone: 'success' },
  Superseded: { label: 'Đã thay thế', tone: 'purple' },
};

export const getPipelineStatusMeta = (s?: string | null): StatusMeta => (s && PIPELINE_STATUS_META[s]) || { label: s || '—', tone: 'neutral' };
export const getPipelineVersionStatusMeta = (s?: string | null): StatusMeta =>
  (s && PIPELINE_VERSION_STATUS_META[s]) || { label: s || '—', tone: 'neutral' };

export const STAGE_CATEGORY_META: Record<CrmStageCategory, StatusMeta & { hint: string }> = {
  Open: { label: 'Đang mở', tone: 'info', hint: 'Giai đoạn làm việc thông thường' },
  OnHold: { label: 'Tạm dừng', tone: 'warning', hint: 'Khách tạm hoãn, vẫn tính là cơ hội mở' },
  Won: { label: 'Thành công', tone: 'success', hint: 'Kết thúc — đã ký / chốt (xác suất 100%)' },
  Lost: { label: 'Thất bại', tone: 'danger', hint: 'Kết thúc — mất cơ hội (xác suất 0%)' },
};

export const STAGE_CATEGORIES: CrmStageCategory[] = ['Open', 'OnHold', 'Won', 'Lost'];

export const getStageCategoryMeta = (c?: string | null) =>
  (c && STAGE_CATEGORY_META[c as CrmStageCategory]) || { label: c || '—', tone: 'neutral' as const, hint: '' };

export const TRANSITION_MODE_META: Record<'Free' | 'Strict', { label: string; hint: string }> = {
  Free: { label: 'Tự do', hint: 'Cơ hội đang mở được chuyển sang bất kỳ giai đoạn nào khác (kể cả lùi lại).' },
  Strict: { label: 'Chặt chẽ', hint: 'Chỉ cho chuyển theo các cặp "Từ → Đến" được tick trong ma trận; luôn cho phép chuyển sang Thất bại.' },
};

export const REQUIREMENT_TYPE_META: Record<CrmRequirementType, { label: string; hint: string }> = {
  RequiredField: { label: 'Bắt buộc trường', hint: 'Trường dữ liệu phải có giá trị (vd. EstimatedValue, GPA_THPT).' },
  Checklist: { label: 'Checklist', hint: 'Mọi mục bắt buộc của mẫu checklist đã Xong hoặc được Miễn.' },
  RequiredActivity: { label: 'Hoạt động tư vấn', hint: 'Có đủ số nhật ký tư vấn theo kênh (và kết quả) yêu cầu.' },
  RequiredParticipant: { label: 'Người liên quan', hint: 'Hộ gia đình có người với vai trò này và có số điện thoại.' },
  IntakeOpen: { label: 'Kỳ nhập học đang mở', hint: 'Cơ hội đã chọn kỳ và kỳ đang ở trạng thái Mở tuyển.' },
  ConsentGranted: { label: 'Đồng ý dữ liệu', hint: 'Liên hệ chính đã đồng ý cho mục đích xử lý dữ liệu này.' },
};

export const REQUIREMENT_TYPES = Object.keys(REQUIREMENT_TYPE_META) as CrmRequirementType[];

export const PARTICIPANT_ROLE_LABELS: Record<CrmParticipantRole, string> = {
  Payer: 'Người chi trả',
  LegalGuardian: 'Người giám hộ',
  DecisionMaker: 'Người quyết định',
  Parent: 'Phụ huynh',
};

export const ACTIVITY_TYPES = ['PhoneCall', 'Zalo', 'Meeting', 'Zoom', 'OfficeVisit'] as const;

export const DIFF_AREA_LABELS: Record<string, string> = {
  Setting: 'Cài đặt chung',
  Stage: 'Giai đoạn',
  Requirement: 'Điều kiện',
  Transition: 'Chuyển giai đoạn',
};

export const DIFF_CHANGE_META: Record<string, StatusMeta> = {
  Added: { label: 'Thêm', tone: 'success' },
  Removed: { label: 'Xóa', tone: 'danger' },
  Changed: { label: 'Sửa', tone: 'warning' },
};

// ------------------------------------------------------------------ màu stage

export interface StageColorToken {
  token: string;
  label: string;
  /** Lớp nền chấm màu (đủ tương phản ở cả Light/Dark). */
  dot: string;
}

export const STAGE_COLOR_TOKENS: StageColorToken[] = [
  { token: 'slate', label: 'Xám', dot: 'bg-slate-400' },
  { token: 'sky', label: 'Xanh trời', dot: 'bg-sky-500' },
  { token: 'blue', label: 'Xanh dương', dot: 'bg-blue-600' },
  { token: 'indigo', label: 'Chàm', dot: 'bg-indigo-500' },
  { token: 'violet', label: 'Tím', dot: 'bg-violet-500' },
  { token: 'teal', label: 'Xanh ngọc', dot: 'bg-teal-500' },
  { token: 'amber', label: 'Hổ phách', dot: 'bg-amber-500' },
  { token: 'orange', label: 'Cam', dot: 'bg-orange-500' },
  { token: 'emerald', label: 'Xanh lá', dot: 'bg-emerald-500' },
  { token: 'rose', label: 'Đỏ hồng', dot: 'bg-rose-500' },
];

const DEFAULT_CATEGORY_COLOR: Record<string, string> = { Open: 'sky', OnHold: 'amber', Won: 'emerald', Lost: 'rose' };

/** Lớp màu chấm của stage; token lạ/không đặt → màu theo category. */
export const stageDotClass = (stage: Pick<CrmPipelineStageDto, 'colorToken' | 'category'>): string => {
  const token = stage.colorToken || DEFAULT_CATEGORY_COLOR[stage.category] || 'slate';
  return (STAGE_COLOR_TOKENS.find((c) => c.token === token) ?? STAGE_COLOR_TOKENS[0]).dot;
};

// ------------------------------------------------------------------ mã

/** Mã pipeline / stage: chữ HOA, số, _; bắt đầu bằng chữ; 2–40 ký tự. */
export const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,39}$/;

export const normalizeCode = (raw: string): string =>
  raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 40);

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isGuid = (v?: string | null) => Boolean(v && GUID_PATTERN.test(v.trim()));

// ------------------------------------------------------------------ stage

export const isTerminalCategory = (category?: string | null) => category === 'Won' || category === 'Lost';

export const isProbabilityLocked = (category?: string | null) => isTerminalCategory(category);

const CATEGORY_GROUP: Record<string, number> = { Open: 0, OnHold: 0, Won: 1, Lost: 2 };
const groupOf = (s: CrmPipelineStageDto) => CATEGORY_GROUP[s.category] ?? 0;

/**
 * Chuẩn hóa thứ tự: stage mở/tạm dừng giữ thứ tự hiện tại, Thành công rồi Thất bại luôn ở cuối;
 * DisplayOrder đánh lại 1..n (không trùng, không thủng).
 */
export const normalizeStageOrder = (stages: CrmPipelineStageDto[]): CrmPipelineStageDto[] =>
  stages
    .map((s, i) => ({ s, i }))
    .sort((a, b) => groupOf(a.s) - groupOf(b.s) || a.i - b.i)
    .map(({ s }, idx) => (s.displayOrder === idx + 1 ? s : { ...s, displayOrder: idx + 1 }));

/** Sắp theo DisplayOrder rồi chuẩn hóa nhóm (dùng khi nạp tài liệu từ server). */
export const sortStages = (stages: CrmPipelineStageDto[]): CrmPipelineStageDto[] =>
  normalizeStageOrder([...stages].sort((a, b) => a.displayOrder - b.displayOrder));

/** Kéo-thả: chuyển `activeCode` tới vị trí của `overCode`, rồi chuẩn hóa (stage kết thúc không chen lên trên được). */
export const reorderStages = (stages: CrmPipelineStageDto[], activeCode: string, overCode: string): CrmPipelineStageDto[] => {
  const from = stages.findIndex((s) => s.stageCode === activeCode);
  const to = stages.findIndex((s) => s.stageCode === overCode);
  if (from < 0 || to < 0 || from === to) return stages;
  const next = [...stages];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return normalizeStageOrder(next);
};

/** Đổi category: Won → 100% , Lost → 0% (khóa); rời nhóm kết thúc → 10%; stage kết thúc không thể là stage khởi đầu. */
export const applyCategory = (stage: CrmPipelineStageDto, category: CrmStageCategory): CrmPipelineStageDto => {
  if (category === 'Won') return { ...stage, category, defaultProbability: 100, isInitial: false };
  if (category === 'Lost') return { ...stage, category, defaultProbability: 0, isInitial: false };
  const wasTerminal = isTerminalCategory(stage.category);
  return { ...stage, category, defaultProbability: wasTerminal ? 10 : stage.defaultProbability };
};

export const clampProbability = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0);

/** Chỉ một stage khởi đầu; chỉ stage không-kết-thúc mới được chọn. */
export const setInitialStage = (stages: CrmPipelineStageDto[], code: string): CrmPipelineStageDto[] => {
  const target = stages.find((s) => s.stageCode === code);
  if (!target || isTerminalCategory(target.category)) return stages;
  return stages.map((s) => (s.isInitial === (s.stageCode === code) ? s : { ...s, isInitial: s.stageCode === code }));
};

/** Mã stage mới chưa dùng: STAGE_1, STAGE_2… */
export const nextStageCode = (stages: CrmPipelineStageDto[], prefix = 'STAGE'): string => {
  const used = new Set(stages.map((s) => s.stageCode));
  let i = 1;
  while (used.has(`${prefix}_${i}`)) i += 1;
  return `${prefix}_${i}`;
};

/** Stage mở mới, chèn ngay trên nhóm kết thúc. */
export const createStage = (stages: CrmPipelineStageDto[]): CrmPipelineStageDto[] => {
  const code = nextStageCode(stages);
  const stage: CrmPipelineStageDto = {
    stageCode: code,
    name: 'Giai đoạn mới',
    nameEn: null,
    displayOrder: 0,
    category: 'Open',
    defaultProbability: 50,
    colorToken: 'sky',
    guidanceMarkdown: null,
    keyFieldCodes: [],
    rottingDays: null,
    isInitial: !stages.some((s) => s.isInitial),
  };
  const firstTerminal = stages.findIndex((s) => isTerminalCategory(s.category));
  const next = [...stages];
  next.splice(firstTerminal < 0 ? next.length : firstTerminal, 0, stage);
  return normalizeStageOrder(next);
};

// ------------------------------------------------------------------ tài liệu phiên bản (state của designer)

export interface PipelineDraft {
  transitionMode: string;
  formVersionId?: string | null;
  changeNote?: string | null;
  stages: CrmPipelineStageDto[];
  requirements: CrmStageRequirementDto[];
  transitions: CrmStageTransitionDto[];
}

export const draftFromDocument = (doc: CrmPipelineVersionDocumentDto): PipelineDraft => ({
  transitionMode: doc.transitionMode === 'Strict' ? 'Strict' : 'Free',
  formVersionId: doc.formVersionId ?? null,
  changeNote: doc.changeNote ?? null,
  stages: sortStages(doc.stages ?? []).map((s) => ({ ...s, keyFieldCodes: s.keyFieldCodes ?? [] })),
  requirements: [...(doc.requirements ?? [])].sort((a, b) => a.displayOrder - b.displayOrder),
  transitions: (doc.transitions ?? []).map((t) => ({ ...t, popupFieldCodes: t.popupFieldCodes ?? [] })),
});

/** Đổi mã stage và cập nhật mọi tham chiếu (requirement, transition). Trả null nếu mã mới trùng stage khác. */
export const renameStageCode = (draft: PipelineDraft, oldCode: string, newCode: string): PipelineDraft | null => {
  if (oldCode === newCode) return draft;
  if (draft.stages.some((s) => s.stageCode === newCode)) return null;
  const sw = (c: string) => (c === oldCode ? newCode : c);
  return {
    ...draft,
    stages: draft.stages.map((s) => (s.stageCode === oldCode ? { ...s, stageCode: newCode } : s)),
    requirements: draft.requirements.map((r) => (r.stageCode === oldCode ? { ...r, stageCode: newCode } : r)),
    transitions: draft.transitions.map((t) =>
      t.fromStageCode === oldCode || t.toStageCode === oldCode ? { ...t, fromStageCode: sw(t.fromStageCode), toStageCode: sw(t.toStageCode) } : t
    ),
  };
};

/** Xóa stage + requirement + transition liên quan; nếu là stage khởi đầu thì chuyển sang stage mở đầu tiên còn lại. */
export const removeStage = (draft: PipelineDraft, code: string): PipelineDraft => {
  const removed = draft.stages.find((s) => s.stageCode === code);
  let stages = normalizeStageOrder(draft.stages.filter((s) => s.stageCode !== code));
  if (removed?.isInitial) {
    const first = stages.find((s) => !isTerminalCategory(s.category));
    if (first) stages = setInitialStage(stages, first.stageCode);
  }
  return {
    ...draft,
    stages,
    requirements: draft.requirements.filter((r) => r.stageCode !== code),
    transitions: draft.transitions.filter((t) => t.fromStageCode !== code && t.toStageCode !== code),
  };
};

/**
 * Đổi category của một stage trong tài liệu: áp mặc định xác suất, đưa về đúng nhóm thứ tự,
 * bỏ transition xuất phát từ stage vừa thành kết thúc, và chuyển cờ khởi đầu nếu cần.
 */
export const changeStageCategory = (draft: PipelineDraft, code: string, category: CrmStageCategory): PipelineDraft => {
  let stages = normalizeStageOrder(draft.stages.map((s) => (s.stageCode === code ? applyCategory(s, category) : s)));
  if (!stages.some((s) => s.isInitial)) {
    const first = stages.find((s) => !isTerminalCategory(s.category));
    if (first) stages = setInitialStage(stages, first.stageCode);
  }
  return { ...draft, stages, transitions: pruneTransitions(draft.transitions, stages) };
};

/** Bỏ transition trỏ tới stage không còn / xuất phát từ stage kết thúc / tự trỏ chính nó / trùng lặp. */
export const pruneTransitions = (transitions: CrmStageTransitionDto[], stages: CrmPipelineStageDto[]): CrmStageTransitionDto[] => {
  const byCode = new Map(stages.map((s) => [s.stageCode, s]));
  const seen = new Set<string>();
  return transitions.filter((t) => {
    const from = byCode.get(t.fromStageCode);
    const key = `${t.fromStageCode}>${t.toStageCode}`;
    if (!from || !byCode.has(t.toStageCode) || isTerminalCategory(from.category) || t.fromStageCode === t.toStageCode || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// ------------------------------------------------------------------ ma trận chuyển (Strict)

/** Hàng = stage không-kết-thúc; cột = mọi stage (ô chéo bị khóa). */
export const getMatrixRows = (stages: CrmPipelineStageDto[]) => stages.filter((s) => !isTerminalCategory(s.category));

export const hasTransition = (transitions: CrmStageTransitionDto[], from: string, to: string) =>
  transitions.some((t) => t.fromStageCode === from && t.toStageCode === to);

/** Ô luôn được phép, không cần tick: → stage Thất bại (hệ thống tự sinh LOSE_*). */
export const isImplicitTransition = (to: CrmPipelineStageDto) => to.category === 'Lost';

export const toggleTransition = (
  transitions: CrmStageTransitionDto[],
  stages: CrmPipelineStageDto[],
  from: string,
  to: string
): CrmStageTransitionDto[] => {
  const fromStage = stages.find((s) => s.stageCode === from);
  const toStage = stages.find((s) => s.stageCode === to);
  if (!fromStage || !toStage || from === to || isTerminalCategory(fromStage.category) || isImplicitTransition(toStage)) return transitions;
  if (hasTransition(transitions, from, to)) return transitions.filter((t) => !(t.fromStageCode === from && t.toStageCode === to));
  return [...transitions, { fromStageCode: from, toStageCode: to, actionCode: null, requiresComment: false, requiresLostReason: false, popupFieldCodes: [] }];
};

/** Tick/bỏ cả hàng (mọi đích hợp lệ của một stage). */
export const setRowTransitions = (
  transitions: CrmStageTransitionDto[],
  stages: CrmPipelineStageDto[],
  from: string,
  checked: boolean
): CrmStageTransitionDto[] => {
  const kept = transitions.filter((t) => t.fromStageCode !== from);
  if (!checked) return kept;
  const fromStage = stages.find((s) => s.stageCode === from);
  if (!fromStage || isTerminalCategory(fromStage.category)) return transitions;
  const existing = transitions.filter((t) => t.fromStageCode === from);
  const added = stages
    .filter((s) => s.stageCode !== from && !isImplicitTransition(s))
    .map(
      (s) =>
        existing.find((t) => t.toStageCode === s.stageCode) ?? {
          fromStageCode: from,
          toStageCode: s.stageCode,
          actionCode: null,
          requiresComment: false,
          requiresLostReason: false,
          popupFieldCodes: [],
        }
    );
  return [...kept, ...added];
};

/**
 * Gợi ý ban đầu khi chuyển sang Strict mà ma trận còn trống: chuỗi tuần tự
 * mở[i] → mở[i+1], giai đoạn mở cuối → mọi stage Thành công (Thất bại luôn được phép sẵn).
 */
export const seedLinearTransitions = (stages: CrmPipelineStageDto[]): CrmStageTransitionDto[] => {
  const open = getMatrixRows(stages);
  const won = stages.filter((s) => s.category === 'Won');
  const pairs: Array<[string, string]> = [];
  open.forEach((s, i) => {
    if (i < open.length - 1) pairs.push([s.stageCode, open[i + 1].stageCode]);
  });
  const last = open[open.length - 1];
  if (last) won.forEach((w) => pairs.push([last.stageCode, w.stageCode]));
  return pairs.map(([fromStageCode, toStageCode]) => ({ fromStageCode, toStageCode, actionCode: null, requiresComment: false, requiresLostReason: false, popupFieldCodes: [] }));
};

/** Dự tính số transition sau biên dịch (§6.2) — để cảnh báo sớm khi vượt giới hạn 500. */
export const estimateCompiledTransitions = (draft: Pick<PipelineDraft, 'transitionMode' | 'stages' | 'transitions'>): number => {
  const open = draft.stages.filter((s) => !isTerminalCategory(s.category)).length;
  const won = draft.stages.filter((s) => s.category === 'Won').length;
  const lost = draft.stages.filter((s) => s.category === 'Lost').length;
  if (draft.transitionMode !== 'Strict') return open * Math.max(open - 1, 0) + open * won + open * lost;
  const explicit = pruneTransitions(draft.transitions, draft.stages).filter((t) => draft.stages.find((s) => s.stageCode === t.toStageCode)?.category !== 'Lost').length;
  return explicit + open * lost;
};

// ------------------------------------------------------------------ requirement

export const emptyRequirement = (stageCode: string, type: CrmRequirementType, kind: 'Entry' | 'Exit' = 'Entry'): CrmStageRequirementDto => ({
  stageCode,
  kind,
  requirementType: type,
  fieldCode: null,
  checklistTemplateId: null,
  activityType: type === 'RequiredActivity' ? 'PhoneCall' : null,
  activityOutcome: null,
  minCount: type === 'RequiredActivity' ? 1 : null,
  participantRole: type === 'RequiredParticipant' ? 'Parent' : null,
  consentPurposeCode: null,
  isBlocking: true,
  message: null,
  displayOrder: 0,
});

/** Chỉ giữ tham số đúng loại (tránh gửi rác khi người dùng đổi loại trong wizard). */
export const sanitizeRequirement = (r: CrmStageRequirementDto): CrmStageRequirementDto => {
  const base = { ...emptyRequirement(r.stageCode, r.requirementType as CrmRequirementType, r.kind === 'Exit' ? 'Exit' : 'Entry'), isBlocking: r.isBlocking, displayOrder: r.displayOrder };
  const message = r.message?.trim() ? r.message.trim() : null;
  switch (r.requirementType) {
    case 'RequiredField':
      return { ...base, message, fieldCode: r.fieldCode?.trim() || null };
    case 'Checklist':
      return { ...base, message, checklistTemplateId: r.checklistTemplateId?.trim() || null };
    case 'RequiredActivity':
      return { ...base, message, activityType: r.activityType || null, activityOutcome: r.activityOutcome || null, minCount: r.minCount ?? 1 };
    case 'RequiredParticipant':
      return { ...base, message, participantRole: r.participantRole || null };
    case 'ConsentGranted':
      return { ...base, message, consentPurposeCode: r.consentPurposeCode?.trim().toUpperCase() || null };
    default:
      return { ...base, message };
  }
};

/** Lỗi tham số của một requirement (null = hợp lệ). */
export const requirementParamError = (r: CrmStageRequirementDto): string | null => {
  switch (r.requirementType) {
    case 'RequiredField':
      return r.fieldCode?.trim() ? null : 'Chọn hoặc nhập mã trường';
    case 'Checklist':
      if (!r.checklistTemplateId?.trim()) return 'Chọn mẫu checklist đã xuất bản';
      return isGuid(r.checklistTemplateId) ? null : 'Mã mẫu checklist phải là GUID hợp lệ';
    case 'RequiredActivity':
      if (!r.activityType) return 'Chọn loại hoạt động';
      return r.minCount != null && r.minCount >= 1 && r.minCount <= 99 ? null : 'Số lần tối thiểu từ 1 đến 99';
    case 'RequiredParticipant':
      return r.participantRole ? null : 'Chọn vai trò';
    case 'ConsentGranted':
      return r.consentPurposeCode?.trim() ? null : 'Nhập mã mục đích đồng ý';
    case 'IntakeOpen':
      return null;
    default:
      return 'Loại điều kiện không hỗ trợ';
  }
};

/** Mô tả ngắn tiếng Việt cho một requirement (danh sách điều kiện, diff). */
export const describeRequirement = (r: CrmStageRequirementDto): string => {
  switch (r.requirementType) {
    case 'RequiredField':
      return `Trường ${r.fieldCode || '?'} phải có giá trị`;
    case 'Checklist':
      return `Hoàn tất checklist ${r.checklistTemplateId ? r.checklistTemplateId.slice(0, 8) + '…' : '?'}`;
    case 'RequiredActivity': {
      const ch = CHANNEL_LABELS[r.activityType as keyof typeof CHANNEL_LABELS] ?? r.activityType ?? '?';
      return `≥ ${r.minCount ?? 1} lần ${ch.toLowerCase()}${r.activityOutcome ? ` (${r.activityOutcome})` : ''}`;
    }
    case 'RequiredParticipant':
      return `Có ${(PARTICIPANT_ROLE_LABELS[r.participantRole as CrmParticipantRole] ?? r.participantRole ?? '?').toLowerCase()} kèm số điện thoại`;
    case 'IntakeOpen':
      return 'Đã chọn kỳ nhập học đang mở';
    case 'ConsentGranted':
      return `Đã đồng ý mục đích ${r.consentPurposeCode || '?'}`;
    default:
      return r.requirementType;
  }
};

/** Thêm / thay requirement của stage; đánh lại DisplayOrder theo (stage, kind). */
export const upsertRequirement = (
  requirements: CrmStageRequirementDto[],
  req: CrmStageRequirementDto,
  index?: number | null
): CrmStageRequirementDto[] => {
  const clean = sanitizeRequirement(req);
  const next = index != null && index >= 0 && index < requirements.length ? requirements.map((r, i) => (i === index ? clean : r)) : [...requirements, clean];
  return renumberRequirements(next);
};

export const removeRequirementAt = (requirements: CrmStageRequirementDto[], index: number) =>
  renumberRequirements(requirements.filter((_, i) => i !== index));

export const renumberRequirements = (requirements: CrmStageRequirementDto[]): CrmStageRequirementDto[] => {
  const counters = new Map<string, number>();
  return requirements.map((r) => {
    const key = `${r.stageCode}|${r.kind}`;
    const n = (counters.get(key) ?? 0) + 1;
    counters.set(key, n);
    return r.displayOrder === n ? r : { ...r, displayOrder: n };
  });
};

export const countStageRequirements = (requirements: CrmStageRequirementDto[], stageCode: string) =>
  requirements.filter((r) => r.stageCode === stageCode).length;

// ------------------------------------------------------------------ key fields

/** Thêm key field: bỏ trống/trùng (không phân biệt hoa thường), tối đa 5. */
export const addKeyField = (current: string[], raw: string): string[] => {
  const v = raw.trim();
  if (!v || current.length >= CRM_PIPELINE_LIMITS.maxKeyFields) return current;
  if (current.some((c) => c.toLowerCase() === v.toLowerCase())) return current;
  return [...current, v];
};

// ------------------------------------------------------------------ kiểm tra nhanh phía client

export interface PipelineIssue extends CrmPipelineValidationIssueDto {
  severity: 'error' | 'warning';
}

/**
 * Kiểm tra nhanh cấu trúc (một phần BR-CRM-018..021) để đánh dấu lỗi ngay khi sửa.
 * Không thay thế "Kiểm tra" phía server.
 */
export const quickCheckPipeline = (draft: PipelineDraft): PipelineIssue[] => {
  const issues: PipelineIssue[] = [];
  const err = (code: string, message: string, stageCode?: string | null) => issues.push({ code, message, stageCode: stageCode ?? null, severity: 'error' });
  const warn = (code: string, message: string, stageCode?: string | null) => issues.push({ code, message, stageCode: stageCode ?? null, severity: 'warning' });
  const { stages, requirements } = draft;

  if (stages.length === 0) err('NO_STAGES', 'Pipeline chưa có giai đoạn nào');
  if (stages.length > CRM_PIPELINE_LIMITS.maxStages) err('TOO_MANY_STAGES', `Tối đa ${CRM_PIPELINE_LIMITS.maxStages} giai đoạn`);

  const open = stages.filter((s) => !isTerminalCategory(s.category));
  if (stages.length > 0 && open.length === 0) err('NO_OPEN_STAGE', 'Phải có ít nhất 1 giai đoạn đang mở');
  if (stages.length > 0 && !stages.some((s) => s.category === 'Won')) err('NO_WON_STAGE', 'Pipeline phải có ít nhất 1 stage Thành công');
  if (stages.length > 0 && !stages.some((s) => s.category === 'Lost')) err('NO_LOST_STAGE', 'Pipeline phải có ít nhất 1 stage Thất bại');

  const initials = stages.filter((s) => s.isInitial);
  if (stages.length > 0 && initials.length === 0) err('NO_INITIAL_STAGE', 'Chọn một giai đoạn khởi đầu');
  if (initials.length > 1) initials.slice(1).forEach((s) => err('MULTIPLE_INITIAL', 'Chỉ được một giai đoạn khởi đầu', s.stageCode));
  initials.filter((s) => isTerminalCategory(s.category)).forEach((s) => err('TERMINAL_INITIAL', 'Giai đoạn kết thúc không thể là khởi đầu', s.stageCode));

  const seen = new Set<string>();
  stages.forEach((s) => {
    const code = s.stageCode;
    if (!CODE_PATTERN.test(code)) err('INVALID_STAGE_CODE', 'Mã chỉ gồm A-Z, 0-9, _ (2–40 ký tự, bắt đầu bằng chữ)', code);
    if (seen.has(code)) err('DUPLICATE_STAGE_CODE', `Trùng mã giai đoạn ${code}`, code);
    seen.add(code);
    if (!s.name?.trim()) err('STAGE_NAME_REQUIRED', 'Nhập tên giai đoạn', code);
    if (s.defaultProbability < 0 || s.defaultProbability > 100) err('INVALID_PROBABILITY', 'Xác suất từ 0 đến 100', code);
    if (s.category === 'Won' && s.defaultProbability !== 100) err('WON_PROBABILITY', 'Stage Thành công phải có xác suất 100%', code);
    if (s.category === 'Lost' && s.defaultProbability !== 0) err('LOST_PROBABILITY', 'Stage Thất bại phải có xác suất 0%', code);
    if ((s.guidanceMarkdown?.length ?? 0) > CRM_PIPELINE_LIMITS.maxGuidanceLength)
      err('GUIDANCE_TOO_LONG', `Hướng dẫn tối đa ${CRM_PIPELINE_LIMITS.maxGuidanceLength} ký tự`, code);
    if ((s.keyFieldCodes?.length ?? 0) > CRM_PIPELINE_LIMITS.maxKeyFields) err('TOO_MANY_KEY_FIELDS', `Tối đa ${CRM_PIPELINE_LIMITS.maxKeyFields} trường chính`, code);
    if (s.rottingDays != null && (s.rottingDays < 1 || s.rottingDays > 365)) err('INVALID_ROTTING_DAYS', 'Số ngày "ôi" từ 1 đến 365', code);

    const reqs = requirements.filter((r) => r.stageCode === code);
    if (reqs.length > CRM_PIPELINE_LIMITS.maxRequirementsPerStage)
      err('TOO_MANY_REQUIREMENTS', `Tối đa ${CRM_PIPELINE_LIMITS.maxRequirementsPerStage} điều kiện mỗi giai đoạn`, code);
    reqs.forEach((r) => {
      const pe = requirementParamError(r);
      if (pe) err('INVALID_REQUIREMENT', `${REQUIREMENT_TYPE_META[r.requirementType as CrmRequirementType]?.label ?? r.requirementType}: ${pe}`, code);
    });
    if (isTerminalCategory(s.category) && reqs.some((r) => r.kind === 'Exit')) warn('EXIT_ON_TERMINAL', 'Điều kiện "Rời giai đoạn" trên stage kết thúc sẽ không bao giờ được đánh giá', code);
    if (s.category === 'Lost' && reqs.length > 0) warn('REQUIREMENT_ON_LOST', 'Chuyển sang Thất bại không đánh giá điều kiện vào', code);
  });

  requirements
    .filter((r) => !stages.some((s) => s.stageCode === r.stageCode))
    .forEach((r) => err('ORPHAN_REQUIREMENT', `Điều kiện tham chiếu giai đoạn không tồn tại (${r.stageCode})`));

  if (draft.transitionMode === 'Strict' && open.length > 0) {
    const tx = pruneTransitions(draft.transitions, stages);
    open.forEach((s) => {
      const outgoing = tx.filter((t) => t.fromStageCode === s.stageCode);
      if (outgoing.length === 0) warn('NO_OUTGOING', 'Chế độ Chặt chẽ: giai đoạn chỉ có thể chuyển sang Thất bại', s.stageCode);
    });
    // Khả năng tới được từ stage khởi đầu.
    const start = initials[0]?.stageCode;
    if (start) {
      const reach = new Set([start]);
      const queue = [start];
      while (queue.length) {
        const cur = queue.shift() as string;
        tx.filter((t) => t.fromStageCode === cur).forEach((t) => {
          if (!reach.has(t.toStageCode)) {
            reach.add(t.toStageCode);
            queue.push(t.toStageCode);
          }
        });
      }
      stages
        .filter((s) => s.category !== 'Lost' && !reach.has(s.stageCode))
        .forEach((s) => warn('UNREACHABLE_STAGE', 'Không có đường chuyển nào tới giai đoạn này từ giai đoạn khởi đầu', s.stageCode));
    }
  }

  if (estimateCompiledTransitions(draft) > CRM_PIPELINE_LIMITS.maxCompiledTransitions)
    err('TOO_MANY_TRANSITIONS', `Số chuyển giai đoạn sau biên dịch vượt ${CRM_PIPELINE_LIMITS.maxCompiledTransitions}`);

  return issues;
};

// ------------------------------------------------------------------ payload & dirty

export const buildSaveRequest = (draft: PipelineDraft, rowVersion?: string | null): SaveCrmPipelineVersionRequest => {
  const stages = normalizeStageOrder(draft.stages).map((s) => ({
    ...s,
    name: s.name.trim(),
    nameEn: s.nameEn?.trim() || null,
    guidanceMarkdown: s.guidanceMarkdown?.trim() ? s.guidanceMarkdown : null,
    keyFieldCodes: s.keyFieldCodes ?? [],
    defaultProbability: s.category === 'Won' ? 100 : s.category === 'Lost' ? 0 : clampProbability(s.defaultProbability),
    rottingDays: s.rottingDays && s.rottingDays > 0 ? Math.round(s.rottingDays) : null,
  }));
  return {
    transitionMode: draft.transitionMode === 'Strict' ? 'Strict' : 'Free',
    formVersionId: draft.formVersionId ?? null,
    changeNote: draft.changeNote?.trim() || null,
    stages,
    requirements: renumberRequirements(draft.requirements.map(sanitizeRequirement)),
    // Free: không gửi ma trận (server tự sinh mọi cặp); Strict: chỉ cặp hợp lệ.
    transitions: draft.transitionMode === 'Strict' ? pruneTransitions(draft.transitions, stages) : [],
    rowVersion: rowVersion ?? null,
  };
};

/** So sánh nội dung (bỏ rowVersion) để biết có thay đổi chưa lưu. */
export const isDraftDirty = (current: PipelineDraft | null, baseline: PipelineDraft | null): boolean => {
  if (!current || !baseline) return false;
  return JSON.stringify(buildSaveRequest(current)) !== JSON.stringify(buildSaveRequest(baseline));
};

// ------------------------------------------------------------------ lỗi & điều hướng

/** CRM_PIPELINE_INVALID: error.details[] = { field: stageCode | '', message } → danh sách lỗi theo stage. */
export const issuesFromApiError = (err: unknown): PipelineIssue[] => {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; details?: Array<{ field?: string; message?: string }> };
  if (e.code !== 'CRM_PIPELINE_INVALID' && e.code !== 'VALIDATION_ERROR') return [];
  return (e.details ?? [])
    .filter((d) => d?.message)
    .map((d) => ({ code: e.code as string, message: d.message as string, stageCode: d.field?.trim() ? d.field.trim() : null, severity: 'error' as const }));
};

/** Thông điệp tiếng Việt cho lỗi đặc thù pipeline (bổ sung crmErrorMessage). */
export const pipelineErrorMessage = (err: unknown): string | null => {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; message?: string };
  switch (e.code) {
    case 'CRM_PIPELINE_INVALID':
      return 'Cấu hình pipeline chưa hợp lệ — xem danh sách lỗi theo giai đoạn.';
    case 'CRM_PIPELINE_DRAFT_EXISTS':
      return 'Pipeline đã có bản nháp hoặc bản chờ xuất bản — mở bản đó để tiếp tục.';
    case 'DUPLICATE_CODE':
      return e.message || 'Mã pipeline đã tồn tại.';
    case 'UNAUTHORIZED_SCOPE':
      return e.message || 'Đơn vị kinh doanh này nằm ngoài phạm vi quyền của bạn.';
    default:
      return null;
  }
};

/** Bản cần mở khi bấm một dòng pipeline: bản nháp/chờ duyệt đang mở → bản đang chạy → bản mới nhất. */
export const pipelineTargetVersionId = (p: Pick<CrmPipelineDto, 'openDraftVersionId' | 'currentPublishedVersionId' | 'versions'>): string | null => {
  if (p.openDraftVersionId) return p.openDraftVersionId;
  if (p.currentPublishedVersionId) return p.currentPublishedVersionId;
  const latest = [...(p.versions ?? [])].sort((a, b) => b.versionNo - a.versionNo)[0];
  return latest?.id ?? null;
};

/** Nhóm dòng diff theo khu vực, thứ tự cố định Setting → Stage → Requirement → Transition. */
export const groupDiffLines = (lines: CrmPipelineDiffLineDto[]): Array<{ area: string; label: string; lines: CrmPipelineDiffLineDto[] }> => {
  const order = ['Setting', 'Stage', 'Requirement', 'Transition'];
  const groups = new Map<string, CrmPipelineDiffLineDto[]>();
  lines.forEach((l) => {
    const list = groups.get(l.area) ?? [];
    list.push(l);
    groups.set(l.area, list);
  });
  return [...groups.entries()]
    .sort(([a], [b]) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)))
    .map(([area, ls]) => ({ area, label: DIFF_AREA_LABELS[area] ?? area, lines: ls }));
};
