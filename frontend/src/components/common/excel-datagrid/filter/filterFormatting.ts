import { DataGridFilterCondition, NumberRangeValue, DateRangeValue } from './filterTypes';
import { resolveColumnFilterType, OPERATOR_DEFINITIONS } from './filterConstants';
import { formatHeaderTitle } from '../excelUtils';
import type { DataGridColumn } from '../types';

/**
 * Format an ISO or YYYY-MM-DD date string to Vietnamese display format (DD/MM/YYYY)
 */
export function formatDateSafe(val?: string | null): string {
  if (!val) return '—';
  try {
    // If format is YYYY-MM-DD
    const match = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return `${match[3]}/${match[2]}/${match[1]}`;
    }
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('vi-VN');
  } catch {
    return String(val);
  }
}

/**
 * Format a number/currency with Vietnamese locale thousands separators
 */
export function formatNumberSafe(val?: number | string | null, unit?: string): string {
  if (val === undefined || val === null || val === '') return '—';
  const num = Number(val);
  if (isNaN(num)) return String(val);

  const formatted = new Intl.NumberFormat('vi-VN').format(num);
  return unit ? `${formatted} ${unit}` : formatted;
}

/**
 * Format safe display string for a condition's value (NEVER crashes on object!)
 */
export function formatConditionValue<T = any>(
  condition: DataGridFilterCondition,
  column?: DataGridColumn<T>
): string {
  const { operator, value } = condition;
  const filterType = resolveColumnFilterType(column);
  const unit = column?.filterUnit;

  if (operator === 'is_empty') return 'trống';
  if (operator === 'is_not_empty') return 'không trống';

  // 1. Date Range
  if (operator === 'date_between') {
    const range = (typeof value === 'object' && value !== null ? value : {}) as DateRangeValue;
    const fromStr = range.from ? formatDateSafe(range.from) : '...';
    const toStr = range.to ? formatDateSafe(range.to) : '...';
    return `${fromStr} – ${toStr}`;
  }

  // 2. Single Date
  if (
    filterType === 'date' ||
    filterType === 'datetime' ||
    operator === 'date_from' ||
    operator === 'date_to' ||
    operator === 'date_equals' ||
    operator === 'before' ||
    operator === 'after'
  ) {
    if (typeof value === 'string') return formatDateSafe(value);
    if (typeof value === 'object' && value !== null) {
      return formatDateSafe((value as any).from || (value as any).to);
    }
    return formatDateSafe(String(value ?? ''));
  }

  // 3. Number Range
  if (operator === 'between') {
    const range = (typeof value === 'object' && value !== null ? value : {}) as NumberRangeValue;
    const minStr = range.min !== undefined && range.min !== null ? formatNumberSafe(range.min, unit) : '...';
    const maxStr = range.max !== undefined && range.max !== null ? formatNumberSafe(range.max, unit) : '...';
    return `${minStr} – ${maxStr}`;
  }

  // 4. Number / Currency single
  if (filterType === 'number' || filterType === 'currency') {
    if (typeof value === 'number' || (typeof value === 'string' && !isNaN(Number(value)))) {
      return formatNumberSafe(value, unit);
    }
  }

  // 5. Enum (Multi-select)
  if (filterType === 'enum') {
    const rawItems: any[] = Array.isArray(value) ? value : [value].filter(Boolean);
    const options = Array.isArray(column?.filterOptions) ? column.filterOptions : (column?.editorOptions as any[]) || [];

    const labels = rawItems.map((v) => {
      const match = options.find((opt: any) => opt.value === v || String(opt.value) === String(v));
      return match ? match.label : String(v);
    });

    if (labels.length === 0) return '—';
    if (labels.length <= 2) return labels.join(', ');
    return `${labels.slice(0, 2).join(', ')} (+${labels.length - 2})`;
  }

  // 6. Boolean
  if (filterType === 'boolean') {
    if (value === true || value === 'true') return 'Có';
    if (value === false || value === 'false') return 'Không';
  }

  // 7. Custom formatter or fallback string
  if (column?.filterFormatter) {
    return column.filterFormatter(value);
  }

  if (typeof value === 'object' && value !== null) {
    // Safety guard against other object types
    return JSON.stringify(value);
  }

  return String(value ?? '');
}

/**
 * Tạo nhãn tóm tắt hoàn chỉnh cho chip bộ lọc
 * Ví dụ:
 * - "Trạng thái thuộc: Đang triển khai, Tạm dừng"
 * - "Giá trị HĐ ≥ 100.000.000 ₫"
 * - "Deadline: 01/11/2026 – 30/11/2026"
 */
export function formatFilterChip<T = any>(
  condition: DataGridFilterCondition,
  column?: DataGridColumn<T>
): {
  headerTitle: string;
  operatorLabel: string;
  displayValue: string;
} {
  let headerTitle: string;
  if (!column) {
    headerTitle = condition.field;
  } else if (typeof column.header === 'string') {
    headerTitle = String(formatHeaderTitle(column.header));
  } else {
    headerTitle = String(column.id ?? condition.field);
  }

  const opDef = OPERATOR_DEFINITIONS[condition.operator];
  const operatorLabel = opDef ? opDef.symbol || opDef.label : String(condition.operator);
  const displayValue = formatConditionValue(condition, column);

  return {
    headerTitle,
    operatorLabel,
    displayValue,
  };
}
