import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  matchesCondition,
  evaluateConditionalRules,
  matchRule,
  resolveFieldInfo,
  getOperatorsForField,
  getDefaultOperatorForField,
  getRuleConditions,
  buildSmartSuggestions,
  type CFFieldInfo,
} from '../conditionalFormatting';
import type { ConditionalColorRule, DataGridColumn } from '../types';

interface Row {
  id: number;
  name: string;
  status: string;
  priority: string;
  dueDate: string;
  progress: number;
  tags?: string[];
}

const columns: DataGridColumn<Row>[] = [
  { id: 'name', header: 'Tên', accessorKey: 'name' },
  {
    id: 'status',
    header: 'Trạng thái',
    accessorKey: 'status',
    editorType: 'select',
    editorOptions: [
      { label: 'Đang làm', value: 'InProgress' },
      { label: 'Hoàn thành', value: 'Done' },
      { label: 'Chờ', value: 'Pending' },
    ],
  },
  { id: 'priority', header: 'Ưu tiên', accessorKey: 'priority' },
  { id: 'dueDate', header: 'Hạn chót', accessorKey: 'dueDate' },
  { id: 'progress', header: 'Tiến độ', accessorKey: 'progress' },
];

const rule = (overrides: Partial<ConditionalColorRule>): ConditionalColorRule => ({
  id: 'r',
  color: '#FEF3C7',
  scope: 'row',
  field: 'status',
  operator: 'equals',
  value: '',
  enabled: true,
  ...overrides,
});

describe('matchesCondition', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 14, 10, 0, 0)); // Thứ Bảy 14/11/2026
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('in / not_in match category values case-insensitively', () => {
    expect(matchesCondition('InProgress', 'in', ['inprogress', 'Pending'])).toBe(true);
    expect(matchesCondition('Done', 'in', ['InProgress'])).toBe(false);
    expect(matchesCondition('Done', 'not_in', ['InProgress'])).toBe(true);
    expect(matchesCondition(['a', 'B'], 'in', ['b'])).toBe(true);
  });

  it('in with no selected values matches nothing (does not paint the whole table)', () => {
    expect(matchesCondition('Done', 'in', [])).toBe(false);
  });

  it('empty text value never matches contains', () => {
    expect(matchesCondition('anything', 'contains', '')).toBe(false);
  });

  it('number comparisons and between', () => {
    expect(matchesCondition(50, 'gte', '50')).toBe(true);
    expect(matchesCondition(49, 'gte', 50)).toBe(false);
    expect(matchesCondition('1,200', 'lte', 1200)).toBe(true);
    expect(matchesCondition(30, 'between', { from: 10, to: 40 })).toBe(true);
    expect(matchesCondition(50, 'between', { from: 10, to: 40 })).toBe(false);
    expect(matchesCondition(5, 'between', { from: '', to: 10 })).toBe(true);
  });

  it('relative date operators', () => {
    expect(matchesCondition('2026-11-13', 'is_past', '')).toBe(true);
    expect(matchesCondition('2026-11-14', 'is_past', '')).toBe(false);
    expect(matchesCondition('2026-11-14T08:00:00', 'is_today', '')).toBe(true);
    expect(matchesCondition('2026-11-20', 'within_next_days', 7)).toBe(true);
    expect(matchesCondition('2026-11-22', 'within_next_days', 7)).toBe(false);
    expect(matchesCondition('2026-11-10', 'within_last_days', 7)).toBe(true);
    expect(matchesCondition('2026-11-09', 'this_week', '')).toBe(true); // Thứ Hai
    expect(matchesCondition('2026-11-16', 'this_week', '')).toBe(false);
    expect(matchesCondition('01/11/2026', 'this_month', '')).toBe(true);
    expect(matchesCondition('2026-11-10', 'between', { from: '2026-11-01', to: '2026-11-12' })).toBe(true);
  });

  it('equals compares numbers numerically and dates by day', () => {
    expect(matchesCondition(5, 'equals', '5.0')).toBe(true);
    expect(matchesCondition('2026-11-14T00:00:00', 'equals', '2026-11-14')).toBe(true);
    expect(matchesCondition('High', 'not_equals', 'high')).toBe(false);
  });

  it('boolean operators', () => {
    expect(matchesCondition(true, 'is_true', null)).toBe(true);
    expect(matchesCondition(false, 'is_false', null)).toBe(true);
  });
});

describe('evaluateConditionalRules', () => {
  const row: Row = { id: 1, name: 'A', status: 'InProgress', priority: 'High', dueDate: '2000-01-01', progress: 20 };

  it('keeps legacy single-condition rules working', () => {
    const res = evaluateConditionalRules(row, [rule({ field: 'priority', operator: 'equals', value: 'High' })], columns);
    expect(res.rowStyle?.backgroundColor).toBe('#FEF3C7');
  });

  it('combines several conditions with all / any', () => {
    const conditions = [
      { id: 'c1', field: 'status', operator: 'in' as const, value: ['InProgress'] },
      { id: 'c2', field: 'progress', operator: 'gte' as const, value: 50 },
    ];
    expect(matchRule(row, rule({ conditions, match: 'all' }), columns).matched).toBe(false);
    expect(matchRule(row, rule({ conditions, match: 'any' }), columns).matched).toBe(true);
  });

  it('value_map paints each category value with its own color', () => {
    const r = rule({ kind: 'value_map', scope: 'status', valueColors: { InProgress: '#E6F7FF', Done: '#DCFCE7' } });
    expect(evaluateConditionalRules(row, [r], columns).cellStyles.status?.backgroundColor).toBe('#E6F7FF');
    expect(evaluateConditionalRules({ ...row, status: 'Pending' }, [r], columns).cellStyles.status).toBeUndefined();
  });

  it('top rule wins for the same property, lower rules still fill other properties', () => {
    const res = evaluateConditionalRules(
      row,
      [
        rule({ id: 'a', field: 'priority', operator: 'equals', value: 'High', color: '#FEE2E2' }),
        rule({ id: 'b', field: 'status', operator: 'in', value: ['InProgress'], color: '#DCFCE7', bold: true }),
      ],
      columns
    );
    expect(res.rowStyle?.backgroundColor).toBe('#FEE2E2');
    expect(res.rowStyle?.fontWeight).toBe(600);
  });

  it('stopIfTrue skips the rules below', () => {
    const res = evaluateConditionalRules(
      row,
      [
        rule({ id: 'a', field: 'priority', operator: 'equals', value: 'High', color: '', stopIfTrue: true }),
        rule({ id: 'b', field: 'status', operator: 'in', value: ['InProgress'], bold: true }),
      ],
      columns
    );
    expect(res.rowStyle?.fontWeight).toBeUndefined();
  });

  it('applies text styles and skips disabled rules', () => {
    const res = evaluateConditionalRules(
      row,
      [
        rule({ id: 'off', enabled: false, field: 'priority', operator: 'equals', value: 'High', color: '#FEE2E2' }),
        rule({ id: 'on', scope: 'name', field: 'priority', operator: 'equals', value: 'High', color: '', textColor: '#DC2626', strikethrough: true }),
      ],
      columns
    );
    expect(res.rowStyle).toBeUndefined();
    expect(res.cellStyles.name).toMatchObject({ color: '#DC2626', textDecoration: 'line-through' });
    expect(res.cellStyles.name.backgroundColor).toBeUndefined();
  });

  it('getRuleConditions falls back to the legacy field/operator/value', () => {
    expect(getRuleConditions(rule({ field: 'x', operator: 'contains', value: 'y' }))).toEqual([
      { id: 'r_c0', field: 'x', operator: 'contains', value: 'y' },
    ]);
  });
});

describe('resolveFieldInfo', () => {
  const data: Row[] = [
    { id: 1, name: 'Alpha', status: 'InProgress', priority: 'High', dueDate: '2026-11-01', progress: 10 },
    { id: 2, name: 'Beta', status: 'InProgress', priority: 'Low', dueDate: '2026-11-02', progress: 20 },
    { id: 3, name: 'Gamma', status: 'Done', priority: 'High', dueDate: '2026-11-03', progress: 30 },
    { id: 4, name: 'Delta', status: 'Archived', priority: 'High', dueDate: '', progress: 40 },
  ];

  it('select column is a category with labels from options plus extra values from data', () => {
    const info = resolveFieldInfo(columns[1], data, columns);
    expect(info.kind).toBe('enum');
    expect(info.categorical).toBe(true);
    expect(info.options.map((o) => o.label)).toEqual(['Đang làm', 'Hoàn thành', 'Chờ', 'Archived']);
    expect(info.options.find((o) => o.value === 'InProgress')?.count).toBe(2);
    expect(getDefaultOperatorForField(info)).toBe('in');
  });

  it('plain text column with repeated values is treated as a category', () => {
    const info = resolveFieldInfo(columns[2], data, columns);
    expect(info.kind).toBe('text');
    expect(info.categorical).toBe(true);
    expect(getOperatorsForField(info)[0]).toBe('in');
  });

  it('unique text stays free text', () => {
    const info = resolveFieldInfo(columns[0], data, columns);
    expect(info.categorical).toBe(false);
    expect(getDefaultOperatorForField(info)).toBe('contains');
  });

  it('infers date and number columns from data', () => {
    expect(resolveFieldInfo(columns[3], data, columns).kind).toBe('date');
    expect(resolveFieldInfo(columns[4], data, columns).kind).toBe('number');
  });
});

describe('buildSmartSuggestions', () => {
  const field = (over: Partial<CFFieldInfo>): CFFieldInfo => ({ id: 'x', label: 'X', kind: 'text', categorical: false, options: [], ...over });

  it('suggests overdue / due soon (excluding done items), high priority, unassigned and done', () => {
    const fields = [
      field({ id: 'dueDate', label: 'Hạn chót', kind: 'date' }),
      field({ id: 'status', label: 'Trạng thái', kind: 'enum', categorical: true, options: [
        { value: 'Open', label: 'Mở', count: 2 },
        { value: 'Done', label: 'Hoàn thành', count: 1 },
      ] }),
      field({ id: 'priority', label: 'Ưu tiên', kind: 'enum', categorical: true, options: [
        { value: 'High', label: 'Cao', count: 1 },
        { value: 'Low', label: 'Thấp', count: 1 },
      ] }),
      field({ id: 'assignee', label: 'Người phụ trách' }),
    ];
    const s = buildSmartSuggestions(fields);
    expect(s.map((x) => x.key)).toEqual(['overdue', 'due-soon', 'high-priority', 'unassigned', 'done']);
    expect(s[0].rule.conditions).toEqual([
      expect.objectContaining({ field: 'dueDate', operator: 'is_past' }),
      expect.objectContaining({ field: 'status', operator: 'not_in', value: ['Done'] }),
    ]);
    expect(s[2].rule.conditions?.[0]).toMatchObject({ field: 'priority', operator: 'in', value: ['High'] });
  });

  it('suggests nothing for columns without meaning', () => {
    expect(buildSmartSuggestions([field({ id: 'createdAt', label: 'Ngày tạo', kind: 'date' })])).toEqual([]);
  });
});
