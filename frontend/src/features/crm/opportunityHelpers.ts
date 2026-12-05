/**
 * CRM Phase A — Sprint A3: helper thuần cho record cơ hội (SCR-CRM-09), Stage Popup (SCR-CRM-09P),
 * mẫu checklist (SCR-CRM-12) và Simulator. Không phụ thuộc React — kiểm thử bằng vitest
 * (__tests__/opportunityHelpers.test.ts). Backend (StageGateEvaluator) luôn đánh giá lại khi chuyển.
 */
import type { StatusMeta } from './crmHelpers';
import { crmErrorMessage } from './crmHelpers';
import { REQUIREMENT_TYPES } from './pipelineHelpers';
import type {
  CrmChecklistItemStatus,
  CrmChecklistTemplateItemDto,
  CrmFieldValueMap,
  CrmGateFieldInputType,
  CrmGateRequirementResultDto,
  CrmOpportunityChecklistItemDto,
  CrmOpportunityDto,
  CrmOpportunityStageDto,
  CrmStageGatePreviewDto,
  CrmStageTransitionRequest,
  SaveCrmChecklistTemplateRequest,
  UpdateCrmOpportunityRequest,
} from './opportunityTypes';

// ------------------------------------------------------------------ hằng số & nhãn

/** Lý do vượt điều kiện tối thiểu (BR-CRM-027). */
export const OVERRIDE_MIN_LENGTH = 20;

/** Trường tĩnh sửa được trực tiếp trên Path bar / UpdateCrmOpportunityRequest. */
export const OPPORTUNITY_STATIC_FIELDS = ['EstimatedValue', 'ExpectedClosingDate', 'IntakeId', 'OwningBranchId', 'BrandCode'] as const;
export type OpportunityStaticField = (typeof OPPORTUNITY_STATIC_FIELDS)[number];

export const isStaticField = (code?: string | null): code is OpportunityStaticField =>
  Boolean(code && (OPPORTUNITY_STATIC_FIELDS as readonly string[]).includes(code));

export const FIELD_LABELS: Record<string, string> = {
  EstimatedValue: 'Giá trị dự kiến',
  ExpectedClosingDate: 'Ngày dự kiến chốt',
  IntakeId: 'Kỳ nhập học',
  ProgramId: 'Chương trình',
  OwningBranchId: 'Cơ sở phụ trách',
  BrandCode: 'Thương hiệu',
  FullName: 'Họ tên',
  DateOfBirth: 'Ngày sinh',
  PhoneE164: 'Số điện thoại',
  Email: 'Email',
};

export const fieldLabel = (code?: string | null): string => (code ? FIELD_LABELS[code] ?? code : '—');

const STATIC_INPUT_TYPES: Record<string, CrmGateFieldInputType> = {
  EstimatedValue: 'Number',
  ExpectedClosingDate: 'Date',
  DateOfBirth: 'Date',
  IntakeId: 'Intake',
  OwningBranchId: 'Branch',
};

const INPUT_TYPES: readonly string[] = ['Number', 'Date', 'Text', 'Intake', 'Branch'];

/** Kiểu ô nhập: ưu tiên gợi ý của server (fieldInputType), rồi theo mã trường tĩnh, mặc định Text. */
export const inferFieldInputType = (code?: string | null, hint?: string | null): CrmGateFieldInputType => {
  if (hint && INPUT_TYPES.includes(hint)) return hint as CrmGateFieldInputType;
  return (code && STATIC_INPUT_TYPES[code]) || 'Text';
};

export const GATE_STATUS_META: Record<string, StatusMeta> = {
  Pass: { label: 'Đạt', tone: 'success' },
  Fail: { label: 'Chưa đạt', tone: 'danger' },
  Skipped: { label: 'Chưa đánh giá — A5', tone: 'neutral' },
};

export const CHECKLIST_STATUS_META: Record<string, StatusMeta> = {
  Pending: { label: 'Chưa xong', tone: 'warning' },
  Done: { label: 'Đã xong', tone: 'success' },
  Waived: { label: 'Được miễn', tone: 'purple' },
};

export const getChecklistStatusMeta = (s?: string | null): StatusMeta => (s && CHECKLIST_STATUS_META[s]) || { label: s || '—', tone: 'neutral' };

export const CHECKLIST_TEMPLATE_STATUS_META: Record<string, StatusMeta> = {
  Draft: { label: 'Nháp', tone: 'neutral' },
  Published: { label: 'Đã xuất bản', tone: 'success' },
  Retired: { label: 'Ngừng dùng', tone: 'danger' },
};

export const getChecklistTemplateStatusMeta = (s?: string | null): StatusMeta =>
  (s && CHECKLIST_TEMPLATE_STATUS_META[s]) || { label: s || '—', tone: 'neutral' };

export const EVIDENCE_TYPE_LABELS: Record<string, string> = {
  Manual: 'Xác nhận tay',
  Document: 'Tài liệu',
  Field: 'Trường dữ liệu',
};

export const OPPORTUNITY_HISTORY_LABELS: Record<string, string> = {
  CREATE: 'Tạo cơ hội',
  CONVERT: 'Chuyển từ lead',
  Submit: 'Tạo cơ hội',
  MOVE_STAGE: 'Chuyển giai đoạn',
  WIN: 'Thành công',
  MARK_WON: 'Thành công',
  LOSE: 'Thất bại',
  MARK_LOST: 'Thất bại',
  REOPEN: 'Mở lại',
};

/** Nhãn lịch sử: mã action biên dịch từ pipeline có dạng MOVE_/WIN_/LOSE_{STAGE} (CrmPipelineCompiler.DefaultActionCode). */
export const opportunityHistoryLabel = (action: string): string => {
  const known = OPPORTUNITY_HISTORY_LABELS[action];
  if (known) return known;
  if (action.startsWith('WIN_')) return 'Thành công';
  if (action.startsWith('LOSE_')) return 'Thất bại';
  if (action.startsWith('MOVE_')) return 'Chuyển giai đoạn';
  return action;
};

// ------------------------------------------------------------------ stage

const CATEGORY_GROUP: Record<string, number> = { Open: 0, OnHold: 0, Won: 1, Lost: 2 };

/** Path bar: stage mở theo DisplayOrder, rồi Thành công, Thất bại ở cuối. */
export const orderPathStages = <T extends Pick<CrmOpportunityStageDto, 'category' | 'displayOrder' | 'stageCode'>>(stages: T[]): T[] =>
  [...stages].sort(
    (a, b) => (CATEGORY_GROUP[a.category] ?? 0) - (CATEGORY_GROUP[b.category] ?? 0) || a.displayOrder - b.displayOrder || a.stageCode.localeCompare(b.stageCode)
  );

export const currentStageOf = (opp: Pick<CrmOpportunityDto, 'stages' | 'stageCode'>): CrmOpportunityStageDto | null =>
  opp.stages.find((s) => s.stageCode === opp.stageCode) ?? opp.stages.find((s) => s.isCurrent) ?? null;

export const isClosedCategory = (c?: string | null) => c === 'Won' || c === 'Lost';

// ------------------------------------------------------------------ requirement & checklist

export type ChecklistDraftStatus = Extract<CrmChecklistItemStatus, 'Pending' | 'Done' | 'Waived'>;

/** Thay đổi checklist đang soạn trong popup — khóa `templateId::itemCode`. */
export type ChecklistDrafts = Record<string, { status: ChecklistDraftStatus; waiveReason?: string }>;

export const checklistKey = (templateId: string, itemCode: string) => `${templateId}::${itemCode}`;

const sameId = (a?: string | null, b?: string | null) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

export const checklistItemsOf = (checklist: CrmOpportunityChecklistItemDto[], templateId?: string | null) =>
  checklist.filter((i) => sameId(i.templateId, templateId));

/** Mục chưa xong của một mẫu (bắt buộc trước) — hiển thị trong popup. */
export const pendingChecklistItems = (checklist: CrmOpportunityChecklistItemDto[], templateId?: string | null) =>
  checklistItemsOf(checklist, templateId)
    .filter((i) => i.status === 'Pending')
    .sort((a, b) => Number(b.isMandatory) - Number(a.isMandatory));

const effectiveItemStatus = (item: CrmOpportunityChecklistItemDto, drafts: ChecklistDrafts): string => {
  const d = drafts[checklistKey(item.templateId, item.itemCode)];
  if (!d) return item.status;
  if (d.status === 'Waived' && !(item.allowWaive && d.waiveReason?.trim())) return item.status;
  return d.status;
};

/** Mẫu checklist đạt khi mọi mục bắt buộc Done/Waived (tính cả thay đổi đang soạn). Không có mục nào → không tự kết luận. */
export const isChecklistSatisfied = (checklist: CrmOpportunityChecklistItemDto[], templateId: string | null | undefined, drafts: ChecklistDrafts = {}): boolean => {
  const items = checklistItemsOf(checklist, templateId);
  if (items.length === 0) return false;
  return items.filter((i) => i.isMandatory).every((i) => effectiveItemStatus(i, drafts) !== 'Pending');
};

export interface EffectiveRequirement extends CrmGateRequirementResultDto {
  /** Trạng thái sau khi tính thay đổi checklist đang soạn (server chưa biết). */
  effectiveStatus: string;
  /** true = Fail ở server nhưng sẽ đạt nhờ checklist đã tick trong popup. */
  resolvedLocally: boolean;
}

export const resolveRequirements = (
  requirements: CrmGateRequirementResultDto[],
  checklist: CrmOpportunityChecklistItemDto[] = [],
  drafts: ChecklistDrafts = {}
): EffectiveRequirement[] =>
  requirements.map((r) => {
    if (r.status === 'Fail' && r.requirementType === 'Checklist' && isChecklistSatisfied(checklist, r.checklistTemplateId, drafts)) {
      return { ...r, effectiveStatus: 'Pass', resolvedLocally: true };
    }
    return { ...r, effectiveStatus: r.status, resolvedLocally: false };
  });

export type RequirementGroupKey = 'blocking' | 'warning' | 'pass' | 'skipped';

export interface RequirementGroup {
  key: RequirementGroupKey;
  label: string;
  items: EffectiveRequirement[];
}

const GROUP_LABELS: Record<RequirementGroupKey, string> = {
  blocking: 'Chưa đạt — chặn chuyển',
  warning: 'Cảnh báo — vẫn cho chuyển',
  pass: 'Đã đạt',
  skipped: 'Chưa đánh giá (Sprint A5)',
};

const groupKeyOf = (r: EffectiveRequirement): RequirementGroupKey => {
  if (r.effectiveStatus === 'Skipped') return 'skipped';
  if (r.effectiveStatus === 'Pass') return 'pass';
  return r.isBlocking ? 'blocking' : 'warning';
};

const typeRank = (t: string) => {
  const i = REQUIREMENT_TYPES.indexOf(t as (typeof REQUIREMENT_TYPES)[number]);
  return i < 0 ? 99 : i;
};

/**
 * Nhóm kết quả gate theo thứ tự Chặn → Cảnh báo → Đạt → Chưa đánh giá; trong nhóm sắp theo loại
 * requirement (Bắt buộc trường, Checklist, Hoạt động, …), Exit trước Entry. Bỏ nhóm rỗng.
 */
export const groupRequirementResults = (items: EffectiveRequirement[]): RequirementGroup[] => {
  const order: RequirementGroupKey[] = ['blocking', 'warning', 'pass', 'skipped'];
  return order
    .map((key) => ({
      key,
      label: GROUP_LABELS[key],
      items: items
        .map((r, i) => ({ r, i }))
        .filter(({ r }) => groupKeyOf(r) === key)
        .sort((a, b) => typeRank(a.r.requirementType) - typeRank(b.r.requirementType) || (a.r.kind === b.r.kind ? 0 : a.r.kind === 'Exit' ? -1 : 1) || a.i - b.i)
        .map(({ r }) => r),
    }))
    .filter((g) => g.items.length > 0);
};

export const hasBlockingFailures = (preview: Pick<CrmStageGatePreviewDto, 'requirements'>): boolean =>
  (preview.requirements ?? []).some((r) => r.isBlocking && r.status === 'Fail');

// ------------------------------------------------------------------ quyết định khi bấm stage

export type StageClickDecision = 'not-allowed' | 'forbidden' | 'direct' | 'popup';

/**
 * Sau preview: không cho chuyển (Strict) → `not-allowed`; thiếu quyền → `forbidden`;
 * không có điều kiện chặn chưa đạt, không cần ghi chú / lý do / trường popup → `direct` (xác nhận nhỏ);
 * còn lại → mở Stage Popup.
 */
export const decideStageClick = (preview: CrmStageGatePreviewDto): StageClickDecision => {
  if (!preview.isTransitionAllowed) return 'not-allowed';
  if (!preview.canMove) return 'forbidden';
  const needsInput =
    preview.requiresComment || preview.requiresLostReason || preview.toCategory === 'Lost' || (preview.popupFieldCodes ?? []).length > 0;
  return !needsInput && !hasBlockingFailures(preview) ? 'direct' : 'popup';
};

// ------------------------------------------------------------------ popup: giá trị & sẵn sàng

/** Chuyển chuỗi nhập trong popup sang giá trị JSON theo kiểu; rỗng → undefined (không gửi). */
export const coerceFieldValue = (raw: string | null | undefined, type: CrmGateFieldInputType): string | number | undefined => {
  const t = (raw ?? '').trim();
  if (!t) return undefined;
  switch (type) {
    case 'Number': {
      const normalized = /^-?\d+,\d+$/.test(t) ? t.replace(',', '.') : t.replace(/\s/g, '');
      const n = Number(normalized);
      return Number.isFinite(n) ? n : t;
    }
    case 'Date':
      return t.slice(0, 10);
    default:
      return t;
  }
};

/** Dựng map fieldValues gửi server: bỏ ô trống, ép kiểu theo inputType của từng trường. */
export const buildFieldValues = (raw: Record<string, string>, types: Record<string, CrmGateFieldInputType | string | null | undefined>): CrmFieldValueMap => {
  const out: CrmFieldValueMap = {};
  Object.entries(raw).forEach(([code, value]) => {
    const v = coerceFieldValue(value, inferFieldInputType(code, types[code] ?? null));
    if (v !== undefined) out[code] = v;
  });
  return out;
};

export interface PopupInputState {
  checklistDrafts: ChecklistDrafts;
  lostReasonId: string;
  comment: string;
  overrideEnabled: boolean;
  overrideReason: string;
}

export interface PopupReadiness {
  effective: EffectiveRequirement[];
  remainingBlocking: EffectiveRequirement[];
  needsLostReason: boolean;
  needsComment: boolean;
  /** Vượt điều kiện sẽ được gửi kèm (còn điều kiện chặn + đã bật + có quyền). */
  useOverride: boolean;
  errors: { lostReason?: string; comment?: string; override?: string; waive: string[] };
  canSubmit: boolean;
  /** Lý do nút Xác nhận bị khóa (tooltip / dòng nhắc). */
  blockedReason: string | null;
  /** Được hiện tuỳ chọn "Chuyển dù chưa đủ điều kiện": có quyền + không còn điều kiện PartyRealization (không vượt được). */
  overrideAllowed: boolean;
  /** Điều kiện "Tạo hồ sơ khách hàng" (PartyRealization) còn chặn — chỉ xử lý bằng hộp thoại Tạo hồ sơ khách hàng. */
  partyRealizationBlocking: EffectiveRequirement[];
}

/** Điều kiện hệ thống A5 (BR-CRM-032): luôn chặn, KHÔNG được vượt. */
export const PARTY_REALIZATION_REQUIREMENT = 'PartyRealization';
export const isPartyRealizationRequirement = (r: Pick<CrmGateRequirementResultDto, 'requirementType'>) => r.requirementType === PARTY_REALIZATION_REQUIREMENT;

export const computePopupReadiness = (
  preview: CrmStageGatePreviewDto,
  checklist: CrmOpportunityChecklistItemDto[],
  state: PopupInputState
): PopupReadiness => {
  const isLost = preview.toCategory === 'Lost';
  const needsLostReason = preview.requiresLostReason || isLost;
  const needsComment = preview.requiresComment || isLost;
  const effective = resolveRequirements(preview.requirements ?? [], checklist, state.checklistDrafts);
  const remainingBlocking = effective.filter((r) => r.isBlocking && r.effectiveStatus === 'Fail');

  const waive = Object.entries(state.checklistDrafts)
    .filter(([, d]) => d.status === 'Waived' && !d.waiveReason?.trim())
    .map(([k]) => k);
  const errors: PopupReadiness['errors'] = { waive };
  if (needsLostReason && !state.lostReasonId) errors.lostReason = 'Chọn lý do thất bại';
  if (needsComment && !state.comment.trim()) errors.comment = 'Nhập ghi chú cho bước chuyển này';

  const partyRealizationBlocking = remainingBlocking.filter(isPartyRealizationRequirement);
  const overrideAllowed = preview.canOverride && partyRealizationBlocking.length === 0;
  const useOverride = remainingBlocking.length > 0 && state.overrideEnabled && overrideAllowed;
  if (useOverride && state.overrideReason.trim().length < OVERRIDE_MIN_LENGTH) {
    errors.override = `Lý do vượt điều kiện tối thiểu ${OVERRIDE_MIN_LENGTH} ký tự`;
  }

  let blockedReason: string | null = null;
  if (!preview.isTransitionAllowed) blockedReason = 'Pipeline không cho phép chuyển sang giai đoạn này.';
  else if (!preview.canMove) blockedReason = 'Bạn không có quyền chuyển sang giai đoạn này.';
  else if (partyRealizationBlocking.length > 0) blockedReason = 'Cần tạo hồ sơ khách hàng trước khi chốt — mở "Tạo hồ sơ khách hàng".';
  else if (remainingBlocking.length > 0 && !useOverride)
    blockedReason = `Còn ${remainingBlocking.length} điều kiện chặn chưa đạt${overrideAllowed ? ' — hoàn tất hoặc chọn "Chuyển dù chưa đủ điều kiện"' : ''}.`;
  else if (errors.override) blockedReason = errors.override;
  else if (errors.lostReason) blockedReason = errors.lostReason;
  else if (errors.comment) blockedReason = errors.comment;
  else if (waive.length) blockedReason = 'Nhập lý do cho mục checklist được miễn.';

  return {
    effective,
    remainingBlocking,
    needsLostReason,
    needsComment,
    useOverride,
    errors,
    canSubmit: blockedReason === null,
    blockedReason,
    overrideAllowed,
    partyRealizationBlocking,
  };
};

export interface TransitionPayloadInput {
  toStageCode: string;
  rowVersion?: string | null;
  fieldValues: CrmFieldValueMap;
  checklistDrafts: ChecklistDrafts;
  needsLostReason: boolean;
  lostReasonId?: string | null;
  comment?: string | null;
  /** Chỉ truyền khi readiness.useOverride. */
  overrideReason?: string | null;
}

/** Payload POST stage-transitions: bỏ checklist Pending không đổi, lý do miễn chỉ khi Waived, override chỉ khi có lý do. */
export const buildTransitionRequest = (input: TransitionPayloadInput): CrmStageTransitionRequest => {
  const checklistUpdates = Object.entries(input.checklistDrafts).map(([key, d]) => {
    const sep = key.indexOf('::');
    return {
      templateId: key.slice(0, sep),
      itemCode: key.slice(sep + 2),
      status: d.status,
      waiveReason: d.status === 'Waived' ? d.waiveReason?.trim() || null : null,
    };
  });
  const comment = input.comment?.trim() || null;
  const reason = input.overrideReason?.trim();
  return {
    toStageCode: input.toStageCode,
    rowVersion: input.rowVersion ?? null,
    fieldValues: { ...input.fieldValues },
    checklistUpdates,
    lostReasonId: input.needsLostReason ? input.lostReasonId || null : null,
    comment,
    gateOverride: reason ? { reason } : null,
  };
};

// ------------------------------------------------------------------ lỗi API

export interface GateFailure {
  field: string;
  message: string;
}

/** 422 CRM_STAGE_GATE_FAILED: error.details[] = { field: fieldCode | stageCode, message }. */
export const gateFailuresFromError = (err: unknown): GateFailure[] => {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; details?: Array<{ field?: string; message?: string }> };
  if (e.code !== 'CRM_STAGE_GATE_FAILED') return [];
  return (e.details ?? []).filter((d) => d?.message).map((d) => ({ field: d.field?.trim() ?? '', message: d.message as string }));
};

export const opportunityErrorMessage = (err: unknown, fallback = 'Thao tác không thành công.'): string => {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; message?: string };
  switch (e.code) {
    case 'CRM_STAGE_GATE_FAILED':
      return 'Chưa đủ điều kiện chuyển giai đoạn — xem các mục chưa đạt.';
    case 'INVALID_TRANSITION':
      return e.message || 'Pipeline không cho phép bước chuyển này.';
    case 'CRM_INTAKE_CLOSED':
      return e.message || 'Kỳ nhập học đã đóng — chọn kỳ khác đang mở.';
    case 'CRM_CHECKLIST_WAIVE_NOT_ALLOWED':
      return e.message || 'Mục checklist này không được phép miễn.';
    case 'CRM_PARTY_DECISION_REQUIRED':
      return e.message || 'Cần quyết định hồ sơ khách hàng trước khi chốt — mở "Tạo hồ sơ khách hàng".';
    case 'CRM_LEAD_NOT_QUALIFIED':
      return e.message || 'Chỉ lead ở trạng thái Đủ điều kiện mới chuyển thành cơ hội.';
    default:
      return crmErrorMessage(err, fallback);
  }
};

// ------------------------------------------------------------------ cập nhật cơ hội (Path bar)

/** Giá trị hiện có của trường tĩnh (chuỗi để sửa); trường tùy biến → null (DTO chưa trả giá trị). */
export const staticFieldValue = (opp: CrmOpportunityDto, code: string): string | null => {
  switch (code) {
    case 'EstimatedValue':
      return opp.estimatedValue == null ? null : String(opp.estimatedValue);
    case 'ExpectedClosingDate':
      return opp.expectedClosingDate ? opp.expectedClosingDate.slice(0, 10) : null;
    case 'IntakeId':
      return opp.intakeId ?? null;
    case 'OwningBranchId':
      return opp.owningBranchId ?? null;
    case 'BrandCode':
      return opp.brandCode ?? null;
    default:
      return null;
  }
};

/**
 * PUT cơ hội khi sửa một key field: giữ nguyên các trường tĩnh khác; giữ xác suất tay nếu đang khác
 * mặc định của stage (DTO không báo cờ override); trường không tĩnh → customFields.
 */
export const buildOpportunityUpdate = (opp: CrmOpportunityDto, code: string, rawValue: string | null): UpdateCrmOpportunityRequest => {
  const stage = currentStageOf(opp);
  const req: UpdateCrmOpportunityRequest = {
    intakeId: opp.intakeId ?? null,
    estimatedValue: opp.estimatedValue ?? 0,
    expectedClosingDate: opp.expectedClosingDate ? opp.expectedClosingDate.slice(0, 10) : null,
    owningBranchId: opp.owningBranchId ?? null,
    brandCode: opp.brandCode ?? null,
    probabilityOverride: stage && stage.defaultProbability !== opp.probabilityPercent ? opp.probabilityPercent : null,
    customFields: {},
    rowVersion: opp.rowVersion ?? null,
  };
  const v = (rawValue ?? '').trim();
  switch (code) {
    case 'EstimatedValue': {
      const n = Number(v);
      req.estimatedValue = v && Number.isFinite(n) ? n : 0;
      break;
    }
    case 'ExpectedClosingDate':
      req.expectedClosingDate = v ? v.slice(0, 10) : null;
      break;
    case 'IntakeId':
      req.intakeId = v || null;
      break;
    case 'OwningBranchId':
      req.owningBranchId = v || null;
      break;
    case 'BrandCode':
      req.brandCode = v || null;
      break;
    default: {
      const cv = coerceFieldValue(v, 'Text');
      req.customFields = { [code]: cv === undefined ? null : cv };
    }
  }
  return req;
};

// ------------------------------------------------------------------ checklist trên cơ hội

export interface ChecklistProgress {
  total: number;
  done: number;
  waived: number;
  pending: number;
  mandatoryPending: number;
}

export const checklistProgress = (items: CrmOpportunityChecklistItemDto[]): ChecklistProgress => ({
  total: items.length,
  done: items.filter((i) => i.status === 'Done').length,
  waived: items.filter((i) => i.status === 'Waived').length,
  pending: items.filter((i) => i.status === 'Pending').length,
  mandatoryPending: items.filter((i) => i.status === 'Pending' && i.isMandatory).length,
});

export const groupChecklistByTemplate = (items: CrmOpportunityChecklistItemDto[]) => {
  const map = new Map<string, { templateId: string; templateCode: string; templateName: string; items: CrmOpportunityChecklistItemDto[] }>();
  items.forEach((i) => {
    const g = map.get(i.templateId) ?? { templateId: i.templateId, templateCode: i.templateCode, templateName: i.templateName, items: [] };
    g.items.push(i);
    map.set(i.templateId, g);
  });
  return [...map.values()];
};

// ------------------------------------------------------------------ mẫu checklist (SCR-CRM-12)

export const TEMPLATE_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,49}$/;
export const ITEM_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,49}$/;

export const normalizeTemplateCode = (raw: string, max = 50): string =>
  raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, max);

export const emptyTemplateItem = (items: Pick<CrmChecklistTemplateItemDto, 'itemCode'>[]): CrmChecklistTemplateItemDto => {
  const used = new Set(items.map((i) => i.itemCode));
  let n = items.length + 1;
  while (used.has(`ITEM_${n}`)) n++;
  return { itemCode: `ITEM_${n}`, label: '', evidenceType: 'Manual', documentCode: null, fieldCode: null, isMandatory: true, allowWaive: false, displayOrder: items.length + 1 };
};

export const renumberItems = <T extends { displayOrder: number }>(items: T[]): T[] =>
  items.map((it, i) => (it.displayOrder === i + 1 ? it : { ...it, displayOrder: i + 1 }));

export const moveItem = <T extends { displayOrder: number }>(items: T[], from: number, to: number): T[] => {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return renumberItems(next);
};

export interface TemplateFormValue {
  code: string;
  name: string;
  programId?: string | null;
  items: CrmChecklistTemplateItemDto[];
}

/** Lỗi theo đường dẫn ('code', 'name', 'items', 'items.0.label', …). */
export const validateChecklistTemplate = (v: TemplateFormValue): Record<string, string> => {
  const errors: Record<string, string> = {};
  if (!TEMPLATE_CODE_PATTERN.test(v.code.trim())) errors.code = 'Mã 2–50 ký tự: chữ HOA, số, _; bắt đầu bằng chữ';
  if (!v.name.trim()) errors.name = 'Nhập tên mẫu';
  if (v.items.length === 0) errors.items = 'Thêm ít nhất một mục';
  const seen = new Map<string, number>();
  v.items.forEach((it, i) => {
    const code = it.itemCode.trim();
    if (!ITEM_CODE_PATTERN.test(code)) errors[`items.${i}.itemCode`] = 'Mã mục: chữ HOA, số, _';
    else if (seen.has(code)) errors[`items.${i}.itemCode`] = `Trùng mã với mục ${(seen.get(code) as number) + 1}`;
    seen.set(code, seen.get(code) ?? i);
    if (!it.label.trim()) errors[`items.${i}.label`] = 'Nhập nội dung mục';
    if (it.evidenceType === 'Document' && !it.documentCode?.trim()) errors[`items.${i}.documentCode`] = 'Nhập mã tài liệu';
    if (it.evidenceType === 'Field' && !it.fieldCode?.trim()) errors[`items.${i}.fieldCode`] = 'Nhập mã trường';
  });
  return errors;
};

export const buildChecklistTemplateRequest = (v: TemplateFormValue, rowVersion?: string | null): SaveCrmChecklistTemplateRequest => ({
  code: v.code.trim(),
  name: v.name.trim(),
  programId: v.programId || null,
  rowVersion: rowVersion ?? null,
  items: v.items.map((it, i) => ({
    itemCode: it.itemCode.trim(),
    label: it.label.trim(),
    evidenceType: it.evidenceType,
    documentCode: it.evidenceType === 'Document' ? it.documentCode?.trim() || null : null,
    fieldCode: it.evidenceType === 'Field' ? it.fieldCode?.trim() || null : null,
    isMandatory: it.isMandatory,
    allowWaive: it.allowWaive,
    displayOrder: i + 1,
  })),
});

// ------------------------------------------------------------------ simulator

export interface SampleValueRow {
  key: string;
  value: string;
}

/** Dòng key=value → sampleValues: bỏ khóa trống; "true"/"false" → boolean; số thuần → number; trùng khóa thì dòng sau thắng. */
export const parseSampleValues = (rows: SampleValueRow[]): CrmFieldValueMap => {
  const out: CrmFieldValueMap = {};
  rows.forEach(({ key, value }) => {
    const k = key.trim();
    if (!k) return;
    const v = value.trim();
    if (v === '') out[k] = null;
    else if (/^(true|false)$/i.test(v)) out[k] = v.toLowerCase() === 'true';
    else if (/^-?\d+(\.\d+)?$/.test(v)) out[k] = Number(v);
    else out[k] = v;
  });
  return out;
};

// ------------------------------------------------------------------ định dạng

export const formatMoneyVi = (n?: number | null, fallback = '—'): string =>
  n == null || !Number.isFinite(n) ? fallback : `${Math.round(n).toLocaleString('vi-VN')} đ`;
