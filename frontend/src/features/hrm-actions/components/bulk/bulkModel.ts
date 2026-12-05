/**
 * Mô hình thuần (không React) của drawer "Tạo biến động hàng loạt" 4 bước — HRM_BULK_ACTION_P0_SPEC §1, §2, §5.
 * Tách riêng để kiểm thử: kịch bản & che trường, kiểm tra từng bước, câu tóm tắt, gom cảnh báo, thông điệp lỗi.
 */
import { hrmDate, hrmMoney } from '@/lib/hrmFormat';
import type {
  BulkCompensationFormulaInput,
  BulkHrActionDefaultChanges,
  BulkHrActionPreviewItem,
  BulkHrActionPreviewRequest,
  BulkHrActionRowInput,
  BulkMode,
  BulkNumberingMode,
  DecisionNumberMode,
  HrActionChanges,
  LegalDocumentMode,
} from '../../api';

// ===================================================================================== Kịch bản

export type BulkFieldKey =
  | 'orgUnit'
  | 'position'
  | 'job'
  | 'grade'
  | 'branch'
  | 'manager'
  | 'compensation'
  | 'amendment'
  | 'contract';
export type BulkFieldState = 'required' | 'optional' | 'hidden';

export interface BulkScenario {
  systemAction: string;
  label: string;
  description: string;
  fields: Partial<Record<BulkFieldKey, BulkFieldState>>;
  legalNotes: string[];
}

export const BULK_FIELD_LABELS: Record<BulkFieldKey, string> = {
  orgUnit: 'Đơn vị mới',
  position: 'Chức vụ mới',
  job: 'Chức danh',
  grade: 'Cấp bậc',
  branch: 'Nơi làm việc',
  manager: 'Quản lý trực tiếp',
  compensation: 'Lương',
  amendment: 'Phụ lục HĐ',
  contract: 'Hợp đồng mới',
};

const LEGAL_PENDING = 'Chờ pháp chế xác nhận';
const NOTE_AMENDMENT = `Thay đổi lương, chức danh hoặc nơi làm việc là thay đổi nội dung hợp đồng lao động — nên lập phụ lục hợp đồng (${LEGAL_PENDING}).`;
const NOTE_SALARY_DECREASE = `Giảm lương cần có thỏa thuận bằng văn bản của người lao động (${LEGAL_PENDING}).`;
const NOTE_TRANSFER = `Điều chuyển sang công việc / nơi làm việc khác hợp đồng cần sự đồng ý của người lao động hoặc thuộc trường hợp luật cho phép (${LEGAL_PENDING}).`;

const f = (
  orgUnit: BulkFieldState, position: BulkFieldState, job: BulkFieldState, grade: BulkFieldState, branch: BulkFieldState,
  manager: BulkFieldState, compensation: BulkFieldState, amendment: BulkFieldState, contract: BulkFieldState
): BulkScenario['fields'] => ({ orgUnit, position, job, grade, branch, manager, compensation, amendment, contract });
const R = 'required' as const;
const O = 'optional' as const;
const H = 'hidden' as const;

/**
 * ⚠️ BẢN DỰ PHÒNG (FALLBACK) — chỉ dùng khi `GET /hrm/actions/bulk/scenarios` chưa có (API cũ trả 404).
 * Nguồn chân lý là backend `BulkScenarioCatalog`; bảng này chép nguyên catalog đó (gồm lệch spec:
 * CONFIRM_PROBATION cần hợp đồng mới). Backend vẫn kiểm lại khi preview / commit.
 */
export const FALLBACK_BULK_SCENARIOS: BulkScenario[] = [
  { systemAction: 'TRANSFER', label: 'Điều chuyển đơn vị', description: 'Chuyển nhân sự sang đơn vị và chức vụ mới.', fields: f(R, R, O, O, O, O, O, O, H), legalNotes: [NOTE_TRANSFER, NOTE_AMENDMENT, NOTE_SALARY_DECREASE] },
  { systemAction: 'PROMOTE', label: 'Thăng chức', description: 'Bổ nhiệm lên chức vụ / cấp bậc cao hơn.', fields: f(O, R, O, R, H, O, O, O, H), legalNotes: [NOTE_AMENDMENT] },
  { systemAction: 'DEMOTE', label: 'Giáng chức', description: 'Chuyển xuống chức vụ / cấp bậc thấp hơn.', fields: f(O, R, O, R, H, O, O, O, H), legalNotes: [NOTE_AMENDMENT, NOTE_SALARY_DECREASE] },
  { systemAction: 'APPOINT', label: 'Bổ nhiệm', description: 'Bổ nhiệm vào chức vụ quản lý.', fields: f(O, R, O, O, H, O, O, O, H), legalNotes: [NOTE_AMENDMENT] },
  { systemAction: 'DISMISS_POSITION', label: 'Miễn nhiệm', description: 'Thôi giữ chức vụ quản lý, chuyển sang chức vụ khác trong đơn vị.', fields: f(H, R, O, O, H, O, O, O, H), legalNotes: [NOTE_AMENDMENT, NOTE_SALARY_DECREASE] },
  { systemAction: 'CHANGE_GRADE', label: 'Nâng / xếp lại bậc', description: 'Đổi cấp bậc trong thang bậc của đơn vị.', fields: f(H, H, H, R, H, H, O, O, H), legalNotes: [NOTE_SALARY_DECREASE] },
  { systemAction: 'CHANGE_MANAGER', label: 'Đổi quản lý trực tiếp', description: 'Đổi người quản lý trực tiếp, giữ nguyên chức vụ.', fields: f(H, H, H, H, H, R, H, H, H), legalNotes: [] },
  { systemAction: 'RELOCATE', label: 'Đổi nơi làm việc', description: 'Chuyển nơi làm việc (chi nhánh / văn phòng).', fields: f(H, H, H, H, R, H, H, O, H), legalNotes: [NOTE_AMENDMENT] },
  { systemAction: 'CHANGE_COMPENSATION', label: 'Điều chỉnh lương', description: 'Điều chỉnh lương cơ bản / phụ cấp.', fields: f(H, H, H, H, H, H, R, O, H), legalNotes: [NOTE_AMENDMENT, NOTE_SALARY_DECREASE] },
  { systemAction: 'CONFIRM_PROBATION', label: 'Công nhận hết thử việc', description: 'Chuyển chính thức và ký hợp đồng lao động.', fields: f(H, H, H, H, H, H, O, H, R), legalNotes: [] },
  { systemAction: 'RENEW_CONTRACT', label: 'Ký tiếp hợp đồng', description: 'Ký hợp đồng lao động mới nối tiếp hợp đồng cũ.', fields: f(H, H, H, H, H, H, H, H, R), legalNotes: [] },
];

/** Nhóm thẻ kịch bản (≤ 5 lựa chọn / nhóm — UX-07). Kịch bản lạ từ API rơi vào nhóm cuối. */
export const SCENARIO_GROUPS: { id: string; label: string; actions: string[] }[] = [
  { id: 'position', label: 'Đơn vị & chức vụ', actions: ['TRANSFER', 'PROMOTE', 'APPOINT', 'DEMOTE', 'DISMISS_POSITION'] },
  { id: 'work', label: 'Bậc, quản lý, nơi làm việc', actions: ['CHANGE_GRADE', 'CHANGE_MANAGER', 'RELOCATE'] },
  { id: 'contract', label: 'Lương & hợp đồng', actions: ['CHANGE_COMPENSATION', 'CONFIRM_PROBATION', 'RENEW_CONTRACT'] },
];

export function groupScenarios(scenarios: BulkScenario[]) {
  const known = new Set(SCENARIO_GROUPS.flatMap((g) => g.actions));
  const byAction = new Map(scenarios.map((s) => [s.systemAction, s]));
  const groups = SCENARIO_GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    items: g.actions.map((a) => byAction.get(a)).filter((s): s is BulkScenario => Boolean(s)),
  }));
  const extra = scenarios.filter((s) => !known.has(s.systemAction));
  if (extra.length) groups.push({ id: 'other', label: 'Khác', items: extra });
  return groups.filter((g) => g.items.length > 0);
}

/** Trạng thái trường; loại quyết định cấu hình HĐ mới thì `contract` luôn bắt buộc (giống backend Validate). */
export function fieldState(
  scenario: BulkScenario | undefined,
  key: BulkFieldKey,
  legalDocMode?: LegalDocumentMode
): BulkFieldState {
  if (key === 'contract' && legalDocMode === 'NewContract') return 'required';
  return scenario?.fields[key] ?? 'hidden';
}
export const isFieldVisible = (s: BulkScenario | undefined, k: BulkFieldKey, m?: LegalDocumentMode) => fieldState(s, k, m) !== 'hidden';
export const isFieldRequired = (s: BulkScenario | undefined, k: BulkFieldKey, m?: LegalDocumentMode) => fieldState(s, k, m) === 'required';

// ===================================================================================== Trạng thái form

export interface PersonSeed {
  id: string;
  code: string;
  name: string;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  positionName?: string | null;
  gradeName?: string | null;
  managerName?: string | null;
  baseSalary?: number | null;
}

export interface BulkSharedValues {
  orgUnitId: string;
  orgUnitPositionId: string;
  jobId: string;
  gradeId: string;
  branchId: string;
  managerId: string;
  overQuotaReason: string;
  includeAmendment: boolean;
  contractType: string;
  contractEffectiveTo: string;
  compEnabled: boolean;
  compMode: BulkCompensationFormulaInput['mode'];
  compValue: number;
}

export interface BulkWizardForm {
  systemAction: string;
  decisionTypeId: string;
  effectiveDate: string;
  title: string;
  /** Người dùng đã tự sửa tên đợt → thôi tự gợi ý. */
  titleTouched: boolean;
  numberingMode: BulkNumberingMode;
  collectiveDecisionNumber: string;
  notes: string;
  mode: BulkMode;
  sourceOrgUnitId: string;
  shared: BulkSharedValues;
  rows: BulkHrActionRowInput[];
  /** Tên / mã / vị trí hiện tại của người đã chọn (giữ được khi đổi bộ lọc hoặc mở lại nháp). */
  people: Record<string, PersonSeed>;
}

export const EMPTY_SHARED: BulkSharedValues = {
  orgUnitId: '',
  orgUnitPositionId: '',
  jobId: '',
  gradeId: '',
  branchId: '',
  managerId: '',
  overQuotaReason: '',
  includeAmendment: false,
  contractType: 'FIXED_TERM',
  contractEffectiveTo: '',
  compEnabled: false,
  compMode: 'PercentIncrease',
  compValue: 10,
};

export const MAX_BULK_ROWS = 500;

export interface DecisionTypeContext {
  approvalMode: 'ApplyImmediately' | 'RequiresApproval';
  decisionNumberMode: DecisionNumberMode;
  legalDocMode: LegalDocumentMode;
  allowBackdateDays?: number | null;
}

export interface BuildOptions {
  canCompManage: boolean;
  /** Loại HĐ đang chọn không có thời hạn → bỏ ngày hết hạn. */
  contractHasFixedTerm?: boolean;
}

/** Lương mới theo công thức chung (giống backend): % / cộng trừ / mức cố định. */
export function computeFormulaSalary(
  base: number | null | undefined,
  mode: BulkCompensationFormulaInput['mode'],
  value: number
): number | null {
  if (mode === 'KeepCurrent') return base ?? null;
  if (mode === 'FixedAmount') return Number(value) || 0;
  if (base == null) return null;
  if (mode === 'PercentIncrease') return Math.round(base * (1 + (Number(value) || 0) / 100));
  return Math.max(0, base + (Number(value) || 0));
}

const nz = (v: string) => (v ? v : null);

/** Giá trị chung gửi server — trường `hidden` của kịch bản luôn null (tránh FIELD_NOT_ALLOWED). */
export function buildDefaults(
  form: BulkWizardForm,
  scenario: BulkScenario | undefined,
  dt: DecisionTypeContext | undefined,
  opts: BuildOptions
): BulkHrActionDefaultChanges {
  const s = form.shared;
  const legal = dt?.legalDocMode ?? 'None';
  const vis = (k: BulkFieldKey) => isFieldVisible(scenario, k, legal);
  const compOn = vis('compensation') && opts.canCompManage && (isFieldRequired(scenario, 'compensation') || s.compEnabled);
  return {
    orgUnitId: vis('orgUnit') ? nz(s.orgUnitId) : null,
    orgUnitPositionId: vis('position') ? nz(s.orgUnitPositionId) : null,
    jobId: vis('job') ? nz(s.jobId) : null,
    gradeId: vis('grade') ? nz(s.gradeId) : null,
    branchId: vis('branch') ? nz(s.branchId) : null,
    reportingManagerEmployeeId: vis('manager') ? nz(s.managerId) : null,
    overQuotaReason: vis('position') ? s.overQuotaReason.trim() || null : null,
    includeAmendment: vis('amendment') && (legal === 'Amendment' || (legal === 'Optional' && s.includeAmendment)),
    contract:
      vis('contract') && s.contractType
        ? {
            contractNumber: '',
            contractType: s.contractType,
            signDate: form.effectiveDate,
            effectiveTo: opts.contractHasFixedTerm === false ? null : s.contractEffectiveTo || null,
            isSigned: true,
          }
        : null,
    compensationFormula: compOn && s.compMode !== 'KeepCurrent' ? { mode: s.compMode, value: Number(s.compValue) || 0 } : null,
  };
}

const OVERRIDE_FIELD: Partial<Record<keyof HrActionChanges, BulkFieldKey>> = {
  orgUnitId: 'orgUnit',
  orgUnitPositionId: 'position',
  jobId: 'job',
  gradeId: 'grade',
  branchId: 'branch',
  reportingManagerEmployeeId: 'manager',
  compensation: 'compensation',
  overQuotaReason: 'position',
  includeAmendment: 'amendment',
  amendment: 'amendment',
  contract: 'contract',
};

/** Bỏ ghi đè của trường bị ẩn (vd. đổi kịch bản sau khi đã sửa từng dòng); ghi đè rỗng → null. */
export function maskRowOverrides(
  row: BulkHrActionRowInput,
  scenario: BulkScenario | undefined,
  legalDocMode?: LegalDocumentMode,
  canCompManage = true
): BulkHrActionRowInput {
  if (!row.overrides) return row;
  const next: HrActionChanges = {};
  for (const [k, v] of Object.entries(row.overrides) as [keyof HrActionChanges, unknown][]) {
    if (v === null || v === undefined || v === '') continue;
    const fk = OVERRIDE_FIELD[k];
    if (fk && !isFieldVisible(scenario, fk, legalDocMode)) continue;
    if (k === 'compensation' && !canCompManage) continue;
    (next as Record<string, unknown>)[k] = v;
  }
  return { ...row, overrides: Object.keys(next).length ? next : null };
}

export function buildPreviewRequest(
  form: BulkWizardForm,
  scenario: BulkScenario | undefined,
  dt: DecisionTypeContext | undefined,
  opts: BuildOptions
): BulkHrActionPreviewRequest {
  const numMode = dt?.decisionNumberMode ?? 'Optional';
  const compOn = isFieldVisible(scenario, 'compensation') && opts.canCompManage &&
    (isFieldRequired(scenario, 'compensation') || form.shared.compEnabled);
  return {
    title: form.title.trim() || null,
    mode: form.mode,
    numberingMode: numMode === 'Hidden' ? 'PerAction' : form.numberingMode,
    collectiveDecisionNumber:
      numMode !== 'Hidden' && numMode !== 'Auto' && form.numberingMode === 'Collective'
        ? form.collectiveDecisionNumber.trim() || null
        : null,
    decisionTypeId: form.decisionTypeId,
    effectiveDate: form.effectiveDate,
    notes: form.notes.trim() || null,
    sourceOrgUnitId: form.mode === 'OrgRestructuring' ? form.sourceOrgUnitId || null : null,
    defaults: buildDefaults(form, scenario, dt, opts),
    rows: form.rows.map((r) => maskRowOverrides(r, scenario, dt?.legalDocMode, compOn)),
  };
}

export const suggestTitle = (scenarioLabel: string, effectiveDate: string) =>
  scenarioLabel && effectiveDate ? `${scenarioLabel} – ${hrmDate(effectiveDate)}` : scenarioLabel;

// ===================================================================================== Kiểm tra từng bước

export type StepId = 1 | 2 | 3 | 4;
export type StepErrors = Record<string, string>;

export function validateStep1(form: BulkWizardForm, dt: DecisionTypeContext | undefined): StepErrors {
  const e: StepErrors = {};
  if (!form.systemAction) e.systemAction = 'Chọn loại biến động.';
  if (!form.decisionTypeId) e.decisionTypeId = 'Chọn loại quyết định.';
  if (!form.effectiveDate) e.effectiveDate = 'Nhập ngày hiệu lực.';
  if (
    dt?.decisionNumberMode === 'Required' &&
    form.numberingMode === 'Collective' &&
    !form.collectiveDecisionNumber.trim()
  )
    e.collectiveDecisionNumber = 'Nhập số quyết định tập thể.';
  return e;
}

export function activeRowsOf(form: Pick<BulkWizardForm, 'rows'>) {
  return form.rows.filter((r) => !r.excluded);
}

export function validateStep2(form: BulkWizardForm): StepErrors {
  const n = activeRowsOf(form).length;
  if (n === 0) return { rows: 'Chọn ít nhất 1 người.' };
  if (n > MAX_BULK_ROWS)
    return { rows: `Tối đa ${MAX_BULK_ROWS} người mỗi đợt (đang chọn ${n}). Thu hẹp bộ lọc hoặc chia thành nhiều đợt.` };
  return {};
}

const OVERRIDE_OF: Partial<Record<BulkFieldKey, keyof HrActionChanges>> = {
  orgUnit: 'orgUnitId',
  position: 'orgUnitPositionId',
  job: 'jobId',
  grade: 'gradeId',
  branch: 'branchId',
  manager: 'reportingManagerEmployeeId',
};
const SHARED_OF: Partial<Record<BulkFieldKey, keyof BulkSharedValues>> = {
  orgUnit: 'orgUnitId',
  position: 'orgUnitPositionId',
  job: 'jobId',
  grade: 'gradeId',
  branch: 'branchId',
  manager: 'managerId',
};

/** Số người còn thiếu giá trị (chung lẫn ghi đè) cho trường bắt buộc. */
export function countMissing(form: BulkWizardForm, key: BulkFieldKey): number {
  const sk = SHARED_OF[key];
  const ok = OVERRIDE_OF[key];
  if (!sk || !ok) return 0;
  if (form.shared[sk]) return 0;
  return activeRowsOf(form).filter((r) => !r.overrides?.[ok]).length;
}

export function validateStep3(
  form: BulkWizardForm,
  scenario: BulkScenario | undefined,
  dt: DecisionTypeContext | undefined,
  opts: BuildOptions
): StepErrors {
  const e: StepErrors = {};
  const legal = dt?.legalDocMode;
  (['orgUnit', 'position', 'job', 'grade', 'branch', 'manager'] as BulkFieldKey[]).forEach((k) => {
    if (!isFieldRequired(scenario, k, legal)) return;
    const missing = countMissing(form, k);
    if (missing > 0) {
      const total = activeRowsOf(form).length;
      e[k] =
        missing === total
          ? `Chọn ${BULK_FIELD_LABELS[k].toLowerCase()} chung hoặc cho từng người.`
          : `Còn ${missing}/${total} người chưa có ${BULK_FIELD_LABELS[k].toLowerCase()}.`;
    }
  });
  if (isFieldRequired(scenario, 'compensation')) {
    if (!opts.canCompManage) e.compensation = 'Bạn chưa có quyền điều chỉnh lương (hrm.compensation.manage).';
    else {
      const hasFormula = form.shared.compMode !== 'KeepCurrent';
      const missing = activeRowsOf(form).filter((r) => r.overrides?.compensation?.baseSalary == null).length;
      if (!hasFormula && missing > 0) e.compensation = `Chọn công thức lương chung hoặc nhập lương mới cho ${missing} người.`;
    }
  }
  if (isFieldRequired(scenario, 'contract', legal) && !form.shared.contractType) e.contract = 'Chọn loại hợp đồng mới.';
  return e;
}

/** Bước xa nhất được phép nhảy tới (các bước trước đều hợp lệ). */
export function maxReachableStep(valid: Record<1 | 2 | 3, boolean>): StepId {
  if (!valid[1]) return 1;
  if (!valid[2]) return 2;
  if (!valid[3]) return 3;
  return 4;
}

export function canNavigateTo(target: StepId, current: StepId, valid: Record<1 | 2 | 3, boolean>): boolean {
  if (target <= current) return true;
  return target <= maxReachableStep(valid);
}

// ===================================================================================== Câu tóm tắt (UX-05)

export interface SummarySegment {
  text: string;
  strong?: boolean;
  tone?: 'up' | 'down' | 'danger';
}

export interface SummaryInput {
  systemAction: string;
  scenarioLabel: string;
  count: number;
  /** Tổng dòng không bị loại trừ (khi đã có preview). */
  totalCount?: number;
  /** Số dòng bị chặn (khi đã có preview). */
  blockedCount?: number;
  effectiveDate: string;
  targetOrgUnitName?: string | null;
  targetPositionName?: string | null;
  targetGradeName?: string | null;
  targetManagerName?: string | null;
  targetBranchName?: string | null;
  /** null = không có quyền xem lương / không đổi lương. */
  payrollDelta?: number | null;
  overQuotaCount?: number;
}

interface ActionSummarySpec {
  verb: string;
  noun: string;
  target: SummarySegment[];
}

function describeActionSummary(i: SummaryInput): ActionSummarySpec {
  const t = (text: string): SummarySegment => ({ text });
  const b = (text?: string | null): SummarySegment | null => (text ? { text, strong: true } : null);
  const join = (...parts: (SummarySegment | null)[]) => parts.filter((p): p is SummarySegment => Boolean(p));

  switch (i.systemAction) {
    case 'TRANSFER':
      return {
        verb: 'Điều chuyển ',
        noun: 'điều chuyển',
        target: join(
          i.targetOrgUnitName ? t(' sang ') : null,
          b(i.targetOrgUnitName),
          i.targetPositionName ? t(' · chức vụ ') : null,
          b(i.targetPositionName)
        ),
      };
    case 'PROMOTE':
      return { verb: 'Thăng chức ', noun: 'thăng chức', target: join(i.targetPositionName ? t(' lên ') : null, b(i.targetPositionName)) };
    case 'DEMOTE':
      return { verb: 'Giáng chức ', noun: 'giáng chức', target: join(i.targetPositionName ? t(' xuống ') : null, b(i.targetPositionName)) };
    case 'APPOINT':
      return { verb: 'Bổ nhiệm ', noun: 'bổ nhiệm', target: join(i.targetPositionName ? t(' vào ') : null, b(i.targetPositionName)) };
    case 'DISMISS_POSITION':
      return { verb: 'Miễn nhiệm ', noun: 'miễn nhiệm', target: join(i.targetPositionName ? t(' về ') : null, b(i.targetPositionName)) };
    case 'CHANGE_GRADE':
      return { verb: 'Xếp lại bậc cho ', noun: 'xếp lại bậc', target: join(i.targetGradeName ? t(' lên ') : null, b(i.targetGradeName)) };
    case 'CHANGE_MANAGER':
      return { verb: 'Đổi quản lý trực tiếp của ', noun: 'đổi quản lý trực tiếp', target: join(i.targetManagerName ? t(' sang ') : null, b(i.targetManagerName)) };
    case 'RELOCATE':
      return { verb: 'Đổi nơi làm việc của ', noun: 'đổi nơi làm việc', target: join(i.targetBranchName ? t(' sang ') : null, b(i.targetBranchName)) };
    case 'CHANGE_COMPENSATION':
      return { verb: 'Điều chỉnh lương ', noun: 'điều chỉnh lương', target: [] };
    case 'CONFIRM_PROBATION':
      return { verb: 'Công nhận hết thử việc ', noun: 'công nhận hết thử việc', target: [] };
    case 'RENEW_CONTRACT':
      return { verb: 'Ký tiếp hợp đồng cho ', noun: 'ký tiếp hợp đồng', target: [] };
    default: {
      const lbl = i.scenarioLabel || 'Biến động';
      return { verb: `${lbl} `, noun: lbl.toLowerCase(), target: [] };
    }
  }
}

export function buildSummarySegments(i: SummaryInput): SummarySegment[] {
  const t = (text: string): SummarySegment => ({ text });
  const spec = describeActionSummary(i);
  const blocked = i.blockedCount ?? 0;
  const total = i.totalCount ?? i.count + blocked;
  const allBlocked = i.count === 0 && blocked > 0;
  const partialBlocked = i.count > 0 && blocked > 0;

  const out: SummarySegment[] = allBlocked
    ? [
        { text: total === 1 ? '1 người bị chặn' : `Cả ${total} người đều bị chặn`, strong: true, tone: 'danger' },
        t(` — chưa thể tạo đợt ${spec.noun}`),
        ...spec.target,
      ]
    : [
        t(spec.verb),
        { text: partialBlocked ? `${i.count}/${total}` : String(i.count), strong: true },
        t(' người'),
        ...spec.target,
      ];

  if (i.effectiveDate) out.push(t(' từ '), { text: hrmDate(i.effectiveDate), strong: true });
  if (partialBlocked) {
    out.push(t(' · '), { text: `${blocked} bị chặn`, strong: true, tone: 'danger' });
  }
  if (!allBlocked && i.payrollDelta != null && i.payrollDelta !== 0) {
    const sign = i.payrollDelta > 0 ? '+' : '−';
    out.push(t(' · quỹ lương '), {
      text: `${sign}${hrmMoney(Math.abs(i.payrollDelta), false)} ₫/tháng`,
      strong: true,
      tone: i.payrollDelta > 0 ? 'up' : 'down',
    });
  }
  if (!allBlocked && i.overQuotaCount && i.overQuotaCount > 0) {
    out.push(t(' · '), { text: String(i.overQuotaCount), strong: true, tone: 'danger' }, t(' vị trí vượt định biên'));
  }
  return out;
}

export const summaryText = (segs: SummarySegment[]) => segs.map((s) => s.text).join('');

// ===================================================================================== Cảnh báo / lỗi theo mã

export type IssueAction = 'renewContract' | 'changeEffectiveDate' | 'goSettings' | 'goPeople';

export interface IssueCodeInfo {
  label: string;
  severity: 'Blocked' | 'Warning';
  /** Cảnh báo pháp chế — hiện nhãn "Chờ pháp chế xác nhận". */
  legal?: boolean;
  /** Giải thích ngắn gọn nguyên nhân + cách xử lý (1 câu). */
  hint?: string;
  /** Hành động nhanh đề xuất trong nhóm lỗi ở bước 4. */
  action?: IssueAction;
}

export const ISSUE_CODES: Record<string, IssueCodeInfo> = {
  OFFBOARDING_IN_PROGRESS: {
    label: 'Đang làm thủ tục nghỉ việc trước ngày hiệu lực',
    severity: 'Blocked',
    hint: 'Nhân sự đã có hồ sơ nghỉ việc hiệu lực trước ngày này. Loại người này khỏi đợt hoặc kiểm tra lại hồ sơ nghỉ việc.',
    action: 'goPeople',
  },
  OFFBOARDING_PENDING: { label: 'Có hồ sơ nghỉ việc đang mở', severity: 'Warning' },
  TARGET_ORG_UNIT_INACTIVE: {
    label: 'Đơn vị đích ngừng hoạt động / chưa hiệu lực',
    severity: 'Blocked',
    hint: 'Đơn vị đích chưa mở hoặc đã ngừng hoạt động tại ngày hiệu lực. Chọn đơn vị khác ở bước Thiết lập.',
    action: 'goSettings',
  },
  TARGET_ORG_UNIT_OTHER_LEGAL_ENTITY: {
    label: 'Đơn vị đích thuộc pháp nhân khác',
    severity: 'Blocked',
    hint: 'Nhân sự và đơn vị đích khác pháp nhân; điều chuyển khác pháp nhân cần lập thủ tục riêng. Loại người này hoặc đổi đơn vị đích.',
    action: 'goPeople',
  },
  POSITION_NOT_IN_ORG_UNIT: {
    label: 'Chức vụ không thuộc đơn vị đích',
    severity: 'Blocked',
    hint: 'Chức vụ đã chọn không nằm trong đơn vị đích của nhân sự. Chọn lại chức vụ đúng đơn vị ở bước Thiết lập.',
    action: 'goSettings',
  },
  REPORTING_CYCLE: {
    label: 'Quản lý mới tạo vòng báo cáo',
    severity: 'Blocked',
    hint: 'Người quản lý mới nằm dưới quyền nhân sự này (hoặc chính họ), tạo vòng lặp báo cáo. Chọn quản lý khác ở bước Thiết lập.',
    action: 'goSettings',
  },
  FUTURE_ACTION_CONFLICT: {
    label: 'Đã có biến động sau ngày hiệu lực',
    severity: 'Blocked',
    hint: 'Nhân sự đã có biến động hiệu lực sau ngày này; chèn vào giữa sẽ sai thứ tự lịch sử. Chọn ngày hiệu lực muộn hơn hoặc loại người này.',
    action: 'goSettings',
  },
  FIELD_NOT_ALLOWED: {
    label: 'Có trường không thuộc kịch bản',
    severity: 'Blocked',
    hint: 'Một số thông tin ghi đè không áp dụng cho kịch bản đang chọn. Kiểm tra lại cài đặt ở bước Thiết lập.',
    action: 'goSettings',
  },
  REQUIRED_FIELD_MISSING: {
    label: 'Thiếu trường bắt buộc của kịch bản',
    severity: 'Blocked',
    hint: 'Nhân sự còn thiếu thông tin bắt buộc của kịch bản. Bổ sung giá trị chung hoặc ghi đè từng dòng ở bước Thiết lập.',
    action: 'goSettings',
  },
  CONTRACT_AMENDMENT_RECOMMENDED: { label: 'Nên lập phụ lục hợp đồng', severity: 'Warning', legal: true },
  SALARY_DECREASE_CONSENT: { label: 'Giảm lương — cần thỏa thuận của người lao động', severity: 'Warning', legal: true },
  HEADCOUNT_OVER_QUOTA: { label: 'Vượt định biên vị trí', severity: 'Warning' },
  ACTION_NOT_SUPPORTED: {
    label: 'Loại quyết định không hỗ trợ hàng loạt',
    severity: 'Blocked',
    hint: 'Loại quyết định này không xử lý hàng loạt. Quay lại bước 1 để chọn loại quyết định khác.',
  },
  PENDING_ACTION_EXISTS: {
    label: 'Đang có quyết định chờ duyệt',
    severity: 'Blocked',
    hint: 'Nhân sự đang có quyết định khác chờ duyệt. Hoàn tất hoặc rút lại quyết định cũ trước, hoặc loại người này khỏi đợt.',
    action: 'goPeople',
  },
  INVALID_MANAGER: {
    label: 'Quản lý không hợp lệ',
    severity: 'Blocked',
    hint: 'Quản lý trực tiếp đã chọn không còn hiệu lực hoặc không hợp lệ. Chọn quản lý khác ở bước Thiết lập.',
    action: 'goSettings',
  },
  GRADE_OUT_OF_RANGE: {
    label: 'Cấp bậc ngoài khung của chức vụ',
    severity: 'Blocked',
    hint: 'Cấp bậc được chọn nằm ngoài khung bậc của chức vụ đích. Chọn lại cấp bậc phù hợp ở bước Thiết lập.',
    action: 'goSettings',
  },
  GRADE_NOT_IN_SCALE: {
    label: 'Cấp bậc không thuộc thang bậc của đơn vị',
    severity: 'Blocked',
    hint: 'Cấp bậc không nằm trong thang bậc của đơn vị đích. Chọn cấp bậc thuộc thang của đơn vị ở bước Thiết lập.',
    action: 'goSettings',
  },
  SAME_DAY_CHANGE: {
    label: 'Đã có thay đổi cùng ngày hiệu lực',
    severity: 'Blocked',
    hint: 'Nhân sự đã có biến động khác cùng ngày hiệu lực. Chọn ngày hiệu lực khác ở bước 1 hoặc loại người này.',
    action: 'changeEffectiveDate',
  },
  NO_ACTIVE_EMPLOYMENT: {
    label: 'Không còn quan hệ lao động hiệu lực',
    severity: 'Blocked',
    hint: 'Nhân sự đã nghỉ việc hoặc chưa có quan hệ lao động hiệu lực. Loại người này khỏi danh sách chọn.',
    action: 'goPeople',
  },
  DUPLICATE_DECISION_NUMBER: {
    label: 'Trùng số quyết định',
    severity: 'Blocked',
    hint: 'Số quyết định đã tồn tại hoặc bị trùng giữa các dòng trong đợt. Đổi số quyết định ở bước 1 hoặc bước Thiết lập.',
    action: 'goSettings',
  },
  HEADCOUNT_REASON_REQUIRED: {
    label: 'Vượt định biên — cần nhập lý do',
    severity: 'Blocked',
    hint: 'Tổng số người sau đợt vượt định biên vị trí. Nhập lý do vượt định biên ở bước Thiết lập để tiếp tục.',
    action: 'goSettings',
  },
  NO_CONTRACT_FOR_AMENDMENT: {
    label: 'Không có hợp đồng để lập phụ lục',
    severity: 'Blocked',
    hint: 'Loại quyết định này bắt buộc kèm phụ lục, nhưng nhân sự chưa có hợp đồng hiệu lực. Ký hợp đồng trước hoặc đổi cấu hình loại QĐ sang phụ lục tùy chọn.',
    action: 'renewContract',
  },
  NOT_ON_PROBATION: {
    label: 'Không trong thời gian thử việc',
    severity: 'Blocked',
    hint: 'Nhân sự hiện không ở trạng thái thử việc nên không thể công nhận hết thử việc. Loại người này khỏi đợt.',
    action: 'goPeople',
  },
};

export interface IssueGroup {
  key: string;
  code: string | null;
  label: string;
  severity: 'Blocked' | 'Warning';
  legal: boolean;
  hint?: string;
  action?: IssueAction;
  employeeIds: string[];
  /** Ví dụ thông điệp gốc của server (để xem chi tiết). */
  sampleMessage?: string;
}

/**
 * Gom lỗi / cảnh báo preview theo mã. API cũ chưa có `warningCodes` → gom theo nội dung câu cảnh báo.
 * Thứ tự: bị chặn trước, rồi cảnh báo; trong nhóm: nhiều người trước.
 */
export function groupPreviewIssues(items: (BulkHrActionPreviewItem & { warningCodes?: string[] | null })[]): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();
  const add = (
    key: string,
    code: string | null,
    label: string,
    severity: 'Blocked' | 'Warning',
    legal: boolean,
    empId: string,
    msg?: string,
    hint?: string,
    action?: IssueAction
  ) => {
    const g = groups.get(key) ?? { key, code, label, severity, legal, hint, action, employeeIds: [], sampleMessage: msg };
    if (!g.employeeIds.includes(empId)) g.employeeIds.push(empId);
    groups.set(key, g);
  };
  for (const it of items) {
    if (it.excluded || it.severity === 'Excluded') continue;
    if (it.severity === 'Blocked') {
      const code = it.blockingCode || null;
      const info = code ? ISSUE_CODES[code] : undefined;
      const label = info?.label ?? it.blockingMessage ?? 'Bị chặn';
      add(
        code ? `B:${code}` : `B:${label}`,
        code,
        label,
        'Blocked',
        Boolean(info?.legal),
        it.employeeId,
        it.blockingMessage ?? undefined,
        info?.hint,
        info?.action
      );
    }
    const codes = it.warningCodes ?? [];
    it.warnings.forEach((w, idx) => {
      const code = codes[idx] && codes[idx] !== 'OTHER' ? codes[idx] : null;
      const info = code ? ISSUE_CODES[code] : undefined;
      const label = info?.label ?? w;
      add(code ? `W:${code}` : `W:${w}`, code, label, 'Warning', Boolean(info?.legal), it.employeeId, w, info?.hint, info?.action);
    });
  }
  return [...groups.values()].sort((a, b) =>
    a.severity !== b.severity ? (a.severity === 'Blocked' ? -1 : 1) : b.employeeIds.length - a.employeeIds.length
  );
}

/** Thông điệp tiếng Việt cho lỗi request của biến động hàng loạt / nháp (ưu tiên mã, sau đó thông điệp server). */
export const REQUEST_ERROR_MESSAGES: Record<string, string> = {
  BULK_TOO_MANY_ROWS: `Đợt vượt quá ${MAX_BULK_ROWS} người. Thu hẹp bộ lọc hoặc chia thành nhiều đợt.`,
  DRAFT_TOO_LARGE: 'Bản nháp vượt quá 2 MB — giảm số người trong đợt rồi lưu lại.',
  CONCURRENCY_CONFLICT: 'Bản nháp vừa được lưu ở cửa sổ / thiết bị khác.',
  FIELD_NOT_ALLOWED: 'Có trường không thuộc kịch bản đã chọn — kiểm tra lại bước Thiết lập.',
  REQUIRED_FIELD_MISSING: 'Còn thiếu trường bắt buộc của kịch bản — kiểm tra lại bước Thiết lập.',
  DRAFT_LIMIT: 'Bạn đã có 20 bản nháp (tối đa). Xoá bớt nháp cũ ở màn mở đầu rồi lưu lại.',
  ROW_VERSION_REQUIRED: 'Thiếu phiên bản bản nháp — mở lại bản nháp rồi lưu.',
  DRAFT_EMPTY: 'Bản nháp chưa có nội dung để lưu.',
  DRAFT_INVALID: 'Bản nháp không hợp lệ (bước phải từ 1 đến 4).',
  ACTION_NOT_SUPPORTED: 'Loại quyết định này không xử lý hàng loạt (Nghỉ việc dùng màn Nghỉ việc).',
  NETWORK_ERROR: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
};

export function describeBulkError(err: unknown, fallback: string): string {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; message?: string; status?: number };
  if (e.code && REQUEST_ERROR_MESSAGES[e.code]) return REQUEST_ERROR_MESSAGES[e.code];
  if (e.status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  return e.message || fallback;
}

/** API chưa triển khai (bản API cũ): 404 / 405, hoặc thân rỗng không phải JSON. */
export function isEndpointMissing(err: unknown): boolean {
  const e = (err && typeof err === 'object' ? err : {}) as { status?: number; name?: string };
  return e.status === 404 || e.status === 405 || (e.status === undefined && e.name === 'SyntaxError');
}
