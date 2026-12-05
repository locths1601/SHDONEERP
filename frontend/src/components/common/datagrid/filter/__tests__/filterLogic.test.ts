import { describe, it, expect } from 'vitest';
import {
  validateCondition,
  isConditionValid,
  getValidConditions,
} from '../filterValidation';
import {
  formatConditionValue,
  formatFilterChip,
  formatDateSafe,
  formatNumberSafe,
} from '../filterFormatting';
import {
  evaluateConditionOnRow,
  evaluateRowAgainstFilters,
} from '../filterEvaluation';
import { DATE_PRESETS } from '../filterPresets';
import type { DataGridColumn } from '../../types';
import type { DataGridFilterCondition } from '../filterTypes';

// Fixed date for deterministic date testing: 2026-11-01
const FIXED_CLOCK = new Date('2026-11-01T10:00:00Z');

interface MockProject {
  id: number;
  code: string;
  name: string;
  status: string;
  pmId: number;
  pmName: string;
  contractValue: number;
  paidAmount: number;
  pendingAmount?: number;
  startDate: string;
  deadline: string;
  isActive: boolean;
  notes?: string | null;
  phaseName?: string;
}

const mockColumns: DataGridColumn<MockProject>[] = [
  {
    id: 'code',
    header: 'Mã DA',
    accessorKey: 'code',
    filterType: 'text',
  },
  {
    id: 'name',
    header: 'Tên Dự Án',
    accessorKey: 'name',
    filterType: 'text',
  },
  {
    id: 'status',
    header: 'Trạng Thái',
    accessorKey: 'status',
    filterType: 'enum',
    filterOptions: [
      { label: 'Lập kế hoạch', value: 'Planning' },
      { label: 'Đang triển khai', value: 'InProgress' },
      { label: 'Tạm dừng', value: 'OnHold' },
      { label: 'Hoàn thành', value: 'Completed' },
      { label: 'Đã hủy', value: 'Cancelled' },
    ],
  },
  {
    id: 'pmName',
    header: 'PM Phụ Trách',
    accessorKey: 'pmName',
    filterType: 'enum',
    filterOptions: [
      { label: 'Nguyễn Văn A', value: 'Nguyễn Văn A' },
      { label: 'Trần Thị B', value: 'Trần Thị B' },
      { label: 'Lê Văn C', value: 'Lê Văn C' },
    ],
  },
  {
    id: 'contractValue',
    header: 'Giá Trị HĐ',
    accessorKey: 'contractValue',
    filterType: 'currency',
    filterUnit: '₫',
  },
  {
    id: 'remainingRevenue',
    header: 'Doanh Thu Còn Lại',
    filterType: 'currency',
    filterUnit: '₫',
    accessorFn: (p) =>
      p.pendingAmount != null ? p.pendingAmount : Math.max(0, (p.contractValue || 0) - (p.paidAmount || 0)),
  },
  {
    id: 'currentPhase',
    header: 'Giai Đoạn Hiện Tại',
    filterType: 'text',
    accessorFn: (p) => p.phaseName || 'Chưa thiết lập',
  },
  {
    id: 'startDate',
    header: 'Ngày Bắt Đầu',
    accessorKey: 'startDate',
    filterType: 'date',
  },
  {
    id: 'deadline',
    header: 'Hạn Chót',
    accessorKey: 'deadline',
    filterType: 'date',
  },
  {
    id: 'isActive',
    header: 'Kích Hoạt',
    accessorKey: 'isActive',
    filterType: 'boolean',
  },
  {
    id: 'notes',
    header: 'Ghi Chú',
    accessorKey: 'notes',
    filterType: 'text',
    filterNullable: true,
  },
];

const mockRows: MockProject[] = [
  {
    id: 1,
    code: 'PRJ-001',
    name: 'Hệ thống Quản lý Nhân sự ezHR',
    status: 'InProgress',
    pmId: 101,
    pmName: 'Nguyễn Văn A',
    contractValue: 500_000_000,
    paidAmount: 200_000_000,
    startDate: '2026-01-15',
    deadline: '2026-11-30',
    isActive: true,
    notes: 'Khách hàng yêu cầu đẩy nhanh',
    phaseName: 'Phase 2: Triển khai Core',
  },
  {
    id: 2,
    code: 'PRJ-002',
    name: 'Cổng thông tin Khách hàng',
    status: 'Planning',
    pmId: 102,
    pmName: 'Trần Thị B',
    contractValue: 120_000_000,
    paidAmount: 120_000_000,
    pendingAmount: 0,
    startDate: '2026-05-01',
    deadline: '2026-12-15',
    isActive: false,
    notes: null,
    phaseName: 'Phase 1: Khảo sát',
  },
  {
    id: 3,
    code: 'PRJ-003',
    name: 'Phân tích Dữ liệu AI',
    status: 'InProgress',
    pmId: 101,
    pmName: 'Nguyễn Văn A',
    contractValue: 300_000_000,
    paidAmount: 0,
    startDate: '2026-06-10',
    deadline: '2026-10-25',
    isActive: true,
    notes: '',
    phaseName: 'Phase 3: UAT',
  },
  {
    id: 4,
    code: 'PRJ-004',
    name: 'Bảo trì Hệ thống ERP',
    status: 'Completed',
    pmId: 103,
    pmName: 'Lê Văn C',
    contractValue: 0,
    paidAmount: 0,
    startDate: '2025-11-01',
    deadline: '2026-02-01',
    isActive: true,
    notes: undefined,
    phaseName: 'Hoàn tất các Phase',
  },
];

describe('1. Filter Validation Tests', () => {
  it('validates text conditions correctly with whitespace handling', () => {
    const col = mockColumns.find((c) => c.id === 'name')!;
    expect(isConditionValid({ id: '1', field: 'name', operator: 'contains', value: 'ezHR' }, col)).toBe(true);
    expect(isConditionValid({ id: '2', field: 'name', operator: 'contains', value: '   ' }, col)).toBe(false);
    expect(isConditionValid({ id: '3', field: 'name', operator: 'contains', value: '' }, col)).toBe(false);
    expect(isConditionValid({ id: '4', field: 'name', operator: 'is_empty', value: null }, col)).toBe(true);
  });

  it('validates number and currency conditions, preserving 0 and negative values', () => {
    const col = mockColumns.find((c) => c.id === 'contractValue')!;
    expect(isConditionValid({ id: '1', field: 'contractValue', operator: 'gte', value: 0 }, col)).toBe(true);
    expect(isConditionValid({ id: '2', field: 'contractValue', operator: 'equals', value: -100 }, col)).toBe(true);
    expect(isConditionValid({ id: '3', field: 'contractValue', operator: 'gte', value: 12.5 }, col)).toBe(true);
    expect(isConditionValid({ id: '4', field: 'contractValue', operator: 'gte', value: '' }, col)).toBe(false);

    // Range between validation (min <= max)
    expect(isConditionValid({ id: '5', field: 'contractValue', operator: 'between', value: { min: 100, max: 200 } }, col)).toBe(true);
    expect(isConditionValid({ id: '6', field: 'contractValue', operator: 'between', value: { min: 100 } }, col)).toBe(true);
    expect(isConditionValid({ id: '7', field: 'contractValue', operator: 'between', value: { max: 200 } }, col)).toBe(true);

    const invalidRange = validateCondition({ id: '8', field: 'contractValue', operator: 'between', value: { min: 500, max: 100 } }, col);
    expect(invalidRange.isValid).toBe(false);
    expect(invalidRange.errorMessage).toContain('nhỏ hơn hoặc bằng');
  });

  it('validates date conditions and detects from > to errors', () => {
    const col = mockColumns.find((c) => c.id === 'startDate')!;
    expect(isConditionValid({ id: '1', field: 'startDate', operator: 'date_equals', value: '2026-11-01' }, col)).toBe(true);
    expect(isConditionValid({ id: '2', field: 'startDate', operator: 'date_between', value: { from: '2026-01-01', to: '2026-12-31' } }, col)).toBe(true);

    const invalidDateRange = validateCondition({ id: '3', field: 'startDate', operator: 'date_between', value: { from: '2026-12-31', to: '2026-01-01' } }, col);
    expect(invalidDateRange.isValid).toBe(false);
    expect(invalidDateRange.errorMessage).toContain('trước hoặc bằng');
  });

  it('validates enum multi-select conditions', () => {
    const col = mockColumns.find((c) => c.id === 'status')!;
    expect(isConditionValid({ id: '1', field: 'status', operator: 'in', value: ['InProgress', 'Planning'] }, col)).toBe(true);
    expect(isConditionValid({ id: '2', field: 'status', operator: 'in', value: [] }, col)).toBe(false);
    expect(isConditionValid({ id: '3', field: 'status', operator: 'is_empty', value: null }, col)).toBe(true);
  });

  it('filters out incomplete or draft conditions with getValidConditions', () => {
    const raw: DataGridFilterCondition[] = [
      { id: '1', field: 'name', operator: 'contains', value: '' }, // invalid
      { id: '2', field: 'status', operator: 'in', value: ['InProgress'] }, // valid
      { id: '3', field: 'contractValue', operator: 'between', value: { min: 500, max: 100 } }, // invalid min > max
      { id: '4', field: 'notes', operator: 'is_empty', value: null }, // valid
    ];
    const valid = getValidConditions(raw, mockColumns);
    expect(valid.map((v) => v.id)).toEqual(['2', '4']);
  });
});

describe('2. Filter Formatting Tests (Bug #1 Fix)', () => {
  it('safely formats date_between object without throwing React child error', () => {
    const col = mockColumns.find((c) => c.id === 'deadline')!;
    const cond: DataGridFilterCondition = {
      id: '1',
      field: 'deadline',
      operator: 'date_between',
      value: { from: '2026-11-01', to: '2026-11-30' },
    };

    const formattedVal = formatConditionValue(cond, col);
    expect(formattedVal).toBe('01/11/2026 – 30/11/2026');

    const chip = formatFilterChip(cond, col);
    expect(chip.headerTitle).toBe('Hạn Chót');
    expect(chip.displayValue).toBe('01/11/2026 – 30/11/2026');
  });

  it('formats currency numbers with locale thousands separator and unit', () => {
    const col = mockColumns.find((c) => c.id === 'contractValue')!;
    const cond: DataGridFilterCondition = {
      id: '1',
      field: 'contractValue',
      operator: 'gte',
      value: 100_000_000,
    };
    const chip = formatFilterChip(cond, col);
    expect(chip.displayValue).toBe('100.000.000 ₫');
  });

  it('formats enum labels from IDs, handling fallback for removed/custom options', () => {
    const col = mockColumns.find((c) => c.id === 'status')!;
    const cond: DataGridFilterCondition = {
      id: '1',
      field: 'status',
      operator: 'in',
      value: ['InProgress', 'Planning'],
    };
    const chip = formatFilterChip(cond, col);
    expect(chip.displayValue).toBe('Đang triển khai, Lập kế hoạch');

    // Unknown/external status code
    const fallbackCond: DataGridFilterCondition = {
      id: '2',
      field: 'status',
      operator: 'in',
      value: ['ArchivedCustomCode'],
    };
    const fallbackChip = formatFilterChip(fallbackCond, col);
    expect(fallbackChip.displayValue).toBe('ArchivedCustomCode');
  });
});

describe('3. Filter Evaluation Tests on Data Rows', () => {
  it('evaluates text search with case-insensitivity and trimming', () => {
    const cond: DataGridFilterCondition = {
      id: '1',
      field: 'name',
      operator: 'contains',
      value: '  Nhân Sự  ',
    };
    const res = mockRows.filter((r) => evaluateRowAgainstFilters(r, [cond], mockColumns));
    expect(res.map((r) => r.id)).toEqual([1]);
  });

  it('evaluates enum multi-selection with OR logic across items', () => {
    const cond: DataGridFilterCondition = {
      id: '1',
      field: 'status',
      operator: 'in',
      value: ['Planning', 'Completed'],
    };
    const res = mockRows.filter((r) => evaluateRowAgainstFilters(r, [cond], mockColumns));
    expect(res.map((r) => r.id)).toEqual([2, 4]);
  });

  it('evaluates enum not_in operator correctly', () => {
    const cond: DataGridFilterCondition = {
      id: '1',
      field: 'status',
      operator: 'not_in',
      value: ['InProgress'],
    };
    const res = mockRows.filter((r) => evaluateRowAgainstFilters(r, [cond], mockColumns));
    expect(res.map((r) => r.id)).toEqual([2, 4]);
  });

  it('evaluates number operators and keeps 0 values without treating them as empty', () => {
    // contractValue = 0 (PRJ-004)
    const condZero: DataGridFilterCondition = {
      id: '1',
      field: 'contractValue',
      operator: 'equals',
      value: 0,
    };
    const resZero = mockRows.filter((r) => evaluateRowAgainstFilters(r, [condZero], mockColumns));
    expect(resZero.map((r) => r.id)).toEqual([4]);

    // contractValue >= 300_000_000
    const condGte: DataGridFilterCondition = {
      id: '2',
      field: 'contractValue',
      operator: 'gte',
      value: 300_000_000,
    };
    const resGte = mockRows.filter((r) => evaluateRowAgainstFilters(r, [condGte], mockColumns));
    expect(resGte.map((r) => r.id)).toEqual([1, 3]);

    // contractValue between 100M and 400M
    const condBetween: DataGridFilterCondition = {
      id: '3',
      field: 'contractValue',
      operator: 'between',
      value: { min: 100_000_000, max: 400_000_000 },
    };
    const resBetween = mockRows.filter((r) => evaluateRowAgainstFilters(r, [condBetween], mockColumns));
    expect(resBetween.map((r) => r.id)).toEqual([2, 3]);
  });

  it('evaluates computed column with accessorFn (remainingRevenue)', () => {
    // remainingRevenue = contractValue - paidAmount
    // PRJ-001: 500M - 200M = 300M
    // PRJ-002: pendingAmount = 0
    // PRJ-003: 300M - 0 = 300M
    // PRJ-004: 0 - 0 = 0
    const condRemaining: DataGridFilterCondition = {
      id: '1',
      field: 'remainingRevenue',
      operator: 'gte',
      value: 200_000_000,
    };
    const res = mockRows.filter((r) => evaluateRowAgainstFilters(r, [condRemaining], mockColumns));
    expect(res.map((r) => r.id)).toEqual([1, 3]);
  });

  it('evaluates currentPhase computed column without DOM dependencies', () => {
    const condPhase: DataGridFilterCondition = {
      id: '1',
      field: 'currentPhase',
      operator: 'contains',
      value: 'Phase 2',
    };
    const res = mockRows.filter((r) => evaluateRowAgainstFilters(r, [condPhase], mockColumns));
    expect(res.map((r) => r.id)).toEqual([1]);
  });

  it('evaluates date range (date_between) correctly', () => {
    const condDate: DataGridFilterCondition = {
      id: '1',
      field: 'deadline',
      operator: 'date_between',
      value: { from: '2026-11-01', to: '2026-12-31' },
    };
    const res = mockRows.filter((r) => evaluateRowAgainstFilters(r, [condDate], mockColumns));
    // PRJ-001: 2026-11-30 (in range)
    // PRJ-002: 2026-12-15 (in range)
    // PRJ-003: 2026-10-25 (before range)
    // PRJ-004: 2026-02-01 (before range)
    expect(res.map((r) => r.id)).toEqual([1, 2]);
  });

  it('combines multiple conditions with AND logic', () => {
    const conditions: DataGridFilterCondition[] = [
      { id: '1', field: 'status', operator: 'in', value: ['InProgress'] },
      { id: '2', field: 'pmName', operator: 'in', value: ['Nguyễn Văn A'] },
      { id: '3', field: 'contractValue', operator: 'gt', value: 400_000_000 },
    ];
    const res = mockRows.filter((r) => evaluateRowAgainstFilters(r, conditions, mockColumns));
    expect(res.map((r) => r.id)).toEqual([1]);
  });

  it('correctly checks is_empty and is_not_empty for nullable/empty fields', () => {
    const emptyCond: DataGridFilterCondition = {
      id: '1',
      field: 'notes',
      operator: 'is_empty',
      value: null,
    };
    const resEmpty = mockRows.filter((r) => evaluateRowAgainstFilters(r, [emptyCond], mockColumns));
    // PRJ-002 (null), PRJ-003 (''), PRJ-004 (undefined)
    expect(resEmpty.map((r) => r.id)).toEqual([2, 3, 4]);

    const notEmptyCond: DataGridFilterCondition = {
      id: '2',
      field: 'notes',
      operator: 'is_not_empty',
      value: null,
    };
    const resNotEmpty = mockRows.filter((r) => evaluateRowAgainstFilters(r, [notEmptyCond], mockColumns));
    expect(resNotEmpty.map((r) => r.id)).toEqual([1]);
  });

  it('generates accurate date presets with fixed reference clock', () => {
    const todayPreset = DATE_PRESETS.find((p) => p.id === 'today')!;
    expect(todayPreset.getValue(FIXED_CLOCK)).toEqual({
      from: '2026-11-01',
      to: '2026-11-01',
    });

    const monthPreset = DATE_PRESETS.find((p) => p.id === 'this_month')!;
    expect(monthPreset.getValue(FIXED_CLOCK)).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });

    const quarterPreset = DATE_PRESETS.find((p) => p.id === 'this_quarter')!;
    expect(quarterPreset.getValue(FIXED_CLOCK)).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
    });
  });
});
