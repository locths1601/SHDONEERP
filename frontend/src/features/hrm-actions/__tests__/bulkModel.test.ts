import { describe, expect, it } from 'vitest';
import {
  EMPTY_SHARED,
  FALLBACK_BULK_SCENARIOS,
  buildDefaults,
  buildPreviewRequest,
  buildSummarySegments,
  canNavigateTo,
  computeFormulaSalary,
  describeBulkError,
  fieldState,
  groupPreviewIssues,
  groupScenarios,
  isEndpointMissing,
  maskRowOverrides,
  maxReachableStep,
  suggestTitle,
  summaryText,
  validateStep1,
  validateStep2,
  validateStep3,
  type BulkWizardForm,
  type DecisionTypeContext,
} from '../components/bulk/bulkModel';
import type { BulkHrActionPreviewItem } from '../api';

const sc = (a: string) => FALLBACK_BULK_SCENARIOS.find((s) => s.systemAction === a)!;
const dt = (p: Partial<DecisionTypeContext> = {}): DecisionTypeContext => ({
  approvalMode: 'RequiresApproval',
  decisionNumberMode: 'Optional',
  legalDocMode: 'Optional',
  ...p,
});
const form = (p: Partial<BulkWizardForm> = {}): BulkWizardForm => ({
  systemAction: 'TRANSFER',
  decisionTypeId: 'dt-1',
  effectiveDate: '2027-01-01',
  title: '',
  titleTouched: false,
  numberingMode: 'PerAction',
  collectiveDecisionNumber: '',
  notes: '',
  mode: 'BulkSelection',
  sourceOrgUnitId: '',
  shared: { ...EMPTY_SHARED },
  rows: [{ employeeId: 'e1' }, { employeeId: 'e2' }],
  people: {},
  ...p,
});

describe('kịch bản & che trường (§1)', () => {
  it('bảng dự phòng có đủ 11 kịch bản, không có TERMINATE / kiêm nhiệm', () => {
    expect(FALLBACK_BULK_SCENARIOS).toHaveLength(11);
    expect(FALLBACK_BULK_SCENARIOS.map((s) => s.systemAction)).not.toContain('TERMINATE');
    expect(FALLBACK_BULK_SCENARIOS.map((s) => s.systemAction)).not.toContain('CONCURRENT_ASSIGN');
  });

  it('nhóm thẻ ≤ 5 lựa chọn / nhóm (UX-07)', () => {
    groupScenarios(FALLBACK_BULK_SCENARIOS).forEach((g) => expect(g.items.length).toBeLessThanOrEqual(5));
  });

  it('loại QĐ cấu hình HĐ mới → contract bắt buộc dù kịch bản ẩn', () => {
    expect(fieldState(sc('TRANSFER'), 'contract')).toBe('hidden');
    expect(fieldState(sc('TRANSFER'), 'contract', 'NewContract')).toBe('required');
    expect(fieldState(sc('CONFIRM_PROBATION'), 'contract')).toBe('required');
  });

  it('giá trị chung: trường hidden luôn gửi null (tránh FIELD_NOT_ALLOWED)', () => {
    const f = form({
      systemAction: 'CHANGE_MANAGER',
      shared: { ...EMPTY_SHARED, orgUnitId: 'u1', orgUnitPositionId: 'p1', gradeId: 'g1', branchId: 'b1', managerId: 'm1', includeAmendment: true, compEnabled: true },
    });
    const d = buildDefaults(f, sc('CHANGE_MANAGER'), dt(), { canCompManage: true });
    expect(d).toMatchObject({ orgUnitId: null, orgUnitPositionId: null, gradeId: null, branchId: null, reportingManagerEmployeeId: 'm1', includeAmendment: false, compensationFormula: null, contract: null });
  });

  it('lương: chỉ gửi công thức khi kịch bản cho phép + có quyền + bật', () => {
    const f = form({ shared: { ...EMPTY_SHARED, compEnabled: true, compMode: 'PercentIncrease', compValue: 5 } });
    expect(buildDefaults(f, sc('TRANSFER'), dt(), { canCompManage: true }).compensationFormula).toEqual({ mode: 'PercentIncrease', value: 5 });
    expect(buildDefaults(f, sc('TRANSFER'), dt(), { canCompManage: false }).compensationFormula).toBeNull();
    expect(buildDefaults(f, sc('RELOCATE'), dt(), { canCompManage: true }).compensationFormula).toBeNull();
  });

  it('ghi đè từng dòng: bỏ trường bị ẩn và giá trị rỗng', () => {
    const row = { employeeId: 'e1', overrides: { orgUnitId: 'u1', reportingManagerEmployeeId: 'm1', gradeId: '' } };
    expect(maskRowOverrides(row, sc('CHANGE_MANAGER')).overrides).toEqual({ reportingManagerEmployeeId: 'm1' });
    expect(maskRowOverrides({ employeeId: 'e1', overrides: { orgUnitId: 'u1' } }, sc('CHANGE_MANAGER')).overrides).toBeNull();
  });

  it('request: số QĐ tập thể chỉ gửi khi đánh số Tập thể và loại QĐ cho nhập tay', () => {
    const f = form({ numberingMode: 'Collective', collectiveDecisionNumber: ' 12/QĐ ' });
    expect(buildPreviewRequest(f, sc('TRANSFER'), dt(), { canCompManage: true }).collectiveDecisionNumber).toBe('12/QĐ');
    expect(buildPreviewRequest(f, sc('TRANSFER'), dt({ decisionNumberMode: 'Auto' }), { canCompManage: true }).collectiveDecisionNumber).toBeNull();
    expect(buildPreviewRequest(f, sc('TRANSFER'), dt({ decisionNumberMode: 'Hidden' }), { canCompManage: true }).numberingMode).toBe('PerAction');
  });

  it('gợi ý tên đợt "{Kịch bản} – dd/MM/yyyy"', () => {
    expect(suggestTitle('Điều chuyển đơn vị', '2027-01-01')).toBe('Điều chuyển đơn vị – 01/01/2027');
  });
});

describe('kiểm tra từng bước & điều hướng', () => {
  it('bước 1: thiếu kịch bản / loại QĐ / ngày; số QĐ tập thể bắt buộc', () => {
    expect(Object.keys(validateStep1(form({ systemAction: '', decisionTypeId: '', effectiveDate: '' }), dt()))).toEqual([
      'systemAction',
      'decisionTypeId',
      'effectiveDate',
    ]);
    expect(validateStep1(form({ numberingMode: 'Collective' }), dt({ decisionNumberMode: 'Required' })).collectiveDecisionNumber).toBeTruthy();
    expect(validateStep1(form(), dt())).toEqual({});
  });

  it('bước 2: ít nhất 1 người, tối đa 500 (bỏ qua dòng loại trừ)', () => {
    expect(validateStep2(form({ rows: [] })).rows).toBeTruthy();
    expect(validateStep2(form({ rows: [{ employeeId: 'a', excluded: true }] })).rows).toBeTruthy();
    const many = Array.from({ length: 501 }, (_, i) => ({ employeeId: `e${i}` }));
    expect(validateStep2(form({ rows: many })).rows).toMatch(/500/);
    expect(validateStep2(form())).toEqual({});
  });

  it('bước 3: trường bắt buộc đủ khi có giá trị chung HOẶC mọi người đều ghi đè', () => {
    const opts = { canCompManage: true };
    const e = validateStep3(form(), sc('TRANSFER'), dt(), opts);
    expect(e.orgUnit).toBeTruthy();
    expect(e.position).toBeTruthy();
    const partial = form({ shared: { ...EMPTY_SHARED, orgUnitId: 'u1' }, rows: [{ employeeId: 'e1', overrides: { orgUnitPositionId: 'p1' } }, { employeeId: 'e2' }] });
    expect(validateStep3(partial, sc('TRANSFER'), dt(), opts).position).toBe('Còn 1/2 người chưa có chức vụ mới.');
    const ok = form({ shared: { ...EMPTY_SHARED, orgUnitId: 'u1', orgUnitPositionId: 'p1' } });
    expect(validateStep3(ok, sc('TRANSFER'), dt(), opts)).toEqual({});
  });

  it('bước 3: điều chỉnh lương cần quyền + công thức hoặc lương từng người', () => {
    const f = form({ systemAction: 'CHANGE_COMPENSATION', shared: { ...EMPTY_SHARED, compMode: 'KeepCurrent' } });
    expect(validateStep3(f, sc('CHANGE_COMPENSATION'), dt(), { canCompManage: false }).compensation).toMatch(/quyền/);
    expect(validateStep3(f, sc('CHANGE_COMPENSATION'), dt(), { canCompManage: true }).compensation).toMatch(/2 người/);
    expect(validateStep3({ ...f, shared: { ...f.shared, compMode: 'PercentIncrease' } }, sc('CHANGE_COMPENSATION'), dt(), { canCompManage: true })).toEqual({});
  });

  it('chỉ nhảy tới bước sau khi các bước trước hợp lệ; quay lại luôn được', () => {
    const v = { 1: true, 2: false, 3: false };
    expect(maxReachableStep(v)).toBe(2);
    expect(canNavigateTo(2, 1, v)).toBe(true);
    expect(canNavigateTo(3, 1, v)).toBe(false);
    expect(canNavigateTo(1, 3, { 1: false, 2: false, 3: false })).toBe(true);
    expect(canNavigateTo(4, 2, { 1: true, 2: true, 3: true })).toBe(true);
  });
});

describe('công thức lương', () => {
  it('%, cộng trừ (không âm), mức cố định, giữ nguyên', () => {
    expect(computeFormulaSalary(10_000_000, 'PercentIncrease', 10)).toBe(11_000_000);
    expect(computeFormulaSalary(5_000_000, 'DeltaAmount', -6_000_000)).toBe(0);
    expect(computeFormulaSalary(null, 'FixedAmount', 9_000_000)).toBe(9_000_000);
    expect(computeFormulaSalary(null, 'PercentIncrease', 10)).toBeNull();
    expect(computeFormulaSalary(7, 'KeepCurrent', 1)).toBe(7);
  });
});

describe('câu tóm tắt (UX-05)', () => {
  it('ví dụ spec: điều chuyển + quỹ lương + vượt định biên', () => {
    const segs = buildSummarySegments({
      systemAction: 'TRANSFER',
      scenarioLabel: 'Điều chuyển đơn vị',
      count: 25,
      targetOrgUnitName: 'P. Tuyển sinh',
      effectiveDate: '2027-01-01',
      payrollDelta: 12_500_000,
      overQuotaCount: 2,
    });
    expect(summaryText(segs).replace(/ /g, ' ')).toBe(
      'Điều chuyển 25 người sang P. Tuyển sinh từ 01/01/2027 · quỹ lương +12.500.000 ₫/tháng · 2 vị trí vượt định biên'
    );
    expect(segs.filter((s) => s.strong).map((s) => s.text)).toContain('25');
  });

  it('không có đích / không đổi lương thì bỏ phần đó; giảm quỹ lương dùng dấu −', () => {
    expect(summaryText(buildSummarySegments({ systemAction: 'CHANGE_MANAGER', scenarioLabel: '', count: 3, effectiveDate: '2027-02-01', payrollDelta: 0 }))).toBe(
      'Đổi quản lý trực tiếp của 3 người từ 01/02/2027'
    );
    const down = buildSummarySegments({ systemAction: 'CHANGE_COMPENSATION', scenarioLabel: '', count: 1, effectiveDate: '', payrollDelta: -1000 });
    expect(down.find((s) => s.tone === 'down')?.text.startsWith('−')).toBe(true);
  });

  it('0 dòng hợp lệ (tất cả bị chặn) → cảnh báo tone danger, áp dụng mọi kịch bản', () => {
    const promote = buildSummarySegments({
      systemAction: 'PROMOTE',
      scenarioLabel: 'Thăng chức',
      count: 0,
      totalCount: 25,
      blockedCount: 25,
      targetPositionName: 'Giám đốc Khối',
      effectiveDate: '2026-12-01',
    });
    expect(summaryText(promote)).toBe('Cả 25 người đều bị chặn — chưa thể tạo đợt thăng chức lên Giám đốc Khối từ 01/12/2026');
    expect(promote[0]).toMatchObject({ strong: true, tone: 'danger' });

    const transfer = buildSummarySegments({
      systemAction: 'TRANSFER',
      scenarioLabel: 'Điều chuyển đơn vị',
      count: 0,
      totalCount: 4,
      blockedCount: 4,
      targetOrgUnitName: 'P. Kinh doanh',
      effectiveDate: '2026-12-01',
    });
    expect(summaryText(transfer)).toBe('Cả 4 người đều bị chặn — chưa thể tạo đợt điều chuyển sang P. Kinh doanh từ 01/12/2026');
  });

  it('một phần bị chặn → hiện "valid/total" và hậu tố "· N bị chặn"', () => {
    const partial = buildSummarySegments({
      systemAction: 'PROMOTE',
      scenarioLabel: 'Thăng chức',
      count: 20,
      totalCount: 25,
      blockedCount: 5,
      targetPositionName: 'Giám đốc Khối',
      effectiveDate: '2026-12-01',
    });
    expect(summaryText(partial)).toBe('Thăng chức 20/25 người lên Giám đốc Khối từ 01/12/2026 · 5 bị chặn');
    expect(partial.find((s) => s.tone === 'danger')?.text).toBe('5 bị chặn');
  });

  it('không có dòng bị chặn → giữ nguyên định dạng không có mẫu số / hậu tố bị chặn', () => {
    const clean = buildSummarySegments({
      systemAction: 'PROMOTE',
      scenarioLabel: 'Thăng chức',
      count: 25,
      totalCount: 25,
      blockedCount: 0,
      targetPositionName: 'Giám đốc Khối',
      effectiveDate: '2026-12-01',
    });
    expect(summaryText(clean)).toBe('Thăng chức 25 người lên Giám đốc Khối từ 01/12/2026');
    expect(clean.some((s) => s.tone === 'danger')).toBe(false);
  });
});

describe('gom cảnh báo theo mã (§2)', () => {
  const item = (p: Partial<BulkHrActionPreviewItem & { warningCodes: string[] }>) =>
    ({ employeeId: 'e', employeeCode: 'NV', employeeName: 'A', excluded: false, severity: 'Ready', warnings: [], ...p }) as BulkHrActionPreviewItem & { warningCodes?: string[] };

  it('gom theo mã, nhãn tiếng Việt, đánh dấu pháp chế, bị chặn đứng trước', () => {
    const g = groupPreviewIssues([
      item({ employeeId: 'a', severity: 'Warning', warnings: ['x', 'y'], warningCodes: ['SALARY_DECREASE_CONSENT', 'OTHER'] }),
      item({ employeeId: 'b', severity: 'Warning', warnings: ['x2'], warningCodes: ['SALARY_DECREASE_CONSENT'] }),
      item({ employeeId: 'c', severity: 'Blocked', blockingCode: 'REPORTING_CYCLE', blockingMessage: 'vòng' }),
    ]);
    expect(g[0]).toMatchObject({ code: 'REPORTING_CYCLE', severity: 'Blocked', label: 'Quản lý mới tạo vòng báo cáo' });
    const legal = g.find((x) => x.code === 'SALARY_DECREASE_CONSENT')!;
    expect(legal.legal).toBe(true);
    expect(legal.employeeIds).toEqual(['a', 'b']);
    expect(g.find((x) => x.label === 'y')?.code).toBeNull();
  });

  it('trả về hint và action cho mã bị chặn (NO_CONTRACT_FOR_AMENDMENT, FUTURE_ACTION_CONFLICT)', () => {
    const g = groupPreviewIssues([
      item({ employeeId: 'e1', severity: 'Blocked', blockingCode: 'NO_CONTRACT_FOR_AMENDMENT', blockingMessage: 'Chưa có HĐ' }),
      item({ employeeId: 'e2', severity: 'Blocked', blockingCode: 'NO_CONTRACT_FOR_AMENDMENT', blockingMessage: 'Chưa có HĐ' }),
      item({ employeeId: 'e3', severity: 'Blocked', blockingCode: 'FUTURE_ACTION_CONFLICT', blockingMessage: 'Xung đột ngày' }),
    ]);
    const noContract = g.find((x) => x.code === 'NO_CONTRACT_FOR_AMENDMENT')!;
    expect(noContract.hint).toMatch(/phụ lục/i);
    expect(noContract.action).toBe('renewContract');
    expect(noContract.employeeIds).toEqual(['e1', 'e2']);

    const future = g.find((x) => x.code === 'FUTURE_ACTION_CONFLICT')!;
    expect(future.hint).toMatch(/lịch sử/i);
    expect(future.action).toBe('goSettings');
  });

  it('API cũ (chưa có warningCodes) → gom theo nội dung câu; bỏ dòng loại trừ', () => {
    const g = groupPreviewIssues([
      item({ employeeId: 'a', severity: 'Warning', warnings: ['Vượt định biên'] }),
      item({ employeeId: 'b', severity: 'Warning', warnings: ['Vượt định biên'] }),
      item({ employeeId: 'c', severity: 'Excluded', excluded: true, warnings: ['Vượt định biên'] }),
    ]);
    expect(g).toHaveLength(1);
    expect(g[0].employeeIds).toEqual(['a', 'b']);
  });
});

describe('thông điệp lỗi', () => {
  it('mã mới → tiếng Việt; 403; còn lại dùng message server', () => {
    expect(describeBulkError({ code: 'BULK_TOO_MANY_ROWS', message: 'x' }, 'f')).toMatch(/500/);
    expect(describeBulkError({ code: 'DRAFT_TOO_LARGE' }, 'f')).toMatch(/2 MB/);
    expect(describeBulkError({ code: 'DRAFT_LIMIT' }, 'f')).toMatch(/20 bản nháp/);
    expect(describeBulkError({ status: 403 }, 'f')).toMatch(/quyền/);
    expect(describeBulkError({ message: 'Lỗi server' }, 'f')).toBe('Lỗi server');
    expect(describeBulkError(null, 'f')).toBe('f');
  });

  it('nhận biết API chưa triển khai (404 / thân rỗng)', () => {
    expect(isEndpointMissing({ status: 404 })).toBe(true);
    const se = new SyntaxError('Unexpected end of JSON input');
    expect(isEndpointMissing(se)).toBe(true);
    expect(isEndpointMissing({ status: 500 })).toBe(false);
  });
});
