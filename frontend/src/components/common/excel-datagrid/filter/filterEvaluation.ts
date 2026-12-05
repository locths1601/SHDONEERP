import { DataGridFilterCondition, NumberRangeValue, DateRangeValue } from './filterTypes';
import { resolveColumnFilterType } from './filterConstants';
import { isConditionValid } from './filterValidation';
import type { DataGridColumn } from '../types';

/**
 * Lấy giá trị thô từ một row theo metadata của cột.
 *
 * Tên hàm giữ kèm tiền tố `Filter` để không trùng với `extractCellValue` của
 * module conditional formatting (cùng tên nhưng khác chữ ký).
 */
export function extractFilterCellValue<T = any>(
  row: T,
  column?: DataGridColumn<T>,
  fallbackField?: string
): any {
  if (!row) return undefined;
  if (column?.filterValueGetter) {
    return column.filterValueGetter(row);
  }
  if (column?.accessorFn) {
    return column.accessorFn(row);
  }
  if (column?.accessorKey) {
    return (row as any)[column.accessorKey];
  }
  if (fallbackField) {
    return (row as any)[fallbackField];
  }
  return undefined;
}

/**
 * Chuẩn hóa chuỗi ngày sang định dạng YYYY-MM-DD để so sánh date-only
 */
function toDateOnlyString(val: any): string | null {
  if (!val) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    // Handle DD/MM/YYYY
    const dmy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (dmy) {
      const d = dmy[1].padStart(2, '0');
      const m = dmy[2].padStart(2, '0');
      const y = dmy[3];
      return `${y}-${m}-${d}`;
    }
  }
  if (val instanceof Date && !isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

/**
 * Đánh giá một hàng dữ liệu đối với MỘT điều kiện lọc
 */
export function evaluateConditionOnRow<T = any>(
  row: T,
  condition: DataGridFilterCondition,
  column?: DataGridColumn<T>
): boolean {
  const rawVal = extractFilterCellValue(row, column, condition.field);
  const { operator, value } = condition;
  const filterType = resolveColumnFilterType(column);

  // 1. Ô trống / Không trống
  const isEmpty =
    rawVal === null ||
    rawVal === undefined ||
    rawVal === '' ||
    (Array.isArray(rawVal) && rawVal.length === 0);

  if (operator === 'is_empty') return isEmpty;
  if (operator === 'is_not_empty') return !isEmpty;

  // Nếu giá trị dòng rỗng mà toán tử đòi hỏi giá trị thì không khớp
  if (isEmpty) return false;

  // 2. Danh mục / Enum (Hỗ trợ multi-select OR)
  if (filterType === 'enum' || operator === 'in' || operator === 'not_in') {
    const selectedValues: any[] = Array.isArray(value)
      ? value
      : value !== undefined && value !== null
      ? [value]
      : [];

    if (selectedValues.length === 0) return true; // Chưa chọn -> bỏ qua

    const rawStr = String(rawVal).toLowerCase().trim();
    const isMatch = selectedValues.some((v) => String(v).toLowerCase().trim() === rawStr);

    if (operator === 'not_in' || operator === 'not_equals') return !isMatch;
    return isMatch;
  }

  // 3. Số / Tiền tệ
  if (filterType === 'number' || filterType === 'currency') {
    const num = Number(rawVal);
    if (isNaN(num)) return false;

    if (operator === 'between') {
      const range = (typeof value === 'object' && value !== null ? value : {}) as NumberRangeValue;
      const min = range.min !== undefined && range.min !== null && !isNaN(Number(range.min)) ? Number(range.min) : null;
      const max = range.max !== undefined && range.max !== null && !isNaN(Number(range.max)) ? Number(range.max) : null;

      if (min !== null && num < min) return false;
      if (max !== null && num > max) return false;
      return true;
    }

    const targetNum = Number(value);
    if (isNaN(targetNum)) return true;

    switch (operator) {
      case 'equals':
        return num === targetNum;
      case 'not_equals':
        return num !== targetNum;
      case 'gt':
        return num > targetNum;
      case 'gte':
        return num >= targetNum;
      case 'lt':
        return num < targetNum;
      case 'lte':
        return num <= targetNum;
      default:
        return true;
    }
  }

  // 4. Ngày tháng
  if (
    filterType === 'date' ||
    filterType === 'datetime' ||
    operator === 'date_between' ||
    operator === 'date_from' ||
    operator === 'date_to' ||
    operator === 'date_equals' ||
    operator === 'before' ||
    operator === 'after'
  ) {
    const rowDateStr = toDateOnlyString(rawVal);
    if (!rowDateStr) return false;

    if (operator === 'date_between') {
      const range = (typeof value === 'object' && value !== null ? value : {}) as DateRangeValue;
      const fromStr = toDateOnlyString(range.from);
      const toStr = toDateOnlyString(range.to);

      if (fromStr && rowDateStr < fromStr) return false;
      if (toStr && rowDateStr > toStr) return false;
      return true;
    }

    const targetDateStr = toDateOnlyString(value);
    if (!targetDateStr) return true;

    switch (operator) {
      case 'date_equals':
      case 'equals':
        return rowDateStr === targetDateStr;
      case 'before':
      case 'lt':
        return rowDateStr < targetDateStr;
      case 'after':
      case 'gt':
        return rowDateStr > targetDateStr;
      case 'date_from':
      case 'gte':
        return rowDateStr >= targetDateStr;
      case 'date_to':
      case 'lte':
        return rowDateStr <= targetDateStr;
      default:
        return true;
    }
  }

  // 5. Boolean
  if (filterType === 'boolean') {
    const boolTarget = value === true || value === 'true';
    const boolRaw = Boolean(rawVal);
    return boolRaw === boolTarget;
  }

  // 6. Text (Chứa, Bắt đầu bằng, Kết thúc bằng...)
  const valStr = String(rawVal).toLowerCase().trim();
  const targetStr = String(value ?? '').toLowerCase().trim();

  switch (operator) {
    case 'contains':
      return valStr.includes(targetStr);
    case 'not_contains':
      return !valStr.includes(targetStr);
    case 'equals':
      return valStr === targetStr;
    case 'not_equals':
      return valStr !== targetStr;
    case 'starts_with':
      return valStr.startsWith(targetStr);
    case 'ends_with':
      return valStr.endsWith(targetStr);
    default:
      return true;
  }
}

/**
 * Đánh giá một hàng với TOÀN BỘ các điều kiện lọc hợp lệ (AND logic)
 */
export function evaluateRowAgainstFilters<T = any>(
  row: T,
  conditions: DataGridFilterCondition[],
  columns: DataGridColumn<T>[]
): boolean {
  if (!conditions || conditions.length === 0) return true;

  // Chỉ đánh giá các điều kiện hợp lệ
  return conditions.every((cond) => {
    const col = columns.find((c) => c.id === cond.field);
    if (!isConditionValid(cond, col)) {
      return true; // Bỏ qua điều kiện chưa nhập đủ
    }
    return evaluateConditionOnRow(row, cond, col);
  });
}
