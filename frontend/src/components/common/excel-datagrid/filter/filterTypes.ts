
export type FilterFieldType =
  | 'text'
  | 'number'
  | 'currency'
  | 'date'
  | 'datetime'
  | 'enum'
  | 'boolean';

export type FilterOperator =
  // Chung
  | 'is_empty'
  | 'is_not_empty'
  // Text
  | 'contains'
  | 'not_contains'
  | 'equals'
  | 'not_equals'
  | 'starts_with'
  | 'ends_with'
  // Number / Currency
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  // Enum / Reference
  | 'in'
  | 'not_in'
  // Date / Datetime
  | 'before'
  | 'after'
  | 'date_from'
  | 'date_to'
  | 'date_between'
  | 'date_equals';

export interface FilterOption {
  label: string;
  value: string | number | boolean;
  sublabel?: string;
  badgeClass?: string;
  color?: string;
}

export interface NumberRangeValue {
  min?: number | null;
  max?: number | null;
}

export interface DateRangeValue {
  from?: string;
  to?: string;
}

export type FilterValue =
  | string
  | number
  | boolean
  | (string | number)[]
  | NumberRangeValue
  | DateRangeValue
  | null
  | undefined;

export interface DataGridFilterCondition {
  id: string;
  field: string;
  operator: FilterOperator;
  value: any;
  label?: string;
}

export interface FilterValidationResult {
  isValid: boolean;
  errorMessage?: string;
}
