import React from 'react';
import {
  ConditionalColorRule,
  ConditionalCondition,
  Operator,
  DataGridColumn,
} from './types';
import { resolveColumnFilterType } from './filter/filterConstants';
import { formatHeaderTitle } from './excelUtils';

// =====================================================================
// Field kinds & operator metadata
// =====================================================================

/** Kiểu dữ liệu của một trường, quyết định toán tử & ô nhập giá trị */
export type CFValueKind = 'text' | 'number' | 'date' | 'enum' | 'boolean';

/** Loại ô nhập giá trị mà một toán tử cần */
export type CFValueInput = 'none' | 'text' | 'number' | 'date' | 'days' | 'option' | 'options' | 'range';

export interface OperatorOption {
  value: Operator;
  label: string;
  category: 'text' | 'date' | 'number' | 'enum' | 'boolean' | 'general';
  requiresValue: boolean;
}

export const OPERATOR_OPTIONS: OperatorOption[] = [
  // Chung
  { value: 'is_empty', label: 'Để trống', category: 'general', requiresValue: false },
  { value: 'is_not_empty', label: 'Không để trống', category: 'general', requiresValue: false },

  // Danh mục
  { value: 'in', label: 'Là một trong', category: 'enum', requiresValue: true },
  { value: 'not_in', label: 'Không thuộc', category: 'enum', requiresValue: true },

  // Văn bản
  { value: 'equals', label: 'Bằng (=)', category: 'text', requiresValue: true },
  { value: 'not_equals', label: 'Khác (≠)', category: 'text', requiresValue: true },
  { value: 'contains', label: 'Chứa từ khóa', category: 'text', requiresValue: true },
  { value: 'not_contains', label: 'Không chứa từ khóa', category: 'text', requiresValue: true },
  { value: 'starts_with', label: 'Bắt đầu bằng', category: 'text', requiresValue: true },
  { value: 'ends_with', label: 'Kết thúc bằng', category: 'text', requiresValue: true },

  // Số
  { value: 'greater_than', label: 'Lớn hơn (>)', category: 'number', requiresValue: true },
  { value: 'gte', label: 'Lớn hơn hoặc bằng (≥)', category: 'number', requiresValue: true },
  { value: 'less_than', label: 'Nhỏ hơn (<)', category: 'number', requiresValue: true },
  { value: 'lte', label: 'Nhỏ hơn hoặc bằng (≤)', category: 'number', requiresValue: true },
  { value: 'between', label: 'Trong khoảng', category: 'number', requiresValue: true },

  // Ngày
  { value: 'is_past', label: 'Đã qua (trước hôm nay)', category: 'date', requiresValue: false },
  { value: 'is_today', label: 'Hôm nay', category: 'date', requiresValue: false },
  { value: 'is_tomorrow', label: 'Ngày mai', category: 'date', requiresValue: false },
  { value: 'is_yesterday', label: 'Hôm qua', category: 'date', requiresValue: false },
  { value: 'within_next_days', label: 'Trong N ngày tới', category: 'date', requiresValue: true },
  { value: 'within_last_days', label: 'Trong N ngày qua', category: 'date', requiresValue: true },
  { value: 'this_week', label: 'Tuần này', category: 'date', requiresValue: false },
  { value: 'this_month', label: 'Tháng này', category: 'date', requiresValue: false },
  { value: 'is_future', label: 'Sau hôm nay', category: 'date', requiresValue: false },
  { value: 'before', label: 'Trước ngày', category: 'date', requiresValue: true },
  { value: 'after', label: 'Sau ngày', category: 'date', requiresValue: true },

  // Boolean
  { value: 'is_true', label: 'Có / Đúng', category: 'boolean', requiresValue: false },
  { value: 'is_false', label: 'Không / Sai', category: 'boolean', requiresValue: false },
];

export const OPERATOR_LABEL_MAP: Record<Operator, string> = OPERATOR_OPTIONS.reduce(
  (acc, opt) => {
    acc[opt.value] = opt.label;
    return acc;
  },
  {} as Record<Operator, string>
);

const DATE_OPERATORS: Operator[] = [
  'is_past', 'is_today', 'is_tomorrow', 'is_yesterday', 'within_next_days', 'within_last_days',
  'this_week', 'this_month', 'is_future', 'before', 'after', 'between', 'is_empty', 'is_not_empty',
];

/** Danh sách toán tử phù hợp cho từng kiểu trường (thứ tự = thứ tự hiển thị) */
export const OPERATORS_BY_KIND: Record<CFValueKind, Operator[]> = {
  enum: ['in', 'not_in', 'equals', 'not_equals', 'is_empty', 'is_not_empty'],
  text: ['contains', 'not_contains', 'equals', 'not_equals', 'starts_with', 'ends_with', 'in', 'not_in', 'is_empty', 'is_not_empty'],
  number: ['greater_than', 'gte', 'less_than', 'lte', 'equals', 'not_equals', 'between', 'is_empty', 'is_not_empty'],
  date: DATE_OPERATORS,
  boolean: ['is_true', 'is_false', 'is_empty', 'is_not_empty'],
};

export const DEFAULT_OPERATOR_BY_KIND: Record<CFValueKind, Operator> = {
  enum: 'in',
  text: 'contains',
  number: 'greater_than',
  date: 'is_past',
  boolean: 'is_true',
};

export const KIND_LABEL: Record<CFValueKind, string> = {
  enum: 'Danh mục',
  text: 'Văn bản',
  number: 'Số',
  date: 'Ngày',
  boolean: 'Có/Không',
};

/** Ô nhập giá trị cần cho một toán tử trên một kiểu trường */
export function getValueInput(operator: Operator, kind: CFValueKind): CFValueInput {
  const op = OPERATOR_OPTIONS.find((o) => o.value === operator);
  if (op && !op.requiresValue) return 'none';
  switch (operator) {
    case 'in':
    case 'not_in':
      return 'options';
    case 'between':
      return 'range';
    case 'within_next_days':
    case 'within_last_days':
      return 'days';
    case 'before':
    case 'after':
      return 'date';
    case 'greater_than':
    case 'gte':
    case 'less_than':
    case 'lte':
      return 'number';
    case 'equals':
    case 'not_equals':
      if (kind === 'enum') return 'option';
      if (kind === 'number') return 'number';
      if (kind === 'date') return 'date';
      return 'text';
    default:
      return 'text';
  }
}

/** Giá trị mặc định khi đổi toán tử */
export function getDefaultValue(operator: Operator): any {
  switch (operator) {
    case 'in':
    case 'not_in':
      return [];
    case 'between':
      return { from: '', to: '' };
    case 'within_next_days':
    case 'within_last_days':
      return 7;
    default:
      return '';
  }
}

// =====================================================================
// Color Presets (Pastel Enterprise Palette)
// =====================================================================

export interface ColorPreset {
  id: string;
  name: string;
  hex: string;
  borderColor: string;
  textColorLight: string;
  textColorDark: string;
  darkBg: string;
}

export const PRESET_COLORS: ColorPreset[] = [
  { id: 'rose', name: 'Hồng', hex: '#FFF0F6', borderColor: '#FFADD2', textColorLight: '#E11D48', textColorDark: '#FDA4AF', darkBg: 'rgba(225, 29, 72, 0.22)' },
  { id: 'red', name: 'Đỏ', hex: '#FEE2E2', borderColor: '#FCA5A5', textColorLight: '#DC2626', textColorDark: '#FCA5A5', darkBg: 'rgba(220, 38, 38, 0.25)' },
  { id: 'orange', name: 'Cam', hex: '#FFEDD5', borderColor: '#FDBA74', textColorLight: '#EA580C', textColorDark: '#FDBA74', darkBg: 'rgba(234, 88, 12, 0.22)' },
  { id: 'amber', name: 'Vàng', hex: '#FEF3C7', borderColor: '#FCD34D', textColorLight: '#D97706', textColorDark: '#FCD34D', darkBg: 'rgba(217, 119, 6, 0.22)' },
  { id: 'emerald', name: 'Xanh lá', hex: '#DCFCE7', borderColor: '#86EFAC', textColorLight: '#16A34A', textColorDark: '#86EFAC', darkBg: 'rgba(22, 163, 74, 0.22)' },
  { id: 'mint', name: 'Xanh ngọc', hex: '#E6FFFA', borderColor: '#81E6D9', textColorLight: '#0D9488', textColorDark: '#5EEAD4', darkBg: 'rgba(13, 148, 136, 0.22)' },
  { id: 'sky', name: 'Xanh dương', hex: '#E6F7FF', borderColor: '#91CAFF', textColorLight: '#0284C7', textColorDark: '#7DD3FC', darkBg: 'rgba(2, 132, 199, 0.22)' },
  { id: 'purple', name: 'Tím', hex: '#EDE9FE', borderColor: '#C4B5FD', textColorLight: '#7C3AED', textColorDark: '#C4B5FD', darkBg: 'rgba(124, 58, 237, 0.22)' },
  { id: 'slate', name: 'Xám', hex: '#F1F5F9', borderColor: '#CBD5E1', textColorLight: '#475569', textColorDark: '#CBD5E1', darkBg: 'rgba(71, 85, 105, 0.25)' },
];

function isDarkMode(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
}

function findPreset(color: string): ColorPreset | undefined {
  const c = color.toLowerCase();
  return PRESET_COLORS.find(
    (p) => p.hex.toLowerCase() === c || p.id === color || p.textColorLight.toLowerCase() === c
  );
}

const LIGHT_BASE: [number, number, number] = [255, 255, 255];
const DARK_BASE: [number, number, number] = [15, 23, 42]; // slate-900 (nền grid ở dark mode)

/** Parse #RGB/#RRGGBB/#RRGGBBAA/rgb()/rgba() → [r, g, b, a] */
function parseColor(color: string): [number, number, number, number] | null {
  const c = color.trim();
  let m = c.match(/^#([0-9a-f]{3})$/i);
  if (m) {
    const [r, g, b] = m[1].split('').map((x) => parseInt(x + x, 16));
    return [r, g, b, 1];
  }
  m = c.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (m) {
    const n = m[1];
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16), m[2] ? parseInt(m[2], 16) / 255 : 1];
  }
  m = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
  return null;
}

/**
 * Trộn màu bán trong suốt lên nền grid thành màu đặc. Cần thiết vì ô của dòng
 * dùng `bg-inherit`: màu trong suốt sẽ bị chồng 2 lớp (dòng + ô) và đậm gấp đôi.
 */
function toOpaque(color: string, dark: boolean): string {
  const parsed = parseColor(color);
  if (!parsed || parsed[3] >= 1) return color;
  const [r, g, b, a] = parsed;
  const base = dark ? DARK_BASE : LIGHT_BASE;
  const mix = (v: number, i: number) => Math.round(v * a + base[i] * (1 - a));
  return `rgb(${mix(r, 0)}, ${mix(g, 1)}, ${mix(b, 2)})`;
}

/** Màu nền (hỗ trợ light / dark mode). '' hoặc 'none' = không tô nền */
export function getStyleFromColor(color: string): {
  backgroundColor?: string;
  borderColor?: string;
} {
  if (!color || color === 'none') return {};
  const preset = findPreset(color);
  const dark = isDarkMode();

  if (preset) {
    return {
      backgroundColor: dark ? toOpaque(preset.darkBg, true) : preset.hex,
      borderColor: preset.borderColor,
    };
  }

  // Màu tùy chọn: ở dark mode pha với nền tối để không chói / mất tương phản chữ
  if (dark && /^#[0-9a-f]{6}$/i.test(color)) {
    return { backgroundColor: toOpaque(`${color}38`, true) };
  }
  return { backgroundColor: toOpaque(color, dark) };
}

/** Màu chữ (hỗ trợ light / dark mode) */
export function getTextColor(color?: string): string | undefined {
  if (!color || color === 'none') return undefined;
  const preset = findPreset(color);
  if (preset) return isDarkMode() ? preset.textColorDark : preset.textColorLight;
  return color;
}

/**
 * Màu nền cho một giá trị danh mục: dùng màu của option nếu có (pha nhạt),
 * nếu không lấy lần lượt theo bảng màu pastel.
 */
export function suggestColorForOption(option: { color?: string }, index: number): string {
  if (option.color && /^#[0-9a-f]{6}$/i.test(option.color)) {
    return `${option.color}2E`; // ~18% opacity, đọc tốt cả light & dark
  }
  return PRESET_COLORS[index % PRESET_COLORS.length].hex;
}

// =====================================================================
// Value extraction & date helpers
// =====================================================================

/**
 * Extracts cell value from row according to Column accessor
 */
export function extractCellValue<T = any>(row: T, fieldKey: string, columns: DataGridColumn<T>[]): any {
  const col = columns.find((c) => c.id === fieldKey || c.accessorKey === fieldKey);
  if (col) {
    if (col.accessorFn) return col.accessorFn(row);
    if (col.accessorKey) return (row as any)[col.accessorKey];
  }
  return (row as any)?.[fieldKey];
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;
const DMY_DATE_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/;

/** Parse một giá trị ngày về 00:00 giờ địa phương; null nếu không phải ngày */
export function parseDateToMidnight(d: any): Date | null {
  if (d === null || d === undefined || d === '') return null;
  let parsed: Date | null = null;

  if (d instanceof Date) {
    parsed = new Date(d.getTime());
  } else if (typeof d === 'string') {
    const s = d.trim();
    const iso = s.match(ISO_DATE_RE);
    const dmy = s.match(DMY_DATE_RE);
    if (iso && s.length <= 10) {
      parsed = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    } else if (iso) {
      parsed = new Date(s);
    } else if (dmy) {
      parsed = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    } else {
      return null;
    }
  } else {
    return null;
  }

  if (!parsed || isNaN(parsed.getTime())) return null;
  parsed.setHours(0, 0, 0, 0);
  return parsed;
}

function getTodayMidnight(): Date {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now;
}

function addDays(d: Date, days: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

function toNumber(v: any): number {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined) return NaN;
  const s = String(v).replace(/,/g, '').trim();
  if (s === '') return NaN;
  return Number(s);
}

function normalizeStr(v: any): string {
  return String(v ?? '').trim().toLowerCase();
}

function isEmptyValue(v: any): boolean {
  return (
    v === null ||
    v === undefined ||
    (typeof v === 'string' && v.trim() === '') ||
    (Array.isArray(v) && v.length === 0)
  );
}

/** Chuẩn hóa ô dạng mảng (tags, nhiều người…) thành danh sách chuỗi */
function cellValues(v: any): string[] {
  if (Array.isArray(v)) {
    return v.map((x) => normalizeStr(typeof x === 'object' && x !== null ? x.value ?? x.label ?? x.name ?? x.id : x));
  }
  return [normalizeStr(v)];
}

// =====================================================================
// Condition matching
// =====================================================================

/**
 * Evaluates whether a raw cell value satisfies an operator & rule value
 */
export function matchesCondition(cellValue: any, operator: Operator, ruleValue: any): boolean {
  const empty = isEmptyValue(cellValue);

  if (operator === 'is_empty') return empty;
  if (operator === 'is_not_empty') return !empty;

  // Boolean
  if (operator === 'is_true' || operator === 'is_false') {
    const truthy =
      cellValue === true ||
      cellValue === 1 ||
      ['true', '1', 'yes', 'có', 'x'].includes(normalizeStr(cellValue));
    return operator === 'is_true' ? truthy : !truthy;
  }

  // Danh mục: chưa chọn giá trị nào → không khớp (tránh tô cả bảng)
  if (operator === 'in' || operator === 'not_in') {
    const selected = (Array.isArray(ruleValue) ? ruleValue : isEmptyValue(ruleValue) ? [] : [ruleValue]).map(normalizeStr);
    if (selected.length === 0) return false;
    if (empty) return operator === 'not_in';
    const hit = cellValues(cellValue).some((v) => selected.includes(v));
    return operator === 'in' ? hit : !hit;
  }

  if (empty) return false;

  // Ngày
  if (
    operator === 'is_today' ||
    operator === 'is_yesterday' ||
    operator === 'is_tomorrow' ||
    operator === 'is_past' ||
    operator === 'is_future' ||
    operator === 'within_next_days' ||
    operator === 'within_last_days' ||
    operator === 'this_week' ||
    operator === 'this_month' ||
    operator === 'before' ||
    operator === 'after'
  ) {
    const cellDate = parseDateToMidnight(cellValue);
    if (!cellDate) return false;
    const t = cellDate.getTime();
    const today = getTodayMidnight();

    switch (operator) {
      case 'is_today':
        return t === today.getTime();
      case 'is_yesterday':
        return t === addDays(today, -1).getTime();
      case 'is_tomorrow':
        return t === addDays(today, 1).getTime();
      case 'is_past':
        return t < today.getTime();
      case 'is_future':
        return t > today.getTime();
      case 'within_next_days': {
        const n = toNumber(ruleValue);
        if (isNaN(n) || n < 0) return false;
        return t >= today.getTime() && t <= addDays(today, n).getTime();
      }
      case 'within_last_days': {
        const n = toNumber(ruleValue);
        if (isNaN(n) || n < 0) return false;
        return t <= today.getTime() && t >= addDays(today, -n).getTime();
      }
      case 'this_week': {
        // Tuần bắt đầu từ thứ Hai
        const mondayOffset = (today.getDay() + 6) % 7;
        const start = addDays(today, -mondayOffset);
        return t >= start.getTime() && t <= addDays(start, 6).getTime();
      }
      case 'this_month':
        return cellDate.getFullYear() === today.getFullYear() && cellDate.getMonth() === today.getMonth();
      case 'before': {
        const target = parseDateToMidnight(ruleValue);
        return target ? t < target.getTime() : false;
      }
      case 'after': {
        const target = parseDateToMidnight(ruleValue);
        return target ? t > target.getTime() : false;
      }
    }
  }

  // Khoảng: số nếu cả ô và mốc đều là số, ngược lại so sánh theo ngày
  if (operator === 'between') {
    const range = (ruleValue && typeof ruleValue === 'object' ? ruleValue : {}) as { from?: any; to?: any };
    const hasFrom = !isEmptyValue(range.from);
    const hasTo = !isEmptyValue(range.to);
    if (!hasFrom && !hasTo) return false;

    const num = toNumber(cellValue);
    const fromNum = toNumber(range.from);
    const toNum = toNumber(range.to);
    const numericRange = (!hasFrom || !isNaN(fromNum)) && (!hasTo || !isNaN(toNum));
    if (!isNaN(num) && numericRange) {
      if (hasFrom && num < fromNum) return false;
      if (hasTo && num > toNum) return false;
      return true;
    }

    const cellDate = parseDateToMidnight(cellValue);
    if (!cellDate) return false;
    const fromDate = hasFrom ? parseDateToMidnight(range.from) : null;
    const toDate = hasTo ? parseDateToMidnight(range.to) : null;
    if (fromDate && cellDate.getTime() < fromDate.getTime()) return false;
    if (toDate && cellDate.getTime() > toDate.getTime()) return false;
    return Boolean(fromDate || toDate);
  }

  // Số
  if (operator === 'greater_than' || operator === 'gte' || operator === 'less_than' || operator === 'lte') {
    const numCell = toNumber(cellValue);
    const numRule = toNumber(ruleValue);
    if (isNaN(numCell) || isNaN(numRule)) return false;
    if (operator === 'greater_than') return numCell > numRule;
    if (operator === 'gte') return numCell >= numRule;
    if (operator === 'less_than') return numCell < numRule;
    return numCell <= numRule;
  }

  // Bằng / Khác: so sánh số khi cả hai là số, so sánh ngày khi cả hai là ngày, còn lại so chuỗi
  if (operator === 'equals' || operator === 'not_equals') {
    if (isEmptyValue(ruleValue)) return false;
    let eq: boolean;
    const numCell = toNumber(cellValue);
    const numRule = toNumber(ruleValue);
    const dCell = typeof cellValue === 'number' ? null : parseDateToMidnight(cellValue);
    const dRule = typeof ruleValue === 'number' ? null : parseDateToMidnight(ruleValue);
    if (!isNaN(numCell) && !isNaN(numRule)) {
      eq = numCell === numRule;
    } else if (dCell && dRule) {
      eq = dCell.getTime() === dRule.getTime();
    } else {
      const target = normalizeStr(ruleValue);
      eq = cellValues(cellValue).some((v) => v === target);
    }
    return operator === 'equals' ? eq : !eq;
  }

  // Văn bản
  const strCell = normalizeStr(Array.isArray(cellValue) ? cellValue.join(', ') : cellValue);
  const strRule = normalizeStr(ruleValue);
  if (strRule === '') return false;

  switch (operator) {
    case 'contains':
      return strCell.includes(strRule);
    case 'not_contains':
      return !strCell.includes(strRule);
    case 'starts_with':
      return strCell.startsWith(strRule);
    case 'ends_with':
      return strCell.endsWith(strRule);
    default:
      return false;
  }
}

// =====================================================================
// Rule helpers
// =====================================================================

/** Danh sách điều kiện của quy tắc (tương thích quy tắc cũ chỉ có field/operator/value) */
export function getRuleConditions(rule: ConditionalColorRule): ConditionalCondition[] {
  if (rule.conditions && rule.conditions.length > 0) return rule.conditions;
  return [{ id: `${rule.id}_c0`, field: rule.field, operator: rule.operator, value: rule.value }];
}

/** Tìm màu nền value_map cho một giá trị ô */
function lookupValueColor(rule: ConditionalColorRule, cellValue: any): string | undefined {
  const map = rule.valueColors;
  if (!map || isEmptyValue(cellValue)) return undefined;
  const values = cellValues(cellValue);
  for (const [key, color] of Object.entries(map)) {
    if (color && values.includes(normalizeStr(key))) return color;
  }
  return undefined;
}

export interface RuleMatchResult {
  matched: boolean;
  /** Màu nền áp dụng ('' = chỉ định dạng chữ) */
  backgroundColor?: string;
}

/** Kiểm tra một quy tắc trên một dòng (bỏ qua trạng thái bật/tắt và thứ tự ưu tiên) */
export function matchRule<T = any>(row: T, rule: ConditionalColorRule, columns: DataGridColumn<T>[]): RuleMatchResult {
  if (rule.kind === 'value_map') {
    const color = lookupValueColor(rule, extractCellValue(row, rule.field, columns));
    return color ? { matched: true, backgroundColor: color } : { matched: false };
  }

  const conditions = getRuleConditions(rule).filter((c) => c.field);
  if (conditions.length === 0) return { matched: false };

  const test = (c: ConditionalCondition) =>
    matchesCondition(extractCellValue(row, c.field, columns), c.operator, c.value);
  const matched = rule.match === 'any' ? conditions.some(test) : conditions.every(test);
  return matched ? { matched: true, backgroundColor: rule.color } : { matched: false };
}

/** CSS cho một quy tắc đã khớp */
export function buildRuleStyle(rule: ConditionalColorRule, backgroundColor?: string): {
  style: React.CSSProperties;
  borderColor?: string;
} {
  const style: React.CSSProperties = {};
  const bg = getStyleFromColor(backgroundColor ?? '');
  if (bg.backgroundColor) style.backgroundColor = bg.backgroundColor;
  const text = getTextColor(rule.textColor);
  if (text) {
    style.color = text;
  } else if (style.backgroundColor) {
    // Bảo vệ độ tương phản WCAG: nền sáng (pastel) mà không có màu chữ riêng luôn dùng chữ slate đậm
    const parsedBg = parseColor(style.backgroundColor);
    if (parsedBg) {
      const [r, g, b, a] = parsedBg;
      if (a >= 0.6 && (r * 299 + g * 587 + b * 114) / 1000 > 180) {
        style.color = '#0f172a';
      }
    }
  }
  if (rule.bold) style.fontWeight = 600;
  if (rule.italic) style.fontStyle = 'italic';
  if (rule.strikethrough) style.textDecoration = 'line-through';
  return { style, borderColor: bg.borderColor };
}

export interface EvaluatedRowFormatting {
  rowStyle?: React.CSSProperties;
  rowBorderColor?: string;
  cellStyles: Record<string, React.CSSProperties>;
}

/** Gán các thuộc tính chưa có (quy tắc ở trên được ưu tiên) */
function assignMissing(target: React.CSSProperties, source: React.CSSProperties) {
  for (const [k, v] of Object.entries(source)) {
    if ((target as any)[k] === undefined) (target as any)[k] = v;
  }
}

/**
 * Evaluates all enabled conditional formatting rules for a given row.
 * Quy tắc nằm trên có độ ưu tiên cao hơn (giống Excel): với cùng một vùng
 * (cả dòng hoặc một ô), thuộc tính đã được quy tắc trên đặt sẽ không bị ghi đè.
 */
export function evaluateConditionalRules<T = any>(
  row: T,
  rules: ConditionalColorRule[],
  columns: DataGridColumn<T>[]
): EvaluatedRowFormatting {
  const result: EvaluatedRowFormatting = {
    cellStyles: {},
  };

  if (!rules || rules.length === 0) return result;

  for (const rule of rules) {
    if (!rule.enabled) continue;

    const { matched, backgroundColor } = matchRule(row, rule, columns);
    if (!matched) continue;

    const { style, borderColor } = buildRuleStyle(rule, backgroundColor);

    if (rule.scope === 'row' || !rule.scope) {
      result.rowStyle = result.rowStyle ?? {};
      assignMissing(result.rowStyle, style);
      if (borderColor && !result.rowBorderColor && style.backgroundColor) {
        result.rowBorderColor = borderColor;
      }
    } else {
      result.cellStyles[rule.scope] = result.cellStyles[rule.scope] ?? {};
      assignMissing(result.cellStyles[rule.scope], style);
    }

    if (rule.stopIfTrue) break;
  }

  return result;
}

// =====================================================================
// Field info (kiểu dữ liệu + danh sách giá trị) cho UI
// =====================================================================

export interface CFOption {
  value: string;
  label: string;
  color?: string;
  count: number;
}

export interface CFFieldInfo {
  id: string;
  label: string;
  kind: CFValueKind;
  /** Có thể chọn giá trị từ danh sách (cột danh mục hoặc text ít giá trị) */
  categorical: boolean;
  options: CFOption[];
}

const MAX_CATEGORICAL_DISTINCT = 30;

/** Loại bỏ cột kỹ thuật (STT, thao tác…) khỏi danh sách trường */
export function isEligibleFormattingColumn<T>(col: DataGridColumn<T>): boolean {
  if (!col.id || col.id === '__stt__' || col.id === 'actions' || col.id === '__select__') return false;
  const headerStr = typeof col.header === 'string' ? col.header.toLowerCase().trim() : '';
  if (headerStr === 'thao tác' || headerStr === 'hành động') return false;
  return true;
}

export function getColumnTitle<T>(col: DataGridColumn<T>): string {
  return typeof col.header === 'string' && col.header.trim() ? String(formatHeaderTitle(col.header)) : col.id;
}

function baseKindFromColumn<T>(col: DataGridColumn<T>): CFValueKind | null {
  const hasExplicitType =
    !!col.filterType || !!col.editorType || !!col.editorOptions || !!col.filterOptions;
  if (!hasExplicitType) return null;
  const t = resolveColumnFilterType(col);
  if (t === 'currency') return 'number';
  if (t === 'datetime') return 'date';
  if (t === 'enum') return 'enum';
  if (t === 'number' || t === 'date' || t === 'boolean') return t;
  return col.editorType === 'text' ? 'text' : null;
}

function inferKindFromValues(values: any[]): CFValueKind {
  const sample = values.filter((v) => !isEmptyValue(v) && !Array.isArray(v)).slice(0, 200);
  if (sample.length === 0) return 'text';
  if (sample.every((v) => typeof v === 'boolean')) return 'boolean';
  if (sample.every((v) => typeof v === 'number')) return 'number';
  if (sample.every((v) => v instanceof Date || (typeof v === 'string' && (ISO_DATE_RE.test(v.trim()) || DMY_DATE_RE.test(v.trim()))))) {
    return 'date';
  }
  return 'text';
}

function optionLabel(raw: any): string {
  if (raw && typeof raw === 'object') return String(raw.label ?? raw.name ?? raw.value ?? raw.id ?? '');
  return String(raw);
}

function optionValue(raw: any): string {
  if (raw && typeof raw === 'object') return String(raw.value ?? raw.id ?? raw.name ?? raw.label ?? '');
  return String(raw);
}

/**
 * Xác định kiểu dữ liệu và danh sách giá trị của một cột: ưu tiên metadata
 * (editorType / filterType / options), bổ sung giá trị thực có trong dữ liệu.
 */
export function resolveFieldInfo<T = any>(
  col: DataGridColumn<T>,
  data: T[] = [],
  columns: DataGridColumn<T>[] = [col]
): CFFieldInfo {
  const rawValues = data.map((row) => extractCellValue(row, col.id, columns));
  const kind: CFValueKind = baseKindFromColumn(col) ?? inferKindFromValues(rawValues);

  const byKey = new Map<string, CFOption>();
  const staticOptions: { value: any; label: string; color?: string }[] = [
    ...(Array.isArray(col.filterOptions) ? col.filterOptions : []),
    ...(Array.isArray(col.editorOptions) ? col.editorOptions : []),
  ];
  staticOptions.forEach((o) => {
    const key = normalizeStr(o.value);
    if (key === '' || byKey.has(key)) return;
    byKey.set(key, { value: String(o.value), label: o.label || String(o.value), color: o.color, count: 0 });
  });
  const staticCount = byKey.size;

  let nonEmptyRows = 0;
  rawValues.forEach((v) => {
    if (isEmptyValue(v)) return;
    nonEmptyRows += 1;
    const items = Array.isArray(v) ? v : [v];
    items.forEach((item) => {
      if (isEmptyValue(item)) return;
      const value = optionValue(item);
      const key = normalizeStr(value);
      if (key === '') return;
      const existing = byKey.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        const label = col.formatValue && typeof item !== 'object' ? col.formatValue(item) : optionLabel(item);
        byKey.set(key, { value, label: label || value, count: 1 });
      }
    });
  });

  const all = Array.from(byKey.values());
  const staticPart = all.slice(0, staticCount);
  const dataPart = all.slice(staticCount).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi'));
  const options = [...staticPart, ...dataPart];

  const distinctFromData = dataPart.length + staticPart.filter((o) => o.count > 0).length;
  const categorical =
    kind === 'enum' ||
    staticCount > 0 ||
    (kind === 'text' && distinctFromData > 0 && distinctFromData <= MAX_CATEGORICAL_DISTINCT && distinctFromData < nonEmptyRows);

  return {
    id: col.id,
    label: getColumnTitle(col),
    kind,
    categorical,
    options: categorical || kind === 'text' ? options.slice(0, 200) : [],
  };
}

/** Toán tử dùng được cho một trường */
export function getOperatorsForField(info?: CFFieldInfo): Operator[] {
  if (!info) return OPERATORS_BY_KIND.text;
  if (info.kind === 'text' && info.categorical) {
    // Text ít giá trị: ưu tiên chọn từ danh sách
    return ['in', 'not_in', 'contains', 'not_contains', 'equals', 'not_equals', 'starts_with', 'ends_with', 'is_empty', 'is_not_empty'];
  }
  return OPERATORS_BY_KIND[info.kind];
}

/** Toán tử mặc định khi chọn một trường */
export function getDefaultOperatorForField(info?: CFFieldInfo): Operator {
  if (!info) return 'contains';
  if (info.categorical) return 'in';
  return DEFAULT_OPERATOR_BY_KIND[info.kind];
}

/** Ô nhập giá trị cho một điều kiện trên trường cụ thể */
export function getValueInputForField(operator: Operator, info?: CFFieldInfo): CFValueInput {
  const input = getValueInput(operator, info?.kind ?? 'text');
  if (input === 'text' && info?.categorical && (operator === 'equals' || operator === 'not_equals')) {
    return 'option';
  }
  return input;
}

// =====================================================================
// Ngôn ngữ thân thiện cho người dùng không chuyên
// =====================================================================

/**
 * Cụm từ của toán tử để ghép thành câu "Khi <cột> <cụm từ> <giá trị>".
 * `{n}` được thay bằng số ngày khi hiển thị tóm tắt.
 */
export const OPERATOR_PHRASE: Record<Operator, string> = {
  is_empty: 'đang để trống',
  is_not_empty: 'đã có giá trị',
  in: 'là',
  not_in: 'không phải là',
  equals: 'đúng bằng',
  not_equals: 'khác',
  contains: 'có chứa',
  not_contains: 'không chứa',
  starts_with: 'bắt đầu bằng',
  ends_with: 'kết thúc bằng',
  greater_than: 'lớn hơn',
  gte: 'lớn hơn hoặc bằng',
  less_than: 'nhỏ hơn',
  lte: 'nhỏ hơn hoặc bằng',
  between: 'nằm trong khoảng',
  before: 'trước ngày',
  after: 'sau ngày',
  is_today: 'là hôm nay',
  is_yesterday: 'là hôm qua',
  is_tomorrow: 'là ngày mai',
  is_past: 'đã qua (trước hôm nay)',
  is_future: 'sau hôm nay',
  within_next_days: 'trong {n} ngày tới',
  within_last_days: 'trong {n} ngày qua',
  this_week: 'thuộc tuần này',
  this_month: 'thuộc tháng này',
  is_true: 'là Có',
  is_false: 'là Không',
};

/** Nhãn toán tử trong ô chọn (thay {n} bằng "N") */
export function getOperatorPhrase(operator: Operator, days?: number | string): string {
  const phrase = OPERATOR_PHRASE[operator] ?? OPERATOR_LABEL_MAP[operator] ?? operator;
  return phrase.replace('{n}', days === undefined || days === '' ? 'N' : String(days));
}

export interface CFSuggestion {
  key: string;
  title: string;
  description: string;
  tone: 'danger' | 'warning' | 'success' | 'muted';
  rule: Omit<ConditionalColorRule, 'id'>;
}

const DUE_FIELD_RE = /(due|deadline|enddate|end_date|finish|golive|go_live|go-live|hạn|kết thúc|ket_thuc)/i;
const PRIORITY_FIELD_RE = /(ưu tiên|uu_tien|priority|mức độ|muc_do|severity|nghiêm trọng)/i;
const STATUS_FIELD_RE = /(trạng thái|trang_thai|status|state|tình trạng)/i;
const ASSIGNEE_FIELD_RE = /(phụ trách|assignee|assigned|người thực hiện|người xử lý|owner|pic)/i;
const HIGH_VALUE_RE = /^(cao|rất cao|high|highest|very high|khẩn|khẩn cấp|gấp|urgent|critical|nghiêm trọng|blocker)$/i;
const DONE_VALUE_RE = /^(done|closed|completed|complete|resolved|finished|hoàn thành|đã hoàn thành|xong|đã xong|đóng|đã đóng|đã giải quyết)$/i;

const optionMatches = (o: CFOption, re: RegExp) => re.test(o.label.trim()) || re.test(o.value.trim());

function presetById(id: string): ColorPreset {
  return PRESET_COLORS.find((p) => p.id === id) ?? PRESET_COLORS[0];
}

function conditionRule(
  name: string,
  conditions: Omit<ConditionalCondition, 'id'>[],
  style: Partial<ConditionalColorRule>
): Omit<ConditionalColorRule, 'id'> {
  const conds = conditions.map((c, i) => ({ ...c, id: `cond_${i}` }));
  return {
    kind: 'condition',
    name,
    color: '',
    scope: 'row',
    field: conds[0].field,
    operator: conds[0].operator,
    value: conds[0].value,
    conditions: conds,
    match: 'all',
    enabled: true,
    ...style,
  };
}

/**
 * Gợi ý quy tắc "làm nổi bật" dựa trên tên cột và giá trị thực có trong bảng,
 * để người dùng chỉ cần bấm một lần thay vì tự dựng điều kiện.
 */
export function buildSmartSuggestions(fields: CFFieldInfo[]): CFSuggestion[] {
  const out: CFSuggestion[] = [];
  const text = (f: CFFieldInfo) => `${f.id} ${f.label}`;

  const statusField = fields.find((f) => f.categorical && STATUS_FIELD_RE.test(text(f)) && f.options.some((o) => optionMatches(o, DONE_VALUE_RE)))
    ?? fields.find((f) => f.categorical && f.options.some((o) => optionMatches(o, DONE_VALUE_RE)));
  const doneValues = statusField ? statusField.options.filter((o) => optionMatches(o, DONE_VALUE_RE)) : [];
  const notDone = statusField && doneValues.length > 0
    ? [{ field: statusField.id, operator: 'not_in' as Operator, value: doneValues.map((o) => o.value) }]
    : [];

  const dueField = fields.find((f) => f.kind === 'date' && DUE_FIELD_RE.test(text(f)));
  if (dueField) {
    const red = presetById('red');
    out.push({
      key: 'overdue',
      title: 'Việc quá hạn',
      description: `"${dueField.label}" đã qua${notDone.length ? ' và chưa hoàn thành' : ''}`,
      tone: 'danger',
      rule: conditionRule('Việc quá hạn', [{ field: dueField.id, operator: 'is_past', value: '' }, ...notDone], {
        color: red.hex,
        textColor: red.textColorLight,
      }),
    });
    out.push({
      key: 'due-soon',
      title: 'Sắp đến hạn',
      description: `"${dueField.label}" trong 7 ngày tới`,
      tone: 'warning',
      rule: conditionRule('Sắp đến hạn', [{ field: dueField.id, operator: 'within_next_days', value: 7 }, ...notDone], {
        color: presetById('amber').hex,
      }),
    });
  }

  const priorityField = fields.find((f) => f.categorical && PRIORITY_FIELD_RE.test(text(f)) && f.options.some((o) => optionMatches(o, HIGH_VALUE_RE)))
    ?? fields.find((f) => f.categorical && f.options.some((o) => optionMatches(o, HIGH_VALUE_RE)));
  if (priorityField) {
    const high = priorityField.options.filter((o) => optionMatches(o, HIGH_VALUE_RE));
    out.push({
      key: 'high-priority',
      title: 'Ưu tiên cao',
      description: `"${priorityField.label}" là ${high.map((o) => o.label).join(', ')}`,
      tone: 'warning',
      rule: conditionRule('Ưu tiên cao', [{ field: priorityField.id, operator: 'in', value: high.map((o) => o.value) }], {
        color: presetById('orange').hex,
        bold: true,
      }),
    });
  }

  const assigneeField = fields.find((f) => f.kind !== 'date' && f.kind !== 'boolean' && ASSIGNEE_FIELD_RE.test(text(f)));
  if (assigneeField) {
    out.push({
      key: 'unassigned',
      title: 'Chưa có người phụ trách',
      description: `"${assigneeField.label}" đang để trống`,
      tone: 'warning',
      rule: conditionRule('Chưa có người phụ trách', [{ field: assigneeField.id, operator: 'is_empty', value: '' }], {
        color: presetById('amber').hex,
      }),
    });
  }

  if (statusField && doneValues.length > 0) {
    out.push({
      key: 'done',
      title: 'Làm mờ việc đã xong',
      description: `"${statusField.label}" là ${doneValues.map((o) => o.label).join(', ')}`,
      tone: 'muted',
      rule: conditionRule('Làm mờ việc đã xong', [{ field: statusField.id, operator: 'in', value: doneValues.map((o) => o.value) }], {
        textColor: presetById('slate').textColorLight,
      }),
    });
  }

  return out;
}
