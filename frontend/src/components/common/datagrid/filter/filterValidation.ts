import {
  DataGridFilterCondition,
  FilterValidationResult,
  NumberRangeValue,
  DateRangeValue,
} from './filterTypes';
import { resolveColumnFilterType } from './filterConstants';
import type { DataGridColumn } from '../types';

/**
 * Kiểm tra xem một điều kiện lọc có hợp lệ để áp dụng hay không.
 */
export function validateCondition<T = any>(
  condition: DataGridFilterCondition,
  column?: DataGridColumn<T>
): FilterValidationResult {
  const { operator, value } = condition;
  const filterType = resolveColumnFilterType(column);

  // 1. Toán tử không cần giá trị
  if (operator === 'is_empty' || operator === 'is_not_empty') {
    return { isValid: true };
  }

  // 2. Enum (Thuộc / Không thuộc)
  if (filterType === 'enum') {
    if (Array.isArray(value)) {
      if (value.length === 0) {
        return { isValid: false, errorMessage: 'Vui lòng chọn ít nhất một mục.' };
      }
      return { isValid: true };
    }
    if (value !== undefined && value !== null && value !== '') {
      return { isValid: true };
    }
    return { isValid: false, errorMessage: 'Vui lòng chọn mục trong danh sách.' };
  }

  // 3. Số / Tiền tệ
  if (filterType === 'number' || filterType === 'currency') {
    if (operator === 'between') {
      const range = value as NumberRangeValue | undefined;
      const min = range?.min;
      const max = range?.max;

      const hasMin = min !== undefined && min !== null && !isNaN(Number(min));
      const hasMax = max !== undefined && max !== null && !isNaN(Number(max));

      if (!hasMin && !hasMax) {
        return { isValid: false, errorMessage: 'Vui lòng nhập giá trị từ hoặc đến.' };
      }
      if (hasMin && hasMax && Number(min) > Number(max)) {
        return { isValid: false, errorMessage: 'Giá trị "Từ" phải nhỏ hơn hoặc bằng "Đến".' };
      }
      return { isValid: true };
    }

    // Các toán tử so sánh số đơn (equals, gt, gte, lt, lte, not_equals)
    if (value === undefined || value === null || value === '' || isNaN(Number(value))) {
      return { isValid: false, errorMessage: 'Vui lòng nhập một số hợp lệ.' };
    }
    return { isValid: true };
  }

  // 4. Ngày tháng / Thời gian
  if (filterType === 'date' || filterType === 'datetime') {
    if (operator === 'date_between') {
      const range = value as DateRangeValue | undefined;
      const from = range?.from?.trim();
      const to = range?.to?.trim();

      const hasFrom = Boolean(from);
      const hasTo = Boolean(to);

      if (!hasFrom && !hasTo) {
        return { isValid: false, errorMessage: 'Vui lòng chọn khoảng ngày.' };
      }
      if (hasFrom && hasTo && from! > to!) {
        return { isValid: false, errorMessage: '"Từ ngày" phải trước hoặc bằng "Đến ngày".' };
      }
      return { isValid: true };
    }

    if (!value || String(value).trim() === '') {
      return { isValid: false, errorMessage: 'Vui lòng chọn ngày.' };
    }
    return { isValid: true };
  }

  // 5. Boolean
  if (filterType === 'boolean') {
    if (typeof value === 'boolean') return { isValid: true };
    if (value === 'true' || value === 'false') return { isValid: true };
    return { isValid: false, errorMessage: 'Vui lòng chọn Có hoặc Không.' };
  }

  // 6. Text (mặc định)
  if (value === undefined || value === null || String(value).trim() === '') {
    return { isValid: false, errorMessage: 'Vui lòng nhập từ khóa tìm kiếm.' };
  }

  return { isValid: true };
}

/**
 * Kiểm tra nhanh điều kiện có hợp lệ (true/false)
 */
export function isConditionValid<T = any>(
  condition: DataGridFilterCondition,
  column?: DataGridColumn<T>
): boolean {
  return validateCondition(condition, column).isValid;
}

/**
 * Lọc danh sách điều kiện hợp lệ
 */
export function getValidConditions<T = any>(
  conditions: DataGridFilterCondition[],
  columns: DataGridColumn<T>[]
): DataGridFilterCondition[] {
  return conditions.filter((cond) => {
    const col = columns.find((c) => c.id === cond.field);
    return isConditionValid(cond, col);
  });
}
