import { FilterFieldType, FilterOperator } from './filterTypes';
import type { DataGridColumn } from '../types';

export interface OperatorDefinition {
  value: FilterOperator;
  label: string;
  symbol?: string;
  requiresValue: boolean;
}

export const OPERATOR_DEFINITIONS: Record<FilterOperator, OperatorDefinition> = {
  contains: { value: 'contains', label: 'Chứa', symbol: '∋', requiresValue: true },
  not_contains: { value: 'not_contains', label: 'Không chứa', symbol: '∌', requiresValue: true },
  equals: { value: 'equals', label: 'Bằng (=)', symbol: '=', requiresValue: true },
  not_equals: { value: 'not_equals', label: 'Khác (≠)', symbol: '≠', requiresValue: true },
  starts_with: { value: 'starts_with', label: 'Bắt đầu bằng', symbol: '^', requiresValue: true },
  ends_with: { value: 'ends_with', label: 'Kết thúc bằng', symbol: '$', requiresValue: true },

  gt: { value: 'gt', label: 'Lớn hơn (>)', symbol: '>', requiresValue: true },
  gte: { value: 'gte', label: 'Lớn hơn hoặc bằng (≥)', symbol: '≥', requiresValue: true },
  lt: { value: 'lt', label: 'Nhỏ hơn (<)', symbol: '<', requiresValue: true },
  lte: { value: 'lte', label: 'Nhỏ hơn hoặc bằng (≤)', symbol: '≤', requiresValue: true },
  between: { value: 'between', label: 'Trong khoảng', symbol: '↔', requiresValue: true },

  in: { value: 'in', label: 'Thuộc một trong', symbol: '∈', requiresValue: true },
  not_in: { value: 'not_in', label: 'Không thuộc', symbol: '∉', requiresValue: true },

  date_equals: { value: 'date_equals', label: 'Đúng ngày (=)', symbol: '=', requiresValue: true },
  before: { value: 'before', label: 'Trước ngày (<)', symbol: '<', requiresValue: true },
  after: { value: 'after', label: 'Sau ngày (>)', symbol: '>', requiresValue: true },
  date_from: { value: 'date_from', label: 'Từ ngày (≥)', symbol: '≥', requiresValue: true },
  date_to: { value: 'date_to', label: 'Đến ngày (≤)', symbol: '≤', requiresValue: true },
  date_between: { value: 'date_between', label: 'Trong khoảng ngày', symbol: '↔', requiresValue: true },

  is_empty: { value: 'is_empty', label: 'Trống', symbol: '∅', requiresValue: false },
  is_not_empty: { value: 'is_not_empty', label: 'Không trống', symbol: '¬∅', requiresValue: false },
};

export const OPERATORS_BY_TYPE: Record<FilterFieldType, FilterOperator[]> = {
  text: [
    'contains',
    'not_contains',
    'equals',
    'not_equals',
    'starts_with',
    'ends_with',
    'is_empty',
    'is_not_empty',
  ],
  number: [
    'equals',
    'not_equals',
    'gt',
    'gte',
    'lt',
    'lte',
    'between',
    'is_empty',
    'is_not_empty',
  ],
  currency: [
    'equals',
    'not_equals',
    'gt',
    'gte',
    'lt',
    'lte',
    'between',
    'is_empty',
    'is_not_empty',
  ],
  date: [
    'date_equals',
    'date_from',
    'date_to',
    'date_between',
    'before',
    'after',
    'is_empty',
    'is_not_empty',
  ],
  datetime: [
    'date_equals',
    'date_from',
    'date_to',
    'date_between',
    'before',
    'after',
    'is_empty',
    'is_not_empty',
  ],
  enum: [
    'in',
    'not_in',
    'is_empty',
    'is_not_empty',
  ],
  boolean: [
    'equals',
    'is_empty',
    'is_not_empty',
  ],
};

export const DEFAULT_OPERATOR_BY_TYPE: Record<FilterFieldType, FilterOperator> = {
  text: 'contains',
  number: 'gte',
  currency: 'gte',
  date: 'date_between',
  datetime: 'date_between',
  enum: 'in',
  boolean: 'equals',
};

/**
 * Suy luận filterType dựa trên metadata cột hoặc editorType nếu filterType chưa được set thủ công.
 */
export function resolveColumnFilterType<T = any>(col?: DataGridColumn<T>): FilterFieldType {
  if (!col) return 'text';
  if (col.filterType) return col.filterType;

  // Suy luận từ editorType
  if (col.editorType === 'select') return 'enum';
  if (col.editorType === 'date') return 'date';
  if (col.editorType === 'number') return 'number';
  if ((col.editorType as string) === 'checkbox') return 'boolean';

  // Suy luận từ options
  if (col.editorOptions || col.filterOptions) return 'enum';

  return 'text';
}
